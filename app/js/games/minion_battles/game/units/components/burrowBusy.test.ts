/**
 * A burrowing unit is busy until it has fully risen: whatever started the burrow (hop, emergence, carried move, round
 * hop, phase transition) and whatever asks for the cast (AI, order, cadence, HP step, forced cast), nothing starts
 * before it lands. Casts that are owed (cadence, HP step, forced) and a spawner's births are delayed, not lost.
 */

import { afterEach, describe, expect, it } from 'vitest';
import { GameEngine } from '../../GameEngine';
import { resetGameObjectIdCounter } from '../../GameObject';
import { ROUND_DURATION } from '../../gameConstants';
import { TerrainGrid, CELL_SIZE } from '../../../terrain/TerrainGrid';
import { TerrainManager } from '../../../terrain/TerrainManager';
import { TerrainType } from '../../../terrain/TerrainType';
import { resolveParallelOrderPause } from '../../../testing/runner/SimulationRunner';
import { getAbility } from '../../../abilities/AbilityRegistry';
import { ENEMY_HIVE_GOURD, ENEMY_THORNSPITTER } from '../../../constants/enemyConstants';
import { BLOOM_BURST_ABILITY_ID, THORN_FANS_ABILITY_ID } from '../../../card_defs/16_enemy_garden_heart/gardenHeartConstants';
import { createUnitFromSpawnConfig } from '../index';
import type { Unit } from '../Unit';
import { executeUnitAbility } from '../unitAbilityLifecycle';
import { getUnitDefEntry } from '../unit_defs/unitDef';
import { serializeUnit } from '../unitToJSON';
import { applySerializedUnitState } from '../unitFromJSON';
import { startBurrowEmerge, startBurrowMove } from './burrowEmergeHooks';
import { peekBurrowHopState } from './burrowHop';
import { isUnitBurrowing } from './burrowingNow';
import { CADENCE_CAST_COMPONENT } from './cadenceCast';
import { registerCastRateRule } from './cadenceCastHooks';
import { FORCED_CAST_COMPONENT } from './forcedCast';
import { forceCast } from './forcedCastHooks';
import { HP_STEP_COMPONENT } from './hpStepComponent';
import { updateHpSteps } from './hpStepHooks';
import { burrowPreset } from './phaseDef';
import { evaluateUnitPhases } from './phaseRuntime';
import { PHASE_COMPONENT } from './phaseComponent';
import { ROUND_HOP_COMPONENT } from './roundHop';
import { registerRoundHopDestinationRule } from './roundHopHooks';
import { peekSpawnerState } from './spawnerComponent';
import { attachComponent, componentSpec, getComponentState } from './unitComponent';

const GRID = 30;
const centre = (cell: number): number => (cell + 0.5) * CELL_SIZE;
const STAGES = { closeSeconds: 0.2, sinkSeconds: 0.2, travelSeconds: 0.4, riseSeconds: 0.9 };
const TO = { x: centre(14), y: centre(15) };
const DEF = getUnitDefEntry('thornspitter')!;

let engine: GameEngine;
const cleanups: Array<() => void> = [];
afterEach(() => {
    for (const fn of cleanups.splice(0)) fn();
    DEF.phases = undefined;
    engine?.destroy();
});

/** A Thornspitter (a node run by its own AI) with a player in range and in sight. */
function setup(ai = true): Unit {
    resetGameObjectIdCounter(1);
    engine = new GameEngine();
    engine.prepareForNewGame({
        localPlayerId: 'p1',
        randomSeed: 1,
        terrainManager: new TerrainManager(new TerrainGrid(GRID, GRID, CELL_SIZE, TerrainType.Grass)),
        aiControllerId: null,
    });
    engine.setMissionLightConfig(false, 0);
    const player = createUnitFromSpawnConfig(
        { characterId: 'player', name: 'P', x: centre(19), y: centre(15), teamId: 'player', ownerId: 'p1', abilities: ['0104'] },
        engine.eventBus,
        engine,
    );
    player.maxHp = player.hp = 100000;
    engine.addUnit(player, 'initialGameSpawn');
    const node = createUnitFromSpawnConfig(
        { ...ENEMY_THORNSPITTER, x: centre(15), y: centre(15), ownerId: 'ai', ...(ai ? {} : { unitAITreeId: 'none' }) },
        engine.eventBus,
        engine,
    );
    engine.addUnit(node, 'initialGameSpawn');
    // Its own hops stay out of the way unless a test asks for one.
    const hop = peekBurrowHopState(node);
    if (hop) hop.nextHopAtGameTime = 1e6;
    return node;
}

