/**
 * Time Stop exempt membership: actors join and leave a running stop (`engine.addTimeStopExempt` /
 * `removeTimeStopExempt`, `TimeManager.addExempt` / `removeExempt`). Real GameEngine. See `./AGENTS.md`
 * ("Time Stop and frozen-hit policy").
 */
import { describe, it, expect } from 'vitest';
import { GameEngine } from '../GameEngine';
import { resetGameObjectIdCounter } from '../GameObject';
import { DARK_AWAKENING } from '../../storylines/WorldOfDarkness/missions/001_dark_awakening';
import { FIXED_DT } from '../gameConstants';
import { fingerprintToHex } from '../Fingerprint';
import { Unit } from '../units/Unit';
import { Projectile } from '../projectiles/Projectile';
import { defineAbility } from '../../abilities/defineAbility';
import { AbilityPhase } from '../../abilities/abilityTimings';
import { registerAbilityForTest } from '../../abilities/AbilityRegistry';
import { executeUnitAbility } from '../units/unitAbilityLifecycle';
import { getCastElapsed } from './actorClock';
import { TimeManager } from './TimeManager';
import type { TimeStopExemptChangedEvent } from '../EventBus';

const LONG_CAST_ID = 'test_time_stop_exempt_cast';
const TwoSecondCast = defineAbility({
    id: LONG_CAST_ID,
    name: 'Time Stop Exempt Probe',
    image: '',
    resourceCost: null,
    rechargeTurns: 0,
    prefireTime: 0,
    targets: [],
    abilityTimings: [{ id: 'active', start: 0, end: 2, abilityPhase: AbilityPhase.Active }],
    getTooltipText: () => ['probe'],
    getRange: () => ({ minRange: 0, maxRange: 100 }),
});

function makeEngine(): GameEngine {
    resetGameObjectIdCounter(1);
    const engine = new GameEngine();
    engine.prepareForNewGame({ localPlayerId: 'p1', randomSeed: 1 });
    DARK_AWAKENING.initializeGameState(engine, {
        playerUnits: [{ playerId: 'p1', name: 'P1', portraitId: 'warrior' }],
        localPlayerId: 'p1',
        eventBus: engine.eventBus,
        equippedItemsByPlayer: { p1: ['004'] },
    });
    engine.isPaused = false;
    return engine;
}

/** One `fixedUpdate`, with no auto-answered pause. */
function stepOnce(engine: GameEngine): void {
    (engine as unknown as { fixedUpdate(dt: number): void }).fixedUpdate(FIXED_DT);
}

/** Run `n` ticks, answering any order pause with Wait. */
function runTicks(engine: GameEngine, n: number): void {
    const target = engine.gameTick + n;
    let guard = 0;
    while (engine.gameTick < target && guard++ < n * 4 + 20) {
        stepOnce(engine);
        const waiting = engine.waitingForOrders;
        if (waiting) {
            for (const waiter of waiting.waiters) {
                if (engine.state.orderMgr.hasAnyPendingOrderForUnit(waiter.unitId, waiting.atTick)) continue;
                engine.state.orderMgr.queueOrder(waiting.atTick, {
                    unitId: waiter.unitId,
                    abilityId: 'wait',
                    targets: [],
                    endTurn: true,
                });
            }
            engine.tryResumeParallel();
        }
    }
}

/** A sturdy enemy-side unit far from the hero, with no abilities and no speed. */
function addVictim(engine: GameEngine, id = 'victim'): Unit {
    const hero = heroOf(engine);
    const victim = new Unit({
        id,
        x: hero.x + 600,
        y: hero.y,
        hp: 100,
        maxHp: 100,
        speed: 0,
        teamId: 'enemy',
        ownerId: 'ai',
        characterId: 'swarmling',
        name: id,
        abilities: [],
    });
    engine.state.unitManager.addUnit(victim);
    return victim;
}

