/**
 * Mesh orders end to end (plan `docs/plans/mesh-orders-host-sequencer.md`, Step 8): a host and a joiner, each a real
 * `BattleSession` on a real engine, with a real `MeshOrderSequencer` / `MeshOrderFollower`, joined by a fake mesh that
 * can drop, duplicate and delay messages. The controllers are wired here the way `BattleNet` wires them (the wiring
 * itself is covered in `BattleNet.meshOrders.test.ts`).
 *
 * "In lockstep" is checked on the engines, not on mocks: same pause plane, same unit state, and the same fingerprint
 * on every tick since the previous plane. Every message goes through a JSON round trip, as `WebRtcLobbyMesh` does.
 */
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import type { MinionBattlesApi } from '../../api/minionBattlesApi';
import type { PlayerState } from '../../../../types';
import { initializeAbilityRuntimeForUnit } from '../../abilities/abilityUses';
import { createTargetDummyAtWorld } from '../../testing/fixtures/targetDummies';
import { buildTinyBattleEngine, spawnTinyPlayerUnit } from '../../testing/harness/buildTinyBattleEngine';
import { BattleSession } from '../BattleSession';
import type { GameEngine } from '../GameEngine';
import { resetGameObjectIdCounter } from '../GameObject';
import {
    ITS_COOP_SELECT_ABILITY_ID,
    ITS_COOP_SELECT_LABEL,
    castOrder,
    installAnimationFrameStub,
    registerItsHarnessAbilities,
    setUnitAbilities,
    stepUntil,
    stopEngine,
} from '../interaction/itsTestHarness';
import { finalizeEngine } from '../sessionEngineBinding';
import { stubNetAdapter } from '../testNetAdapter';
import type { BattleOrder, WaitingForOrders } from '../types';
import type { Unit } from '../units/Unit';
import { hashOrderId } from './helpers/orderHashing';
import { MeshOrderFollower } from './MeshOrderFollower';
import { MeshOrderSequencer } from './MeshOrderSequencer';
import type { BattleOrderMeshMessage, MeshOrderRow } from './types';

const HOST = 'p1';
const JOINER = 'p2';
const PLAYERS: Record<string, PlayerState> = {
    [HOST]: { id: HOST, name: 'P1', color: '#fff' },
    [JOINER]: { id: JOINER, name: 'P2', color: '#000' },
};
const SELECTIONS = { [HOST]: 'warrior', [JOINER]: 'ranger' };
const CELL = 40;

beforeAll(() => {
    installAnimationFrameStub();
    registerItsHarnessAbilities();
});

afterAll(() => {
    vi.unstubAllGlobals();
});

const flush = async (): Promise<void> => {
    for (let i = 0; i < 20; i++) await Promise.resolve();
};

// ------------------------------------------------------------------ fake mesh

type Delivery = 'deliver' | 'drop' | 'duplicate' | 'delay';
interface Packet {
    from: string;
    message: BattleOrderMeshMessage;
}

/** Broadcast mesh. Nothing arrives until {@link hop}, which delivers everything in flight (replies go in the next hop). */
class FakeMesh {
    linked = true;
    /** Every message a node sent, delivered or not. */
    readonly sent: Packet[] = [];
    rule: (message: BattleOrderMeshMessage) => Delivery = () => 'deliver';
    private inFlight: Packet[] = [];
    private delayed: Packet[] = [];
    private readonly nodes = new Map<string, (from: string, message: BattleOrderMeshMessage) => void>();

    join(playerId: string, receive: (from: string, message: BattleOrderMeshMessage) => void): void {
        this.nodes.set(playerId, receive);
    }

    send(from: string, message: BattleOrderMeshMessage): void {
        if (!this.linked) return;
        const packet: Packet = { from, message: JSON.parse(JSON.stringify(message)) as BattleOrderMeshMessage };
        this.sent.push(packet);
        const delivery = this.rule(message);
        if (delivery === 'deliver') this.inFlight.push(packet);
        else if (delivery === 'duplicate') this.inFlight.push(packet, packet);
        else if (delivery === 'delay') this.delayed.push(packet);
    }

