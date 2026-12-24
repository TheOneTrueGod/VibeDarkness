/**
 * Real time mode in the engine: stamped inputs, casts that wait for their moment, Combos without a pause, and engines
 * that stay equal. Everything goes through `engine.realTime.queueInputs`, as the network layer does it.
 */
import '../../abilities/AbilityRegistry';
import { describe, expect, it, vi } from 'vitest';
import { KNOWLEDGE_REACTIONS } from '../../../../accountKnowledge';
import type { AbilityStatic } from '../../abilities/Ability';
import { registerAbilityForTest } from '../../abilities/AbilityRegistry';
import { AbilityPhase, type ConditionalCancelDef } from '../../abilities/abilityTimings';
import { defineAbility } from '../../abilities/defineAbility';
import { attachReflexIfKnown } from '../../resources/Reflex';
import { ResourceId } from '../../resources/resourceIds';
import { CELL_SIZE } from '../../terrain/TerrainGrid';
import { createTargetDummyAtWorld } from '../../testing/fixtures/targetDummies';
import {
    buildTinyBattleEngine,
    spawnTinyPlayerUnit,
    TINY_BATTLE_PLAYER_ID,
} from '../../testing/harness/buildTinyBattleEngine';
import { earthCoreRockSpikeScenario } from '../../testing/scenarios/abilities/earthCoreScenarios';
import { parseBattleRules, type BattleRules } from '../battleRules';
import { GameEngine } from '../GameEngine';
import { resetGameObjectIdCounter } from '../GameObject';
import { requestReactionFrame } from '../reactions/reactionFrame';
import type { SerializedGameState } from '../types';
import type { Unit } from '../units/Unit';
import { REALTIME_CAST_BUFFER_TICKS, REALTIME_COMBO_WINDOW_SECONDS } from './realtimeConstants';
import type { RealtimeInput, StampedRealtimeInput } from './realtimeTypes';

const P1 = TINY_BATTLE_PLAYER_ID;
const P2 = 'tiny_p2';
const REAL_TIME: Partial<BattleRules> = { realTime: true };
const cell = (n: number): number => n * CELL_SIZE + CELL_SIZE / 2;

const SWING = 'test_rt_swing';
const SWING_TO_LIGHT = 'test_rt_swing_to_light';
const JAB = 'test_rt_jab';
const HOLD = 'test_rt_hold';
const POKE = 'test_rt_poke';
/** Seconds into a swing at which its Combo point is reached. */
const COMBO_POINT = 0.2;
const SWING_LENGTH = 1.6;
const JAB_LENGTH = 0.3;
const TICKS_PER_SECOND = 60;

function defineTestAbility(
    id: string,
    seconds: { active: number; total: number },
    extra: Partial<AbilityStatic> & { conditionalCancel?: ConditionalCancelDef } = {},
): void {
    const { conditionalCancel, ...rest } = extra;
    registerAbilityForTest(defineAbility({
        id,
        name: id,
        image: '',
        resourceCost: null,
        rechargeTurns: 0,
        maxUses: 5,
        prefireTime: seconds.active,
        targets: [],
        getTooltipText: () => [],
        getRange: () => ({ minRange: 0, maxRange: 200 }),
        abilityTimings: [
            {
                id: 'active',
                start: 0,
                end: seconds.active,
                abilityPhase: AbilityPhase.Active,
                ...(conditionalCancel ? { conditionalCancel } : {}),
            },
            { id: 'cooldown', start: seconds.active, end: seconds.total, abilityPhase: AbilityPhase.Cooldown },
        ],
        ...rest,
    }));
}

defineTestAbility(SWING, { active: COMBO_POINT, total: SWING_LENGTH }, { conditionalCancel: { condition: () => true } });
defineTestAbility(SWING_TO_LIGHT, { active: COMBO_POINT, total: SWING_LENGTH }, {
    conditionalCancel: { condition: () => true, abilityTagFilter: ['Entombed'] },
});
defineTestAbility(JAB, { active: 0.1, total: JAB_LENGTH });
defineTestAbility(HOLD, { active: 0.1, total: 5 });
defineTestAbility(POKE, { active: 0.1, total: JAB_LENGTH }, { targets: [{ type: 'unit', label: 'Target' }] });

