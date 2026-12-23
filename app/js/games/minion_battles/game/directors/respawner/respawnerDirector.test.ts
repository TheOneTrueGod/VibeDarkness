/**
 * Respawner director on a real GameEngine. World time is moved by hand and only the director is ticked, so the
 * spawned units stand still and the waits can be read off exactly.
 */
import { describe, expect, it } from 'vitest';
import { getEnemyHealthMultiplier } from '../../../constants/enemyConstants';
import { CELL_SIZE, TerrainGrid } from '../../../terrain/TerrainGrid';
import { TerrainManager } from '../../../terrain/TerrainManager';
import { TerrainType } from '../../../terrain/TerrainType';
import { setBattleVariable } from '../../battleVariables';
import { cellCentre, unitCell } from '../../boardPieces/boardView';
import { GameEngine } from '../../GameEngine';
import { ROUND_DURATION } from '../../gameConstants';
import { resetGameObjectIdCounter } from '../../GameObject';
import { enemySpawnDefToSpawnDefinition } from '../../units/spawning/adapters';
import { spawnUnit } from '../../units/spawning/spawnUnit';
import type { Unit } from '../../units/Unit';
import type { RespawnerDirectorConfig } from './respawnerDirector';

const ID = 'nest';
const DT = 0.1;
const AT = { col: 10, row: 10 };
const TEMPLATE: RespawnerDirectorConfig['template'] = {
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
    return new TerrainManager(new TerrainGrid(20, 20, CELL_SIZE, TerrainType.Grass));
}