    hop(): void {
        const packets = this.inFlight;
        this.inFlight = [];
        for (const { from, message } of packets) {
            for (const [playerId, receive] of this.nodes) {
                // A fresh copy per receiver: two clients never share an order object.
                if (playerId !== from) receive(from, JSON.parse(JSON.stringify(message)) as BattleOrderMeshMessage);
            }
        }
    }

    settle(): void {
        for (let i = 0; i < 20 && this.inFlight.length > 0; i++) this.hop();
        expect(this.inFlight).toHaveLength(0);
    }

    /** Put the delayed packets (or an old one again) in flight. */
    release(packets: Packet[] = this.delayed.splice(0)): void {
        this.inFlight.push(...packets);
    }

    /** The data channel closes: everything in flight is lost. */
    cut(): void {
        this.linked = false;
        this.inFlight = [];
        this.delayed = [];
    }

    sentOfKind<K extends BattleOrderMeshMessage['kind']>(kind: K): Array<Extract<BattleOrderMeshMessage, { kind: K }>> {
        return this.sent
            .map((p) => p.message)
            .filter((m): m is Extract<BattleOrderMeshMessage, { kind: K }> => m.kind === kind);
    }
}

/** The server's order log: rows the host persisted, or a joiner POSTed. */
class FakeServer {
    readonly rows: MeshOrderRow[] = [];
    record(row: MeshOrderRow): void {
        if (!this.rows.some((r) => r.idHash === row.idHash)) this.rows.push(row);
    }
}

// ------------------------------------------------------------------ clients

type World = 'tiny' | 'mission';

function makeSession(playerId: string): BattleSession {
    return new BattleSession({
        api: {
            setCurrentPlayerId: vi.fn(),
            sendMessage: vi.fn().mockResolvedValue({ messageId: 1 }),
        } as unknown as MinionBattlesApi,
        missionId: 'dark_awakening',
        playerId,
        isHost: playerId === HOST,
    });
}

/** Two player units on open grass. */
function loadTiny(session: BattleSession): void {
    resetGameObjectIdCounter(1);
    const { playerId } = session.config;
    session.updateLobbyContext(PLAYERS, SELECTIONS);
    const engine = buildTinyBattleEngine({ gridW: 24, gridH: 14, cellSize: CELL, localPlayerId: playerId });
    const grid = engine.terrainManager!.grid;
    spawnTinyPlayerUnit(engine, { playerId: HOST, ...grid.gridToWorld(3, 3), abilities: [] });
    spawnTinyPlayerUnit(engine, { playerId: JOINER, ...grid.gridToWorld(3, 9), abilities: [] });
    finalizeEngine(session, engine);
}

/**
 * The same two players on a real mission, for the ITS case: a rollback commit rebuilds the engine from the session's
 * mission, so the tiny battle's terrain would not survive it.
 */
async function loadMission(session: BattleSession): Promise<void> {
    resetGameObjectIdCounter(1);
    await session.load({ players: PLAYERS, characterSelections: SELECTIONS, battleSeed: 1 });
}

abstract class Client {
    readonly session: BattleSession;
    /** `BattleNet.appliedOrderIdHashes`. */
    readonly applied = new Set<string>();
    /** idHashes the engine actually took, in order, with repeats if it ever took one twice. */
    readonly newlyApplied: string[] = [];

    constructor(
        readonly playerId: string,
        protected readonly mesh: FakeMesh,
        protected readonly server: FakeServer,
    ) {
        this.session = makeSession(playerId);
    }

    engine(): GameEngine {
        return this.session.getEngine()!;
    }

    unitOf(playerId: string): Unit {
        return this.engine().units.find((u) => u.ownerId === playerId)!;
    }

    plane(): WaitingForOrders {
        const plane = this.engine().waitingForOrders;
        expect(plane).not.toBeNull();
        return plane!;
    }

    isPaused(): boolean {
        return this.engine().waitingForOrders != null;
    }

