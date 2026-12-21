/**
 * Active Frame Time Lock controller (`./ActiveFrameLockController.ts`, plan `docs/plans/active-frame-time-lock.md`
 * Step 8): Rock Spike (0537) under the lock, the shared lock, the cap, caster death, and the rule off.
 */
import '../../abilities/AbilityRegistry';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { registerAbilityForTest } from '../../abilities/AbilityRegistry';
import { AbilityPhase, type AbilityTimingInterval } from '../../abilities/abilityTimings';
import { resolveActiveFrameLockWindow } from '../../abilities/activeFrameLock';
import { ACTIVE_FRAME_LOCK_MAX_TICK_SECONDS, ACTIVE_FRAME_LOCK_NO_FOLLOW_UP_TAG } from '../../abilities/activeFrameLockTypes';
import { defineAbility } from '../../abilities/defineAbility';
import { RockSpikeAbility_0537 } from '../../card_defs/05_earth_core/0537_RockSpike/0537Ability';
import { CELL_SIZE } from '../../terrain/TerrainGrid';
import {
    buildTinyBattleEngine,
    spawnTinyPlayerUnit,
    TINY_BATTLE_PLAYER_ID,
} from '../../testing/harness/buildTinyBattleEngine';
import { earthCoreRockSpikeScenario } from '../../testing/scenarios/abilities/earthCoreScenarios';
import { createTargetDummyAtWorld } from '../../testing/fixtures/targetDummies';
import { initializeAbilityRuntimeForUnit } from '../../abilities/abilityUses';
import { parseBattleRules } from '../battleRules';
import type { ActiveFrameLockEndedEvent, ActiveFrameLockStartedEvent } from '../EventBus';
import { FIXED_DT } from '../gameConstants';
import type { GameEngine } from '../GameEngine';
import { resetGameObjectIdCounter } from '../GameObject';
import { Projectile } from '../projectiles/Projectile';
import { getCastElapsed } from '../time/actorClock';
import type { ActiveAbility } from '../types';
import { Unit } from '../units/Unit';

const P2 = 'tiny_p2';
const P3 = 'tiny_p3';

const cx = (col: number): number => col * CELL_SIZE + CELL_SIZE / 2;

// ---------------------------------------------------------------------------
// Probe abilities: plain windup → active → cooldown casts with no projectiles.
// ---------------------------------------------------------------------------

const PROBE_A = 'test_afl_probe_a'; // opens at 0.30
const PROBE_B = 'test_afl_probe_b'; // opens 0.05 s after A: shares A's lock
const PROBE_C = 'test_afl_probe_c'; // opens 0.50 s after A: its own lock later
const PROBE_SHORT = 'test_afl_probe_short';
const PROBE_LONG = 'test_afl_probe_long';

function phases(windupEnd: number, activeEnd: number, cooldownEnd: number): AbilityTimingInterval[] {
    return [
        { id: 'windup', start: 0, end: windupEnd, abilityPhase: AbilityPhase.Windup },
        { id: 'active', start: windupEnd, end: activeEnd, abilityPhase: AbilityPhase.Active },
        { id: 'cooldown', start: activeEnd, end: cooldownEnd, abilityPhase: AbilityPhase.Cooldown },
    ];
}

function registerProbe(id: string, timings: AbilityTimingInterval[]): void {
    registerAbilityForTest(defineAbility({
        id,
        name: id,
        image: '',
        resourceCost: null,
        rechargeTurns: 0,
        prefireTime: timings[0]!.end,
        targets: [],
        getRange: () => ({ minRange: 0, maxRange: 200 }),
        getTooltipText: () => [],
        abilityTimings: timings,
    }));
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
    registerProbe(PROBE_A, phases(0.3, 0.5, 0.8));
    registerProbe(PROBE_B, phases(0.35, 0.55, 0.8));
    registerProbe(PROBE_C, phases(0.8, 1.0, 1.2));
    registerProbe(PROBE_SHORT, phases(0.1, 0.3, 0.5));
    registerProbe(PROBE_LONG, phases(0.1, 1.0, 1.2));
});

