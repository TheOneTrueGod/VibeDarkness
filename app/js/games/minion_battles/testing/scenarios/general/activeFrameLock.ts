/**
 * AbilityTest: Active Frame Time Lock section. Plan: docs/plans/active-frame-time-lock.md (Step 12).
 * Guide: game/activeFrameLock/AGENTS.md.
 *
 * Same observer pattern as `timeDilation.ts`: the scenario contract has no per-tick hook, so each scenario keeps
 * an observer in a WeakMap keyed by its engine. `assertPass` runs once before every tick (before the runner
 * answers a pause), so it sees each release pause. Game time stops during a lock, so cast timing is read with
 * `getCastElapsed`, never from `engine.gameTime`.
 */

import type { ScenarioDefinition } from '../../types';
import type { GameEngine } from '../../../game/GameEngine';
import { Unit } from '../../../game/units/Unit';
import { initializeAbilityRuntimeForUnit } from '../../../abilities/abilityUses';
import { registerAbilityForTest } from '../../../abilities/AbilityRegistry';
import { defineAbility } from '../../../abilities/defineAbility';
import { AbilityPhase, type AbilityTimingInterval } from '../../../abilities/abilityTimings';
import { parseBattleRules } from '../../../game/battleRules';
import { getCastElapsed } from '../../../game/time/actorClock';
import { CELL_SIZE } from '../../../terrain/TerrainGrid';
import { createTargetDummyAtWorld } from '../../fixtures/targetDummies';
import {
    buildTinyBattleEngine,
    spawnTinyPlayerUnit,
    TINY_BATTLE_PLAYER_ID,
} from '../../harness/buildTinyBattleEngine';
import { earthCoreRockSpikeScenario } from '../abilities/earthCoreScenarios';

const P = TINY_BATTLE_PLAYER_ID;
const P2 = 'tiny_p2';
const SECTION = 'Active Frame Time Lock';
const ROCK_SLIDE_ID = '0537';

const cx = (col: number): number => col * CELL_SIZE + CELL_SIZE / 2;

// ---------------------------------------------------------------------------
// Rock Slide setup shared by (a) and (b)
// ---------------------------------------------------------------------------

/** A slow enemy walking east along row 1, far from the rock's lane (row 5). No AI. */
function addWalker(engine: GameEngine): Unit {
    const walker = new Unit({
        id: 'afl_walker',
        x: cx(1),
        y: cx(1),
        hp: 100,
        maxHp: 100,
        speed: 60,
        teamId: 'enemy',
        ownerId: 'ai',
        characterId: 'swarmling',
        name: 'walker',
        abilities: [],
        unitAITreeId: 'static_test_no_ai',
    });
    engine.state.unitManager.addUnit(walker);
    walker.setMovement([{ col: 11, row: 1 }], undefined, engine.gameTick);
    return walker;
}

/**
 * The Rock Slide scenario engine plus a walker off the lane and two enemies on it (one each side of the centre
 * line, so they are knocked apart): the same layout the controller tests use.
 */
function buildRockSlideEngine(rule: boolean): GameEngine {
    const engine = earthCoreRockSpikeScenario.buildEngine() as GameEngine;
    if (rule) engine.battleRules = parseBattleRules({ activeFrameLock: true });
    const rowY = cx(5);
    const near = createTargetDummyAtWorld(engine, 5 * CELL_SIZE + 20, rowY - 8, { id: 'afl_near' });
    initializeAbilityRuntimeForUnit(near);
    engine.addUnit(near, 'initialGameSpawn');
    const far = engine.getUnit('target_dummy')!;
    far.y = rowY + 8;
    addWalker(engine);
    return engine;
}

const STRUCK_IDS = ['afl_near', 'target_dummy'];

function playerCast(engine: GameEngine) {
    return engine.getLocalPlayerUnit()?.activeAbilities.find((a) => a.abilityId === ROCK_SLIDE_ID);
}

// ---------------------------------------------------------------------------
// (a) Rock Slide with the rule on
// ---------------------------------------------------------------------------