    /** Run the simulation to the next pause plane. */
    runToPlane(): WaitingForOrders {
        const engine = this.engine();
        expect(stepUntil(engine, () => engine.waitingForOrders != null, 900)).toBe(true);
        return this.plane();
    }

    protected rowFor(order: BattleOrder, atTick: number): MeshOrderRow {
        return {
            atTick,
            playerId: this.playerId,
            idHash: hashOrderId(this.playerId, atTick, order),
            order,
            finalized: order.endTurn === true,
        };
    }

    protected applyToSession(rows: MeshOrderRow[]): Set<string> {
        const result = this.session.applyRemoteOrders(
            rows.map((r) => ({ atTick: r.atTick, order: r.order, idHash: r.idHash, playerId: r.playerId })),
        );
        this.newlyApplied.push(...result.newlyAppliedKeys);
        const known = new Set([...result.newlyAppliedKeys, ...result.skippedKeys]);
        for (const key of known) this.applied.add(key);
        return known;
    }

    /** The server order fetch: apply every row not applied yet. */
    protected fetchServerRows(): void {
        const rows = this.server.rows.filter((r) => !this.applied.has(r.idHash));
        if (rows.length > 0) this.applyRows(structuredClone(rows));
    }

    protected abstract applyRows(rows: MeshOrderRow[]): unknown;
}

class HostClient extends Client {
    readonly sequencer: MeshOrderSequencer;
    /** Joiner rows queued for persistence, one entry per call. */
    readonly relayed: MeshOrderRow[] = [];

    constructor(mesh: FakeMesh, server: FakeServer) {
        super(HOST, mesh, server);
        this.sequencer = new MeshOrderSequencer({
            playerId: HOST,
            session: this.session,
            send: (m) => mesh.send(HOST, m),
            isAlreadyApplied: (idHash) => this.applied.has(idHash),
            applyRow: (row) => this.applyRows([row]),
            persistRelayedRow: (row) => {
                this.relayed.push(row);
                server.record(row);
            },
        });
        mesh.join(HOST, (from, m) => this.sequencer.handleMessage(from, m));
        this.session.setNetAdapter(
            stubNetAdapter({
                isOrderSubmitPathAvailable: () => true,
                hasDeferredOrderFor: () => false,
                saveSnapshotOnPause: async () => {},
                mergeAppliedOrdersForBatch: async (atTick: number) => this.sequencer.handleBatchResolved(atTick),
                submitOrder: async (order: BattleOrder, atTick: number) => this.submit(order, atTick),
            }),
        );
    }

    submit(order: BattleOrder, atTick = this.plane().atTick): MeshOrderRow {
        const row = this.rowFor(order, atTick);
        this.server.record(row);
        this.applyRows([row]);
        return row;
    }

    /** Heartbeat poll: rows joiners POSTed. */
    poll(): void {
        this.fetchServerRows();
    }

    protected applyRows(rows: MeshOrderRow[]): void {
        for (const row of rows) if (!this.applied.has(row.idHash)) this.sequencer.noteRow(row);
        this.applyToSession(rows);
    }
}

class JoinerClient extends Client {
    readonly follower: MeshOrderFollower;
    readonly resyncs: string[] = [];
    readonly logs: string[] = [];
    readonly posted: Array<{ row: MeshOrderRow; resend: boolean }> = [];
    /** Host tick the server reports to the follower's forced poll. */
    serverHostTick = 0;

    constructor(mesh: FakeMesh, server: FakeServer) {
        super(JOINER, mesh, server);
        this.follower = new MeshOrderFollower({
            playerId: JOINER,
            hostPlayerId: HOST,
            session: this.session,
            send: (m) => mesh.send(JOINER, m),
            isSequenced: () => mesh.linked,
            applyRows: (rows) => this.applyRows(rows),
            isApplied: (idHash) => this.applied.has(idHash),
            postViaHttp: (row, { resend }) => {
                this.posted.push({ row, resend });
                server.record(row);
            },
            forcePoll: async () => this.poll(this.serverHostTick),
            requestResync: (reason) => this.resyncs.push(reason),
            log: (message) => this.logs.push(message),
            // The result timeout is covered in MeshOrderFollower.test.ts; here it never fires.
            setTimer: () => 0,
            clearTimer: () => {},
        });
        mesh.join(JOINER, (from, m) => this.follower.handleMessage(from, m));
        this.session.setNetAdapter(
            stubNetAdapter({ isMeshBatchHoldFor: (plane: WaitingForOrders) => this.follower.isHoldFor(plane) }),
        );
    }