const ALL_ABILITIES = [SWING, SWING_TO_LIGHT, JAB, HOLD, POKE];

interface Battle {
    engine: GameEngine;
    hero: Unit;
}

function startBattle(battleRules: Partial<BattleRules> = REAL_TIME): Battle {
    resetGameObjectIdCounter(1);
    const engine = buildTinyBattleEngine({ gridW: 30, gridH: 12, localPlayerId: P1, grass: true, battleRules });
    const hero = spawnTinyPlayerUnit(engine, { playerId: P1, x: cell(4), y: cell(5), abilities: ALL_ABILITIES });
    return { engine, hero };
}

let seq = 0;

function stamp(engine: GameEngine, input: RealtimeInput, playerId = P1): StampedRealtimeInput {
    return { tick: engine.gameTick + 1, playerId, seq: ++seq, input };
}

/** Run one tick, with `inputs` applied at its start. */
function tick(engine: GameEngine, ...inputs: RealtimeInput[]): void {
    engine.realTime!.queueInputs(inputs.map((input) => stamp(engine, input)));
    engine.stepSimulationFixedTicks(1);
}

function run(engine: GameEngine, seconds: number): void {
    engine.stepSimulationFixedTicks(Math.round(seconds * TICKS_PER_SECOND));
}

const castInput = (unit: Unit, abilityId: string): RealtimeInput => ({ kind: 'cast', unitId: unit.id, abilityId, targets: [] });
const steerInput = (unit: Unit, x: -1 | 0 | 1, y: -1 | 0 | 1): RealtimeInput => ({ kind: 'steer', unitId: unit.id, dir: { x, y } });
const letGoInput = (unit: Unit): RealtimeInput => ({ kind: 'steer', unitId: unit.id, dir: null });
const castsOf = (unit: Unit): string[] => unit.activeAbilities.map((active) => active.abilityId);

function addDummy(engine: GameEngine, id: string, col: number, row: number): Unit {
    const dummy = createTargetDummyAtWorld(engine, cell(col), cell(row), { id });
    engine.addUnit(dummy, 'initialGameSpawn');
    return dummy;
}

describe('real time mode: no order pauses', () => {
    it('runs on while the hero stands idle, casts and ends a cast', () => {
        const { engine, hero } = startBattle();
        tick(engine, castInput(hero, JAB));
        for (let i = 0; i < 2 * TICKS_PER_SECOND; i++) {
            engine.stepSimulationFixedTicks(1);
            expect(engine.waitingForOrders).toBeNull();
            expect(engine.deferredOrderPause).toBeNull();
        }
        expect(engine.gameTick).toBe(2 * TICKS_PER_SECOND + 1);
        expect(castsOf(hero)).toEqual([]);
    });

    it('offers no Reaction, so nothing waits for an answer', () => {
        const threaten = (rules: Partial<BattleRules>): Battle & { reactors: Unit[] } => {
            const { engine, hero } = startBattle(rules);
            engine.playerKnowledgeKeysByPlayer = { [P1]: [KNOWLEDGE_REACTIONS] };
            attachReflexIfKnown(hero, engine.eventBus, true);
            const dummy = addDummy(engine, 'attacker', 8, 5);
            const reactors = requestReactionFrame(engine, {
                sourceUnitId: dummy.id,
                area: { kind: 'circle', x: hero.x, y: hero.y, radius: 40 },
                label: 'test_attack',
            });
            return { engine, hero, reactors };
        };

        expect(threaten({}).reactors).toHaveLength(1);

        const { engine, hero, reactors } = threaten(REAL_TIME);
        expect(reactors).toHaveLength(0);
        engine.stepSimulationFixedTicks(1);
        expect(hero.getResource(ResourceId.Reflex)?.current).toBe(1);
        expect(hero.reactionPending).toBeUndefined();
        expect(engine.waitingForOrders).toBeNull();
    });
});