interface LockRunState {
    started: number;
    ended: number;
    endReason: string | null;
    walkerXAtStart: number;
    walkerXAtEnd: number;
    struckXAtStart: Record<string, number>;
    struckXAtEnd: Record<string, number>;
    /** The release pause was seen: the caster is a waiter and its cast sits at the move-only decision. */
    releasePauseSeen: boolean;
    /** The walker's x when the release pause was first seen. */
    walkerXAtRelease: number | null;
}
const lockRunState = new WeakMap<GameEngine, LockRunState>();

function observeLockRun(engine: GameEngine): LockRunState {
    const s = lockRunState.get(engine)!;
    const player = engine.getLocalPlayerUnit();
    const cast = playerCast(engine);
    const batch = engine.waitingForOrders;
    if (
        !s.releasePauseSeen
        && player
        && cast?.conditionalCancelPaused
        && cast.decisionPointConsumed
        && batch?.waiters.some((w) => w.unitId === player.id)
    ) {
        s.releasePauseSeen = true;
        s.walkerXAtRelease = engine.getUnit('afl_walker')!.x;
    }
    return s;
}

export const activeFrameLockRockSlideScenario: ScenarioDefinition = {
    id: 'active_frame_lock_rock_slide',
    title: 'Active Frame Time Lock on: Rock Slide freezes the walker, knocks enemies back, then releases the caster at one pause',
    category: 'general',
    generalSection: SECTION,
    maxDurationMs: 8000,
    buildEngine() {
        const engine = buildRockSlideEngine(true);
        const s: LockRunState = {
            started: 0,
            ended: 0,
            endReason: null,
            walkerXAtStart: NaN,
            walkerXAtEnd: NaN,
            struckXAtStart: {},
            struckXAtEnd: {},
            releasePauseSeen: false,
            walkerXAtRelease: null,
        };
        lockRunState.set(engine, s);
        engine.eventBus.on('active_frame_lock_started', () => {
            s.started++;
            s.walkerXAtStart = engine.getUnit('afl_walker')!.x;
            for (const id of STRUCK_IDS) s.struckXAtStart[id] = engine.getUnit(id)!.x;
        });
        engine.eventBus.on('active_frame_lock_ended', (e) => {
            s.ended++;
            s.endReason = e.reason;
            s.walkerXAtEnd = engine.getUnit('afl_walker')!.x;
            for (const id of STRUCK_IDS) s.struckXAtEnd[id] = engine.getUnit(id)!.x;
        });
        return engine;
    },
    getInitialOrders(engine) {
        return earthCoreRockSpikeScenario.getInitialOrders(engine);
    },
    assertPass(engine) {
        const s = observeLockRun(engine);
        if (s.started !== 1 || s.ended !== 1 || !s.releasePauseSeen) return false;
        const walker = engine.getUnit('afl_walker')!;
        const struckKnocked = STRUCK_IDS.every(
            (id) => Math.abs((s.struckXAtEnd[id] ?? 0) - (s.struckXAtStart[id] ?? 0)) > 5,
        );
        return (
            s.endReason === 'settled'
            // The walker stood still for the whole lock, and walks again once the release pause is answered.
            && Math.abs(s.walkerXAtEnd - s.walkerXAtStart) < 1e-6
            && struckKnocked
            && walker.x > (s.walkerXAtRelease ?? Infinity) + 5
            && engine.activeFrameLock?.isLockOpen() === false
        );
    },
    failureMessage(engine) {
        const s = observeLockRun(engine);
        const walker = engine.getUnit('afl_walker');
        return (
            `started=${s.started} ended=${s.ended} reason=${s.endReason} releasePauseSeen=${s.releasePauseSeen} ` +
            `walkerX start/end/release/now=${s.walkerXAtStart}/${s.walkerXAtEnd}/${s.walkerXAtRelease}/${walker?.x} ` +
            `struckX start=${JSON.stringify(s.struckXAtStart)} end=${JSON.stringify(s.struckXAtEnd)}`
        );
    },
};

// ---------------------------------------------------------------------------
// (b) The same Rock Slide with the rule off
// ---------------------------------------------------------------------------

interface OffRunState {
    walkerXAtPunchStart: number | null;
    walkerXAtPunchEnd: number | null;
    lockEvents: number;
}
const offRunState = new WeakMap<GameEngine, OffRunState>();

/** Cast seconds that bracket the punch the lock would have frozen the walker through. */
const OFF_PUNCH_FROM = 0.45;
const OFF_PUNCH_TO = 1.0;

