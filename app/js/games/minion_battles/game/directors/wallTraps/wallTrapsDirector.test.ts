/**
 * Wall Traps director on a real GameEngine, in a room with a wall down either side. The tests about when a slit is
 * announced move world time by hand and tick only the directors; the ones about arrows in the air run whole engine ticks.
 */
import { afterEach, describe, expect, it } from 'vitest';
// AbilityRegistry first (avoids the CastBehaviours import cycle).
import { registerAbilityForTest } from '../../../abilities/AbilityRegistry';
import type { AttackBlockedInfo } from '../../../abilities/Ability';
import { AbilityPhase } from '../../../abilities/abilityTimings';
import { defineAbility } from '../../../abilities/defineAbility';
import { createDirectionalBlockingArc } from '../../../abilities/shieldHelpers';
import { WALL_ARROW_ID } from '../../../card_defs/20_castle_traps/trapConstants';
import {
    buildTinyBattleEngine,
    placeTargetDummy,
    spawnTinyPlayerUnit,
    TINY_BATTLE_PLAYER_ID,
} from '../../../testing/harness/buildTinyBattleEngine';
import { resolveParallelOrderPause } from '../../../testing/runner/SimulationRunner';
import { CELL_SIZE, TerrainGrid } from '../../../terrain/TerrainGrid';
import { TerrainManager } from '../../../terrain/TerrainManager';
import { TerrainType } from '../../../terrain/TerrainType';
import { setBattleVariable } from '../../battleVariables';
import { cellCentre } from '../../boardPieces/boardView';
import { FIXED_DT } from '../../gameConstants';
import { GameEngine } from '../../GameEngine';
import type { Projectile } from '../../projectiles/Projectile';
import type { Unit } from '../../units/Unit';
import { REAL_TIME_WARNING_FACTOR } from '../../warningTime';
import { FLOOR_TRIGGERS_DIRECTOR } from '../floorTriggers/floorTriggersDirector';
import {
    WALL_TRAPS_DIRECTOR,
    type ArrowSlit,
    type SlitFacing,
    type WallTrapArrow,
    type WallTrapShot,
    type WallTrapsDirectorConfig,
    type WallTrapsState,
    type WallTrapVolley,
} from './wallTrapsDirector';

const COLS = 16;
const ROWS = 10;
/** The columns that are wall from top to bottom; open floor between them. */
const WEST_WALL = 2;
const EAST_WALL = 13;
const OPEN_COLS = EAST_WALL - WEST_WALL - 1;
const LANE = 4;
/** Off every line of fire. */
const FAR = cellCentre({ col: 6, row: 1 });

const ID = 'slits';
const CUE = 'cue';
const START = 'start';
const STOP = 'stop';
const TEST_SHIELD_ID = 'wall_traps_test_shield';

const ARROW: WallTrapArrow = { abilityId: WALL_ARROW_ID, damage: 3, creatureDamage: 7, speed: 400, radius: 5, warnSec: 1 };
const SLIT: ArrowSlit = { col: EAST_WALL, row: LANE, facing: 'west' };
const ON_CUE: WallTrapVolley = { id: 'cued', slits: [SLIT], cue: { kind: 'variable', variable: CUE } };
const slitsInRows = (rows: readonly number[]): ArrowSlit[] => rows.map((row) => ({ ...SLIT, row }));

const engines: GameEngine[] = [];
afterEach(() => {
    for (const engine of engines.splice(0)) engine.destroy();
});

function makeRoom(realTime = false): GameEngine {
    const engine = buildTinyBattleEngine({
        gridW: COLS,
        gridH: ROWS,
        localPlayerId: TINY_BATTLE_PLAYER_ID,
        battleRules: { realTime },
    });
    engines.push(engine);
    for (let row = 0; row < ROWS; row++) {
        for (const col of [WEST_WALL, EAST_WALL]) engine.terrainManager!.replaceFloorTile(col, row, TerrainType.Rock);
    }
    return engine;
}

function addSlits(engine: GameEngine, volleys: readonly WallTrapVolley[], config: Partial<WallTrapsDirectorConfig> = {}): void {
    engine.directorManager.add({ type: 'wallTraps', id: ID, arrow: ARROW, volleys, ...config });
}