describe('real time mode: inputs', () => {
    it('applies an input on its own tick and refuses one for a past tick', () => {
        const { engine, hero } = startBattle();
        engine.stepSimulationFixedTicks(3);
        const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
        engine.realTime!.queueInputs([
            { tick: 3, playerId: P1, seq: 1, input: steerInput(hero, 0, 1) },
            { tick: 6, playerId: P1, seq: 2, input: steerInput(hero, 1, 0) },
        ]);
        expect(warn).toHaveBeenCalledTimes(1);
        warn.mockRestore();

        engine.stepSimulationFixedTicks(2);
        expect(hero.steer).toBeNull();
        engine.stepSimulationFixedTicks(1);
        expect(hero.steer).toEqual({ x: 1, y: 0 });
    });

    it('ignores an input for a unit its player does not own', () => {
        const { engine, hero } = startBattle();
        engine.realTime!.queueInputs([stamp(engine, steerInput(hero, 1, 0), P2), stamp(engine, castInput(hero, JAB), P2)]);
        engine.stepSimulationFixedTicks(1);
        expect(hero.steer).toBeNull();
        expect(castsOf(hero)).toEqual([]);
    });

    it('lets a dead hero let go of a key, so it does not walk off when revived', () => {
        const { engine, hero } = startBattle();
        // Someone has to live, or the battle is lost and stops.
        spawnTinyPlayerUnit(engine, { playerId: P2, x: cell(4), y: cell(8), abilities: [] });
        tick(engine, steerInput(hero, 1, 0));
        hero.takeDamage(hero.maxHp * 10, null, engine.eventBus);
        engine.stepSimulationFixedTicks(2);
        const corpse = engine.getCorpse(hero.id);
        expect(corpse?.steer).toEqual({ x: 1, y: 0 });
        tick(engine, letGoInput(hero));
        expect(corpse?.steer).toBeNull();
    });

    it('walks to a clicked point and after a clicked unit, but not while steering', () => {
        const { engine, hero } = startBattle();
        tick(engine, { kind: 'moveTo', unitId: hero.id, at: { x: cell(8), y: cell(5) } });
        run(engine, 5);
        expect(hero.x).toBeCloseTo(cell(8), -1);

        const prey = addDummy(engine, 'prey', 14, 5);
        tick(engine, { kind: 'moveTo', unitId: hero.id, at: { x: prey.x, y: prey.y }, targetUnitId: prey.id });
        expect(hero.movement?.targetUnitId).toBe(prey.id);

        tick(engine, steerInput(hero, 0, 1), { kind: 'moveTo', unitId: hero.id, at: { x: cell(1), y: cell(1) } });
        expect(hero.steer).toEqual({ x: 0, y: 1 });
        expect(hero.movement).toBeNull();
    });

    it('stops a unit that an admin takes over', () => {
        const { engine, hero } = startBattle();
        tick(engine, steerInput(hero, 1, 0));
        tick(engine, {
            kind: 'admin',
            payload: { commandId: 'adm_1', issuerPlayerId: P2, command: { kind: 'takeControl', unitId: hero.id } },
        });
        expect(hero.ownerId).toBe(P2);
        expect(hero.steer).toBeNull();
    });
});

