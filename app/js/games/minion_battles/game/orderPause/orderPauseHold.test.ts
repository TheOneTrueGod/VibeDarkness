/**
 * Order-pause hold and consumed decision points (plan `docs/plans/active-frame-time-lock.md`, Step 5).
 *
 * Generic engine pieces, exercised with a stub `engine.activeFrameLockHooks` (the Active Frame Time Lock
 * installs the real one): a held unit owes no order and adds no mid-cast waiter, its conditional cancels are
 * not evaluated, and `ActiveAbility.decisionPointConsumed` skips a cast's decision and survives a checkpoint.
 */
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { AbilityPhase, type AbilityTimingInterval } from '../../abilities/abilityTimings';
import { defineAbility } from '../../abilities/defineAbility';
import { registerAbilityForTest } from '../../abilities/AbilityRegistry';
import type { ActiveFrameLockHooks } from '../../abilities/activeFrameLockTypes';
import { CELL_SIZE } from '../../terrain/TerrainGrid';
import {
    buildTinyBattleEngine,
    spawnTinyPlayerUnit,
    TINY_BATTLE_PLAYER_ID,
} from '../../testing/harness/buildTinyBattleEngine';
import { fingerprintToHex } from '../Fingerprint';
import { GameEngine } from '../GameEngine';
import { resetGameObjectIdCounter } from '../GameObject';
import type { SerializedGameState } from '../types';
import type { Unit } from '../units/Unit';

const PLAIN_ID = 'test_order_pause_hold_plain';
const COMBO_ID = 'test_order_pause_hold_combo';

const TIMINGS: AbilityTimingInterval[] = [
    { id: 'windup', start: 0, end: 0.2, abilityPhase: AbilityPhase.Windup },
    { id: 'active', start: 0.2, end: 0.4, abilityPhase: AbilityPhase.Active },
    { id: 'cooldown', start: 0.4, end: 0.8, abilityPhase: AbilityPhase.Cooldown },
];

function register(id: string, extra: { innateCombo?: number } = {}): void {
    registerAbilityForTest(defineAbility({
        id,
        name: 'Order Pause Hold Test',
        image: '',
        resourceCost: null,
        rechargeTurns: 0,
        prefireTime: 0.2,
        targets: [],
        getRange: () => ({ minRange: 0, maxRange: 200 }),
        getTooltipText: () => [],
        abilityTimings: TIMINGS,
        ...extra,
    }));
}

/** Install a stub hold: the units in `held` have their order pauses held. Returns the live set. */
function installHold(engine: GameEngine, held: Set<string>): Set<string> {
    const hooks: ActiveFrameLockHooks = {
        isLockOpen: () => held.size > 0,
        isLockMember: (actorId) => held.has(actorId),
        isOrderPauseHeld: (unitId) => held.has(unitId),
    };
    engine.activeFrameLockHooks = hooks;
    return held;
}

/** Tiny battle with one player unit holding the Combo ability and a plain ability to follow it with. */
function buildEngine(): { engine: GameEngine; player: Unit } {
    resetGameObjectIdCounter(1);
    const engine = buildTinyBattleEngine({ gridW: 12, gridH: 10, localPlayerId: TINY_BATTLE_PLAYER_ID, grass: true });
    const player = spawnTinyPlayerUnit(engine, {
        playerId: TINY_BATTLE_PLAYER_ID,
        x: 4 * CELL_SIZE + CELL_SIZE / 2,
        y: 5 * CELL_SIZE + CELL_SIZE / 2,
        abilities: [COMBO_ID, PLAIN_ID],
    });
    return { engine, player };
}

/** Step until the idle player's first order pause forms, then order the Combo cast (which resumes the battle). */
function castCombo(engine: GameEngine, player: Unit): void {
    for (let i = 0; i < 300 && engine.waitingForOrders == null; i++) engine.stepSimulationFixedTicks(1);
    expect(engine.waitingForOrders).not.toBeNull();
    engine.state.orderMgr.applyOrder({ unitId: player.id, abilityId: COMBO_ID, targets: [], endTurn: true });
    expect(engine.waitingForOrders).toBeNull();
}

function comboCast(player: Unit): Unit['activeAbilities'][number] | undefined {
    return player.activeAbilities.find((a) => a.abilityId === COMBO_ID);
}

/** Steps until the Combo cast ends; returns how many ticks saw it paused at its conditional cancel. */
function runComboToEnd(engine: GameEngine, player: Unit, maxTicks = 200): { pausedTicks: number; pauseFormed: boolean } {
    let pausedTicks = 0;
    let pauseFormed = false;
    // The ordered cast joins `activeAbilities` on a later tick, not inside `applyOrder`.
    for (let i = 0; i < 10 && comboCast(player) === undefined; i++) engine.stepSimulationFixedTicks(1);
    expect(comboCast(player)).toBeDefined();
    for (let i = 0; i < maxTicks && comboCast(player) !== undefined; i++) {
        engine.stepSimulationFixedTicks(1);
        if (comboCast(player)?.conditionalCancelPaused) pausedTicks++;
        if (engine.waitingForOrders != null) {
            pauseFormed = true;
            break;
        }
    }
    return { pausedTicks, pauseFormed };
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
    register(PLAIN_ID);
    // Combo 1: any ability may follow its first cast, so its conditional cancel fires.
    register(COMBO_ID, { innateCombo: 1 });
});

