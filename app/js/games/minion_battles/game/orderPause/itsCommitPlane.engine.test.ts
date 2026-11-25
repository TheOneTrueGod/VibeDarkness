import '../../abilities/AbilityRegistry';
import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest';
import { AbilityPhase } from '../../abilities/abilityTimings';
import { defineAbility } from '../../abilities/defineAbility';
import { registerAbilityForTest } from '../../abilities/AbilityRegistry';
import { resetGameObjectIdCounter } from '../GameObject';
import { CELL_SIZE } from '../../terrain/TerrainGrid';
import { GameEngine } from '../GameEngine';
import type { BattleOrder, OrderWaiter } from '../types';
import type { Unit } from '../units/Unit';
import type { ItsCommitPlane, ItsCommitPlaneCandidate } from '../interaction/itsCommitPlane';
import type { ItsParallelPauseDecisionInfo } from './OrderPauseController';
import {
    buildTinyBattleEngine,
    spawnTinyPlayerUnit,
    TINY_BATTLE_PLAYER_ID,
} from '../../testing/harness/buildTinyBattleEngine';

/**
 * Engine side of the ITS commit plane (docs/plans/its-partial-rewind-to-pause-plane.md, Step 2):
 * merged-waiter freeze decision, plane candidates at the tick tail, and forming a saved pause on a
 * restored engine exactly as a canonical run would.
 *
 * Shape used throughout: the local player (p1) casts, the other player (p2) casts something shorter.
 * When p2's cast ends by duration, a parallel pause forms for p2's unit.
 */

const SHORT_ID = 'test_its_plane_short';
const COOP_ID = 'test_its_plane_coop';
const LONG_ID = 'test_its_plane_long';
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
    // Ends by duration at SHORT_END (a natural completion).
    registerAbilityForTest(defineAbility({
        ...base,
        id: SHORT_ID,
        name: 'Plane Short',
        prefireTime: SHORT_END,
        abilityTimings: [{ id: 'windup', start: 0, end: SHORT_END, abilityPhase: AbilityPhase.Windup }],
    }));
    // Sits in its co-op cooldown window when SHORT ends: a natural completion co-op cancels it.
    registerAbilityForTest(defineAbility({
        ...base,
        id: COOP_ID,
        name: 'Plane Coop',
        prefireTime: 0.1,
        abilityTimings: [
            { id: 'windup', start: 0, end: 0.1, abilityPhase: AbilityPhase.Windup },
            { id: 'active', start: 0.1, end: 0.15, abilityPhase: AbilityPhase.Active },
            { id: 'coop', start: 0.15, end: 1.0, abilityPhase: AbilityPhase.CoopCooldown },
        ],
    }));
    // Still running (no co-op window) when SHORT ends.
    registerAbilityForTest(defineAbility({
        ...base,
        id: LONG_ID,
        name: 'Plane Long',
        prefireTime: 0.6,
        abilityTimings: [{ id: 'windup', start: 0, end: 0.6, abilityPhase: AbilityPhase.Windup }],
    }));
}

interface Fixture {
    engine: GameEngine;
    local: Unit;
    other: Unit;
}

/** Two player units (local p1, other p2) idle at the opening pause. */
function buildEngine(): Fixture {
    resetGameObjectIdCounter(1);
    const engine = buildTinyBattleEngine({ gridW: 12, gridH: 10, localPlayerId: TINY_BATTLE_PLAYER_ID, grass: true });
    const local = spawnTinyPlayerUnit(engine, {
        playerId: TINY_BATTLE_PLAYER_ID,
        x: 4 * CELL_SIZE + CELL_SIZE / 2,
        y: 5 * CELL_SIZE + CELL_SIZE / 2,
        abilities: [SHORT_ID, COOP_ID, LONG_ID],
    });
    const other = spawnTinyPlayerUnit(engine, {
        playerId: OTHER_PLAYER_ID,
        x: 8 * CELL_SIZE + CELL_SIZE / 2,
        y: 5 * CELL_SIZE + CELL_SIZE / 2,
        abilities: [SHORT_ID, COOP_ID, LONG_ID],
    });
    for (let i = 0; i < 300 && engine.waitingForOrders == null; i++) engine.stepSimulationFixedTicks(1);
    expect(engine.waitingForOrders).not.toBeNull();
    return { engine, local, other };
}