function makeEngine(config: Partial<RespawnerDirectorConfig> = {}, playerCount = 1): GameEngine {
    resetGameObjectIdCounter(1);
    const engine = new GameEngine();
    engine.prepareForNewGame({ localPlayerId: 'p1', randomSeed: 7, terrainManager: makeTerrain() });
    engine.enemyScalingPlayerCount = playerCount;
    engine.directorManager.add({ type: 'respawner', id: ID, template: TEMPLATE, at: AT, delayRounds: 1, ...config });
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

const alive = (engine: GameEngine): Unit[] => engine.units.filter((u) => u.isAlive());

function kill(unit: Unit): void {
    unit.hp = 0;
}

describe('Respawner director', () => {
    it('spawns at its cell after the delay, with a pulse', () => {
        const engine = makeEngine();
        advance(engine, ROUND_DURATION - 0.5);
        expect(alive(engine)).toHaveLength(0);
        advance(engine, 1);
        const [unit] = alive(engine);
        expect(unitCell(unit!)).toEqual(AT);
        expect(engine.effects.filter((e) => e.effectType === 'Pulse')).toHaveLength(1);
    });

    it('spawns the next one a full delay after a death, with a new id', () => {
        const engine = makeEngine({ firstDelayRounds: 0 });
        advance(engine, DT);
        const first = alive(engine)[0]!;
        advance(engine, ROUND_DURATION * 3);
        expect(alive(engine)).toEqual([first]);

        kill(first);
        advance(engine, ROUND_DURATION - 0.5);
        expect(alive(engine)).toHaveLength(0);
        advance(engine, 1);
        expect(alive(engine)).toHaveLength(1);
        expect(alive(engine)[0]!.id).not.toBe(first.id);
    });

    it('waits while world time stands still', () => {
        const engine = makeEngine();
        for (let i = 0; i < 500; i++) engine.directorManager.tick(0);
        expect(alive(engine)).toHaveLength(0);
    });

    it('uses the nearest open tile when its cell is taken', () => {
        const engine = makeEngine({
            firstDelayRounds: 0,
            maxAliveByPlayers: [{ minPlayers: 1, count: 2 }],
        });
        advance(engine, ROUND_DURATION + 1);
        const cells = alive(engine).map(unitCell);
        expect(cells).toHaveLength(2);
        expect(cells[0]).toEqual(AT);
        expect(cells[1]).not.toEqual(AT);
        expect(Math.max(Math.abs(cells[1]!.col - AT.col), Math.abs(cells[1]!.row - AT.row))).toBe(1);
    });

    it.each([
        [1, 1],
        [2, 1],
        [3, 2],
        [5, 2],
    ])('with %i players keeps %i alive', (players, expected) => {
        const engine = makeEngine(
            {
                firstDelayRounds: 0,
                maxAliveByPlayers: [
                    { minPlayers: 3, count: 2 },
                    { minPlayers: 1, count: 1 },
                ],
            },
            players,
        );
        advance(engine, ROUND_DURATION * 4);
        expect(alive(engine)).toHaveLength(expected);
    });

    it('with round-start timing, fills every free slot as the next round starts', () => {
        const engine = makeEngine({
            timing: 'roundStart',
            firstDelayRounds: 0,
            maxAliveByPlayers: [{ minPlayers: 1, count: 2 }],
        });
        advance(engine, DT);
        const first = alive(engine);
        expect(first).toHaveLength(2);

        // Late in round 1, one after the other: both are back as round 2 starts.
        advance(engine, ROUND_DURATION - 3);
        kill(first[0]!);
        advance(engine, 1);
        kill(first[1]!);
        advance(engine, 1.5);
        expect(alive(engine)).toHaveLength(0);
        advance(engine, 0.6);
        expect(alive(engine)).toHaveLength(2);
    });

    it('with a summoner, rises beside it wherever it stands, and never without one', () => {
        const engine = makeEngine({ at: undefined, summonerCharacterId: 'slime', timing: 'roundStart', firstDelayRounds: 0 });
        advance(engine, 1);
        expect(alive(engine)).toHaveLength(0);

        const summoner = spawnUnit(engine, {
            ...enemySpawnDefToSpawnDefinition({ ...TEMPLATE, characterId: 'slime', unitId: undefined }),
            placement: { kind: 'nearestOpenTo', ...cellCentre({ col: 4, row: 4 }) },
        })[0]!;
        const wolves = () => alive(engine).filter((u) => u.id !== summoner.id);
        advance(engine, DT);
        const first = wolves()[0]!;
        expect(Math.hypot(first.x - summoner.x, first.y - summoner.y)).toBeLessThan(2 * CELL_SIZE);

        // Moved, saved and restored: the next one comes to where it is now.
        Object.assign(summoner, cellCentre({ col: 15, row: 15 }));
        const json = JSON.parse(JSON.stringify(engine.toJSON()));
        const restored = GameEngine.fromJSON(json, 'p1', makeTerrain(), { inferMissingOrderPause: false });
        kill(restored.getUnit(first.id)!);
        advance(restored, ROUND_DURATION);
        const next = alive(restored).filter((u) => u.id !== summoner.id);
        expect(next).toHaveLength(1);
        expect(Math.hypot(next[0]!.x - summoner.x, next[0]!.y - summoner.y)).toBeLessThan(2 * CELL_SIZE);

        // With the summoner dead, no more come.
        kill(next[0]!);
        kill(restored.getUnit(summoner.id)!);
        advance(restored, ROUND_DURATION * 2);
        expect(alive(restored)).toHaveLength(0);
    });

    it('keeps round-start timing through a checkpoint', () => {
        const engine = makeEngine({ timing: 'roundStart', firstDelayRounds: 0 });
        advance(engine, DT);
        const json = JSON.parse(JSON.stringify(engine.toJSON()));
        const restored = GameEngine.fromJSON(json, 'p1', makeTerrain(), { inferMissingOrderPause: false });
        advance(restored, ROUND_DURATION - 1);
        kill(alive(restored)[0]!);
        advance(restored, 1.5);
        expect(alive(restored)).toHaveLength(1);
    });

    it('scales health with the party as other enemy spawns do', () => {
        const engine = makeEngine({ firstDelayRounds: 0 }, 2);
        advance(engine, DT);
        expect(alive(engine)[0]!.maxHp).toBe(Math.round(TEMPLATE.hp! * getEnemyHealthMultiplier(2)));
    });

    it('counts only its own units, and one out of play keeps its slot', () => {
        const engine = makeEngine({ firstDelayRounds: 0 });
        engine.spawnUnit({
            characterId: TEMPLATE.characterId,
            abilities: [],
            teamId: 'enemy',
            placement: { kind: 'fixedWorld', ...cellCentre({ col: 2, row: 2 }) },
        });
        advance(engine, DT);
        expect(alive(engine)).toHaveLength(2);

        const own = alive(engine)[1]!;
        expect(engine.exileUnit(own, { reason: 'test' })).toBe(true);
        advance(engine, ROUND_DURATION * 2);
        expect(alive(engine)).toHaveLength(1);
    });

    it('drops a running wait when the hurry variable rises, once per rise', () => {
        const engine = makeEngine({ hurryVariable: 'wrong', hurrySeconds: 2 });
        advance(engine, 1);
        setBattleVariable(engine, 'wrong', 1);
        advance(engine, 1.5);
        expect(alive(engine)).toHaveLength(0);
        advance(engine, 1);
        expect(alive(engine)).toHaveLength(1);

        kill(alive(engine)[0]!);
        advance(engine, ROUND_DURATION - 0.5);
        expect(alive(engine)).toHaveLength(0);
    });

    it('never makes a short wait longer, and does not save up a rise', () => {
        const engine = makeEngine({ hurryVariable: 'wrong', hurrySeconds: 5 });
        advance(engine, ROUND_DURATION - 1);
        setBattleVariable(engine, 'wrong', 1);
        advance(engine, 1.5);
        expect(alive(engine)).toHaveLength(1);

        // Rises while its only slot is taken: the wait after this death is a full one.
        setBattleVariable(engine, 'wrong', 2);
        advance(engine, 1);
        kill(alive(engine)[0]!);
        advance(engine, ROUND_DURATION - 0.5);
        expect(alive(engine)).toHaveLength(0);
    });

    it('stops for good once the stop variable is set, and leaves the living alone', () => {
        const engine = makeEngine({ firstDelayRounds: 0, stopWhenVariable: 'over' });
        advance(engine, DT);
        setBattleVariable(engine, 'over', 1);
        advance(engine, DT);
        expect(alive(engine)).toHaveLength(1);
        expect(engine.directorManager.get(ID)!.finished).toBe(true);
        kill(alive(engine)[0]!);
        advance(engine, ROUND_DURATION * 2);
        expect(alive(engine)).toHaveLength(0);
    });

    it('keeps its wait, its units and a used rise through a checkpoint', () => {
        const restore = (from: GameEngine): GameEngine => {
            const json = JSON.parse(JSON.stringify(from.toJSON()));
            const restored = GameEngine.fromJSON(json, 'p1', makeTerrain(), { inferMissingOrderPause: false });
            expect(restored.directorManager.toJSON()).toEqual(from.directorManager.toJSON());
            return restored;
        };
        const engine = makeEngine({ firstDelayRounds: 0, hurryVariable: 'wrong', stopWhenVariable: 'over' });
        advance(engine, DT);
        // Used up while the slot is taken: counted again after the restore, it would cut the next wait short.
        setBattleVariable(engine, 'wrong', 1);
        advance(engine, DT);
        kill(alive(engine)[0]!);
        advance(engine, ROUND_DURATION / 2);

        const waiting = restore(engine);
        advance(waiting, ROUND_DURATION / 2 - 0.5);
        expect(alive(waiting)).toHaveLength(0);
        advance(waiting, 1);
        expect(alive(waiting)).toHaveLength(1);

        const full = restore(waiting);
        advance(full, ROUND_DURATION * 2);
        expect(alive(full)).toHaveLength(1);
    });
});
