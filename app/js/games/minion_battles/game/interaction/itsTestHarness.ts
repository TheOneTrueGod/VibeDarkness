/**
 * Shared harness for end-to-end ITS commit-mode tests (docs/plans/its-partial-rewind-to-pause-plane.md, Step 7).
 *
 * Builds a two-player `BattleSession` (host or non-host) paused at a parallel order batch, with a stub net
 * adapter that provides everything `BattleSession` calls on the order path (so tests do not inherit the
 * stubbed-adapter failures of older fixtures), and a `runCanonical` helper that replays a finalized order
 * from the mark the way a fresh client would (restore the mark, apply the order, run to the first pause).
 *
 * Setup patterns follow `game/interactiveTargeting.test.ts` (which this file never edits).
 */

import { vi } from 'vitest';
import { GameEngine } from '../GameEngine';
import { BattleSession } from '../BattleSession';
import type { BattleOrder, OrderWaiter, SerializedGameState } from '../types';
import type { Unit } from '../units/Unit';
import type { MinionBattlesApi } from '../../api/minionBattlesApi';
import type { PlayerState } from '../../../../types';
import { resetGameObjectIdCounter } from '../GameObject';
import { stubNetAdapter } from '../testNetAdapter';
import { hashOrderId } from '../battlenet/helpers/orderHashing';
import { initializeAbilityRuntimeForUnit } from '../../abilities/abilityUses';
import { defineAbility } from '../../abilities/defineAbility';
import { registerAbilityForTest } from '../../abilities/AbilityRegistry';
import { AbilityPhase } from '../../abilities/abilityTimings';
import { CastBehaviours } from '../../abilities/CastBehaviours';
import { meleeLineHitbox, nullHitbox } from '../../hitboxes';
import { createTargetDummyAtWorld } from '../../testing/fixtures/targetDummies';
import { spawnTinyPlayerUnit } from '../../testing/harness/buildTinyBattleEngine';
import type { InteractiveTargetingSession } from './InteractiveTargetingSession';

export const HARNESS_LOCAL_PLAYER_ID = 'p1';
export const HARNESS_OTHER_PLAYER_ID = 'p2';

/** Test abilities registered by {@link registerItsHarnessAbilities}. */
export const ITS_SHORT_ABILITY_ID = 'test_its_harness_short';
/** One melee select at 0.1 s, then a co-op cooldown window (a natural completion elsewhere co-op cancels it). */
export const ITS_COOP_SELECT_ABILITY_ID = 'test_its_harness_coop_select';
export const ITS_COOP_SELECT_LABEL = 'Target';
/** Reaches a gated pixel select at 0.3 s; with `missingSelectLabels` it is a missing-pick pause. */
export const ITS_GATED_PICK_ABILITY_ID = 'test_its_harness_gated_pick';
export const ITS_GATED_PICK_LABEL = 'Spot';

/** Double Punch (two melee selects at 0.2 s and 0.5 s). */
export const DOUBLE_PUNCH_ID = '0116';
export const DOUBLE_PUNCH_TARGET_1 = 'Target 1';
export const DOUBLE_PUNCH_TARGET_2 = 'Target 2';

/** Seconds a pure `wait` order in medium mode lasts (outlasts every preview used by these tests). */
export const LONG_WAIT_MODE = 'medium';

const FIXED_DT = 1 / 60;

export function installAnimationFrameStub(): void {
    if (globalThis.requestAnimationFrame === undefined) {
        vi.stubGlobal(
            'requestAnimationFrame',
            (cb: FrameRequestCallback) => setTimeout(() => cb(performance.now()), 0) as unknown as number,
        );
        vi.stubGlobal('cancelAnimationFrame', (id: number) =>
            clearTimeout(id as unknown as ReturnType<typeof setTimeout>),
        );
    }
}