function setup(
    volleys: readonly WallTrapVolley[] = [ON_CUE],
    config: Partial<WallTrapsDirectorConfig> = {},
    heroAt: { x: number; y: number } = FAR,
): { engine: GameEngine; hero: Unit } {
    const engine = makeRoom();
    const hero = spawnTinyPlayerUnit(engine, { playerId: TINY_BATTLE_PLAYER_ID, ...heroAt, abilities: [] });
    addSlits(engine, volleys, config);
    return { engine, hero };
}

const stateOf = (engine: GameEngine): WallTrapsState => engine.directorManager.getState(ID, WALL_TRAPS_DIRECTOR)!;
const shotsOf = (engine: GameEngine): WallTrapShot[] => stateOf(engine).shots;
const lost = (unit: Unit): number => unit.maxHp - unit.hp;

/** Tick only the directors for `seconds` of world time. Returns the shots announced meanwhile, in order. */
function advance(engine: GameEngine, seconds: number): WallTrapShot[] {
    const announced: WallTrapShot[] = [];
    for (let i = 0; i < Math.round(seconds / FIXED_DT); i++) {
        engine.gameTime += FIXED_DT;
        engine.directorManager.tick(FIXED_DT);
        announced.push(...structuredClone(shotsOf(engine).filter((s) => s.announcedAt === engine.gameTime)));
    }
    return announced;
}

/** Whole engine ticks. */
function step(engine: GameEngine, seconds: number): void {
    for (let i = 0; i < Math.round(seconds / FIXED_DT); i++) {
        resolveParallelOrderPause(engine);
        engine.stepSimulationFixedTicks(1);
    }
}

/** Set off `ON_CUE` and run whole ticks until its arrow is in the air. */
function shoot(engine: GameEngine): Projectile {
    setBattleVariable(engine, CUE, 1);
    step(engine, ARROW.warnSec + 3 * FIXED_DT);
    expect(engine.projectiles).toHaveLength(1);
    return engine.projectiles[0]!;
}

function expectTimes(actual: readonly number[], expected: readonly number[]): void {
    expect(actual).toHaveLength(expected.length);
    // An announcement comes with the first tick at or after its time.
    actual.forEach((at, i) => expect(Math.abs(at - expected[i]!)).toBeLessThan(1.5 * FIXED_DT));
}

describe('wall traps: on a beat', () => {
    const beat = (id: string, everySec: number, firstSec?: number): WallTrapVolley => ({
        id,
        slits: [SLIT],
        cue: { kind: 'beat', everySec, ...(firstSec !== undefined ? { firstSec } : {}) },
    });

    it('goes off every so often, each volley from its own first time', () => {
        const { engine } = setup([beat('a', 2), beat('b', 2, 0.5)]);
        const shots = advance(engine, 5);
        const timesOf = (id: string): number[] => shots.filter((s) => s.volleyId === id).map((s) => s.announcedAt);
        expectTimes(timesOf('a'), [0, 2, 4]);
        expectTimes(timesOf('b'), [0.5, 2.5, 4.5]);
        for (const shot of shots) expect(shot.firesAt).toBeCloseTo(shot.announcedAt + ARROW.warnSec);
    });

    it('may be quicker than its own warning', () => {
        const { engine } = setup([beat('a', ARROW.warnSec / 2)]);
        expect(advance(engine, 3 * ARROW.warnSec - 0.1)).toHaveLength(6);
        expect(shotsOf(engine).length).toBeGreaterThan(1);
    });

    it('never drifts', () => {
        const every = 0.7;
        const { engine } = setup([beat('a', every)]);
        const times = advance(engine, 100).map((s) => s.announcedAt);
        expect(times.length).toBeGreaterThan(100);
        expectTimes(times, times.map((_, i) => i * every));
    });

    it('stands still while world time does, and does not bunch up after a gap', () => {
        const { engine } = setup([beat('a', 2)]);
        advance(engine, 1);
        const before = structuredClone(stateOf(engine));
        for (let i = 0; i < 300; i++) engine.directorManager.tick(0);
        expect(stateOf(engine)).toEqual(before);

        // Three beats go by in one go: they come to one volley, and the next one is on the beat again.
        engine.gameTime = 7.5;
        expectTimes(advance(engine, 3).map((s) => s.announcedAt), [7.5, 8, 10]);
    });
});