function tick(): void {
    resolveParallelOrderPause(engine);
    engine.stepSimulationFixedTicks(1);
}

/** Step until the burrow in progress is over; fails if a cast is running on any tick of it. */
function rideBurrow(unit: Unit, each?: () => void): void {
    expect(isUnitBurrowing(unit)).toBe(true);
    let ticks = 0;
    while (isUnitBurrowing(unit)) {
        expect(unit.activeAbilities.map((a) => a.abilityId)).toEqual([]);
        expect(unit.canAct()).toBe(false);
        each?.();
        tick();
        if (++ticks > 60 * 5) throw new Error('burrow never ended');
    }
    expect(ticks).toBeGreaterThan(30);
}

function castStartsWithin(unit: Unit, abilityId: string, seconds: number): boolean {
    for (let i = 0; i < seconds * 60; i++) {
        if (unit.activeAbilities.some((a) => a.abilityId === abilityId)) return true;
        tick();
    }
    return false;
}

const SOURCES: Record<string, () => Unit> = {
    emergence: () => {
        const node = setup();
        startBurrowEmerge(node, engine, { from: TO, delaySeconds: 0.2, travelSeconds: 0.4, riseSeconds: 0.9 });
        return node;
    },
    'carried move': () => {
        const node = setup();
        startBurrowMove(node, engine, { to: TO, ...STAGES });
        return node;
    },
    hop: () => {
        const node = setup();
        peekBurrowHopState(node)!.nextHopAtGameTime = 0;
        tick();
        return node;
    },
    'round hop': () => {
        const node = setup();
        cleanups.push(registerRoundHopDestinationRule('burrowBusyTest', () => TO));
        const spec = componentSpec(ROUND_HOP_COMPONENT, {
            window: { min: 0, max: ROUND_DURATION },
            destinationRule: 'burrowBusyTest',
            burrow: STAGES,
        });
        const state = attachComponent(node, spec).state;
        state.offsetSeconds = 0;
        state.nextAtGameTime = 0;
        // Due at once, but the cast the AI opens with finishes first.
        for (let i = 0; i < 600 && !isUnitBurrowing(node); i++) tick();
        return node;
    },
    'phase transition': () => {
        DEF.phases = [
            {
                id: 'p2',
                enterWhen: { kind: 'health_below_percent', threshold: 0.5 },
                transition: burrowPreset({ ...STAGES, sproutPoints: [TO] }, 'Burrowing'),
            },
        ];
        const node = setup();
        getComponentState(node, PHASE_COMPONENT);
        node.hp = node.maxHp * 0.4;
        evaluateUnitPhases(node, engine, 'damage');
        return node;
    },
};

const FORCED = BLOOM_BURST_ABILITY_ID;

