/**
 * Frame-0 pause movement: a right-click on a deferred first select (no tick played yet) is copied onto the
 * turn's instructions, so a zero-frame rewind (swap) keeps the walk. Later pause planes keep it per-label only.
 */
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { BattleSession } from '../BattleSession';
import { PlayerInteractionManager } from './PlayerInteractionManager';
import type { GameRenderer } from '../GameRenderer/GameRenderer';
import type { GameEngine } from '../GameEngine';
import type { BattleOrder, SerializedGameState } from '../types';
import type { MinionBattlesApi } from '../../api/minionBattlesApi';
import type { Unit } from '../units/Unit';
import { getAbility } from '../../abilities/AbilityRegistry';
import { initializeAbilityRuntimeForUnit } from '../../abilities/abilityUses';
import { FIXED_DT } from '../gameConstants';
import { CELL_SIZE } from '../../terrain/TerrainGrid';
import { TINY_BATTLE_PLAYER_ID } from '../../testing/harness/buildTinyBattleEngine';
import { SwingSwordAbility } from '../../card_defs/0112_SwingSword/0112Ability';
import { ThrowTorchAbility } from '../../card_defs/utility/0601_ThrowTorch/0601Ability';
import { isFrameZeroPausePlane, propagateFrameZeroMovement } from './frameZeroMovement';
import type { MovementReInput } from './itsOrderBuilders';
import type { InteractiveTargetingSession } from './InteractiveTargetingSession';

const THROW_ROCK_ID = 'throw_rock';

/** Columns east of the caster's cell that the right-clicked walk passes through (same row). */
const WALK_COLUMN_OFFSETS = [1, 2, 3] as const;
/** Offset inside the destination cell for a CTRL+right-click pixel destination. */
const WALK_PIXEL_INSET = 5;

function casterCell(unit: Unit): { col: number; row: number } {
    return { col: Math.floor(unit.x / CELL_SIZE), row: Math.floor(unit.y / CELL_SIZE) };
}

/** The right-clicked walk: a short path east of the caster. */
function walkPathFrom(unit: Unit): { col: number; row: number }[] {
    const start = casterCell(unit);
    return WALK_COLUMN_OFFSETS.map((dc) => ({ col: start.col + dc, row: start.row }));
}

function walkPixelAt(cell: { col: number; row: number }): { x: number; y: number } {
    return { x: cell.col * CELL_SIZE + WALK_PIXEL_INSET, y: cell.row * CELL_SIZE + WALK_PIXEL_INSET };
}

beforeAll(() => {
    if (globalThis.requestAnimationFrame === undefined) {
        vi.stubGlobal(
            'requestAnimationFrame',
            (cb: FrameRequestCallback) => setTimeout(() => cb(performance.now()), 0) as unknown as number,
        );
        vi.stubGlobal('cancelAnimationFrame', (id: number) =>
            clearTimeout(id as unknown as ReturnType<typeof setTimeout>),
        );
    }
});

function makeApiStub(): MinionBattlesApi {
    return {
        setCurrentPlayerId: vi.fn(),
        sendMessage: vi.fn().mockResolvedValue({ messageId: 1 }),
    } as unknown as MinionBattlesApi;
}

function stepUntil(engine: GameEngine, done: () => boolean, maxSteps = 400): boolean {
    for (let i = 0; i < maxSteps; i++) {
        if (done()) return true;
        (engine as unknown as { fixedUpdate(dt: number): void }).fixedUpdate(FIXED_DT);
    }
    return done();
}

async function flush(): Promise<void> {
    for (let i = 0; i < 20; i++) await new Promise((r) => setTimeout(r, 0));
}

function frameZeroNow(its: InteractiveTargetingSession, engine: GameEngine): boolean {
    return isFrameZeroPausePlane({
        isActive: its.isActive,
        isResumeMode: its.isResumeMode,
        previewOrderQueued: its.previewOrderQueued,
        savedLocalTick: its.savedLocalTick,
        gameTick: engine.gameTick,
        waitingForTarget: engine.waitingForTargetInput != null,
    });
}