describe('wall traps: on a cue', () => {
    it('goes off once each time its variable rises', () => {
        const { engine } = setup([{ ...ON_CUE, slits: slitsInRows([3, 4, 5]) }]);
        expect(advance(engine, 1)).toEqual([]);
        setBattleVariable(engine, CUE, 1);
        const shots = advance(engine, 5);
        expect(shots.map((s) => s.y)).toEqual([3, 4, 5].map((row) => cellCentre({ col: 0, row }).y));
        expect(new Set(shots.map((s) => s.announcedAt)).size).toBe(1);
        expect(shotsOf(engine)).toEqual([]);

        setBattleVariable(engine, CUE, 0);
        expect(advance(engine, 1)).toEqual([]);
        setBattleVariable(engine, CUE, 1);
        expect(advance(engine, 1)).toHaveLength(3);
    });

    it('does not take what its variable stood at to begin with for a rise', () => {
        const engine = makeRoom();
        setBattleVariable(engine, CUE, 4);
        addSlits(engine, [ON_CUE]);
        expect(advance(engine, 1)).toEqual([]);
    });

    it('announces its slits one after another, and drops a cue until the last arrow is off', () => {
        const staggerSec = 0.4;
        const { engine } = setup([{ ...ON_CUE, slits: slitsInRows([3, 4, 5]), staggerSec }]);
        setBattleVariable(engine, CUE, 1);
        const shots = advance(engine, 0.5);
        const from = shots[0]!.announcedAt;
        setBattleVariable(engine, CUE, 2);
        shots.push(...advance(engine, 1));
        // The first arrow has gone, the last one has not.
        expect(shotsOf(engine).length).toBeLessThan(3);
        setBattleVariable(engine, CUE, 3);
        shots.push(...advance(engine, 3));
        expectTimes(shots.map((s) => s.announcedAt), [from, from + staggerSec, from + 2 * staggerSec]);
        for (const shot of shots) expect(shot.firesAt).toBeCloseTo(shot.announcedAt + ARROW.warnSec);

        setBattleVariable(engine, CUE, 4);
        expect(advance(engine, 1)).toHaveLength(3);
    });

    it('shuffles its slits anew each time, every one of them once', () => {
        const rows = [2, 3, 4, 5, 6, 7];
        const staggerSec = 0.1;
        const playedBy = (shuffled: boolean): number[][] => {
            const { engine } = setup([{ ...ON_CUE, slits: slitsInRows(rows), staggerSec, shuffled }]);
            return [1, 2, 3, 4].map((value) => {
                setBattleVariable(engine, CUE, value);
                return advance(engine, 3).map((s) => Math.floor(s.y / CELL_SIZE));
            });
        };
        expect(playedBy(false)).toEqual([rows, rows, rows, rows]);
        const played = playedBy(true);
        for (const turns of played) expect([...turns].sort((a, b) => a - b)).toEqual(rows);
        expect(new Set(played.map((turns) => turns.join())).size).toBeGreaterThan(1);
        // Out of the battle's own seed.
        expect(playedBy(true)).toEqual(played);
    });

    it('hears a floor plate in the very tick somebody steps on it, when the floor comes first', () => {
        const engine = makeRoom();
        const hero = spawnTinyPlayerUnit(engine, { playerId: TINY_BATTLE_PLAYER_ID, ...FAR, abilities: [] });
        const plate = { col: 6, row: 6 };
        engine.directorManager.add({
            type: 'floorTriggers',
            id: 'floor',
            triggers: [{ id: 'plate', look: 'plate', area: { ...plate, cols: 1, rows: 1 }, effect: { kind: 'cue', variable: CUE }, resetSec: 3 }],
        });
        addSlits(engine, [ON_CUE]);
        advance(engine, 0.5);
        Object.assign(hero, cellCentre(plate));
        const [shot] = advance(engine, 0.5);
        expect(shot!.announcedAt).toBe(engine.directorManager.getState('floor', FLOOR_TRIGGERS_DIRECTOR)!.spent['plate']!.wentOffAt);
    });
});

