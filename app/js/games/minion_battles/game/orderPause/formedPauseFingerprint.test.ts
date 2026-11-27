import '../../abilities/AbilityRegistry';
import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest';
import { AbilityPhase } from '../../abilities/abilityTimings';
import { defineAbility } from '../../abilities/defineAbility';
import { registerAbilityForTest } from '../../abilities/AbilityRegistry';
import { resetGameObjectIdCounter } from '../GameObject';
import { CELL_SIZE } from '../../terrain/TerrainGrid';
import { GameEngine } from '../GameEngine';
import { fingerprintToHex } from '../Fingerprint';
import type { BattleOrder } from '../types';
import type { Unit } from '../units/Unit';
import type { ItsCommitPlane } from '../interaction/itsCommitPlane';
import {
    buildTinyBattleEngine,
    spawnTinyPlayerUnit,
    TINY_BATTLE_PLAYER_ID,
} from '../../testing/harness/buildTinyBattleEngine';

/**
 * A pause formed after its tick was already fingerprinted (ITS plane commit, in-place commit) amends that tick's
 * ring row to `paused: true` and re-emits the stored hash through `onTickComplete`; it never writes a second row
 * and never changes the hash. A pause that forms in `tickFinish` is recorded once.
 */

const SHORT_ID = 'test_formed_pause_short';
const LONG_ID = 'test_formed_pause_long';
const COOP_ID = 'test_formed_pause_coop';
const OTHER_PLAYER_ID = 'tiny_p2';
const SHORT_END = 0.3;

function registerTestAbilities(): void {
    const base = {
        image: '',
        resourceCost: null,
        rechargeTurns: 0,
        targets: [],
        getRange: () => ({ minRange: 0, maxRange: 200 }),
        getTooltipText: () => [],
    };
    registerAbilityForTest(defineAbility({
        ...base,
        id: SHORT_ID,
        name: 'Formed Short',
        prefireTime: SHORT_END,
        abilityTimings: [{ id: 'windup', start: 0, end: SHORT_END, abilityPhase: AbilityPhase.Windup }],
    }));
    registerAbilityForTest(defineAbility({
        ...base,
        id: LONG_ID,
        name: 'Formed Long',
        prefireTime: 0.6,
        abilityTimings: [{ id: 'windup', start: 0, end: 0.6, abilityPhase: AbilityPhase.Windup }],
    }));
    registerAbilityForTest(defineAbility({
        ...base,
        id: COOP_ID,
        name: 'Formed Coop',
        prefireTime: 0.1,
        abilityTimings: [
            { id: 'windup', start: 0, end: 0.1, abilityPhase: AbilityPhase.Windup },
            { id: 'active', start: 0.1, end: 0.15, abilityPhase: AbilityPhase.Active },
            { id: 'coop', start: 0.15, end: 1.0, abilityPhase: AbilityPhase.CoopCooldown },
        ],
    }));
}

interface Fixture {
    engine: GameEngine;
    local: Unit;
    other: Unit;
}

function buildEngine(): Fixture {
    resetGameObjectIdCounter(1);
    const engine = buildTinyBattleEngine({ gridW: 12, gridH: 10, localPlayerId: TINY_BATTLE_PLAYER_ID, grass: true });
    const local = spawnTinyPlayerUnit(engine, {
        playerId: TINY_BATTLE_PLAYER_ID,
        x: 4 * CELL_SIZE + CELL_SIZE / 2,
        y: 5 * CELL_SIZE + CELL_SIZE / 2,
        abilities: [SHORT_ID, LONG_ID, COOP_ID],
    });
    const other = spawnTinyPlayerUnit(engine, {
        playerId: OTHER_PLAYER_ID,
        x: 8 * CELL_SIZE + CELL_SIZE / 2,
        y: 5 * CELL_SIZE + CELL_SIZE / 2,
        abilities: [SHORT_ID, LONG_ID, COOP_ID],
    });
    for (let i = 0; i < 300 && engine.waitingForOrders == null; i++) engine.stepSimulationFixedTicks(1);
    expect(engine.waitingForOrders).not.toBeNull();
    return { engine, local, other };
}

function castOrder(unit: Unit, abilityId: string): BattleOrder {
    return { unitId: unit.id, abilityId, targets: [], endTurn: true };
}

/** Answer the opening pause: local casts `localAbility`, the other player casts SHORT (ends first). */
function applyOpeningOrders({ engine, local, other }: Fixture, localAbility: string): void {
    engine.state.orderMgr.applyOrder(castOrder(local, localAbility));
    engine.state.orderMgr.applyOrder(castOrder(other, SHORT_ID));
    expect(engine.waitingForOrders).toBeNull();
}