export function registerItsHarnessAbilities(): void {
    const base = {
        image: '',
        resourceCost: null,
        rechargeTurns: 0,
        targets: [],
        getRange: () => ({ minRange: 0, maxRange: 200 }),
        getTooltipText: () => [],
    };
    // Ends by duration at 0.3 s (a natural completion).
    registerAbilityForTest(defineAbility({
        ...base,
        id: ITS_SHORT_ABILITY_ID,
        name: 'Harness Short',
        prefireTime: 0.3,
        abilityTimings: [{ id: 'windup', start: 0, end: 0.3, abilityPhase: AbilityPhase.Windup }],
    }));
    const hitbox = meleeLineHitbox(30, 20);
    registerAbilityForTest(defineAbility({
        ...base,
        id: ITS_COOP_SELECT_ABILITY_ID,
        name: 'Harness Coop Select',
        prefireTime: 0.1,
        abilityTimings: [
            { id: 'windup', start: 0, end: 0.1, abilityPhase: AbilityPhase.Windup },
            {
                id: 'strike',
                start: 0.1,
                end: 0.15,
                abilityPhase: AbilityPhase.Active,
                targetDef: { kind: 'select', label: ITS_COOP_SELECT_LABEL, hitbox, filter: 'enemy', allowMiss: true },
                behaviour: CastBehaviours.MeleeAttack().withHitbox(hitbox).withImpact('punch').withDamage(8),
            },
            { id: 'coop', start: 0.15, end: 1.0, abilityPhase: AbilityPhase.CoopCooldown },
        ],
    }));
    registerAbilityForTest(defineAbility({
        ...base,
        id: ITS_GATED_PICK_ABILITY_ID,
        name: 'Harness Gated Pick',
        prefireTime: 0.3,
        abilityTimings: [
            { id: 'windup', start: 0, end: 0.3, abilityPhase: AbilityPhase.Windup },
            {
                id: 'pick',
                start: 0.3,
                end: 0.3 + FIXED_DT,
                abilityPhase: AbilityPhase.Active,
                targetDef: { kind: 'select', label: ITS_GATED_PICK_LABEL, hitbox: nullHitbox, filter: 'any', allowMiss: true },
            },
            { id: 'cooldown', start: 0.3 + FIXED_DT, end: 0.8, abilityPhase: AbilityPhase.Cooldown },
        ],
    }));
}

function makeApiStub(): MinionBattlesApi {
    return {
        setCurrentPlayerId: vi.fn(),
        sendMessage: vi.fn().mockResolvedValue({ messageId: 1 }),
    } as unknown as MinionBattlesApi;
}

/** Step the engine one tick at a time until the predicate holds. Returns whether it held. */
export function stepUntil(engine: GameEngine, predicate: () => boolean, maxTicks = 300): boolean {
    for (let i = 0; i < maxTicks; i++) {
        if (predicate()) return true;
        engine.stepSimulationFixedTicks(1);
    }
    return predicate();
}

export interface PersistedOrder {
    order: BattleOrder;
    atTick: number;
    via: 'persist' | 'submit';
}

export interface ItsHarness {
    session: BattleSession;
    isHost: boolean;
    localPlayerId: string;
    otherPlayerId: string;
    localUnitId: string;
    otherUnitId: string;
    /** Second local-player unit (only when mounted with `extraLocalUnit`). */
    extraLocalUnitId: string | null;
    /** Mark batch tick (`waitingForOrders.atTick` when the harness was mounted). */
    batchAtTick: number;
    /** Every order the session persisted / submitted through the stub net adapter. */
    persisted: PersistedOrder[];
    /** When true, a (rollback) `submitOrder` applies the order locally like a live `BattleNet`. Default false. */
    applyOnSubmit: boolean;
    engine(): GameEngine;
    localUnit(): Unit;
    otherUnit(): Unit;
    destroy(): void;
}

export interface MountItsHarnessOpts {
    isHost: boolean;
    /** Add a second p1 unit before the opening batch forms (for local-only pause tests). */
    extraLocalUnit?: boolean;
    /** Session `onDefeat` (the defeat screen); bound to every engine the session builds. */
    onDefeat?: () => void;
}

export function setUnitAbilities(unit: Unit, abilityIds: string[]): void {
    unit.abilities = abilityIds;
    initializeAbilityRuntimeForUnit(unit);
}