afterAll(() => {
    vi.unstubAllGlobals();
});

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function recordLockEvents(engine: GameEngine): { started: ActiveFrameLockStartedEvent[]; ended: ActiveFrameLockEndedEvent[] } {
    const started: ActiveFrameLockStartedEvent[] = [];
    const ended: ActiveFrameLockEndedEvent[] = [];
    engine.eventBus.on('active_frame_lock_started', (e) => started.push(e));
    engine.eventBus.on('active_frame_lock_ended', (e) => ended.push(e));
    return { started, ended };
}

/** Answer the open order pause (if any) with Wait for every waiter that has no order yet. */
function answerPauseWithWait(engine: GameEngine): boolean {
    const batch = engine.waitingForOrders;
    if (!batch) return false;
    for (const waiter of batch.waiters) {
        if (engine.state.orderMgr.hasAnyPendingOrderForUnit(waiter.unitId, batch.atTick)) continue;
        engine.state.orderMgr.applyOrder({ unitId: waiter.unitId, abilityId: 'wait', targets: [], endTurn: true });
    }
    engine.tryResumeParallel();
    return true;
}

/** One tick, answering any pause first. */
function tick(engine: GameEngine): void {
    answerPauseWithWait(engine);
    engine.stepSimulationFixedTicks(1);
}

function castOf(unit: Unit, abilityId: string): ActiveAbility | undefined {
    return unit.activeAbilities.find((a) => a.abilityId === abilityId);
}

function lockOpen(engine: GameEngine): boolean {
    return engine.activeFrameLock?.isLockOpen() ?? false;
}

/** Tiny battle with the rule on and one player unit per `[playerId, col]`. */
function buildProbeBattle(players: [string, number][]): { engine: GameEngine; units: Unit[] } {
    resetGameObjectIdCounter(1);
    const engine = buildTinyBattleEngine({
        gridW: 30,
        gridH: 12,
        localPlayerId: TINY_BATTLE_PLAYER_ID,
        grass: true,
        battleRules: { activeFrameLock: true },
    });
    const units = players.map(([playerId, col]) =>
        spawnTinyPlayerUnit(engine, { playerId, x: cx(col), y: cx(5), abilities: [PROBE_A, PROBE_B, PROBE_C, PROBE_SHORT, PROBE_LONG] }),
    );
    return { engine, units };
}

/** Step to the first order pause (idle players), order each cast, and resume. */
function startCasts(engine: GameEngine, casts: [Unit, string][]): void {
    for (let i = 0; i < 60 && engine.waitingForOrders == null; i++) engine.stepSimulationFixedTicks(1);
    expect(engine.waitingForOrders).not.toBeNull();
    for (const [unit, abilityId] of casts) {
        engine.state.orderMgr.applyOrder({ unitId: unit.id, abilityId, targets: [], endTurn: true });
    }
    engine.tryResumeParallel();
    expect(engine.waitingForOrders).toBeNull();
    for (let i = 0; i < 5 && casts.some(([u, id]) => !castOf(u, id)); i++) engine.stepSimulationFixedTicks(1);
    for (const [unit, abilityId] of casts) expect(castOf(unit, abilityId)).toBeDefined();
}

function stepUntil(engine: GameEngine, done: () => boolean, maxTicks: number): void {
    for (let i = 0; i < maxTicks && !done(); i++) tick(engine);
    expect(done()).toBe(true);
}

// ---------------------------------------------------------------------------
// Rock Spike (0537)
// ---------------------------------------------------------------------------