afterAll(() => {
    vi.unstubAllGlobals();
});

describe('order-pause hold', () => {
    it('an idle held unit forms no pause, and pauses on the next tick once the hold is removed', () => {
        const { engine, player } = buildEngine();
        const held = installHold(engine, new Set([player.id]));
        expect(engine.state.orderMgr.shouldPauseForOrders(player)).toBe(false);

        const startTick = engine.gameTick;
        engine.stepSimulationFixedTicks(30);
        expect(engine.gameTick).toBe(startTick + 30);
        expect(engine.waitingForOrders).toBeNull();
        expect(engine.deferredOrderPause).toBeNull();

        held.clear();
        expect(engine.state.orderMgr.shouldPauseForOrders(player)).toBe(true);
        engine.stepSimulationFixedTicks(1);
        expect(engine.gameTick).toBe(startTick + 31);
        expect(engine.waitingForOrders?.waiters).toEqual([{ unitId: player.id, ownerId: player.ownerId }]);
        engine.destroy();
    });

    it('a mid-cast pause request for a held unit adds no waiter', () => {
        const { engine, player } = buildEngine();
        const held = installHold(engine, new Set([player.id]));
        engine.requestConditionalCancelPause(player);
        engine.requestMissingPickPause(player);
        engine.requestReactionPause(player);
        expect(engine.deferredOrderPause).toBeNull();

        held.clear();
        engine.requestConditionalCancelPause(player);
        expect(engine.deferredOrderPause?.waiters).toEqual([{ unitId: player.id, ownerId: player.ownerId }]);
        engine.destroy();
    });

    it('without a hold, the Combo cast pauses at its conditional cancel (baseline)', () => {
        const { engine, player } = buildEngine();
        castCombo(engine, player);
        const { pausedTicks, pauseFormed } = runComboToEnd(engine, player);
        expect(pauseFormed).toBe(true);
        expect(pausedTicks).toBeGreaterThan(0);
        expect(comboCast(player)?.conditionalCancelPaused).toBe(true);
        expect(engine.waitingForOrders?.waiters.map((w) => w.unitId)).toEqual([player.id]);
        engine.destroy();
    });

    it("a held unit's firing conditional cancel neither pauses nor sets conditionalCancelPaused; the cast plays out", () => {
        const { engine, player } = buildEngine();
        castCombo(engine, player);
        installHold(engine, new Set([player.id]));
        const { pausedTicks, pauseFormed } = runComboToEnd(engine, player);
        expect(pausedTicks).toBe(0);
        expect(pauseFormed).toBe(false);
        expect(comboCast(player)).toBeUndefined();
        // Still held after the cast: the idle unit owes no order either.
        engine.stepSimulationFixedTicks(10);
        expect(engine.waitingForOrders).toBeNull();
        engine.destroy();
    });
});

describe('decisionPointConsumed', () => {
    it('is omitted from JSON unless true', () => {
        const { engine, player } = buildEngine();
        castCombo(engine, player);
        engine.stepSimulationFixedTicks(1);
        const unitJson = engine.toJSON().units.find((u) => u.id === player.id)!;
        const castJson = (unitJson.activeAbilities as Record<string, unknown>[])[0]!;
        expect(castJson.abilityId).toBe(COMBO_ID);
        expect('decisionPointConsumed' in castJson).toBe(false);
        engine.destroy();
    });

    it('suppresses the conditional cancel and survives a checkpoint', () => {
        const { engine, player } = buildEngine();
        castCombo(engine, player);
        engine.stepSimulationFixedTicks(2);
        const active = comboCast(player)!;
        expect(active).toBeDefined();
        active.decisionPointConsumed = true;

        const json = JSON.parse(JSON.stringify(engine.toJSON())) as SerializedGameState;
        const unitJson = json.units.find((u) => u.id === player.id)!;
        expect((unitJson.activeAbilities as Record<string, unknown>[])[0]!.decisionPointConsumed).toBe(true);

        const restored = GameEngine.fromJSON(json, TINY_BATTLE_PLAYER_ID, engine.terrainManager, {
            checkpointRuntimeFingerprintHex: fingerprintToHex(engine.runtimeFingerprint),
        });
        restored.isPaused = false;
        const restoredPlayer = restored.getUnit(player.id)!;
        expect(comboCast(restoredPlayer)?.decisionPointConsumed).toBe(true);

        // Both runs skip the Combo decision: the cast plays out, then the idle unit's ordinary pause forms.
        for (const [eng, unit] of [[engine, player], [restored, restoredPlayer]] as const) {
            const { pausedTicks, pauseFormed } = runComboToEnd(eng, unit);
            expect(pausedTicks).toBe(0);
            expect(comboCast(unit)).toBeUndefined();
            for (let i = 0; i < 5 && !pauseFormed && eng.waitingForOrders == null; i++) eng.stepSimulationFixedTicks(1);
            expect(eng.waitingForOrders?.waiters.map((w) => w.unitId)).toEqual([unit.id]);
        }
        expect(restored.gameTick).toBe(engine.gameTick);
        engine.destroy();
        restored.destroy();
    });
});