    submit(order: BattleOrder): MeshOrderRow {
        const row = this.rowFor(order, this.plane().atTick);
        this.follower.submit(row, { skipLocalApply: false });
        this.applied.add(row.idHash);
        return row;
    }

    /** Heartbeat poll, in `BattleNet.pollOnce` order: the host tick first, then the order rows. */
    poll(hostTick: number): void {
        this.follower.noteHeartbeatHostTick(hostTick);
        this.follower.noteServerRowIdHashes(this.server.rows.map((r) => r.idHash));
        this.fetchServerRows();
    }

    protected applyRows(rows: MeshOrderRow[]): { allKnown: boolean } {
        const known = new Set(rows.filter((r) => this.applied.has(r.idHash)).map((r) => r.idHash));
        for (const key of this.applyToSession(rows)) known.add(key);
        return { allKnown: rows.every((r) => known.has(r.idHash)) };
    }
}

// ------------------------------------------------------------------ battle

interface Battle {
    mesh: FakeMesh;
    server: FakeServer;
    host: HostClient;
    joiner: JoinerClient;
    /** `atTick` of the first pause plane. */
    atTick: number;
}

const mounted: Client[] = [];

afterEach(() => {
    for (const client of mounted.splice(0)) client.session.destroy();
});

/** Changes one client's freshly loaded battle (tick 0); run on both clients so they start identical. */
type BattleSetup = (client: Client) => void;

async function bringToFirstPlane(client: Client, world: World, setup?: BattleSetup): Promise<number> {
    mounted.push(client);
    if (world === 'tiny') loadTiny(client.session);
    else await loadMission(client.session);
    client.engine().stop();
    setup?.(client);
    const plane = client.runToPlane();
    expectBothPlayersOwe(plane);
    return plane.atTick;
}

function expectBothPlayersOwe(plane: WaitingForOrders): void {
    expect(plane.waiters.map((w) => w.ownerId).sort()).toEqual([HOST, JOINER]);
}

async function mountJoiner(mesh: FakeMesh, server: FakeServer, world: World, setup?: BattleSetup): Promise<JoinerClient> {
    const joiner = new JoinerClient(mesh, server);
    // The link is up before the battle starts, so every plane is sequenced, the first one included.
    joiner.follower.handleHostLinkChanged(true);
    await bringToFirstPlane(joiner, world, setup);
    return joiner;
}

/** Both clients paused at the first plane, both players owing an order. */
async function mountBattle(world: World = 'tiny', setup?: BattleSetup): Promise<Battle> {
    const mesh = new FakeMesh();
    const server = new FakeServer();
    const host = new HostClient(mesh, server);
    const atTick = await bringToFirstPlane(host, world, setup);
    const joiner = await mountJoiner(mesh, server, world, setup);
    expectInLockstep(host, joiner, atTick - 1);
    return { mesh, server, host, joiner, atTick };
}

/** Wait a turn while walking one tile right, so the turn moves the unit as well as the clock. */
function walkOrder(client: Client, unitOwnerId = client.playerId): BattleOrder {
    const unit = client.unitOf(unitOwnerId);
    const { col, row } = client.engine().terrainManager!.grid.worldToGrid(unit.x, unit.y);
    return { unitId: unit.id, abilityId: 'wait', targets: [], movePath: [{ col: col + 1, row }], endTurn: true };
}

function describeEngine(client: Client): unknown {
    const engine = client.engine();
    const plane = engine.waitingForOrders;
    return {
        gameTick: engine.gameTick,
        plane: plane && { atTick: plane.atTick, planeId: plane.planeId, waiters: plane.waiters },
        fingerprint: engine.getRuntimeFingerprintHex(),
        units: engine.units
            .map((u) => ({ id: u.id, x: u.x, y: u.y, hp: u.hp }))
            .sort((a, b) => (a.id < b.id ? -1 : 1)),
    };
}