function heroOf(engine: GameEngine): Unit {
    return engine.units.find((u) => u.isPlayerControlled())!;
}

function knockBack(victim: Unit, engine: GameEngine, sourceUnitId: string): void {
    const applied = victim.applyKnockback(
        {
            knockbackVector: { x: 30, y: 0 },
            knockbackAirTime: 0.5,
            knockbackSlideTime: 0,
            knockbackSource: { unitId: sourceUnitId, abilityId: LONG_CAST_ID },
            // No terrain stop, so the knockback runs its full time wherever the victim stands.
            passThroughTerrain: true,
        },
        engine.eventBus,
    );
    expect(applied).toBe(true);
}

function recordExemptEvents(engine: GameEngine): TimeStopExemptChangedEvent[] {
    const events: TimeStopExemptChangedEvent[] = [];
    engine.eventBus.on('time_stop_exempt_changed', (e) => events.push(e));
    return events;
}

describe('TimeManager exempt membership', () => {
    it('adds and removes exempt actors without duplicates and rejects unknown stops', () => {
        const tm = new TimeManager();
        const stop = tm.startTimeStop({ durationTickSeconds: 1, exemptActorIds: ['a'] }, 0);
        expect(tm.getTimeStop(stop.id)).toBe(stop);
        expect(tm.getTimeStop('timestop_missing')).toBeUndefined();

        expect(tm.addExempt(stop.id, 'a')).toBe(false);
        expect(tm.addExempt(stop.id, 'b')).toBe(true);
        expect(tm.addExempt(stop.id, 'b')).toBe(false);
        expect(stop.exemptActorIds).toEqual(['a', 'b']);
        expect(tm.getStepRate({ id: 'b' })).toBe(1);

        expect(tm.removeExempt(stop.id, 'a')).toBe(true);
        expect(tm.removeExempt(stop.id, 'a')).toBe(false);
        expect(stop.exemptActorIds).toEqual(['b']);
        expect(tm.getStepRate({ id: 'a' })).toBe(0);

        expect(tm.addExempt('timestop_missing', 'a')).toBe(false);
        expect(tm.removeExempt('timestop_missing', 'b')).toBe(false);

        const restored = TimeManager.fromJSON(JSON.parse(JSON.stringify(tm.toJSON())));
        expect(restored.getTimeStop(stop.id)?.exemptActorIds).toEqual(['b']);
    });
});