describe('real time mode: casts', () => {
    it('casts while walking, and keeps walking through the cast', () => {
        const { engine, hero } = startBattle();
        tick(engine, steerInput(hero, 1, 0));
        tick(engine, castInput(hero, JAB));
        expect(castsOf(hero)).toEqual([JAB]);
        const castX = hero.x;
        run(engine, JAB_LENGTH / 2);
        expect(castsOf(hero)).toEqual([JAB]);
        expect(hero.x).toBeGreaterThan(castX);
        expect(hero.steer).toEqual({ x: 1, y: 0 });
    });

    it('remembers a click made during a cast and fires it when the cast ends', () => {
        const { engine, hero } = startBattle();
        tick(engine, castInput(hero, JAB));
        run(engine, JAB_LENGTH / 2);
        const firstCast = hero.activeAbilities[0];
        tick(engine, castInput(hero, JAB));
        expect(hero.activeAbilities[0]).toBe(firstCast);
        run(engine, JAB_LENGTH / 2 + 0.05);
        expect(castsOf(hero)).toEqual([JAB]);
        expect(hero.activeAbilities[0]).not.toBe(firstCast);
        expect(engine.realTime!.toJSON()).toBeNull();
    });

    it('forgets a click that could not fire in time', () => {
        const { engine, hero } = startBattle();
        tick(engine, castInput(hero, HOLD));
        tick(engine, castInput(hero, JAB));
        engine.stepSimulationFixedTicks(REALTIME_CAST_BUFFER_TICKS - 1);
        expect(engine.realTime!.toJSON()?.bufferedCasts).toHaveLength(1);
        engine.stepSimulationFixedTicks(1);
        expect(engine.realTime!.toJSON()).toBeNull();
        run(engine, 5);
        expect(castsOf(hero)).toEqual([]);
    });

    it('keeps only the newest click, and `cancelCast` drops it', () => {
        const { engine, hero } = startBattle();
        tick(engine, castInput(hero, HOLD));
        tick(engine, castInput(hero, JAB));
        tick(engine, castInput(hero, SWING));
        expect(engine.realTime!.toJSON()?.bufferedCasts.map((b) => b.cast.abilityId)).toEqual([SWING]);
        tick(engine, { kind: 'cancelCast', unitId: hero.id });
        expect(engine.realTime!.toJSON()).toBeNull();
    });

    it('refuses an ability the unit does not have', () => {
        const { engine, hero } = startBattle();
        tick(engine, castInput(hero, '0104'));
        expect(castsOf(hero)).toEqual([]);
        expect(engine.realTime!.toJSON()).toBeNull();
    });

    it('waits for a use instead of casting without one', () => {
        const { engine, hero } = startBattle();
        hero.abilityRuntime[JAB]!.currentUses = 0;
        tick(engine, castInput(hero, JAB));
        expect(castsOf(hero)).toEqual([]);
        hero.abilityRuntime[JAB]!.currentUses = 1;
        engine.stepSimulationFixedTicks(1);
        expect(castsOf(hero)).toEqual([JAB]);
        expect(hero.abilityRuntime[JAB]!.currentUses).toBe(0);
    });

    it('drops a click whose target died before it could fire, or that has no target', () => {
        const poke = (hero: Unit, targetId?: string): RealtimeInput => ({
            kind: 'cast',
            unitId: hero.id,
            abilityId: POKE,
            targets: targetId === undefined ? [] : [{ type: 'unit', unitId: targetId }],
        });
        const { engine, hero } = startBattle();
        const prey = addDummy(engine, 'prey', 6, 5);
        tick(engine, castInput(hero, JAB));
        tick(engine, poke(hero, prey.id));
        prey.takeDamage(prey.maxHp * 10, null, engine.eventBus);
        run(engine, JAB_LENGTH + 0.05);
        expect(castsOf(hero)).toEqual([]);
        tick(engine, poke(hero));
        expect(castsOf(hero)).toEqual([]);

        const other = addDummy(engine, 'other', 6, 6);
        tick(engine, poke(hero, other.id));
        expect(castsOf(hero)).toEqual([POKE]);
    });
});

describe('real time mode: multi-pick casts', () => {
    function rockSpike(moveHero?: (hero: Unit) => void): Battle {
        resetGameObjectIdCounter(1);
        const engine = earthCoreRockSpikeScenario.buildEngine() as GameEngine;
        engine.latchBattleRules(parseBattleRules(REAL_TIME));
        const hero = engine.getLocalPlayerUnit()!;
        const [order] = earthCoreRockSpikeScenario.getInitialOrders(engine);
        moveHero?.(hero);
        tick(engine, { kind: 'cast', unitId: hero.id, abilityId: order!.abilityId, targets: order!.targets });
        return { engine, hero };
    }

    it('carries every pick, so the cast never stops to ask for one', () => {
        const { engine, hero } = rockSpike();
        expect(castsOf(hero)).toEqual(['0537']);
        for (let i = 0; i < 6 * TICKS_PER_SECOND; i++) {
            engine.stepSimulationFixedTicks(1);
            expect(engine.waitingForTargetInput).toBeNull();
            expect(engine.waitingForOrders).toBeNull();
        }
        expect(earthCoreRockSpikeScenario.assertPass(engine)).toBe(true);
    });

    it('drops the cast, unpaid, when a pick is no longer valid from where the hero stands', () => {
        const { engine, hero } = rockSpike((unit) => {
            unit.x = cell(10);
            unit.y = cell(8);
        });
        expect(castsOf(hero)).toEqual([]);
        expect(engine.realTime!.toJSON()).toBeNull();
        expect(hero.abilityRuntime['0537']!.currentUses).toBe(hero.abilityRuntime['0537']!.maxUses);
    });
});

