/**
 * Packs director on a real GameEngine. World time is moved by hand and only the director is ticked, so the units it
 * lets out stand still where they came out.
 */
import { describe, expect, it } from 'vitest';
import { CELL_SIZE, TerrainGrid } from '../../../terrain/TerrainGrid';
import { TerrainManager } from '../../../terrain/TerrainManager';
import { TerrainType } from '../../../terrain/TerrainType';
import { setBattleVariable } from '../../battleVariables';
import { cellCentre, unitCell } from '../../boardPieces/boardView';
import { GameEngine } from '../../GameEngine';
import { resetGameObjectIdCounter } from '../../GameObject';
import { enemySpawnDefToSpawnDefinition } from '../../units/spawning/adapters';
import { spawnUnit } from '../../units/spawning/spawnUnit';
import type { Unit } from '../../units/Unit';
import { PACKS_DIRECTOR, type PacksDirectorConfig } from './packsDirector';

const ID = 'drain';
const DT = 0.1;
const EVERY = 10;
const WARN = 2;
const HOLES = [
    { col: 4, row: 4 },
    { col: 14, row: 4 },
    { col: 24, row: 4 },
] as const;
const TEMPLATE: PacksDirectorConfig['template'] = {
    characterId: 'dark_wolf',
    name: 'Wolf',
    hp: 10,
    position: { x: 0, y: 0 },
    teamId: 'enemy',
    abilities: [],
    unitAITreeId: 'hunt',
    unitId: 'ignored',
};

function makeTerrain(): TerrainManager {
    return new TerrainManager(new TerrainGrid(30, 30, CELL_SIZE, TerrainType.Grass));
}

function makeEngine(config: Partial<PacksDirectorConfig> = {}, playerCount = 1): GameEngine {
    resetGameObjectIdCounter(1);
    const engine = new GameEngine();
    engine.prepareForNewGame({ localPlayerId: 'p1', randomSeed: 7, terrainManager: makeTerrain() });
    engine.enemyScalingPlayerCount = playerCount;
    engine.directorManager.add({
        type: 'packs',
        id: ID,
        template: TEMPLATE,
        holes: HOLES,
        size: [{ minPlayers: 1, count: 3 }],
        clock: { everySeconds: EVERY },
        warnSeconds: WARN,
        ...config,
    });
    return engine;
}

/** Advance world time by `seconds`, ticking the director. */
function advance(engine: GameEngine, seconds: number): void {
    const ticks = Math.round(seconds / DT);
    for (let i = 0; i < ticks; i++) {
        engine.gameTime += DT;
        engine.directorManager.tick(DT);
    }
}

const stateOf = (engine: GameEngine) => engine.directorManager.getState(ID, PACKS_DIRECTOR)!;
const enemies = (engine: GameEngine): Unit[] => engine.units.filter((u) => u.isAlive() && u.teamId === 'enemy');

function kill(unit: Unit): void {
    unit.hp = 0;
}

function addHero(engine: GameEngine, cell: { col: number; row: number }): Unit {
    const [hero] = spawnUnit(engine, {
        ...enemySpawnDefToSpawnDefinition({ ...TEMPLATE, teamId: 'player', unitId: undefined }),
        placement: { kind: 'nearestOpenTo', ...cellCentre(cell) },
    });
    hero!.ownerId = 'p1';
    return hero!;
}

/** The index of the hole a unit came out beside. */
function holeOf(unit: Unit): number {
    const { col, row } = unitCell(unit);
    return HOLES.findIndex((h) => Math.max(Math.abs(h.col - col), Math.abs(h.row - row)) <= 2);
}

function restore(from: GameEngine): GameEngine {
    const json = JSON.parse(JSON.stringify(from.toJSON()));
    const restored = GameEngine.fromJSON(json, 'p1', makeTerrain(), { inferMissingOrderPause: false });
    expect(restored.directorManager.toJSON()).toEqual(from.directorManager.toJSON());
    return restored;
}