describe('engine Time Stop exempt membership', () => {
    it('unknown stop ids, duplicate adds and non-member removes return false and emit nothing', () => {
        const engine = makeEngine();
        const hero = heroOf(engine);
        const victim = addVictim(engine);
        const events = recordExemptEvents(engine);
        const stop = engine.startTimeStop({ durationTickSeconds: 1, exemptActorIds: [hero.id] });

        expect(engine.addTimeStopExempt('timestop_missing', hero.id)).toBe(false);
        expect(engine.removeTimeStopExempt('timestop_missing', hero.id)).toBe(false);
        expect(engine.addTimeStopExempt(stop.id, hero.id)).toBe(false);
        expect(engine.removeTimeStopExempt(stop.id, victim.id)).toBe(false);
        expect(events).toHaveLength(0);
        expect(engine.timeManager.getTimeStop(stop.id)?.exemptActorIds).toEqual([hero.id]);

        engine.endTimeStop(stop.id);
        expect(engine.addTimeStopExempt(stop.id, victim.id)).toBe(false);
        expect(events).toHaveLength(0);
        engine.destroy();
    });

    it('a unit added mid-stop thaws from the next tick', () => {
        const engine = makeEngine();
        const victim = addVictim(engine);
        const events = recordExemptEvents(engine);
        const stop = engine.startTimeStop({ durationTickSeconds: 1 });
        runTicks(engine, 2);
        expect(victim.localFrozen).toBe(true);
        const gameTime0 = engine.gameTime;
        const local0 = victim.localTime;

        expect(engine.addTimeStopExempt(stop.id, victim.id)).toBe(true);
        expect(events).toEqual([{ id: stop.id, actorId: victim.id, exempt: true, gameTick: engine.gameTick }]);
        // Takes effect at the next clock advance, not mid-tick.
        expect(victim.localFrozen).toBe(true);

        runTicks(engine, 1);
        expect(victim.localFrozen).toBe(false);
        expect(victim.localTime - local0).toBeCloseTo(FIXED_DT, 12);
        expect(heroOf(engine).localFrozen).toBe(true);
        expect(engine.gameTime).toBe(gameTime0);
        engine.destroy();
    });

    it('a unit removed mid-stop freezes from the next tick, keeps its orders, stores knockback and releases it on thaw', () => {
        registerAbilityForTest(TwoSecondCast);
        const engine = makeEngine();
        const hero = heroOf(engine);
        const victim = addVictim(engine);
        hero.abilities = [...hero.abilities, LONG_CAST_ID];
        hero.abilityRuntime[LONG_CAST_ID] = { currentUses: 1, maxUses: 1, recoveryChargesByType: {}, active: true, replacedAbilityId: null };
        runTicks(engine, 3);
        const events = recordExemptEvents(engine);

        executeUnitAbility(hero, TwoSecondCast, [], engine);
        const stop = engine.startTimeStop({
            sourceActorId: hero.id,
            durationTickSeconds: 1,
            exemptActorIds: [hero.id, victim.id],
        });
        knockBack(victim, engine, hero.id);
        runTicks(engine, 5);
        expect(victim.localFrozen).toBe(false);
        expect(victim.knockback).not.toBeNull();
        expect(victim.knockback!.knockbackElapsed).toBeGreaterThan(0);
        const cast = hero.activeAbilities.find((a) => a.abilityId === LONG_CAST_ID)!;
        expect(cast).toBeDefined();

        expect(engine.removeTimeStopExempt(stop.id, victim.id)).toBe(true);
        expect(engine.removeTimeStopExempt(stop.id, hero.id)).toBe(true);
        expect(events).toEqual([
            { id: stop.id, actorId: victim.id, exempt: false, gameTick: engine.gameTick },
            { id: stop.id, actorId: hero.id, exempt: false, gameTick: engine.gameTick },
        ]);
        expect(victim.localFrozen).toBe(false);
        engine.state.orderMgr.queueOrder(engine.gameTick + 1, {
            unitId: hero.id,
            abilityId: 'wait',
            targets: [],
            endTurn: true,
        });

        stepOnce(engine);
        expect(victim.localFrozen).toBe(true);
        expect(hero.localFrozen).toBe(true);
        const stored = {
            x: victim.x,
            y: victim.y,
            knockbackElapsed: victim.knockback!.knockbackElapsed,
            castElapsed: getCastElapsed(hero, cast, engine),
        };
        for (let i = 0; i < 10; i++) stepOnce(engine);
        expect(engine.waitingForOrders).toBeNull();
        expect(victim.x).toBe(stored.x);
        expect(victim.y).toBe(stored.y);
        expect(victim.knockback).not.toBeNull();
        expect(victim.knockback!.knockbackElapsed).toBe(stored.knockbackElapsed);
        expect(getCastElapsed(hero, cast, engine)).toBe(stored.castElapsed);
        // The held order is re-queued each frozen tick, never dropped.
        expect(engine.state.orderMgr.getPendingOrderForUnit(hero.id, engine.gameTick)).toMatchObject({ abilityId: 'wait' });

        expect(engine.endTimeStop(stop.id)).toBe(true);
        stepOnce(engine);
        expect(victim.localFrozen).toBe(false);
        expect(hero.localFrozen).toBe(false);
        expect(victim.knockback!.knockbackElapsed).toBeGreaterThan(stored.knockbackElapsed);
        expect(engine.state.orderMgr.getPendingOrderForUnit(hero.id, 0)).toBeNull();

        runTicks(engine, 60);
        expect(victim.knockback).toBeNull();
        engine.destroy();
    });

    it('projectiles join and leave a running stop', () => {
        const engine = makeEngine();
        const hero = heroOf(engine);
        const stop = engine.startTimeStop({ durationTickSeconds: 1 });
        const proj = new Projectile({
            x: hero.x,
            y: hero.y,
            velocityX: 30,
            velocityY: 0,
            damage: 0,
            sourceTeamId: hero.teamId,
            sourceUnitId: hero.id,
            sourceAbilityId: LONG_CAST_ID,
            maxDistance: 10000,
            passThroughEnemies: true,
            collidesWithTerrain: [],
        });
        engine.addProjectile(proj);
        const x0 = proj.x;

        runTicks(engine, 2);
        expect(proj.active).toBe(true);
        expect(proj.localTime).toBe(0);
        expect(proj.x).toBe(x0);

        expect(engine.addTimeStopExempt(stop.id, proj.id)).toBe(true);
        runTicks(engine, 3);
        expect(proj.localTime).toBeCloseTo(3 * FIXED_DT, 12);
        expect(proj.x).toBeGreaterThan(x0);

        expect(engine.removeTimeStopExempt(stop.id, proj.id)).toBe(true);
        const local1 = proj.localTime;
        const x1 = proj.x;
        runTicks(engine, 3);
        expect(proj.localTime).toBe(local1);
        expect(proj.x).toBe(x1);
        engine.destroy();
    });
});

