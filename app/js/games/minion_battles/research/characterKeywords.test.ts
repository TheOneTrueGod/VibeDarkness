import { describe, expect, it } from 'vitest';
import {
    buildTinyBattleEngine,
    spawnTinyPlayerUnit,
    TINY_BATTLE_PLAYER_ID,
} from '../testing/harness/buildTinyBattleEngine';
import { TerrainType } from '../terrain/TerrainType';
import { LANTERNITE_NEST_CHARACTER_ID } from '../game/lanternite/lanternitePulse';
import { nearestEdgeDirection, pickTileTowardNearestEdge } from '../game/units/spawning/towardNearestEdge';
import { getKeywordsFromResearch } from '../../../researchTrees/evaluator';
import { LIGHT_NODE_CORE, LIGHT_NODE_WORD_COMMAND, LIGHT_TREE_ID } from '../../../researchTrees/trees/light';
import { keywordGlossaryEntries } from '../abilities/keywords/keywordRegistry';
import {
    applyCharacterKeywordsAtMissionStart,
    CHARACTER_KEYWORDS,
    LANTERNITE_AFFINITY_NEST_DISTANCE_TILES,
} from './characterKeywords';
import type { GameEngine } from '../game/GameEngine';
import type { Unit } from '../game/units/Unit';

const CELL = 40;
const D = LANTERNITE_AFFINITY_NEST_DISTANCE_TILES;

function cellOf(u: { x: number; y: number }): { col: number; row: number } {
    return { col: Math.floor(u.x / CELL), row: Math.floor(u.y / CELL) };
}

function playerAt(engine: GameEngine, col: number, row: number, playerId = TINY_BATTLE_PLAYER_ID): Unit {
    return spawnTinyPlayerUnit(engine, {
        playerId,
        x: col * CELL + CELL / 2,
        y: row * CELL + CELL / 2,
        abilities: [],
    });
}

function nests(engine: GameEngine): Unit[] {
    return engine.units.filter((u) => u.characterId === LANTERNITE_NEST_CHARACTER_ID);
}

describe('towardNearestEdge placement', () => {
    it('steps toward whichever edge is nearest', () => {
        expect(nearestEdgeDirection(20, 20, { col: 2, row: 10 })).toEqual({ dc: -1, dr: 0 });
        expect(nearestEdgeDirection(20, 20, { col: 17, row: 10 })).toEqual({ dc: 1, dr: 0 });
        expect(nearestEdgeDirection(20, 20, { col: 10, row: 1 })).toEqual({ dc: 0, dr: -1 });
        expect(nearestEdgeDirection(20, 20, { col: 10, row: 18 })).toEqual({ dc: 0, dr: 1 });
    });

    it('clamps inside the grid when the edge is closer than the distance', () => {
        expect(pickTileTowardNearestEdge(20, 20, { col: 1, row: 10 }, 3, () => true)).toEqual({ col: 0, row: 10 });
    });

    it('falls back to the nearest valid tile when the wanted one is blocked', () => {
        const blocked = new Set(['4,10']);
        const tile = pickTileTowardNearestEdge(20, 20, { col: 7, row: 10 }, 3, (c, r) => !blocked.has(`${c},${r}`));
        expect(tile).not.toBeNull();
        expect(Math.max(Math.abs(tile!.col - 4), Math.abs(tile!.row - 10))).toBe(1);
        expect(Math.hypot(tile!.col - 4, tile!.row - 10)).toBe(1);
    });

    it('returns null when no tile is valid', () => {
        expect(pickTileTowardNearestEdge(5, 5, { col: 2, row: 2 }, 3, () => false)).toBeNull();
    });
});

describe('Lanternite Affinity', () => {
    it('is granted by the Light Core Word: Command node', () => {
        expect(getKeywordsFromResearch({ [LIGHT_TREE_ID]: [LIGHT_NODE_CORE] })).not.toContain('lanterniteAffinity');
        expect(getKeywordsFromResearch({ [LIGHT_TREE_ID]: [LIGHT_NODE_CORE, LIGHT_NODE_WORD_COMMAND] }))
            .toContain('lanterniteAffinity');
    });

    it('has a reminder card wherever {Lanternite Affinity} appears', () => {
        const [entry] = keywordGlossaryEntries(['Lanternite Affinity']);
        expect(entry?.title).toBe(CHARACTER_KEYWORDS.lanterniteAffinity.displayName);
    });

    it('spawns a nest beside the spawn point, toward the nearest edge', () => {
        const engine = buildTinyBattleEngine({ gridW: 20, gridH: 20, localPlayerId: TINY_BATTLE_PLAYER_ID });
        const player = playerAt(engine, 4, 10);
        applyCharacterKeywordsAtMissionStart(engine, [{ unit: player, keywords: ['lanterniteAffinity'] }]);
        const [nest] = nests(engine);
        expect(nest).toBeDefined();
        expect(cellOf(nest)).toEqual({ col: 4 - D, row: 10 });
    });

    it('moves to the nearest open tile when the wanted tile is a wall or has a unit on it', () => {
        const engine = buildTinyBattleEngine({ gridW: 20, gridH: 20, localPlayerId: TINY_BATTLE_PLAYER_ID });
        const player = playerAt(engine, 10, 16); // bottom edge nearest → wanted tile (10, 19)
        engine.terrainManager!.grid.set(10, 16 + D, TerrainType.Rock);
        playerAt(engine, 10, 18, 'other'); // ring 1 tile straight above the wall
        applyCharacterKeywordsAtMissionStart(engine, [{ unit: player, keywords: ['lanterniteAffinity'] }]);
        const [nest] = nests(engine);
        const cell = cellOf(nest);
        expect([{ col: 9, row: 19 }, { col: 11, row: 19 }]).toContainEqual(cell);
        expect(engine.terrainManager!.isPassable(nest.x, nest.y)).toBe(true);
    });

    it('gives each owner their own nest, and none without the keyword', () => {
        const engine = buildTinyBattleEngine({ gridW: 20, gridH: 20, localPlayerId: TINY_BATTLE_PLAYER_ID });
        const a = playerAt(engine, 3, 5, 'a');
        const b = playerAt(engine, 16, 14, 'b');
        const c = playerAt(engine, 10, 10, 'c');
        applyCharacterKeywordsAtMissionStart(engine, [
            { unit: a, keywords: ['lanterniteAffinity'] },
            { unit: b, keywords: ['lanterniteAffinity'] },
            { unit: c, keywords: [] },
        ]);
        const cells = nests(engine).map(cellOf);
        expect(cells).toEqual([{ col: 0, row: 5 }, { col: 19, row: 14 }]);
    });
});