describe('wall traps: start and stop', () => {
    const config = { startVariable: START, stopWhenVariable: STOP };
    const BEAT: WallTrapVolley = { id: 'beat', slits: [SLIT], cue: { kind: 'beat', everySec: 2, firstSec: 0.5 } };

    it('counts the first beat from the start, and ignores cues from before it', () => {
        const { engine } = setup([BEAT, ON_CUE], config);
        setBattleVariable(engine, CUE, 1);
        expect(advance(engine, 3)).toEqual([]);
        expect(stateOf(engine).startedAt).toBeNull();

        setBattleVariable(engine, START, 1);
        const shots = advance(engine, 1);
        expect(shots.map((s) => s.volleyId)).toEqual(['beat']);
        expectTimes([shots[0]!.announcedAt], [3.5]);
        setBattleVariable(engine, CUE, 2);
        expect(advance(engine, 0.5).map((s) => s.volleyId)).toEqual(['cued']);
    });

    it('announces nothing more once it is stopped, but shoots what it has announced', () => {
        const { engine } = setup([BEAT, { ...ON_CUE, slits: slitsInRows([3, 5]), staggerSec: 0.5 }], { stopWhenVariable: STOP });
        setBattleVariable(engine, CUE, 1);
        advance(engine, 0.2);
        expect(shotsOf(engine)).toHaveLength(1);
        setBattleVariable(engine, STOP, 1);
        expect(advance(engine, 5)).toEqual([]);
        expect(engine.projectiles).toHaveLength(1);
        expect(engine.directorManager.get(ID)!.finished).toBe(true);
    });
});

describe('wall traps: the line', () => {
    it.each<[SlitFacing, number, number]>([
        ['north', 0, -1],
        ['east', 1, 0],
        ['south', 0, 1],
        ['west', -1, 0],
    ])('starts at the edge of the wall and runs %s', (facing, dx, dy) => {
        const cell = { col: 7, row: LANE };
        const { engine } = setup([{ ...ON_CUE, slits: [{ ...cell, facing, reachTiles: 2 }] }]);
        engine.terrainManager!.replaceFloorTile(cell.col, cell.row, TerrainType.Rock);
        setBattleVariable(engine, CUE, 1);
        const [shot] = advance(engine, 0.1);
        const centre = cellCentre(cell);
        expect(shot!.x - centre.x).toBeCloseTo((dx * CELL_SIZE) / 2);
        expect(shot!.y - centre.y).toBeCloseTo((dy * CELL_SIZE) / 2);
        expect(Math.cos(shot!.angle)).toBeCloseTo(dx);
        expect(Math.sin(shot!.angle)).toBeCloseTo(dy);
        expect(shot!.length).toBe(2 * CELL_SIZE);
    });

    it('is as long as the way to the first wall or its reach, whichever is less', () => {
        const lengthWith = (slit: Partial<ArrowSlit>, change?: (terrain: TerrainManager) => void): number | undefined => {
            const { engine } = setup([{ ...ON_CUE, slits: [{ ...SLIT, ...slit }] }]);
            change?.(engine.terrainManager!);
            setBattleVariable(engine, CUE, 1);
            const shot = advance(engine, 0.1)[0];
            return shot && shot.length / CELL_SIZE;
        };
        const put = (tilesAway: number, type: TerrainType) => (terrain: TerrainManager) =>
            terrain.replaceFloorTile(EAST_WALL - tilesAway, LANE, type);
        expect(lengthWith({})).toBe(OPEN_COLS);
        expect(lengthWith({ reachTiles: 4 })).toBe(4);
        expect(lengthWith({ reachTiles: 100 })).toBe(OPEN_COLS);
        expect(lengthWith({}, put(4, TerrainType.Rock))).toBe(3);
        // The bars of a shut gate.
        expect(lengthWith({}, put(4, TerrainType.SealedFloor))).toBe(OPEN_COLS);
        // Nothing to announce with a rock right in front of it.
        expect(lengthWith({}, put(1, TerrainType.Rock))).toBeUndefined();
        // Out over the edge of the map.
        expect(lengthWith({ col: WEST_WALL })).toBe(WEST_WALL);
    });

    it('warns longer in real time, on the same beat', () => {
        const warningIn = (realTime: boolean): { warning: number; times: number[] } => {
            const engine = makeRoom(realTime);
            addSlits(engine, [{ id: 'beat', slits: [SLIT], cue: { kind: 'beat', everySec: 2 } }]);
            const shots = advance(engine, 3);
            return { warning: shots[0]!.firesAt - shots[0]!.announcedAt, times: shots.map((s) => s.announcedAt) };
        };
        const turnBased = warningIn(false);
        const realTime = warningIn(true);
        expect(turnBased.warning).toBeCloseTo(ARROW.warnSec);
        expect(realTime.warning).toBeCloseTo(ARROW.warnSec * REAL_TIME_WARNING_FACTOR);
        expect(realTime.times).toEqual(turnBased.times);
    });
});