function observeOffRun(engine: GameEngine): OffRunState {
    const s = offRunState.get(engine)!;
    const player = engine.getLocalPlayerUnit();
    const cast = playerCast(engine);
    if (player && cast) {
        const elapsed = getCastElapsed(player, cast, engine);
        const walker = engine.getUnit('afl_walker')!;
        if (s.walkerXAtPunchStart === null && elapsed >= OFF_PUNCH_FROM) s.walkerXAtPunchStart = walker.x;
        if (s.walkerXAtPunchEnd === null && elapsed >= OFF_PUNCH_TO) s.walkerXAtPunchEnd = walker.x;
    }
    return s;
}

export const activeFrameLockOffRockSlideScenario: ScenarioDefinition = {
    id: 'active_frame_lock_off_rock_slide',
    title: 'Active Frame Time Lock off: the walker keeps moving through the Rock Slide punch and nothing locks',
    category: 'general',
    generalSection: SECTION,
    maxDurationMs: 6000,
    buildEngine() {
        const engine = buildRockSlideEngine(false);
        const s: OffRunState = { walkerXAtPunchStart: null, walkerXAtPunchEnd: null, lockEvents: 0 };
        offRunState.set(engine, s);
        engine.eventBus.on('active_frame_lock_started', () => s.lockEvents++);
        engine.eventBus.on('active_frame_lock_ended', () => s.lockEvents++);
        return engine;
    },
    getInitialOrders(engine) {
        return earthCoreRockSpikeScenario.getInitialOrders(engine);
    },
    assertPass(engine) {
        const s = observeOffRun(engine);
        if (s.walkerXAtPunchStart === null || s.walkerXAtPunchEnd === null) return false;
        return (
            s.walkerXAtPunchEnd - s.walkerXAtPunchStart > 10
            && s.lockEvents === 0
            && engine.activeFrameLock === null
            && engine.state.timeManager.timeStops.length === 0
        );
    },
    failureMessage(engine) {
        const s = observeOffRun(engine);
        return (
            `walkerX punchStart=${s.walkerXAtPunchStart} punchEnd=${s.walkerXAtPunchEnd} lockEvents=${s.lockEvents} ` +
            `controller=${engine.activeFrameLock ? 'present' : 'null'} stops=${engine.state.timeManager.timeStops.length}`
        );
    },
};

// ---------------------------------------------------------------------------
// (c) Shared lock: two casters 0.05 s apart release at one pause
// ---------------------------------------------------------------------------

const SHARE_A = '__test_afl_scenario_share_a__'; // strike opens at 0.30
const SHARE_B = '__test_afl_scenario_share_b__'; // strike opens at 0.35

function phases(windupEnd: number, activeEnd: number, cooldownEnd: number): AbilityTimingInterval[] {
    return [
        { id: 'windup', start: 0, end: windupEnd, abilityPhase: AbilityPhase.Windup },
        { id: 'active', start: windupEnd, end: activeEnd, abilityPhase: AbilityPhase.Active },
        { id: 'cooldown', start: activeEnd, end: cooldownEnd, abilityPhase: AbilityPhase.Cooldown },
    ];
}

function registerShareProbe(id: string, timings: AbilityTimingInterval[]): void {
    registerAbilityForTest(defineAbility({
        id,
        name: id,
        image: '',
        resourceCost: null,
        rechargeTurns: 0,
        prefireTime: timings[0]!.end,
        targets: [],
        getRange: () => ({ minRange: 0, maxRange: 200 }),
        getTooltipText: () => ['Test-only cast used by the Active Frame Time Lock shared-lock scenario.'],
        abilityTimings: timings,
    }));
}
registerShareProbe(SHARE_A, phases(0.3, 0.5, 0.8));
registerShareProbe(SHARE_B, phases(0.35, 0.55, 0.8));

interface ShareState {
    /** Unit ids of the two casters (the harness generates them; `P` / `P2` are owner ids). */
    p1Id: string;
    p2Id: string;
    started: number;
    ended: number;
    startedCasterIds: string[];
    /** Waiter ids of the first pause in which both casts sat at the release decision. */
    releaseWaiterIds: string[] | null;
    pausesWithReleaseDecision: number;
    bothCastsDone: boolean;
}
const shareState = new WeakMap<GameEngine, ShareState>();