describe('real time mode: Combos', () => {
    /** A swing that has just passed its Combo point. */
    function swingPastComboPoint(abilityId = SWING): Battle {
        const battle = startBattle();
        tick(battle.engine, castInput(battle.hero, abilityId));
        run(battle.engine, COMBO_POINT + 0.02);
        expect(battle.engine.realTime!.toJSON()?.comboWindows).toHaveLength(1);
        return battle;
    }

    it('replaces the running cast through its Combo window, as a follow-up', () => {
        const { engine, hero } = swingPastComboPoint();
        tick(engine, castInput(hero, JAB));
        expect(castsOf(hero)).toEqual([JAB]);
        expect(hero.activeAbilities[0]!.comboCount).toBe(2);
        expect(hero.activeAbilities[0]!.comboChainIds).toEqual([SWING]);
        run(engine, JAB_LENGTH + 0.05);
        expect(castsOf(hero)).toEqual([]);
    });

    it('fires a click made before the Combo point as soon as it is reached', () => {
        const { engine, hero } = startBattle();
        tick(engine, castInput(hero, SWING));
        tick(engine, castInput(hero, SWING));
        expect(hero.activeAbilities[0]!.comboCount).toBe(1);
        run(engine, COMBO_POINT + 0.02);
        expect(castsOf(hero)).toEqual([SWING]);
        expect(hero.activeAbilities[0]!.comboCount).toBe(2);
    });

    it('runs the cast on when nothing follows, and closes the window in time', () => {
        const { engine, hero } = swingPastComboPoint();
        run(engine, REALTIME_COMBO_WINDOW_SECONDS + 0.05);
        expect(engine.realTime!.toJSON()).toBeNull();
        tick(engine, castInput(hero, JAB));
        expect(castsOf(hero)).toEqual([SWING]);
        run(engine, SWING_LENGTH);
        expect(castsOf(hero)).toEqual([]);
    });

    it('does not freeze the cast when the follow-up may not replace it', () => {
        const { engine, hero } = swingPastComboPoint();
        hero.abilityRuntime[JAB]!.currentUses = 0;
        tick(engine, castInput(hero, JAB));
        expect(castsOf(hero)).toEqual([SWING]);
        expect(hero.activeAbilities[0]!.conditionalCancelPaused).toBeFalsy();
        run(engine, SWING_LENGTH);
        expect(castsOf(hero)).toEqual([]);
    });

    it('opens no window when no ability may follow', () => {
        const { engine, hero } = startBattle();
        tick(engine, castInput(hero, SWING_TO_LIGHT));
        run(engine, COMBO_POINT + 0.02);
        expect(engine.realTime!.toJSON()).toBeNull();
        expect(castsOf(hero)).toEqual([SWING_TO_LIGHT]);
    });
});

