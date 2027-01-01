/** Edge rush on full engine ticks: the lights it puts out, whom it carries, what stops them, and that its plan is right. */
import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import { registerAbilityForTest } from '../../../abilities/AbilityRegistry';
import { AbilityPhase } from '../../../abilities/abilityTimings';
import { CastBehaviours } from '../../../abilities/CastBehaviours';
import { defineAbility } from '../../../abilities/defineAbility';
import { WALL_CRYSTAL_TILE_DEFAULTS } from '../../../storylines/specialTileDefs';
import { CELL_SIZE, TerrainGrid } from '../../../terrain/TerrainGrid';
import { TerrainManager } from '../../../terrain/TerrainManager';
import { TerrainType } from '../../../terrain/TerrainType';
import type { GridCell } from '../../../terrain/playerMovePath';
import {
    buildTinyBattleEngine,
    placeTargetDummy,
    spawnTinyPlayerUnit,
    TINY_BATTLE_PLAYER_ID,
} from '../../../testing/harness/buildTinyBattleEngine';
import { resolveParallelOrderPause } from '../../../testing/runner/SimulationRunner';
import { findNightfallState, getNightfall, listBurningLights } from '../../arenas/nightfallView';
import { getBattleVariable } from '../../battleVariables';
import { chainUnit } from '../../chains/chainOps';
import { GameEngine } from '../../GameEngine';
import { executeUnitAbility } from '../../units/unitAbilityLifecycle';
import type { Unit } from '../../units/Unit';
import { planEdgeRush, type EdgeRushSpec } from './edgeRush';
import { pushDarkEdge, startEdgeRush } from './nightfallOps';

const GRID = 24;
const START = 40;
/** From 40 to 200 px. */
const SPEC: EdgeRushSpec = {
    tiles: 4,
    pxPerSec: 330,
    carryAheadPx: 76,
    rideAheadPx: 26,
    sourceUnitId: 'source',
    abilityId: 'test_rush',
    blockedDamage: 3,
};
const TO = START + SPEC.tiles * CELL_SIZE;
const CARRIED_TO = TO + SPEC.carryAheadPx;
/** Middles at 100, 220 (less than a tile past where it stops), 260 and 620 px. */
const LIGHTS: GridCell[] = [{ col: 2, row: 2 }, { col: 18, row: 5 }, { col: 2, row: 6 }, { col: 18, row: 15 }];
const PILLAR: GridCell = { col: 8, row: 5 };

const DASH_ID = 'test_rush_dash';
const DASH_TO = { x: 660, y: 140 };
const Dash = defineAbility({
    id: DASH_ID,
    name: 'Dash Probe',
    image: '',
    resourceCost: null,
    rechargeTurns: 0,
    prefireTime: 0,
    targets: [],
    abilityTimings: [
        {
            id: 'dash',
            start: 0,
            end: 2,
            abilityPhase: AbilityPhase.Active,
            castBehaviours: [
                {
                    timingStart: 'start',
                    timingEnd: 'end',
                    behaviour: CastBehaviours.KinematicTravel({ waypoints: () => [DASH_TO], ease: 'linear' }),
                },
            ],
        },
    ],
    getTooltipText: () => ['Dash probe'],
    getRange: () => ({ minRange: 0, maxRange: 1000 }),
});

beforeAll(() => registerAbilityForTest(Dash));

const engines: GameEngine[] = [];
afterEach(() => {
    for (const engine of engines.splice(0)) engine.destroy();
});

function setup(): { engine: GameEngine; hero: Unit; source: Unit } {
    const engine = buildTinyBattleEngine({ gridW: GRID, gridH: GRID, localPlayerId: TINY_BATTLE_PLAYER_ID });
    engines.push(engine);
    engine.terrainManager!.grid.set(PILLAR.col, PILLAR.row, TerrainType.Rock);
    engine.terrainManager!.clearPathCache();
    for (const cell of LIGHTS) {
        engine.addSpecialTile({ ...WALL_CRYSTAL_TILE_DEFAULTS, id: `light_${cell.col}_${cell.row}`, ...cell, hp: 1, maxHp: 1, dormant: false });
    }
    engine.directorManager.add({
        type: 'nightfall',
        id: 'night',
        axis: 'y',
        startAtPx: START,
        holdBackPx: 0,
        // Only the rush moves it.
        speedPxPerSec: 0,
        stages: [{ id: 'room', lights: LIGHTS, pauseRounds: 0, everySec: 5, drainSec: 2, by: 'rush' }],
        stageVariable: 'stage',
        deadLightsVariable: 'dead',
    });
    const source = placeTargetDummy(engine, { x: 700, y: 60 }, SPEC.sourceUnitId);
    return { engine, hero: addHero(engine, { x: 500, y: 140 }), source };
}