function observeShare(engine: GameEngine): ShareState {
    const s = shareState.get(engine)!;
    const p1 = engine.getUnit(s.p1Id)!;
    const p2 = engine.getUnit(s.p2Id)!;
    const c1 = p1.activeAbilities.find((a) => a.abilityId === SHARE_A);
    const c2 = p2.activeAbilities.find((a) => a.abilityId === SHARE_B);
    const batch = engine.waitingForOrders;
    if (batch && c1?.conditionalCancelPaused && c2?.conditionalCancelPaused) {
        if (s.releaseWaiterIds === null) s.releaseWaiterIds = batch.waiters.map((w) => w.unitId).sort();
        s.pausesWithReleaseDecision++;
    }
    if (s.releaseWaiterIds !== null && !c1 && !c2) s.bothCastsDone = true;
    return s;
}

export const activeFrameLockSharedScenario: ScenarioDefinition = {
    id: 'active_frame_lock_shared',
    title: 'Active Frame Time Lock: two casters 0.05 s apart share one lock and are released at one pause',
    category: 'general',
    generalSection: SECTION,
    maxDurationMs: 6000,
    buildEngine() {
        const engine = buildTinyBattleEngine({
            gridW: 20,
            gridH: 8,
            localPlayerId: P,
            grass: true,
            battleRules: { activeFrameLock: true },
        });
        const p1 = spawnTinyPlayerUnit(engine, { playerId: P, x: cx(3), y: cx(3), abilities: [SHARE_A, SHARE_B] });
        const p2 = spawnTinyPlayerUnit(engine, { playerId: P2, x: cx(8), y: cx(3), abilities: [SHARE_A, SHARE_B] });
        const s: ShareState = {
            p1Id: p1.id,
            p2Id: p2.id,
            started: 0,
            ended: 0,
            startedCasterIds: [],
            releaseWaiterIds: null,
            pausesWithReleaseDecision: 0,
            bothCastsDone: false,
        };
        shareState.set(engine, s);
        engine.eventBus.on('active_frame_lock_started', (e) => {
            s.started++;
            s.startedCasterIds = [...e.casterIds].sort();
        });
        engine.eventBus.on('active_frame_lock_ended', () => {
            s.ended++;
        });
        return engine;
    },
    getInitialOrders(engine) {
        const s = shareState.get(engine)!;
        return [
            { unitId: s.p1Id, abilityId: SHARE_A, targets: [] },
            { unitId: s.p2Id, abilityId: SHARE_B, targets: [] },
        ];
    },
    /** The runner's default answers only one waiter; answer every waiter of the release pause and resume. */
    onConditionalCancelPause(engine) {
        const batch = engine.waitingForOrders;
        if (!batch) return;
        for (const waiter of batch.waiters) {
            if (engine.state.orderMgr.hasAnyPendingOrderForUnit(waiter.unitId, batch.atTick)) continue;
            engine.state.orderMgr.applyOrder({ unitId: waiter.unitId, abilityId: 'wait', targets: [], endTurn: true });
        }
        engine.tryResumeParallel();
    },
    assertPass(engine) {
        const s = observeShare(engine);
        const ids = [s.p1Id, s.p2Id].sort();
        return (
            s.started === 1
            && s.ended === 1
            && s.startedCasterIds.length === 2
            && s.startedCasterIds.every((id, i) => id === ids[i])
            && s.releaseWaiterIds !== null
            && s.releaseWaiterIds.length === 2
            && s.releaseWaiterIds.every((id, i) => id === ids[i])
            && s.pausesWithReleaseDecision >= 1
            && s.bothCastsDone
        );
    },
    failureMessage(engine) {
        const s = observeShare(engine);
        return (
            `started=${s.started} ended=${s.ended} casters=${JSON.stringify(s.startedCasterIds)} ` +
            `releaseWaiters=${JSON.stringify(s.releaseWaiterIds)} bothCastsDone=${s.bothCastsDone}`
        );
    },
};

export const ACTIVE_FRAME_LOCK_SCENARIOS: ScenarioDefinition[] = [
    activeFrameLockRockSlideScenario,
    activeFrameLockOffRockSlideScenario,
    activeFrameLockSharedScenario,
];