describe('Packs director', () => {
    it.each([
        [1, 2],
        [2, 2],
        [3, 4],
    ])('with %i players sends %i in a pack', (players, expected) => {
        const engine = makeEngine(
            {
                size: [
                    { minPlayers: 3, count: 4 },
                    { minPlayers: 1, count: 2 },
                ],
            },
            players,
        );
        advance(engine, EVERY + 0.5);
        expect(enemies(engine)).toHaveLength(expected);
    });

    it('lies in wait in some of the holes, and comes out of each once, when a hero is near', () => {
        const engine = makeEngine({ clock: { whenNearPx: 2 * CELL_SIZE, ambushes: 2 }, size: [{ minPlayers: 1, count: 1 }] });
        advance(engine, 20);
        expect(enemies(engine)).toHaveLength(0);
        const lurking = stateOf(engine).lurking!.map(({ col }) => HOLES.findIndex((h) => h.col === col));
        expect(new Set(lurking).size).toBe(2);

        const restored = restore(engine);
        const hero = addHero(restored, { col: 1, row: 20 });
        const visit = (hole: number): void => {
            Object.assign(hero, cellCentre({ col: HOLES[hole]!.col, row: HOLES[hole]!.row + 1 }));
        };
        const empty = [0, 1, 2].find((i) => !lurking.includes(i))!;
        visit(empty);
        advance(restored, 5);
        expect(enemies(restored)).toHaveLength(0);

        visit(lurking[0]!);
        advance(restored, WARN - 0.5);
        expect(enemies(restored)).toHaveLength(0);
        advance(restored, 1);
        expect(enemies(restored).map(holeOf)).toEqual([lurking[0]]);
        advance(restored, 20);
        expect(enemies(restored)).toHaveLength(1);
    });

    it('cuts a pack to the room under the limit, skips one with none, and keeps the beat', () => {
        const engine = makeEngine({ maxAliveByPlayers: [{ minPlayers: 1, count: 4 }] });
        advance(engine, EVERY + 0.5);
        expect(enemies(engine)).toHaveLength(3);
        advance(engine, EVERY);
        expect(enemies(engine)).toHaveLength(4);
        advance(engine, EVERY);
        expect(enemies(engine)).toHaveLength(4);

        enemies(engine).forEach(kill);
        advance(engine, EVERY - 1);
        expect(enemies(engine)).toHaveLength(0);
        advance(engine, 1);
        expect(enemies(engine)).toHaveLength(3);
    });

    it('lets go of units that are dead or no longer enemies', () => {
        const engine = makeEngine();
        advance(engine, EVERY + 0.5);
        const [dead, turned, left] = enemies(engine);
        kill(dead!);
        turned!.teamId = 'player';
        advance(engine, DT);
        expect(stateOf(engine).alive).toEqual([left!.id]);
    });

    it('comes first after its first delay, then on its beat', () => {
        const engine = makeEngine({ clock: { everySeconds: EVERY, firstDelaySeconds: 3 } });
        advance(engine, 2.5);
        expect(enemies(engine)).toHaveLength(0);
        advance(engine, 1);
        expect(enemies(engine)).toHaveLength(3);
        advance(engine, EVERY - 1);
        expect(enemies(engine)).toHaveLength(3);
        advance(engine, 1);
        expect(enemies(engine)).toHaveLength(6);
    });

    it('stirs its holes before a pack comes, settling where', () => {
        const engine = makeEngine({ from: 'inTurn' });
        advance(engine, EVERY - WARN - 0.5);
        expect(stateOf(engine).stirring).toHaveLength(0);
        advance(engine, 1);
        const [pack] = stateOf(engine).stirring;
        expect(pack!.holes).toEqual([HOLES[0]]);
        expect(pack!.at - pack!.since).toBeCloseTo(WARN, 0);
        expect(enemies(engine)).toHaveLength(0);
        advance(engine, WARN);
        expect(stateOf(engine).stirring).toHaveLength(0);
        expect(enemies(engine).map(holeOf)).toEqual([0, 0, 0]);
    });

    it('brings a pack after each rise of its cue, several within one warning', () => {
        const engine = makeEngine({ clock: { cueVariable: 'bell', delaySeconds: WARN + 1 } });
        advance(engine, EVERY * 2);
        expect(enemies(engine)).toHaveLength(0);

        setBattleVariable(engine, 'bell', 1);
        advance(engine, 0.5);
        expect(stateOf(engine).stirring).toHaveLength(0);
        setBattleVariable(engine, 'bell', 2);
        advance(engine, 1);
        expect(stateOf(engine).stirring).toHaveLength(1);
        advance(engine, WARN + 1);
        expect(enemies(engine)).toHaveLength(6);
        advance(engine, EVERY);
        expect(enemies(engine)).toHaveLength(6);
    });

    it('warns in full even when the cue delay is shorter', () => {
        const engine = makeEngine({ clock: { cueVariable: 'bell' } });
        advance(engine, DT);
        setBattleVariable(engine, 'bell', 1);
        advance(engine, WARN - 0.5);
        expect(enemies(engine)).toHaveLength(0);
        advance(engine, 1);
        expect(enemies(engine)).toHaveLength(3);
    });

    it('waits for its start variable, and does not count earlier rises', () => {
        const engine = makeEngine({ clock: { cueVariable: 'bell' }, startVariable: 'go' });
        setBattleVariable(engine, 'bell', 1);
        advance(engine, EVERY);
        setBattleVariable(engine, 'go', 1);
        advance(engine, EVERY);
        expect(enemies(engine)).toHaveLength(0);
        setBattleVariable(engine, 'bell', 2);
        advance(engine, WARN + 0.5);
        expect(enemies(engine)).toHaveLength(3);
    });

    it('splits a pack over every hole', () => {
        const engine = makeEngine({ size: [{ minPlayers: 1, count: 6 }] });
        advance(engine, EVERY + 0.5);
        const holes = enemies(engine).map(holeOf);
        for (let i = 0; i < HOLES.length; i++) expect(holes.filter((h) => h === i)).toHaveLength(2);
        expect(new Set(enemies(engine).map((u) => JSON.stringify(unitCell(u)))).size).toBe(6);
    });

    it('takes one hole after another', () => {
        const engine = makeEngine({ from: 'inTurn', size: [{ minPlayers: 1, count: 1 }] });
        advance(engine, EVERY * (HOLES.length + 1) + 0.5);
        expect(enemies(engine).map(holeOf)).toEqual([0, 1, 2, 0]);
    });

    it('comes out of the hole farthest from every hero, or of any with none alive', () => {
        const engine = makeEngine({ from: 'farthest' });
        const near = addHero(engine, HOLES[2]);
        const other = addHero(engine, HOLES[1]);
        advance(engine, EVERY + 0.5);
        expect(enemies(engine).map(holeOf)).toEqual([0, 0, 0]);

        kill(near);
        kill(other);
        enemies(engine).forEach(kill);
        advance(engine, EVERY);
        const holes = enemies(engine).map(holeOf);
        expect(holes).toHaveLength(3);
        expect(new Set(holes).size).toBe(1);
    });

    it('stops for good, also for a pack that was stirring, and leaves who is out', () => {
        const engine = makeEngine({ stopWhenVariable: 'winch' });
        advance(engine, EVERY * 2 - 1);
        expect(stateOf(engine).stirring).toHaveLength(1);
        setBattleVariable(engine, 'winch', 1);
        advance(engine, EVERY * 2);
        expect(enemies(engine)).toHaveLength(3);
        expect(stateOf(engine).stirring).toHaveLength(0);
        expect(engine.directorManager.get(ID)!.finished).toBe(true);
    });

    it('plays on the same from a checkpoint before the start, while stirring and with units out', () => {
        const idle = restore(makeEngine({ startVariable: 'go', stopWhenVariable: 'winch', from: 'inTurn' }));
        advance(idle, EVERY);
        expect(enemies(idle)).toHaveLength(0);
        setBattleVariable(idle, 'go', 1);
        advance(idle, EVERY - 1);

        const stirring = restore(idle);
        expect(stateOf(stirring).stirring).toHaveLength(1);
        advance(stirring, 2);
        expect(enemies(stirring).map(holeOf)).toEqual([0, 0, 0]);

        const out = restore(stirring);
        advance(out, EVERY);
        expect(enemies(out).map(holeOf)).toEqual([0, 0, 0, 1, 1, 1]);

        setBattleVariable(out, 'winch', 1);
        advance(out, DT);
        const finished = restore(out);
        advance(finished, EVERY * 2);
        expect(enemies(finished)).toHaveLength(6);
    });

    it('keeps a cued pack that is not stirring yet through a checkpoint', () => {
        const engine = makeEngine({ clock: { cueVariable: 'bell', delaySeconds: WARN * 3 } });
        advance(engine, DT);
        setBattleVariable(engine, 'bell', 1);
        advance(engine, 1);
        const restored = restore(engine);
        advance(restored, WARN * 3);
        expect(enemies(restored)).toHaveLength(3);
        advance(restored, EVERY);
        expect(enemies(restored)).toHaveLength(3);
    });
});