describe('real time mode: engines stay equal', () => {
    /** A walk with casts, a Combo, a click walk and a late click, by tick. */
    function scriptedInputs(hero: Unit): Record<number, RealtimeInput[]> {
        return {
            2: [steerInput(hero, 1, 1)],
            5: [castInput(hero, SWING)],
            14: [castInput(hero, SWING)],
            40: [steerInput(hero, 1, 0), castInput(hero, JAB)],
            70: [letGoInput(hero)],
            71: [{ kind: 'moveTo', unitId: hero.id, at: { x: cell(9), y: cell(3) } }],
            90: [castInput(hero, HOLD)],
            95: [castInput(hero, JAB)],
        };
    }

    function stampAt(inputs: Record<number, RealtimeInput[]>, atTick: number): StampedRealtimeInput[] {
        return (inputs[atTick] ?? []).map((input, i) => ({ tick: atTick, playerId: P1, seq: atTick * 10 + i, input }));
    }

    function expectSame(a: GameEngine, b: GameEngine): void {
        const label = `tick ${a.gameTick}`;
        expect(b.gameTick, label).toBe(a.gameTick);
        expect(b.getRuntimeFingerprintHex(), label).toBe(a.getRuntimeFingerprintHex());
        expect(b.realTime!.toJSON(), label).toEqual(a.realTime!.toJSON());
        for (const unit of a.units) {
            const twin = b.getUnit(unit.id);
            expect([twin?.x, twin?.y, twin?.hp], `${label} ${unit.id}`).toEqual([unit.x, unit.y, unit.hp]);
            expect(twin ? castsOf(twin) : null, `${label} ${unit.id}`).toEqual(castsOf(unit));
        }
    }

    it.each([1, 0.5])('two engines given the same inputs match on every tick at speed %s', (basePace) => {
        const rules = { ...REAL_TIME, basePace };
        const a = startBattle(rules);
        const b = startBattle(rules);
        const inputs = scriptedInputs(a.hero);
        for (let atTick = 1; atTick <= 240; atTick++) {
            const due = stampAt(inputs, atTick);
            a.engine.realTime!.queueInputs(due);
            // As a joiner gets them: parsed from a message, with no object shared.
            b.engine.realTime!.queueInputs(JSON.parse(JSON.stringify(due)) as StampedRealtimeInput[]);
            a.engine.stepSimulationFixedTicks(1);
            b.engine.stepSimulationFixedTicks(1);
            expectSame(a.engine, b.engine);
        }
        expect(a.hero.x).toBeGreaterThan(cell(4));
    });

    it('shows a missing input in the fingerprint', () => {
        const a = startBattle();
        const b = startBattle();
        tick(a.engine, steerInput(a.hero, 1, 0));
        b.engine.stepSimulationFixedTicks(1);
        expect(b.engine.getRuntimeFingerprintHex()).not.toBe(a.engine.getRuntimeFingerprintHex());
    });

    it('shows units that drifted apart in the fingerprint', () => {
        const a = startBattle();
        const b = startBattle();
        b.hero.x += 3;
        a.engine.stepSimulationFixedTicks(60);
        b.engine.stepSimulationFixedTicks(60);
        expect(b.engine.getRuntimeFingerprintHex()).not.toBe(a.engine.getRuntimeFingerprintHex());
    });

    it('two engines restored from one mid-cast snapshot match, with its open Combo window and waiting click', () => {
        const { engine, hero } = startBattle();
        tick(engine, steerInput(hero, 1, 0));
        tick(engine, castInput(hero, SWING));
        run(engine, COMBO_POINT + 0.02);
        // Out of uses for now, so the click waits.
        hero.abilityRuntime[JAB]!.currentUses = 0;
        tick(engine, castInput(hero, JAB));

        const saved = JSON.stringify(engine.toJSON());
        const state = (JSON.parse(saved) as SerializedGameState).realTime;
        expect(state?.bufferedCasts.map((b) => b.cast.abilityId)).toEqual([JAB]);
        expect(state?.comboWindows.map((w) => w.unitId)).toEqual([hero.id]);

        const [a, b] = [1, 2].map(() =>
            GameEngine.fromJSON(JSON.parse(saved) as SerializedGameState, P1, engine.terrainManager, {
                checkpointRuntimeFingerprintHex: engine.getRuntimeFingerprintHex(),
            }),
        ) as [GameEngine, GameEngine];
        expect(a.waitingForOrders).toBeNull();
        expect(a.getUnit(hero.id)!.steer).toEqual({ x: 1, y: 0 });
        expect(a.realTime!.toJSON()).toEqual(state);
        expectSame(a, b);

        // The use comes back while the window is open: the waiting click fires as a Combo in both.
        for (const restored of [a, b]) restored.getUnit(hero.id)!.abilityRuntime[JAB]!.currentUses = 2;
        for (let i = 0; i < 2 * TICKS_PER_SECOND; i++) {
            const inputs = i === 40 ? [castInput(hero, JAB)] : i === 60 ? [letGoInput(hero)] : [];
            tick(a, ...inputs);
            tick(b, ...inputs);
            expectSame(a, b);
            if (i === 0) {
                expect(castsOf(a.getUnit(hero.id)!)).toEqual([JAB]);
                expect(a.getUnit(hero.id)!.activeAbilities[0]!.comboCount).toBe(2);
            }
        }
        expect(a.getUnit(hero.id)!.steer).toBeNull();
    });
});