describe('a burrowing unit is busy until it has risen', () => {
    for (const [name, start] of Object.entries(SOURCES)) {
        it(`${name}: the AI starts no cast before the unit is up, then attacks as usual`, () => {
            const node = start();
            rideBurrow(node);
            // Long enough to recharge a cast spent before the burrow.
            expect(castStartsWithin(node, THORN_FANS_ABILITY_ID, 12)).toBe(true);
        });

        it(`${name}: an order or a direct cast during it starts nothing and spends nothing`, () => {
            const node = start();
            const ability = getAbility(THORN_FANS_ABILITY_ID)!;
            const targets = [{ type: 'pixel' as const, position: { x: centre(19), y: centre(15) } }];
            rideBurrow(node, () => {
                const uses = JSON.stringify(node.abilityRuntime);
                engine.state.orderMgr.applyOrderLogic({ unitId: node.id, abilityId: ability.id, targets });
                executeUnitAbility(node, ability, targets, engine);
                expect(node.activeAbilities).toHaveLength(0);
                expect(JSON.stringify(node.abilityRuntime)).toBe(uses);
            });
        });
    }

    it('is still busy right after a checkpoint restore, before the burrow has ticked again', () => {
        const node = SOURCES.emergence!();
        for (let i = 0; i < 50; i++) tick();
        const json = JSON.parse(JSON.stringify(serializeUnit(node, engine.gameTick)));
        node.controlled = false;
        node.controlledUntilTime = null;
        applySerializedUnitState(node, json, engine.eventBus, engine.gameTick);
        expect(node.controlled).toBe(false); // the flag is not saved; the burrow is
        rideBurrow(node);
    });

    it('a cadence cast that comes due is delayed, not lost', () => {
        const node = setup(false);
        cleanups.push(registerCastRateRule('burrowBusyTest', () => 1));
        const spec = componentSpec(CADENCE_CAST_COMPONENT, { abilityId: BLOOM_BURST_ABILITY_ID, rateRule: 'burrowBusyTest' });
        attachComponent(node, spec).state.progress = 1;
        startBurrowMove(node, engine, { to: TO, ...STAGES });
        rideBurrow(node);
        expect(castStartsWithin(node, BLOOM_BURST_ABILITY_ID, 0.1)).toBe(true);
    });

    it('a forced cast is delayed, not lost, and survives a checkpoint taken while it waits', () => {
        const node = setup(false);
        startBurrowMove(node, engine, { to: TO, ...STAGES });
        forceCast(node, FORCED, engine);
        const json = JSON.parse(JSON.stringify(serializeUnit(node, engine.gameTick)));
        getComponentState(node, FORCED_CAST_COMPONENT).pending = [];
        applySerializedUnitState(node, json, engine.eventBus, engine.gameTick);
        rideBurrow(node);
        expect(castStartsWithin(node, FORCED, 0.1)).toBe(true);
    });

    it('a new burrow drops the casts still waiting on the old one, as it interrupts running ones', () => {
        const node = setup(false);
        startBurrowMove(node, engine, { to: TO, ...STAGES });
        forceCast(node, FORCED, engine);
        startBurrowMove(node, engine, { to: TO, ...STAGES });
        rideBurrow(node);
        expect(castStartsWithin(node, FORCED, 0.5)).toBe(false);
    });

    it('an HP-step cast is delayed, not lost', () => {
        const node = setup(false);
        const triggers = [{ id: 'half', stepFraction: 0.5, abilityId: BLOOM_BURST_ABILITY_ID }];
        const state = attachComponent(node, componentSpec(HP_STEP_COMPONENT, { triggers })).state;
        node.hp = node.maxHp * 0.4;
        updateHpSteps(node, state, triggers);
        startBurrowMove(node, engine, { to: TO, ...STAGES });
        rideBurrow(node);
        expect(castStartsWithin(node, BLOOM_BURST_ABILITY_ID, 0.1)).toBe(true);
    });

    it('a spawner births nothing during it; the birth that came due happens once it has risen', () => {
        setup(false);
        const gourd = createUnitFromSpawnConfig(
            { ...ENEMY_HIVE_GOURD, x: centre(8), y: centre(8), ownerId: 'ai', unitAITreeId: 'none' },
            engine.eventBus,
            engine,
        );
        engine.addUnit(gourd, 'initialGameSpawn');
        tick(); // schedules the first birth
        const spawner = peekSpawnerState(gourd)!;
        startBurrowMove(gourd, engine, { to: { x: centre(9), y: centre(8) }, ...STAGES });
        spawner.nextSpawnAtGameTime = engine.gameTime + 0.3; // due while it is underground
        rideBurrow(gourd, () => expect(spawner.spawnedIds).toEqual([]));
        tick();
        expect(spawner.spawnedIds).toHaveLength(1);
    });
});