function addHero(engine: GameEngine, pos: { x: number; y: number }, playerId = TINY_BATTLE_PLAYER_ID): Unit {
    return spawnTinyPlayerUnit(engine, { playerId, ...pos, abilities: [] });
}

function step(engine: GameEngine, ticks: number, eachTick?: () => void): void {
    for (let i = 0; i < ticks; i++) {
        resolveParallelOrderPause(engine);
        engine.stepSimulationFixedTicks(1);
        eachTick?.();
    }
}

/** Until the dark has stopped, and a little longer. */
function runRush(engine: GameEngine, eachTick?: () => void): void {
    for (let i = 0; i < 120 && getNightfall(engine)!.rush; i++) step(engine, 1, eachTick);
    expect(getNightfall(engine)!.rush).toBeNull();
    step(engine, 5);
}

describe('edge rush', () => {
    it('stops where it should, and puts out what it passes or stops right in front of', () => {
        const { engine } = setup();
        step(engine, 2);
        const plan = planEdgeRush(engine, SPEC)!;
        expect(plan).toMatchObject({ fromPx: START, toPx: TO, lights: LIGHTS.slice(0, 2) });
        expect(startEdgeRush(engine, SPEC)).toBe(true);
        // One at a time, and nothing throws it back while it rolls.
        expect(startEdgeRush(engine, SPEC)).toBe(false);
        expect(pushDarkEdge(engine, 40, 1)).toBe(false);
        step(engine, 5);
        const { rush } = getNightfall(engine)!;
        expect(rush).toMatchObject({ fromPx: START, toPx: TO });
        expect(rush!.progress).toBeGreaterThan(0);
        expect(rush!.progress).toBeLessThan(1);
        runRush(engine);
        expect(engine.getDarkEdge()).toEqual({ axis: 'y', atPx: TO });
        expect(listBurningLights(engine)).toEqual(LIGHTS.slice(2));
        expect(getBattleVariable(engine, 'dead')).toBe(2);
    });

    it('carries heroes and its source along, smoothly and unhurt, and leaves the rest alone', () => {
        const { engine, hero, source } = setup();
        // Right in front of the edge: pushed off, not thrown.
        const close = addHero(engine, { x: 300, y: START + 1 }, 'p2');
        const beyond = addHero(engine, { x: 580, y: 500 }, 'p3');
        const behind = addHero(engine, { x: 140, y: 20 }, 'p4');
        const foe = placeTargetDummy(engine, { x: 420, y: 100 }, 'foe');
        const hp = hero.hp;
        step(engine, 1);
        startEdgeRush(engine, SPEC);
        let lastY = close.y;
        let farthest = 0;
        runRush(engine, () => {
            farthest = Math.max(farthest, close.y - lastY);
            lastY = close.y;
        });
        expect(hero).toMatchObject({ x: 500, y: expect.closeTo(CARRIED_TO), hp });
        expect(close.y).toBeCloseTo(CARRIED_TO);
        expect(farthest).toBeLessThan(15);
        expect(source.y).toBeCloseTo(TO + SPEC.rideAheadPx);
        expect(source.hp).toBe(source.maxHp);
        expect(beyond.y).toBe(500);
        expect(behind.y).toBe(20);
        expect(foe.y).toBe(100);
    });

    it('leaves a hero behind at a pillar, hurt once and never inside it', () => {
        const { engine } = setup();
        const stopped = addHero(engine, { x: (PILLAR.col + 0.5) * CELL_SIZE, y: 100 }, 'p2');
        const hp = stopped.hp;
        step(engine, 1);
        startEdgeRush(engine, SPEC);
        runRush(engine, () => expect(engine.terrainManager!.isPassable(stopped.x, stopped.y)).toBe(true));
        expect(stopped.hp).toBe(hp - SPEC.blockedDamage);
        expect(stopped.y).toBeLessThan(PILLAR.row * CELL_SIZE);
        expect(stopped.y).toBeGreaterThan(PILLAR.row * CELL_SIZE - 5);
    });

    it('does what its plan says', () => {
        const { engine } = setup();
        addHero(engine, { x: (PILLAR.col + 0.5) * CELL_SIZE, y: 100 }, 'p2');
        addHero(engine, { x: 580, y: 500 }, 'p3');
        step(engine, 1);
        const plan = planEdgeRush(engine, SPEC)!;
        expect(plan.landings.map((l) => l.stopped).sort()).toEqual([false, true]);
        startEdgeRush(engine, SPEC);
        runRush(engine);
        for (const { unitId, x, y } of plan.landings) {
            const unit = engine.getUnit(unitId)!;
            expect(unit.x).toBeCloseTo(x);
            expect(unit.y).toBeCloseTo(y);
        }
    });

    it('ends the walk of a hero it carries', () => {
        const { engine, hero } = setup();
        step(engine, 1);
        hero.setMovement([{ col: 12, row: 1 }], undefined, engine.gameTick, { x: 500, y: 60 });
        startEdgeRush(engine, SPEC);
        runRush(engine);
        expect(hero.walkIntent).toBeNull();
        expect(hero.y).toBeCloseTo(CARRIED_TO);
    });

    it('ends the dash of a hero it carries', () => {
        const { engine, hero } = setup();
        step(engine, 1);
        executeUnitAbility(hero, Dash, [], engine);
        step(engine, 1);
        startEdgeRush(engine, SPEC);
        runRush(engine);
        expect(hero.activeAbilities.some((a) => a.abilityId === DASH_ID)).toBe(false);
        expect(hero.y).toBeCloseTo(CARRIED_TO);
        const { x } = hero;
        step(engine, 30);
        expect(hero.x).toBe(x);
    });

    it('takes a chained hero to the end of the chain, and does not hurt them there', () => {
        const { engine, hero } = setup();
        const stake = placeTargetDummy(engine, { x: 560, y: 170 }, 'stake');
        chainUnit(engine, hero, {
            anchorUnitId: stake.id,
            sourceUnitId: SPEC.sourceUnitId,
            abilityId: 'test_chain',
            lengthPx: 100,
            startedAt: engine.gameTime,
            expiresAt: null,
        });
        const hp = hero.hp;
        step(engine, 1);
        expect(planEdgeRush(engine, SPEC)!.landings).toEqual([{ unitId: hero.id, x: 500, y: expect.closeTo(250), stopped: false }]);
        startEdgeRush(engine, SPEC);
        runRush(engine);
        expect(hero.y).toBeCloseTo(250);
        expect(hero.hp).toBe(hp);
    });

    it('holds the clock of the stage', () => {
        const { engine } = setup();
        step(engine, 2);
        startEdgeRush(engine, SPEC);
        const { clock } = findNightfallState(engine)!;
        step(engine, 10);
        expect(findNightfallState(engine)!.rush).not.toBeNull();
        expect(findNightfallState(engine)!.clock).toBe(clock);
        runRush(engine);
        expect(findNightfallState(engine)!.clock).toBeGreaterThan(clock);
    });

    it('goes on the same after a save in the middle of it', () => {
        const { engine, hero } = setup();
        const stopped = addHero(engine, { x: (PILLAR.col + 0.5) * CELL_SIZE, y: 100 }, 'p2');
        step(engine, 1);
        startEdgeRush(engine, SPEC);
        // Past the moment the pillar stops the second hero.
        step(engine, 22);
        expect(findNightfallState(engine)!.rush!.leftBehind).toEqual([stopped.id]);

        const json = JSON.parse(JSON.stringify(engine.toJSON()));
        const grid = new TerrainGrid(GRID, GRID, CELL_SIZE, TerrainType.Grass);
        grid.set(PILLAR.col, PILLAR.row, TerrainType.Rock);
        const restored = GameEngine.fromJSON(json, TINY_BATTLE_PLAYER_ID, new TerrainManager(grid), { inferMissingOrderPause: false });
        engines.push(restored);
        expect(restored.directorManager.toJSON()).toEqual(engine.directorManager.toJSON());

        for (const e of [engine, restored]) runRush(e);
        expect(getNightfall(restored)).toEqual(getNightfall(engine));
        expect(restored.getDarkEdge()).toEqual(engine.getDarkEdge());
        for (const { id } of [hero, stopped]) {
            const { x, y, hp } = engine.getUnit(id)!;
            expect(restored.getUnit(id)).toMatchObject({ x, y, hp });
        }
    });
});