/**
 * Two-player session (local p1, other p2) on the dark_awakening mission, paused at the first parallel batch
 * that has a waiter for both players. The stub net adapter records every persisted / submitted order.
 */
export async function mountItsHarness(opts: MountItsHarnessOpts): Promise<ItsHarness> {
    resetGameObjectIdCounter(1);
    const session = new BattleSession({
        api: makeApiStub(),
        missionId: 'dark_awakening',
        playerId: HARNESS_LOCAL_PLAYER_ID,
        isHost: opts.isHost,
        ...(opts.onDefeat != null ? { onDefeat: opts.onDefeat } : {}),
    });
    const players: Record<string, PlayerState> = {
        [HARNESS_LOCAL_PLAYER_ID]: { id: HARNESS_LOCAL_PLAYER_ID, name: 'P1', color: '#fff' },
        [HARNESS_OTHER_PLAYER_ID]: { id: HARNESS_OTHER_PLAYER_ID, name: 'P2', color: '#000' },
    };
    await session.load({
        players,
        characterSelections: { [HARNESS_LOCAL_PLAYER_ID]: 'warrior', [HARNESS_OTHER_PLAYER_ID]: 'ranger' },
        battleSeed: 1,
    });
    const engine = session.getEngine()!;
    engine.stop();

    let extraLocalUnitId: string | null = null;
    if (opts.extraLocalUnit) {
        const local = engine.getLocalPlayerUnit()!;
        const extra = spawnTinyPlayerUnit(engine, {
            playerId: HARNESS_LOCAL_PLAYER_ID,
            x: local.x - 40,
            y: local.y,
            abilities: [ITS_SHORT_ABILITY_ID],
        });
        extraLocalUnitId = extra.id;
    }

    const wanted = (): boolean => {
        const batch = engine.waitingForOrders;
        if (!batch) return false;
        const hasLocal = batch.waiters.some((w) => w.ownerId === HARNESS_LOCAL_PLAYER_ID);
        const hasOther = batch.waiters.some((w) => w.ownerId === HARNESS_OTHER_PLAYER_ID);
        const hasExtra = extraLocalUnitId == null || batch.waiters.some((w) => w.unitId === extraLocalUnitId);
        return hasLocal && hasOther && hasExtra;
    };
    if (!stepUntil(engine, wanted, 400)) {
        throw new Error('itsTestHarness: expected a parallel pause with a waiter for both players');
    }
    const batch = engine.waitingForOrders!;
    const otherUnitId = batch.waiters.find((w) => w.ownerId === HARNESS_OTHER_PLAYER_ID)!.unitId;
    const localUnitId = batch.waiters.find(
        (w) => w.ownerId === HARNESS_LOCAL_PLAYER_ID && w.unitId !== extraLocalUnitId,
    )!.unitId;

    const persisted: PersistedOrder[] = [];
    const h: ItsHarness = {
        session,
        isHost: opts.isHost,
        localPlayerId: HARNESS_LOCAL_PLAYER_ID,
        otherPlayerId: HARNESS_OTHER_PLAYER_ID,
        localUnitId,
        otherUnitId,
        extraLocalUnitId,
        batchAtTick: batch.atTick,
        persisted,
        applyOnSubmit: false,
        engine: () => session.getEngine()!,
        localUnit: () => session.getEngine()!.getUnit(localUnitId)!,
        otherUnit: () => session.getEngine()!.getUnit(otherUnitId)!,
        destroy: () => session.destroy(),
    };

    session.setNetAdapter(stubNetAdapter({
        isOrderSubmitPathAvailable: () => true,
        persistCommittedOrder: (order: BattleOrder, atTick: number) => {
            persisted.push({ order, atTick, via: 'persist' });
            return { queued: true, landed: Promise.resolve(true) };
        },
        submitOrder: vi.fn(async (order: BattleOrder, atTick: number, submitOpts?: { skipLocalApply?: boolean }) => {
            persisted.push({ order, atTick, via: 'submit' });
            if (submitOpts?.skipLocalApply !== true && h.applyOnSubmit) {
                const idHash = hashOrderId(session.getLocalPlayerId(), atTick, order);
                session.applyRemoteOrders([{ atTick, order, idHash, playerId: session.getLocalPlayerId() }]);
            }
            return true;
        }),
        hasDeferredOrderFor: () => false,
        refreshRemoteOrdersForTargetingPreview: async () => {},
        saveSnapshotOnPause: vi.fn().mockResolvedValue(undefined),
        queueFingerprint: vi.fn(),
        mergeAppliedOrdersForBatch: vi.fn().mockResolvedValue(undefined),
    }));

    return h;
}