describe('wall traps: the arrow', () => {
    const inLane = (col: number): { x: number; y: number } => cellCentre({ col, row: LANE });

    it('flies on time, through a shut gate, as far as its line went', () => {
        const { engine } = setup();
        engine.terrainManager!.replaceFloorTile(8, LANE, TerrainType.SealedFloor);
        setBattleVariable(engine, CUE, 1);
        step(engine, ARROW.warnSec - 2 * FIXED_DT);
        const shot = structuredClone(shotsOf(engine)[0]!);
        expect(engine.projectiles).toHaveLength(0);
        step(engine, 5 * FIXED_DT);
        const bolt = engine.projectiles[0]!;
        expect(shotsOf(engine)).toEqual([]);

        step(engine, shot.length / ARROW.speed + 0.2);
        expect(bolt.active).toBe(false);
        // The wall it ends at may stop it a step early.
        expect(Math.abs(shot.x - bolt.x - shot.length)).toBeLessThan(2);
        expect(bolt.y).toBeCloseTo(shot.y);
    });

    it('stops at a wall that has come up since it was announced', () => {
        const { engine } = setup();
        setBattleVariable(engine, CUE, 1);
        step(engine, ARROW.warnSec / 2);
        const wall = 8;
        engine.terrainManager!.replaceFloorTile(wall, LANE, TerrainType.Rock);
        step(engine, ARROW.warnSec / 2 + 3 * FIXED_DT);
        const bolt = engine.projectiles[0]!;
        step(engine, 2);
        expect(bolt.active).toBe(false);
        const face = (wall + 1) * CELL_SIZE;
        expect(bolt.x).toBeGreaterThanOrEqual(face);
        expect(bolt.x).toBeLessThan(face + 2);
    });

    it('hits a hero for one amount and a creature for another, and only the first in its way', () => {
        const { engine, hero } = setup([ON_CUE], {}, inLane(5));
        const creature = placeTargetDummy(engine, inLane(9));
        shoot(engine);
        step(engine, 2);
        expect(lost(creature)).toBe(ARROW.creatureDamage);
        expect(lost(hero)).toBe(0);

        Object.assign(creature, FAR);
        setBattleVariable(engine, CUE, 2);
        step(engine, ARROW.warnSec + 2);
        expect(lost(creature)).toBe(ARROW.creatureDamage);
        expect(lost(hero)).toBe(ARROW.damage);
        expect(engine.projectiles).toHaveLength(0);
    });

    it('flies past everybody on the side its slits are on, and hits their enemies behind them', () => {
        const { engine, hero } = setup([ON_CUE], { side: 'enemy' }, inLane(5));
        const creature = placeTargetDummy(engine, inLane(9));
        expect(creature.teamId).toBe('enemy');
        shoot(engine);
        step(engine, 2);
        expect(lost(creature)).toBe(0);
        expect(lost(hero)).toBe(ARROW.damage);
    });

    it('is blocked by a shield held towards the slit, with nobody to answer it', () => {
        const blocked: AttackBlockedInfo[] = [];
        registerAbilityForTest(
            defineAbility({
                id: TEST_SHIELD_ID,
                name: 'Test Shield',
                image: '',
                resourceCost: null,
                rechargeTurns: 0,
                prefireTime: 0,
                abilityTimings: [{ id: 'hold', start: 0, end: 60, abilityPhase: AbilityPhase.Active }],
                targets: [],
                getRange: () => null,
                getBlockingArc: createDirectionalBlockingArc({ blockDuration: 60 }),
                onBlockSuccess: (_engine, _defender, info) => blocked.push(info),
                getTooltipText: () => ['Blocks'],
            }),
        );
        const lostWithShieldTowards = (dx: number): number => {
            const { engine, hero } = setup([ON_CUE], {}, inLane(6));
            hero.activeAbilities.push({
                abilityId: TEST_SHIELD_ID,
                startTime: hero.localTime,
                targets: [{ type: 'pixel', position: { x: hero.x + dx, y: hero.y } }],
            });
            setBattleVariable(engine, CUE, 1);
            advance(engine, ARROW.warnSec + 0.1);
            const bolt = engine.projectiles[0]!;
            // Only the arrow moves: the shield stays up.
            for (let i = 0; i < 2 / FIXED_DT && bolt.active; i++) bolt.advance(FIXED_DT, engine);
            expect(bolt.active).toBe(false);
            expect(bolt.x).toBeGreaterThan(hero.x);
            return lost(hero);
        };
        expect(lostWithShieldTowards(100)).toBe(0);
        expect(blocked).toHaveLength(1);
        expect(blocked[0]!.sourceUnitId).toBeUndefined();
        expect(lostWithShieldTowards(-100)).toBe(ARROW.damage);
        expect(blocked).toHaveLength(1);
    });
});