/** A slow enemy walking east along row 1, far from the rock's lane (row 5). No AI. */
function addWalker(engine: GameEngine): Unit {
    const walker = new Unit({
        id: 'walker',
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

function addDummy(engine: GameEngine, id: string, x: number, y: number): Unit {
    const dummy = createTargetDummyAtWorld(engine, x, y, { id });
    initializeAbilityRuntimeForUnit(dummy);
    engine.addUnit(dummy, 'initialGameSpawn');
    return dummy;
}

/**
 * The Rock Spike scenario (rock flies east along row 5 from (4, 5) to the wall at (9, 5)) with two enemies on the
 * lane (one each side of the centre line, so they are knocked apart) and a walker off it. The cast starts on the
 * first stepped tick.
 */
function setupRockSpike(rule: boolean): { engine: GameEngine; player: Unit; walker: Unit; dummies: Unit[] } {
    resetGameObjectIdCounter(1);
    const engine = earthCoreRockSpikeScenario.buildEngine() as GameEngine;
    if (rule) engine.battleRules = parseBattleRules({ activeFrameLock: true });
    const rowY = cx(5);
    const near = addDummy(engine, 'near', 5 * CELL_SIZE + 20, rowY - 8);
    const far = engine.getUnit('target_dummy')!;
    far.y = rowY + 8;
    const walker = addWalker(engine);
    for (const order of earthCoreRockSpikeScenario.getInitialOrders(engine)) {
        engine.state.orderMgr.applyOrder(order);
    }
    engine.stepSimulationFixedTicks(1);
    const player = engine.getLocalPlayerUnit()!;
    expect(castOf(player, '0537')).toBeDefined();
    return { engine, player, walker, dummies: [near, far] };
}

describe('Active Frame Time Lock: Rock Spike (0537)', () => {
    it('freezes all but the caster, the rock and the struck enemies, then releases the caster at one pause', () => {
        const { engine, player, walker, dummies } = setupRockSpike(true);
        const { started, ended } = recordLockEvents(engine);
        const controller = engine.activeFrameLock!;
        expect(controller).not.toBeNull();
        const cast = castOf(player, '0537')!;
        const window = resolveActiveFrameLockWindow(RockSpikeAbility_0537, player, engine)!;
        expect(window).not.toBeNull();

        // Before the lock: the walker walks.
        const walkerStartX = walker.x;
        stepUntil(engine, () => lockOpen(engine), 120);
        expect(started).toHaveLength(1);
        expect(started[0]!.casterIds).toEqual([player.id]);
        const elapsedAtOpen = getCastElapsed(player, cast, engine);
        expect(elapsedAtOpen).toBeGreaterThanOrEqual(window.openAt - 1e-9);
        expect(elapsedAtOpen).toBeLessThan(window.openAt + FIXED_DT + 1e-9);
        expect(walker.x).toBeGreaterThan(walkerStartX);
        expect(controller.isOrderPauseHeld(player.id)).toBe(true);

        // During the lock: anyone not a member at the end of the last tick does not move this tick.
        const watched = [walker, player, ...dummies];
        const struck = new Set<string>();
        const movedWhileLocked = new Set<string>();
        let rockMoved = false;
        let maxElapsed = elapsedAtOpen;
        let guard = 0;
        while (lockOpen(engine) && guard++ < 400) {
            const wasMember = new Map(watched.map((u) => [u.id, controller.isLockMember(u.id)]));
            const before = new Map(watched.map((u) => [u.id, { x: u.x, y: u.y }]));
            const elapsedBefore = getCastElapsed(player, cast, engine);
            const rock = engine.projectiles.find((p) => p.active && p.sourceUnitId === player.id);
            const rockXBefore = rock?.x;
            engine.stepSimulationFixedTicks(1);
            if (lockOpen(engine)) expect(engine.waitingForOrders).toBeNull();
            for (const u of watched) {
                const b = before.get(u.id)!;
                const moved = u.x !== b.x || u.y !== b.y;
                if (!wasMember.get(u.id)) expect(moved, `${u.id} moved while frozen at tick ${engine.gameTick}`).toBe(false);
                if (moved) movedWhileLocked.add(u.id);
            }
            const elapsed = getCastElapsed(player, cast, engine);
            if (!wasMember.get(player.id)) expect(elapsed).toBe(elapsedBefore);
            maxElapsed = Math.max(maxElapsed, elapsed);
            if (rock && rockXBefore !== undefined && rock.x > rockXBefore) rockMoved = true;
            for (const id of controller.toJSON()?.open?.struckUnitIds ?? []) struck.add(id);
        }
        expect(lockOpen(engine)).toBe(false);
        expect(ended).toHaveLength(1);
        expect(ended[0]!.reason).toBe('settled');
        expect(ended[0]!.casterIds).toEqual([player.id]);

        // The walker never moved; the rock did; both enemies were struck and knocked back during the lock.
        expect(movedWhileLocked.has(walker.id)).toBe(false);
        expect(rockMoved).toBe(true);
        for (const d of dummies) {
            expect(struck.has(d.id), `${d.id} struck`).toBe(true);
            expect(movedWhileLocked.has(d.id), `${d.id} moved`).toBe(true);
            expect(d.isInKnockback()).toBe(false);
        }
        // The caster froze once its strike ended (within a tick of casterUntil).
        expect(maxElapsed).toBeGreaterThanOrEqual(window.casterUntil - 1e-9);
        expect(maxElapsed).toBeLessThan(window.casterUntil + 2 * FIXED_DT);
        // The rock had come to rest before the lock closed.
        expect(engine.projectiles.some((p) => p.active && p.sourceUnitId === player.id)).toBe(false);
        expect(engine.state.timeManager.timeStops).toHaveLength(0);

        // Release: one pause with the caster as waiter, its cast paused at a move-only decision.
        expect(engine.waitingForOrders?.waiters).toEqual([{ unitId: player.id, ownerId: player.ownerId }]);
        expect(castOf(player, '0537')).toBe(cast);
        expect(cast.conditionalCancelPaused).toBe(true);
        expect(cast.decisionPointConsumed).toBe(true);
        expect(cast.conditionalCancelTagFilter).toEqual([ACTIVE_FRAME_LOCK_NO_FOLLOW_UP_TAG]);
        expect(controller.isOrderPauseHeld(player.id)).toBe(false);

        // Wait: the cast's cooldown plays out in normal time and the walker walks again.
        const elapsedAtRelease = getCastElapsed(player, cast, engine);
        const walkerAtRelease = walker.x;
        expect(answerPauseWithWait(engine)).toBe(true);
        expect(engine.waitingForOrders).toBeNull();
        expect(cast.conditionalCancelPaused).toBeFalsy();
        for (let i = 0; i < 5; i++) tick(engine);
        expect(getCastElapsed(player, cast, engine)).toBeGreaterThan(elapsedAtRelease);
        expect(walker.x).toBeGreaterThan(walkerAtRelease);
        stepUntil(engine, () => castOf(player, '0537') === undefined, 120);
        // The cast never locks again.
        expect(started).toHaveLength(1);
    });

    it('with the rule off there is no controller and the walker keeps moving through the punch', () => {
        const { engine, player, walker } = setupRockSpike(false);
        const { started, ended } = recordLockEvents(engine);
        const cast = castOf(player, '0537')!;
        stepUntil(engine, () => getCastElapsed(player, cast, engine) >= 0.45, 120);
        const x0 = walker.x;
        stepUntil(engine, () => getCastElapsed(player, cast, engine) >= 1.0, 120);
        expect(walker.x).toBeGreaterThan(x0 + 10);
        expect(engine.activeFrameLock).toBeNull();
        expect(engine.activeFrameLockHooks).toBeNull();
        expect(engine.state.timeManager.timeStops).toHaveLength(0);
        expect(started).toHaveLength(0);
        expect(ended).toHaveLength(0);
        expect('activeFrameLock' in engine.toJSON()).toBe(false);
    });
});

// ---------------------------------------------------------------------------
// Shared lock, cap, caster death
// ---------------------------------------------------------------------------

describe('Active Frame Time Lock: shared lock', () => {
    it('a cast whose window opens 0.05 s later joins; one 0.5 s later freezes and gets its own lock', () => {
        const { engine, units } = buildProbeBattle([[TINY_BATTLE_PLAYER_ID, 3], [P2, 8], [P3, 13]]);
        const [p1, p2, p3] = units as [Unit, Unit, Unit];
        const { started, ended } = recordLockEvents(engine);
        startCasts(engine, [[p1, PROBE_A], [p2, PROBE_B], [p3, PROBE_C]]);
        const castB = castOf(p2, PROBE_B)!;
        const castC = castOf(p3, PROBE_C)!;

        stepUntil(engine, () => lockOpen(engine), 60);
        expect(started).toHaveLength(1);
        expect(started[0]!.casterIds).toEqual([p1.id, p2.id]);
        expect(getCastElapsed(p2, castB, engine)).toBeLessThan(0.35);
        const elapsedCAtOpen = getCastElapsed(p3, castC, engine);

        stepUntil(engine, () => !lockOpen(engine), 120);
        expect(ended[0]!.reason).toBe('settled');
        // The joiner kept winding up and played its strike; the late cast stayed frozen.
        expect(getCastElapsed(p2, castB, engine)).toBeGreaterThanOrEqual(0.55 - 1e-9);
        expect(getCastElapsed(p3, castC, engine)).toBe(elapsedCAtOpen);
        // Both casters are released at one pause; the frozen third player is not a waiter.
        expect(engine.waitingForOrders?.waiters.map((w) => w.unitId)).toEqual([p1.id, p2.id]);
        expect(castOf(p1, PROBE_A)?.conditionalCancelPaused).toBe(true);
        expect(castOf(p2, PROBE_B)?.conditionalCancelPaused).toBe(true);

        answerPauseWithWait(engine);
        stepUntil(engine, () => started.length === 2, 120);
        expect(started[1]!.casterIds).toEqual([p3.id]);
        stepUntil(engine, () => ended.length === 2, 120);
        expect(castOf(p3, PROBE_C)?.conditionalCancelPaused).toBe(true);
        expect(engine.waitingForOrders?.waiters.map((w) => w.unitId)).toContain(p3.id);
    });
});

describe('Active Frame Time Lock: cap', () => {
    it('a child that never settles closes the lock when its Time Stop runs out', () => {
        const { engine, units } = buildProbeBattle([[TINY_BATTLE_PLAYER_ID, 4]]);
        const p1 = units[0]!;
        const { started, ended } = recordLockEvents(engine);
        startCasts(engine, [[p1, PROBE_SHORT]]);
        stepUntil(engine, () => lockOpen(engine), 60);

        // A slow projectile from the cast: stamped with its cast key, so it is a child the lock waits for.
        const proj = new Projectile({
            x: p1.x,
            y: p1.y,
            velocityX: 0,
            velocityY: -20,
            damage: 0,
            sourceTeamId: p1.teamId,
            sourceUnitId: p1.id,
            sourceAbilityId: PROBE_SHORT,
            maxDistance: 10000,
            passThroughEnemies: true,
            collidesWithTerrain: [],
        });
        engine.addProjectile(proj);
        expect(proj.sourceCastId).toBeDefined();
        const y0 = proj.y;

        stepUntil(engine, () => !lockOpen(engine), Math.round(ACTIVE_FRAME_LOCK_MAX_TICK_SECONDS / FIXED_DT) + 20);
        expect(ended).toHaveLength(1);
        expect(ended[0]!.reason).toBe('cap');
        const lockTicks = ended[0]!.gameTick - started[0]!.gameTick;
        expect(lockTicks).toBeGreaterThanOrEqual(Math.round(ACTIVE_FRAME_LOCK_MAX_TICK_SECONDS / FIXED_DT));
        expect(lockTicks).toBeLessThanOrEqual(Math.round(ACTIVE_FRAME_LOCK_MAX_TICK_SECONDS / FIXED_DT) + 2);
        expect(proj.active).toBe(true);
        expect(proj.y).toBeLessThan(y0);
        expect(engine.waitingForOrders?.waiters.map((w) => w.unitId)).toEqual([p1.id]);
    });
});

describe('Active Frame Time Lock: caster death', () => {
    it('a caster dying mid-lock closes the lock with no release waiter for it', () => {
        const { engine, units } = buildProbeBattle([[TINY_BATTLE_PLAYER_ID, 4]]);
        const p1 = units[0]!;
        const { ended } = recordLockEvents(engine);
        startCasts(engine, [[p1, PROBE_LONG]]);
        stepUntil(engine, () => lockOpen(engine), 60);
        for (let i = 0; i < 3; i++) tick(engine);
        expect(lockOpen(engine)).toBe(true);

        // Same semantics as the admin kill: hp 0, inactive, `unit_died`.
        p1.hp = 0;
        p1.active = false;
        engine.eventBus.emit('unit_died', { unitId: p1.id, killerUnitId: null });
        engine.stepSimulationFixedTicks(1);

        expect(lockOpen(engine)).toBe(false);
        expect(ended).toHaveLength(1);
        expect(ended[0]!.reason).toBe('settled');
        expect(engine.state.timeManager.timeStops).toHaveLength(0);
        expect(engine.isUnitOrderPauseHeld(p1.id)).toBe(false);
        expect(engine.waitingForOrders?.waiters.some((w) => w.unitId === p1.id) ?? false).toBe(false);
    });
});