/** Add a target dummy `dx, dy` from the local caster (the offsets Double Punch's lock-on tests use). */
export function addEnemyNear(h: ItsHarness, id: string, dx: number, dy: number): Unit {
    const engine = h.engine();
    const caster = h.localUnit();
    const enemy = createTargetDummyAtWorld(engine, caster.x + dx, caster.y + dy, { id, hp: 100 });
    initializeAbilityRuntimeForUnit(enemy);
    engine.addUnit(enemy, 'initialGameSpawn');
    return enemy;
}

/** Confirm an order for a unit at the opening batch (so ITS `begin` queues no assumed wait for it). */
export function confirmOrder(h: ItsHarness, order: BattleOrder): void {
    h.engine().state.orderMgr.applyOrder(order);
}

export function castOrder(unitId: string, abilityId: string, extra?: Partial<BattleOrder>): BattleOrder {
    return { unitId, abilityId, targets: [], endTurn: true, ...extra };
}

export function longWaitOrder(unitId: string): BattleOrder {
    return { unitId, abilityId: 'wait', targets: [], endTurn: true, abilityMode: LONG_WAIT_MODE };
}

/** The mark an active ITS run restores to (a deep copy, with the fingerprint, as `begin` captured it). */
export function getItsMark(its: InteractiveTargetingSession): SerializedGameState {
    const mark = (its as unknown as { mark: SerializedGameState | null }).mark;
    if (!mark) throw new Error('itsTestHarness: ITS has no mark (is a preview active?)');
    return structuredClone(mark);
}

export interface CanonicalRun {
    session: BattleSession;
    engine: GameEngine;
    /** Whether the run reached a parallel pause. */
    settled: boolean;
}

/**
 * The canonical run: a fresh client restores `mark`, applies each order directly (the wire path), and runs to
 * its first parallel pause. Restored through `BattleSession` so world modifiers / level events match the
 * session under test.
 */
export function runCanonical(h: ItsHarness, mark: SerializedGameState, orders: BattleOrder[]): CanonicalRun {
    const session = new BattleSession({
        api: makeApiStub(),
        missionId: 'dark_awakening',
        playerId: h.localPlayerId,
        isHost: false,
    });
    session.restoreFromInMemorySnapshot(structuredClone(mark));
    const engine = session.getEngine()!;
    engine.stop();
    for (const order of orders) engine.state.orderMgr.applyOrder(order);
    const settled = stepUntil(engine, () => engine.waitingForOrders != null, 600);
    return { session, engine, settled };
}

/** What "matches canon" compares: tick, pause (`atTick`, waiters, co-op cancels) and runtime fingerprint. */
export interface EngineSummary {
    gameTick: number;
    pauseAtTick: number | null;
    waiters: string[];
    teamworkCancelledOwnerIds: string[];
    fingerprint: string;
}

export function summarizeEngine(engine: GameEngine): EngineSummary {
    const batch = engine.waitingForOrders;
    const ids = (waiters: readonly OrderWaiter[]): string[] => waiters.map((w) => w.unitId).sort();
    return {
        gameTick: engine.gameTick,
        pauseAtTick: batch?.atTick ?? null,
        waiters: batch ? ids(batch.waiters) : [],
        teamworkCancelledOwnerIds: [...(batch?.teamworkCancelledOwnerIds ?? [])].sort(),
        fingerprint: engine.getRuntimeFingerprintHex(),
    };
}

/** A restored session may have started its loop again; stop it so tests step the engine by hand. */
export function stopEngine(session: BattleSession): GameEngine {
    const engine = session.getEngine()!;
    engine.stop();
    return engine;
}