interface TickCall {
    tick: number;
    hex: string;
    paused: boolean;
}

function recordTicks(engine: GameEngine): TickCall[] {
    const calls: TickCall[] = [];
    engine.setOnTickComplete((tick, hex, paused) => {
        calls.push({ tick, hex, paused });
    });
    return calls;
}

/** Run a canonical (no preview) engine to the pause and return its pause tick and hash. */
function canonicalPause(localAbility: string): { tick: number; hex: string } {
    const fixture = buildEngine();
    applyOpeningOrders(fixture, localAbility);
    const { engine } = fixture;
    for (let i = 0; i < 120 && engine.waitingForOrders == null; i++) engine.stepSimulationFixedTicks(1);
    expect(engine.waitingForOrders).not.toBeNull();
    const result = { tick: engine.gameTick, hex: engine.getRuntimeFingerprintHex() };
    engine.destroy();
    return result;
}

/** Preview engine that captures the first plane candidate and keeps playing past it. */
function previewToPlane(localAbility: string): { preview: GameEngine; plane: ItsCommitPlane } {
    const fixture = buildEngine();
    const { engine } = fixture;
    engine.isSequentialTargetingPreview = true;
    let plane: ItsCommitPlane | null = null;
    engine.setOnItsCommitPlaneCandidate((c) => {
        if (plane != null) return;
        plane = {
            gameTick: c.gameTick,
            snapshot: c.takeSnapshot(),
            waiters: c.waiters,
            naturalCompletionUnitIds: c.naturalCompletionUnitIds,
        };
    });
    applyOpeningOrders(fixture, localAbility);
    for (let i = 0; i < 120 && plane == null; i++) engine.stepSimulationFixedTicks(1);
    expect(plane).not.toBeNull();
    engine.stepSimulationFixedTicks(10);
    expect(engine.waitingForOrders).toBeNull();
    return { preview: engine, plane: plane! as ItsCommitPlane };
}

function restore(preview: GameEngine, plane: ItsCommitPlane): GameEngine {
    return GameEngine.fromJSON(
        JSON.parse(JSON.stringify(plane.snapshot)),
        TINY_BATTLE_PLAYER_ID,
        preview.terrainManager,
    );
}

function expectSingleRow(engine: GameEngine, tick: number, paused: boolean): void {
    const ring = engine.state.runtimeFingerprintRing;
    expect(ring.range(tick, tick)).toHaveLength(1);
    expect(ring.range(tick, tick)[0]!.paused).toBe(paused);
    expect(ring.getEntryAt(tick)!.paused).toBe(paused);
    expect(ring.latest()!.tick).toBe(tick);
    expect(ring.latest()!.paused).toBe(paused);
}