function markUnit(its: InteractiveTargetingSession, unitId: string): Record<string, unknown> {
    const entry = its.mark!.units.find((u) => u.id === unitId);
    expect(entry).toBeDefined();
    return entry!;
}

describe('isFrameZeroPausePlane', () => {
    const SAVED_TICK = 10;
    const base = {
        isActive: true,
        isResumeMode: false,
        previewOrderQueued: false,
        savedLocalTick: SAVED_TICK,
        gameTick: SAVED_TICK,
        waitingForTarget: true,
    };

    it('is true on the mark tick before the preview order is queued', () => {
        expect(isFrameZeroPausePlane(base)).toBe(true);
    });

    it('is false for resume mode, a queued preview order, no select pause, inactive or a later tick', () => {
        expect(isFrameZeroPausePlane({ ...base, isResumeMode: true })).toBe(false);
        expect(isFrameZeroPausePlane({ ...base, previewOrderQueued: true })).toBe(false);
        expect(isFrameZeroPausePlane({ ...base, waitingForTarget: false })).toBe(false);
        expect(isFrameZeroPausePlane({ ...base, isActive: false })).toBe(false);
        expect(isFrameZeroPausePlane({ ...base, savedLocalTick: null })).toBe(false);
        expect(isFrameZeroPausePlane({ ...base, gameTick: SAVED_TICK + 1 })).toBe(false);
    });
});

describe('propagateFrameZeroMovement (mark order rows)', () => {
    const UNIT_ID = 'u1';
    const OTHER_UNIT_ID = 'u2';
    const BATCH_TICK = 7;
    const PATH = [{ col: 2, row: 3 }, { col: 3, row: 3 }];
    const OLD_PIXEL = { x: 1, y: 1 };
    const FINGERPRINT = 'abc123';

    function buildMark(rows: { gameTick: number; order: BattleOrder }[]): SerializedGameState {
        return {
            units: [{ id: UNIT_ID, movement: null }],
            waitingForOrders: { atTick: BATCH_TICK, waiters: [] },
            orders: rows,
            checkpointRuntimeFingerprintHex: FINGERPRINT,
        } as unknown as SerializedGameState;
    }

    it('patches the draft row at the batch tick and leaves end-turn rows, other units and the fingerprint alone', () => {
        const draft: BattleOrder = { unitId: UNIT_ID, abilityId: 'wait', targets: [], moveTargetPixel: OLD_PIXEL, moveTargetUnitId: OTHER_UNIT_ID };
        const confirmed: BattleOrder = { unitId: UNIT_ID, abilityId: 'wait', targets: [], endTurn: true };
        const other: BattleOrder = { unitId: OTHER_UNIT_ID, abilityId: 'wait', targets: [] };
        const mark = buildMark([
            { gameTick: BATCH_TICK, order: draft },
            { gameTick: BATCH_TICK + 1, order: confirmed },
            { gameTick: BATCH_TICK, order: other },
        ]);
        const originalOrder: BattleOrder = { unitId: UNIT_ID, abilityId: SwingSwordAbility.id, targets: [], moveTargetPixel: OLD_PIXEL };
        const liveWalkIntent = { dest: PATH[PATH.length - 1]!, issuedTick: BATCH_TICK };

        propagateFrameZeroMovement({
            originalOrder,
            mark,
            unitId: UNIT_ID,
            payload: { movePath: PATH },
            liveMovement: { path: PATH, pathfindingTick: BATCH_TICK },
            liveWalkIntent,
        });

        expect(originalOrder.movePath).toEqual(PATH);
        expect('moveTargetPixel' in originalOrder).toBe(false);
        expect(mark.orders).toHaveLength(3);
        expect(draft.movePath).toEqual(PATH);
        expect('moveTargetPixel' in draft).toBe(false);
        expect('moveTargetUnitId' in draft).toBe(false);
        expect(confirmed.movePath).toBeUndefined();
        expect(other.movePath).toBeUndefined();
        expect(mark.checkpointRuntimeFingerprintHex).toBe(FINGERPRINT);
        expect(mark.units[0]!.walkIntent).toEqual(liveWalkIntent);
        expect(mark.units[0]!.walkIntent).not.toBe(liveWalkIntent);
    });

    it('inserts no row when the unit has no draft at the batch tick, and clears a missing walk', () => {
        const confirmed: BattleOrder = { unitId: UNIT_ID, abilityId: 'wait', targets: [], endTurn: true };
        const mark = buildMark([{ gameTick: BATCH_TICK, order: confirmed }]);
        mark.units[0]!.walkIntent = { dest: { col: 0, row: 0 } };

        propagateFrameZeroMovement({
            originalOrder: { unitId: UNIT_ID, abilityId: SwingSwordAbility.id, targets: [] },
            mark,
            unitId: UNIT_ID,
            payload: { movePath: PATH },
            liveMovement: null,
            liveWalkIntent: null,
        });

        expect(mark.orders).toHaveLength(1);
        expect(confirmed.movePath).toBeUndefined();
        expect(mark.units[0]!.movement).toBeNull();
        expect('walkIntent' in mark.units[0]!).toBe(false);
    });
});