/** Same engine state, and the same fingerprint on every tick from `fromTick` to now. */
function expectInLockstep(host: Client, joiner: Client, fromTick: number): void {
    expect(describeEngine(joiner)).toEqual(describeEngine(host));
    const now = host.engine().gameTick;
    const trace = host.session.getFingerprintRange(fromTick, now);
    expect(trace).toHaveLength(now - fromTick + 1);
    expect(joiner.session.getFingerprintRange(fromTick, now)).toEqual(trace);
}

/** Both clients resumed from the plane at `atTick`: run to the next plane and compare every tick on the way. */
function expectInLockstepToNextPlane({ host, joiner }: Battle, atTick: number): number {
    expect(host.isPaused()).toBe(false);
    expect(joiner.isPaused()).toBe(false);
    const next = host.runToPlane();
    joiner.runToPlane();
    expect(next.atTick).toBeGreaterThan(atTick);
    expectInLockstep(host, joiner, atTick - 1);
    return next.atTick;
}

/** One ordinary turn over a healthy mesh. Returns the next plane's tick. */
function playTurn(battle: Battle, last: 'host' | 'joiner'): number {
    const { mesh, host, joiner } = battle;
    const { atTick } = host.plane();
    expectBothPlayersOwe(host.plane());
    if (last === 'joiner') host.submit(walkOrder(host));
    joiner.submit(walkOrder(joiner));
    if (last === 'host') {
        mesh.settle();
        expect(host.isPaused()).toBe(true);
        host.submit(walkOrder(host));
    }
    mesh.settle();
    return expectInLockstepToNextPlane(battle, atTick);
}

// ------------------------------------------------------------------ cases