describe('wall traps: checkpoint', () => {
    it('plays on the same with one arrow in the air, one announced and one still waiting its turn', () => {
        const inRow = (row: number): { x: number; y: number } => cellCentre({ col: 5, row });
        const { engine, hero } = setup(
            [
                { ...ON_CUE, slits: slitsInRows([3, 4, 5]), staggerSec: 1.2 },
                { id: 'beat', slits: slitsInRows([7]), cue: { kind: 'beat', everySec: 2 } },
            ],
            {},
            inRow(4),
        );
        const early = placeTargetDummy(engine, inRow(3), 'early');
        const late = placeTargetDummy(engine, inRow(5), 'late');
        setBattleVariable(engine, CUE, 1);
        step(engine, 1.4);
        expect(shotsOf(engine).filter((s) => s.volleyId === ON_CUE.id)).toHaveLength(1);
        expect(stateOf(engine).waiting).toHaveLength(1);
        expect(engine.projectiles.length).toBeGreaterThan(0);

        const terrain = new TerrainManager(new TerrainGrid(COLS, ROWS, CELL_SIZE, TerrainType.Grass));
        const json = JSON.parse(JSON.stringify(engine.toJSON()));
        const restored = GameEngine.fromJSON(json, TINY_BATTLE_PLAYER_ID, terrain, { inferMissingOrderPause: false });
        engines.push(restored);
        expect(restored.directorManager.toJSON()).toEqual(engine.directorManager.toJSON());

        const arrows = (each: GameEngine): number[][] => each.projectiles.map((p) => [p.x, p.y]);
        const hurt = (each: GameEngine): number[] => [early, hero, late].map(({ id }) => lost(each.getUnit(id)!));
        for (let i = 0; i < 40; i++) {
            for (const each of [engine, restored]) step(each, 0.1);
            expect(arrows(restored)).toEqual(arrows(engine));
            expect(hurt(restored)).toEqual(hurt(engine));
        }
        expect(restored.directorManager.toJSON()).toEqual(engine.directorManager.toJSON());
        expect(hurt(restored)).toEqual([ARROW.creatureDamage, ARROW.damage, ARROW.creatureDamage]);
    });
});