describe('formed pause fingerprint row', () => {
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
        registerTestAbilities();
    });

    afterAll(() => {
        vi.unstubAllGlobals();
    });

    it('host plane commit: amends the one ring row to paused and re-emits the canonical hash', () => {
        const canon = canonicalPause(COOP_ID);
        const { preview, plane } = previewToPlane(COOP_ID);
        expect(plane.gameTick).toBe(canon.tick);

        const restored = restore(preview, plane);
        const calls = recordTicks(restored);
        // The restore pushed exactly one row for the plane tick. Its flag follows the restored engine's transient
        // waitingForOrders (set in this fixture), so only the row count is asserted before the pause forms.
        expect(restored.state.runtimeFingerprintRing.range(canon.tick, canon.tick)).toHaveLength(1);
        const storedHex = fingerprintToHex(restored.state.runtimeFingerprintRing.latest()!.fp);

        expect(restored.formItsCommitPlanePause(plane)).toBe(true);

        expectSingleRow(restored, canon.tick, true);
        const emitted = calls.filter((c) => c.tick === canon.tick);
        expect(emitted).toEqual([{ tick: canon.tick, hex: canon.hex, paused: true }]);
        // Stored hash: the re-emit carries the hex the ring already held.
        expect(emitted[0]!.hex).toBe(storedHex);
        expect(fingerprintToHex(restored.state.runtimeFingerprintRing.latest()!.fp)).toBe(storedHex);
        preview.destroy();
        restored.destroy();
    });

    it('host in-place commit: the drop tick row is amended to paused and re-emitted once', () => {
        const fixture = buildEngine();
        const { engine } = fixture;
        engine.isSequentialTargetingPreview = true;
        let dropped = false;
        engine.setOnItsParallelPauseDecision((decision) => {
            if (decision === 'drop') dropped = true;
        });
        applyOpeningOrders(fixture, COOP_ID);
        for (let i = 0; i < 120 && !dropped; i++) engine.stepSimulationFixedTicks(1);
        expect(dropped).toBe(true);
        const dropTick = engine.gameTick;
        const calls = recordTicks(engine);
        // tickFinish pushed the drop tick as running (the preview dropped the pause).
        expectSingleRow(engine, dropTick, false);
        const storedHex = fingerprintToHex(engine.state.runtimeFingerprintRing.latest()!.fp);

        engine.isSequentialTargetingPreview = false;
        expect(engine.commitDroppedItsPreviewPauseForStopTick()).toBe(true);

        expect(engine.waitingForOrders).not.toBeNull();
        expectSingleRow(engine, dropTick, true);
        expect(calls).toEqual([{ tick: dropTick, hex: storedHex, paused: true }]);
        engine.destroy();
    });

    it('non-host plane commit (ally-only pause dropped): ring row for the tick is paused with the canonical hash', () => {
        const canon = canonicalPause(LONG_ID);

        // Non-host preview: the pause is ally-only (the other player's unit), so it is dropped.
        const fixture = buildEngine();
        const preview = fixture.engine;
        preview.freezeItsOnLocalPlayerParallelPause = true;
        preview.isSequentialTargetingPreview = true;
        const decisions: string[] = [];
        preview.setOnItsParallelPauseDecision((decision) => {
            decisions.push(decision);
        });
        let plane: ItsCommitPlane | null = null;
        preview.setOnItsCommitPlaneCandidate((c) => {
            if (plane != null) return;
            plane = {
                gameTick: c.gameTick,
                snapshot: c.takeSnapshot(),
                waiters: c.waiters,
                naturalCompletionUnitIds: c.naturalCompletionUnitIds,
            };
        });
        applyOpeningOrders(fixture, LONG_ID);
        for (let i = 0; i < 120 && plane == null; i++) preview.stepSimulationFixedTicks(1);
        expect(plane).not.toBeNull();
        expect(decisions).toContain('drop');
        preview.stepSimulationFixedTicks(5);
        expect(preview.waitingForOrders).toBeNull();
        const saved = plane! as ItsCommitPlane;
        expect(saved.waiters.every((w) => w.ownerId === OTHER_PLAYER_ID)).toBe(true);

        const restored = restore(preview, saved);
        restored.freezeItsOnLocalPlayerParallelPause = true;
        const calls = recordTicks(restored);
        expect(restored.formItsCommitPlanePause(saved)).toBe(true);

        expect(saved.gameTick).toBe(canon.tick);
        expectSingleRow(restored, canon.tick, true);
        expect(fingerprintToHex(restored.state.runtimeFingerprintRing.latest()!.fp)).toBe(canon.hex);
        expect(calls).toEqual([{ tick: canon.tick, hex: canon.hex, paused: true }]);
        preview.destroy();
        restored.destroy();
    });

    it('normal pause in tickFinish: onTickComplete fires once for the pause tick, with one paused row', () => {
        const fixture = buildEngine();
        const { engine } = fixture;
        const calls = recordTicks(engine);
        applyOpeningOrders(fixture, COOP_ID);
        for (let i = 0; i < 120 && engine.waitingForOrders == null; i++) engine.stepSimulationFixedTicks(1);
        expect(engine.waitingForOrders).not.toBeNull();

        const pauseTick = engine.gameTick;
        const atPauseTick = calls.filter((c) => c.tick === pauseTick);
        expect(atPauseTick).toEqual([{ tick: pauseTick, hex: engine.getRuntimeFingerprintHex(), paused: true }]);
        expectSingleRow(engine, pauseTick, true);
        engine.destroy();
    });

    it('markCompletedTickPaused warns and emits nothing when the newest row is another tick', () => {
        const { engine } = buildEngine();
        const calls = recordTicks(engine);
        const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
        const before = engine.state.runtimeFingerprintRing.size();
        engine.gameTick += 1;
        expect(engine.markCompletedTickPaused()).toBe(false);
        engine.gameTick -= 1;
        expect(warn).toHaveBeenCalled();
        expect(calls).toEqual([]);
        expect(engine.state.runtimeFingerprintRing.size()).toBe(before);
        warn.mockRestore();
        engine.destroy();
    });
});