describe('mesh orders: two clients on real engines', () => {
    it("the joiner's last order resumes the host after one hop and the joiner after the reply, in lockstep", async () => {
        const battle = await mountBattle();
        const { mesh, host, joiner, atTick } = battle;
        const startX = joiner.unitOf(JOINER).x;

        host.submit(walkOrder(host));
        joiner.submit(walkOrder(joiner));
        expect(host.isPaused()).toBe(true);
        expect(joiner.isPaused()).toBe(true);

        mesh.hop(); // joiner -> host
        expect(host.isPaused()).toBe(false);
        expect(joiner.isPaused()).toBe(true);

        mesh.hop(); // host -> joiner
        expect(joiner.isPaused()).toBe(false);

        const [closed] = mesh.sentOfKind('battle-batch-closed');
        expect(closed!.atTick).toBe(atTick);
        expect(closed!.rows.map((r) => r.playerId)).toEqual([HOST, JOINER]);
        expect(closed!.fingerprint).toBe(joiner.session.getFingerprintRange(atTick - 1, atTick - 1)[0]!.fp);

        expectInLockstepToNextPlane(battle, atTick);
        // The comparison is not vacuous: the turn moved the units.
        expect(joiner.unitOf(JOINER).x).toBeGreaterThan(startX);

        // Later turns, whoever answers last.
        playTurn(battle, 'host');
        playTurn(battle, 'joiner');
        expect(joiner.resyncs).toEqual([]);
        expect(joiner.posted).toEqual([]);
        expect(joiner.follower.getDiag().pendingFingerprintChecks).toBe(0);
    });

    // `PlayerInteractionManager.submitOrder` sets unused movement fields to `undefined`; JSON drops those keys.
    it('an order with undefined fields, as the battle UI builds it, survives the wire', async () => {
        const battle = await mountBattle();
        const { mesh, host, joiner, atTick } = battle;
        host.submit(walkOrder(host));
        joiner.submit({
            unitId: joiner.unitOf(JOINER).id,
            abilityId: 'wait',
            targets: [],
            movePath: undefined,
            moveTargetUnitId: undefined,
            moveTargetPixel: undefined,
            endTurn: true,
        });
        mesh.settle();

        expect(mesh.sentOfKind('battle-order-result')).toEqual([expect.objectContaining({ atTick, accepted: true })]);
        expect(joiner.resyncs).toEqual([]);
        expectInLockstepToNextPlane(battle, atTick);
    });

    it('a duplicated battle-order is applied once, even when a copy arrives after the batch closed', async () => {
        const battle = await mountBattle();
        const { mesh, server, host, joiner, atTick } = battle;
        mesh.rule = () => 'duplicate';
        host.submit(walkOrder(host));
        const row = joiner.submit(walkOrder(joiner));
        mesh.settle();
        mesh.rule = () => 'deliver';

        const acks = (): boolean[] => mesh.sentOfKind('battle-order-result').map((m) => m.accepted);
        expect(acks()).toEqual([true, true]);
        expect(mesh.sentOfKind('battle-batch-closed')).toHaveLength(1);
        const nextAtTick = expectInLockstepToNextPlane(battle, atTick);

        mesh.release(mesh.sent.filter((p) => p.message.kind === 'battle-order'));
        mesh.settle();
        expect(acks()).toEqual([true, true, true]);
        expect(host.engine().state.orderMgr.hasAnyPendingOrderForUnit(row.order.unitId, nextAtTick)).toBe(false);

        expect(host.newlyApplied.filter((h) => h === row.idHash)).toHaveLength(1);
        expect(joiner.newlyApplied.filter((h) => h === row.idHash)).toHaveLength(1);
        expect(host.relayed.map((r) => r.idHash)).toEqual([row.idHash]);
        expect(server.rows.filter((r) => r.playerId === JOINER)).toHaveLength(1);
        playTurn(battle, 'joiner');
        expect(joiner.resyncs).toEqual([]);
    });

    it.each(['during the preview', 'after the commit'] as const)(
        'a delayed battle-order arriving %s of a host ITS turn lands at the plane it was sent for',
        async (arrival) => {
            const battle = await mountBattle('mission', (client) => {
                const caster = client.unitOf(HOST);
                setUnitAbilities(caster, [ITS_COOP_SELECT_ABILITY_ID]);
                const enemy = createTargetDummyAtWorld(client.engine(), caster.x + 20, caster.y, { id: 'mesh_enemy', hp: 100 });
                initializeAbilityRuntimeForUnit(enemy);
                client.engine().addUnit(enemy, 'initialGameSpawn');
            });
            const { mesh, host, joiner, atTick } = battle;

            mesh.rule = (m) => (m.kind === 'battle-order' ? 'delay' : 'deliver');
            const row = joiner.submit(castOrder(joiner.unitOf(JOINER).id, 'wait'));

            // The host previews its own turn; the joiner has not answered, so the commit rolls back to the plane.
            const its = host.session.interactiveTargeting;
            expect(its.begin(castOrder(host.unitOf(HOST).id, ITS_COOP_SELECT_ABILITY_ID), host.session)).toBe(true);
            const preview = host.engine();
            expect(stepUntil(preview, () => preview.waitingForTargetInput?.label === ITS_COOP_SELECT_LABEL)).toBe(true);
            its.resolveTarget(ITS_COOP_SELECT_LABEL, { type: 'unit', unitId: 'mesh_enemy' }, host.session);
            expect(stepUntil(preview, () => preview.gameTick > atTick + 5)).toBe(true);
            expect(its.getCommitMode(host.session)).toBe('rollback');

            const deliverOrder = (): void => {
                mesh.release();
                mesh.settle();
                expect(mesh.sentOfKind('battle-order-result')).toEqual([
                    { kind: 'battle-order-result', idHash: row.idHash, atTick, accepted: true },
                ]);
            };
            if (arrival === 'during the preview') {
                deliverOrder();
                // Judged against the plane the preview started from, and held: the preview is undisturbed.
                expect(its.isActive).toBe(true);
                expect(host.engine().gameTick).toBeGreaterThan(atTick);
                expect(mesh.sentOfKind('battle-batch-closed')).toEqual([]);
            }
            await its.commit(host.session);
            await flush();
            stopEngine(host.session);
            if (arrival === 'after the commit') {
                expect(host.plane().atTick).toBe(atTick);
                deliverOrder();
            }
            mesh.settle();

            const closed = mesh.sentOfKind('battle-batch-closed');
            expect(closed).toHaveLength(1);
            expect(closed[0]!.atTick).toBe(atTick);
            expect(closed[0]!.rows.map((r) => [r.playerId, r.atTick, r.order.abilityId])).toEqual([
                [HOST, atTick, ITS_COOP_SELECT_ABILITY_ID],
                [JOINER, atTick, 'wait'],
            ]);
            expectInLockstepToNextPlane(battle, atTick);
            expect(joiner.resyncs).toEqual([]);
        },
    );

    it('a dropped battle-batch-closed is recovered by the heartbeat safety release', async () => {
        const battle = await mountBattle();
        const { mesh, host, joiner, atTick } = battle;
        mesh.rule = (m) => (m.kind === 'battle-batch-closed' ? 'drop' : 'deliver');
        host.submit(walkOrder(host));
        joiner.submit(walkOrder(joiner));
        mesh.settle();
        mesh.rule = () => 'deliver';
        expect(host.isPaused()).toBe(false);
        expect(joiner.isPaused()).toBe(true);

        // The host's row arrives from the server while its saved tail is still behind: every order is in, yet held.
        joiner.poll(atTick - 1);
        expect(joiner.isPaused()).toBe(true);
        expect(joiner.follower.getDiag().heldPlaneAtTick).toBe(atTick);

        joiner.poll(atTick);
        expect(joiner.logs).toContain('diag: mesh batch-closed missed');
        expectInLockstepToNextPlane(battle, atTick);

        // Back to normal on the next plane.
        playTurn(battle, 'joiner');
        expect(joiner.resyncs).toEqual([]);
        expect(joiner.posted).toEqual([]);
    });

    it('a link drop mid-batch hands the unconfirmed row to HTTP, and the mesh takes over again once it is back', async () => {
        const battle = await mountBattle();
        const { mesh, host, joiner, atTick } = battle;
        host.submit(walkOrder(host));
        const row = joiner.submit(walkOrder(joiner));

        mesh.cut(); // the battle-order is lost with the link
        joiner.serverHostTick = host.engine().gameTick;
        joiner.follower.handleHostLinkChanged(false);
        await flush();
        expect(joiner.posted).toEqual([{ row, resend: true }]);
        expect(joiner.follower.getDiag().unconfirmedCount).toBe(0);
        expect(host.isPaused()).toBe(true);

        host.poll();
        expectInLockstepToNextPlane(battle, atTick);

        mesh.linked = true;
        joiner.follower.handleHostLinkChanged(true);
        playTurn(battle, 'joiner');
        playTurn(battle, 'host');
        expect(joiner.posted).toHaveLength(1);
        expect(joiner.resyncs).toEqual([]);
    });

    it('a not_unit_owner rejection resyncs the joiner and leaves the host untouched', async () => {
        const battle = await mountBattle();
        const { mesh, server, host, joiner, atTick } = battle;
        const before = describeEngine(host);

        // The joiner's client wrongly believes it controls the host's unit.
        const row = joiner.submit(walkOrder(joiner, HOST));
        mesh.settle();

        expect(mesh.sentOfKind('battle-order-result')).toEqual([
            { kind: 'battle-order-result', idHash: row.idHash, atTick, accepted: false, reason: 'not_unit_owner' },
        ]);
        expect(joiner.resyncs).toEqual(['mesh-order-rejected']);
        expect(joiner.follower.getDiag().unconfirmedCount).toBe(0);
        expect(describeEngine(host)).toEqual(before);
        expect(host.newlyApplied).toEqual([]);
        expect(server.rows).toEqual([]);

        // The resync rebuilds the joiner from the shared state, without the refused row; play goes on.
        battle.joiner = await mountJoiner(mesh, server, 'tiny');
        playTurn(battle, 'joiner');
        expect(battle.joiner.resyncs).toEqual([]);
    });
});