describe('frame-0 pause movement in an ITS preview', () => {
    let session: BattleSession | null = null;

    afterEach(() => {
        session?.destroy();
        session = null;
    });

    async function mountFixture(abilityIds: string[]) {
        session = new BattleSession({
            api: makeApiStub(),
            missionId: 'dark_awakening',
            playerId: TINY_BATTLE_PLAYER_ID,
            isHost: true,
        });
        await session.load({
            players: { [TINY_BATTLE_PLAYER_ID]: { id: TINY_BATTLE_PLAYER_ID, name: 'P1', color: '#fff' } },
            characterSelections: { [TINY_BATTLE_PLAYER_ID]: 'warrior' },
            battleSeed: 1,
        });
        const engine = session.getEngine()!;
        engine.stop();
        const player = engine.getLocalPlayerUnit()!;
        player.abilities = [...abilityIds];
        initializeAbilityRuntimeForUnit(player);
        const unitId = player.id;

        stepUntil(engine, () => engine.waitingForOrders?.waiters.some((w) => w.unitId === unitId) ?? false);
        expect(engine.waitingForOrders).not.toBeNull();

        // Headless load builds no manager (no camera/renderer yet); the first restore does. Start with one by hand.
        const mgr = session.getInteractionManager() ?? new PlayerInteractionManager();
        if (!session.getInteractionManager()) {
            mgr.setContext({
                engine,
                camera: session.camera!,
                renderer: { setDebugUnitOutline: () => {} } as unknown as GameRenderer,
                session,
                playerId: TINY_BATTLE_PLAYER_ID,
            });
        }
        mgr.setCanUseOrderUi(true);
        mgr.setWaitingForOrders(engine.waitingForOrders);
        mgr.setMyAbilityIds([...abilityIds]);
        return { session, unitId, mgr };
    }

    /** Start the Swing Sword preview: it pauses for its deferred first select before any tick. */
    async function beginSwingSwordPreview(s: BattleSession, mgr: PlayerInteractionManager) {
        mgr.activateAbilityTargeting(0, getAbility(SwingSwordAbility.id)!);
        await flush();
        const its = s.interactiveTargeting;
        expect(its.isActive).toBe(true);
        expect(its.abilityId).toBe(SwingSwordAbility.id);
        const engine = s.getEngine()!;
        expect(its.previewOrderQueued).toBe(false);
        expect(engine.waitingForTargetInput).not.toBeNull();
        expect(engine.gameTick).toBe(its.savedLocalTick);
        return { its, engine, label: its.currentLabel! };
    }

    it('a deferred Swing Sword pause is frame-0', async () => {
        const { session: s, mgr } = await mountFixture([SwingSwordAbility.id]);
        const { its, engine } = await beginSwingSwordPreview(s, mgr);
        expect(frameZeroNow(its, engine)).toBe(true);
    });

    it('Swing Sword: a frame-0 right-click lands on the turn order and the mark, and is still collected per label', async () => {
        const { session: s, unitId, mgr } = await mountFixture([SwingSwordAbility.id]);
        const { its, engine, label } = await beginSwingSwordPreview(s, mgr);
        const caster = engine.getUnit(unitId)!;
        const path = walkPathFrom(caster);
        const pixel = walkPixelAt(path[path.length - 1]!);

        const withPixel: MovementReInput = { movePath: path, moveTargetPixel: pixel };
        its.resolveMovement(label, withPixel, s);
        expect(its.originalOrder!.movePath).toEqual(path);
        expect(its.originalOrder!.moveTargetPixel).toEqual(pixel);

        const plain: MovementReInput = { movePath: path };
        its.resolveMovement(label, plain, s);
        expect(its.originalOrder!.movePath).toEqual(path);
        expect(its.originalOrder!.moveTargetPixel).toBeUndefined();

        const entry = markUnit(its, unitId);
        const markMovement = entry.movement as { path: { col: number; row: number }[] };
        const markIntent = entry.walkIntent as { issuedTick?: number };
        expect(markMovement.path).toEqual(path);
        expect(caster.walkIntent).not.toBeNull();
        expect(markIntent.issuedTick).toBe(caster.walkIntent!.issuedTick);
        expect(markIntent.issuedTick).toBe(engine.state.orderMgr.getOrderEffectTick());
        expect(its.collectedMovementByLabel[label]).toEqual(plain);
    });

    it('a swap to Throw Torch after a frame-0 right-click keeps the walk on the unit and the new turn order', async () => {
        const { session: s, unitId, mgr } = await mountFixture([SwingSwordAbility.id, ThrowTorchAbility.id]);
        const { its, engine, label } = await beginSwingSwordPreview(s, mgr);
        const path = walkPathFrom(engine.getUnit(unitId)!);
        its.resolveMovement(label, { movePath: path }, s);

        (s.getInteractionManager() ?? mgr).activateAbilityTargeting(1, getAbility(ThrowTorchAbility.id)!);
        await flush();

        expect(its.isActive).toBe(true);
        expect(its.abilityId).toBe(ThrowTorchAbility.id);
        const after = s.getEngine()!;
        expect(after.gameTick).toBe(its.savedLocalTick);
        expect(after.getUnit(unitId)!.movement?.path).toEqual(path);
        expect(its.originalOrder!.movePath).toEqual(path);
    });

    it('a right-click on a later pause (Throw Rock aim, after ticks) stays a per-label re-input only', async () => {
        const { session: s, unitId, mgr } = await mountFixture([THROW_ROCK_ID]);
        mgr.activateAbilityTargeting(0, getAbility(THROW_ROCK_ID)!);
        await flush();
        const its = s.interactiveTargeting;
        expect(its.isActive).toBe(true);
        const markMovementAtBegin = structuredClone(markUnit(its, unitId).movement);

        const engine = s.getEngine()!;
        expect(stepUntil(engine, () => engine.waitingForTargetInput != null, 60)).toBe(true);
        expect(engine.gameTick).toBeGreaterThan(its.savedLocalTick!);
        expect(frameZeroNow(its, engine)).toBe(false);

        const label = its.currentLabel ?? engine.waitingForTargetInput!.label;
        const path = walkPathFrom(engine.getUnit(unitId)!);
        its.resolveMovement(label, { movePath: path }, s);

        expect(its.originalOrder!.movePath).toBeUndefined();
        expect(markUnit(its, unitId).movement).toEqual(markMovementAtBegin);
        expect(its.collectedMovementByLabel[label]).toEqual({ movePath: path });
    });
});
