import { describe, expect, it } from 'vitest';
import {
    buildTinyBattleEngine,
    spawnTinyPlayerUnit,
    TINY_BATTLE_PLAYER_ID,
} from '../testing/harness/buildTinyBattleEngine';
import { TerrainType } from '../terrain/TerrainType';
import { SHIELD_BUFF_TYPE, type ShieldBuff } from '../buffs/ShieldBuff';
import { WORD_COMMAND_PET_DEF_ID, WORD_COMMAND_SHIELD_HP } from '../card_defs/08_light_core/0807_WordCommand/0807Constants';
import { peekPetState } from '../game/units/components/petComponent';
import { nearestEdgeDirection, pickTileTowardNearestEdge } from '../game/units/spawning/towardNearestEdge';
import { getKeywordsFromResearch } from '../../../researchTrees/evaluator';
import { LIGHT_NODE_CORE, LIGHT_NODE_WORD_COMMAND, LIGHT_TREE_ID } from '../../../researchTrees/trees/light';
import { keywordGlossaryEntries } from '../abilities/keywords/keywordRegistry';
import { applyCharacterKeywordsAtMissionStart } from './applyCharacterKeywords';
import {
    CHARACTER_KEYWORDS,
    LANTERNITE_AFFINITY_PET_COUNT,
    LANTERNITE_AFFINITY_RING_RADIUS_PX,
} from './characterKeywords';
import type { GameEngine } from '../game/GameEngine';
import type { Unit } from '../game/units/Unit';

const CELL = 40;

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

function tinyEngine(): GameEngine {
    return buildTinyBattleEngine({ gridW: 20, gridH: 20, localPlayerId: TINY_BATTLE_PLAYER_ID });
}

function friendsOf(engine: GameEngine, owner: Unit): Unit[] {
    return engine.units.filter((u) => {
        const state = peekPetState(u);
        return state?.ownerUnitId === owner.id && state.defId === WORD_COMMAND_PET_DEF_ID;
    });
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

    it('starts the owner with shielded bound Lanternites on opposite sides of them', () => {
        const engine = tinyEngine();
        const player = playerAt(engine, 10, 10);
        applyCharacterKeywordsAtMissionStart(engine, [{ unit: player, keywords: ['lanterniteAffinity'] }]);
        const pets = friendsOf(engine, player);
        expect(pets).toHaveLength(LANTERNITE_AFFINITY_PET_COUNT);
        for (const pet of pets) {
            expect(pet.teamId).toBe(player.teamId);
            expect(Math.hypot(pet.x - player.x, pet.y - player.y)).toBeCloseTo(LANTERNITE_AFFINITY_RING_RADIUS_PX);
            const shield = pet.buffs.find((b) => b._type === SHIELD_BUFF_TYPE) as ShieldBuff | undefined;
            expect(shield?.remainingHp).toBe(WORD_COMMAND_SHIELD_HP);
        }
        expect(pets.reduce((sum, p) => sum + p.x - player.x, 0)).toBeCloseTo(0);
        expect(pets.reduce((sum, p) => sum + p.y - player.y, 0)).toBeCloseTo(0);
    });

    it('nudges a friend off a wall or another unit, without crossing the wall', () => {
        const engine = tinyEngine();
        const player = playerAt(engine, 10, 10);
        // A wall down the whole map on the right, and another player where the left friend would stand.
        for (let row = 0; row < 20; row++) engine.terrainManager!.grid.set(12, row, TerrainType.Rock);
        const other = playerAt(engine, 8, 10, 'other');
        applyCharacterKeywordsAtMissionStart(engine, [{ unit: player, keywords: ['lanterniteAffinity'] }]);
        const pets = friendsOf(engine, player);
        expect(pets).toHaveLength(LANTERNITE_AFFINITY_PET_COUNT);
        const cells = [player, other, ...pets].map(cellOf);
        expect(new Set(cells.map((c) => `${c.col},${c.row}`)).size).toBe(cells.length);
        for (const pet of pets) {
            expect(engine.terrainManager!.isPassable(pet.x, pet.y)).toBe(true);
            expect(cellOf(pet).col).toBeLessThan(12);
        }
    });

    it('gives each owner their own friends, and none without the keyword', () => {
        const engine = tinyEngine();
        const a = playerAt(engine, 0, 0, 'a'); // map corner
        const b = playerAt(engine, 1, 0, 'b');
        const c = playerAt(engine, 10, 10, 'c');
        applyCharacterKeywordsAtMissionStart(engine, [
            { unit: a, keywords: ['lanterniteAffinity'] },
            { unit: b, keywords: ['lanterniteAffinity'] },
            { unit: c, keywords: [] },
        ]);
        expect([a, b, c].map((u) => friendsOf(engine, u).length))
            .toEqual([LANTERNITE_AFFINITY_PET_COUNT, LANTERNITE_AFFINITY_PET_COUNT, 0]);
        const cells = engine.units.map(cellOf);
        expect(new Set(cells.map((c2) => `${c2.col},${c2.row}`)).size).toBe(cells.length);
    });
});