describe('Time Stop exempt membership checkpoint determinism', () => {
    // Membership changed right before the checkpoint: the saved stop says "frozen" while the units' localFrozen
    // still reflects the last tick. Both runs must re-derive it at the next clock advance.
    it('a run restored mid-stop after membership changes matches the uninterrupted run', () => {
        const engine = makeEngine();
        const hero = heroOf(engine);
        const victim = addVictim(engine);
        const stop = engine.startTimeStop({ durationTickSeconds: 40 * FIXED_DT, exemptActorIds: [victim.id] });
        knockBack(victim, engine, hero.id);
        runTicks(engine, 3);
        expect(engine.addTimeStopExempt(stop.id, hero.id)).toBe(true);
        runTicks(engine, 2);
        expect(engine.removeTimeStopExempt(stop.id, victim.id)).toBe(true);

        const json = JSON.parse(JSON.stringify(engine.toJSON()));
        const restored = GameEngine.fromJSON(json, 'p1', engine.terrainManager, {
            checkpointRuntimeFingerprintHex: fingerprintToHex(engine.runtimeFingerprint),
        });
        restored.isPaused = false;
        expect(restored.timeManager.getTimeStop(stop.id)?.exemptActorIds).toEqual([hero.id]);
        expect(fingerprintToHex(restored.runtimeFingerprint)).toBe(fingerprintToHex(engine.runtimeFingerprint));

        const fromTick = engine.gameTick + 1;
        for (let i = 0; i < 80; i++) {
            runTicks(engine, 1);
            runTicks(restored, 1);
            expect(restored.gameTick).toBe(engine.gameTick);
            expect(fingerprintToHex(restored.runtimeFingerprint), `tick ${engine.gameTick}`).toBe(
                fingerprintToHex(engine.runtimeFingerprint),
            );
        }
        const toTick = engine.gameTick;
        const ringOf = (e: GameEngine) =>
            e.state.runtimeFingerprintRing.range(fromTick, toTick).map((r) => [r.tick, fingerprintToHex(r.fp), r.paused]);
        expect(ringOf(restored)).toEqual(ringOf(engine));
        expect(ringOf(engine).length).toBeGreaterThan(0);
        expect(engine.timeManager.timeStops).toHaveLength(0);
        engine.destroy();
        restored.destroy();
    });
});