function castOrder(unit: Unit, abilityId: string): BattleOrder {
    return { unitId: unit.id, abilityId, targets: [], endTurn: true };
}

/** Answer the opening pause: local casts `localAbility`, the other player casts SHORT. */
function applyOpeningOrders({ engine, local, other }: Fixture, localAbility: string): void {
    engine.state.orderMgr.applyOrder(castOrder(local, localAbility));
    engine.state.orderMgr.applyOrder(castOrder(other, SHORT_ID));
    expect(engine.waitingForOrders).toBeNull();
}

function unitIds(waiters: readonly OrderWaiter[]): string[] {
    return waiters.map((w) => w.unitId);
}

interface DecisionCall {
    decision: 'drop' | 'freeze';
    waiters: string[];
    gameTick: number;
    info: ItsParallelPauseDecisionInfo;
}

function recordDecisions(engine: GameEngine): DecisionCall[] {
    const calls: DecisionCall[] = [];
    engine.setOnItsParallelPauseDecision((decision, waiters, gameTick, info) => {
        calls.push({ decision, waiters: unitIds(waiters), gameTick, info });
    });
    return calls;
}

describe('ITS commit plane (engine)', () => {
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

    it('5E0F6B shape: non-host preview freezes when the merge adds a local unit to the other player\'s pause', () => {
        const fixture = buildEngine();
        const { engine, local, other } = fixture;
        engine.freezeItsOnLocalPlayerParallelPause = true;
        engine.isSequentialTargetingPreview = true;
        const calls = recordDecisions(engine);
        applyOpeningOrders(fixture, COOP_ID);

        for (let i = 0; i < 120 && engine.waitingForOrders == null; i++) engine.stepSimulationFixedTicks(1);

        // The raw waiters were only the other player's unit; the merge co-op cancels the local cast and adds it.
        expect(engine.waitingForOrders).not.toBeNull();
        expect(unitIds(engine.waitingForOrders!.waiters).sort()).toEqual([local.id, other.id].sort());
        expect(engine.waitingForOrders!.teamworkCancelledOwnerIds).toEqual([TINY_BATTLE_PLAYER_ID]);
        expect(calls.some((c) => c.decision === 'drop')).toBe(false);
        const freeze = calls.find((c) => c.decision === 'freeze');
        expect(freeze).toBeDefined();
        expect(freeze!.waiters).toEqual([other.id]);
        expect(unitIds(freeze!.info.mergedWaiters).sort()).toEqual([local.id, other.id].sort());
        expect(freeze!.info.coopCancelOwnerIds).toEqual([TINY_BATTLE_PLAYER_ID]);
        engine.destroy();
    });

    it('host preview drops the pause without cancelling anything, and reports the merged waiters', () => {
        const fixture = buildEngine();
        const { engine, local, other } = fixture;
        engine.isSequentialTargetingPreview = true;
        const calls = recordDecisions(engine);
        applyOpeningOrders(fixture, COOP_ID);

        for (let i = 0; i < 120 && !calls.some((c) => c.decision === 'drop'); i++) {
            engine.stepSimulationFixedTicks(1);
            expect(engine.waitingForOrders).toBeNull();
        }
        const drop = calls.find((c) => c.decision === 'drop');
        expect(drop).toBeDefined();
        expect(drop!.waiters).toEqual([other.id]);
        expect(unitIds(drop!.info.mergedWaiters).sort()).toEqual([local.id, other.id].sort());
        expect(drop!.info.coopCancelOwnerIds).toEqual([TINY_BATTLE_PLAYER_ID]);
        // Computing the merge did not cancel the local cast.
        expect(local.activeAbilities.some((a) => a.abilityId === COOP_ID)).toBe(true);
        engine.destroy();
    });

    it('offers a plane candidate at the end of the first drop tick, with the pre-merge waiters, lazily', () => {
        const fixture = buildEngine();
        const { engine, other } = fixture;
        engine.isSequentialTargetingPreview = true;
        const calls = recordDecisions(engine);
        const snapshotSpy = vi.spyOn(engine, 'takeItsCommitPlaneSnapshot');
        const candidates: Array<{ candidate: ItsCommitPlaneCandidate; engineTick: number }> = [];
        // Declines every candidate: never asks for the snapshot.
        engine.setOnItsCommitPlaneCandidate((candidate) => {
            candidates.push({ candidate, engineTick: engine.gameTick });
        });
        applyOpeningOrders(fixture, COOP_ID);

        for (let i = 0; i < 120 && candidates.length < 3; i++) engine.stepSimulationFixedTicks(1);

        const firstDrop = calls.find((c) => c.decision === 'drop');
        expect(firstDrop).toBeDefined();
        expect(candidates.length).toBeGreaterThan(0);
        const first = candidates[0]!;
        expect(first.candidate.gameTick).toBe(firstDrop!.gameTick);
        expect(first.engineTick).toBe(firstDrop!.gameTick);
        // Pre-merge: only the other player's unit, although the merge would add the local unit.
        expect(unitIds(first.candidate.waiters)).toEqual([other.id]);
        expect(first.candidate.naturalCompletionUnitIds).toContain(other.id);
        expect(snapshotSpy).not.toHaveBeenCalled();
        engine.destroy();
    });

    it('formItsCommitPlanePause on an engine restored from the candidate snapshot matches a run that never previewed', () => {
        // Canonical: same orders, no preview.
        const canonFixture = buildEngine();
        const canon = canonFixture.engine;
        applyOpeningOrders(canonFixture, COOP_ID);
        for (let i = 0; i < 120 && canon.waitingForOrders == null; i++) canon.stepSimulationFixedTicks(1);
        expect(canon.waitingForOrders).not.toBeNull();
        const canonPause = canon.waitingForOrders!;
        const canonTick = canon.gameTick;

        // Preview (host): the pause is dropped; keep the first candidate as the plane and play on past it.
        const previewFixture = buildEngine();
        const preview = previewFixture.engine;
        preview.isSequentialTargetingPreview = true;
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
        applyOpeningOrders(previewFixture, COOP_ID);
        for (let i = 0; i < 120 && plane == null; i++) preview.stepSimulationFixedTicks(1);
        expect(plane).not.toBeNull();
        preview.stepSimulationFixedTicks(10);
        expect(preview.waitingForOrders).toBeNull();
        const saved = plane! as ItsCommitPlane;
        expect(saved.gameTick).toBe(canonTick);

        const restored = GameEngine.fromJSON(
            JSON.parse(JSON.stringify(saved.snapshot)),
            TINY_BATTLE_PLAYER_ID,
            preview.terrainManager,
        );
        expect(restored.gameTick).toBe(canonTick);
        expect(restored.formItsCommitPlanePause(saved)).toBe(true);

        const formed = restored.waitingForOrders!;
        expect(formed).not.toBeNull();
        expect(formed.atTick).toBe(canonPause.atTick);
        expect(formed.waiters).toEqual(canonPause.waiters);
        expect(formed.teamworkCancelledOwnerIds).toEqual(canonPause.teamworkCancelledOwnerIds);
        expect(formed.teamworkCancelledOwnerIds).toEqual([TINY_BATTLE_PLAYER_ID]);
        expect(formed.planeId).toBe(canonPause.planeId);
        expect(restored.getRuntimeFingerprintHex()).toBe(canon.getRuntimeFingerprintHex());

        // A second call declines: the pause is already open.
        expect(restored.formItsCommitPlanePause(saved)).toBe(false);
        canon.destroy();
        preview.destroy();
        restored.destroy();
    });

    it('formItsCommitPlanePause declines while previewing or off the plane tick', () => {
        const fixture = buildEngine();
        const { engine } = fixture;
        engine.isSequentialTargetingPreview = true;
        let plane: ItsCommitPlane | null = null;
        engine.setOnItsCommitPlaneCandidate((c) => {
            if (plane != null) return;
            plane = { gameTick: c.gameTick, snapshot: c.takeSnapshot(), waiters: c.waiters, naturalCompletionUnitIds: c.naturalCompletionUnitIds };
        });
        applyOpeningOrders(fixture, LONG_ID);
        for (let i = 0; i < 120 && plane == null; i++) engine.stepSimulationFixedTicks(1);
        expect(plane).not.toBeNull();
        const saved = plane! as ItsCommitPlane;
        expect(engine.formItsCommitPlanePause(saved)).toBe(false);
        engine.stepSimulationFixedTicks(1);
        engine.isSequentialTargetingPreview = false;
        expect(engine.formItsCommitPlanePause(saved)).toBe(false);
        expect(engine.waitingForOrders).toBeNull();
        engine.destroy();
    });
});
