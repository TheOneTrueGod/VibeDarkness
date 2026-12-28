import { describe, expect, it } from 'vitest';
import { GameEngine } from '../game/GameEngine';
import { resetGameObjectIdCounter } from '../game/GameObject';
import { DARK_AWAKENING } from './WorldOfDarkness/missions/001_dark_awakening';
import { TerrainGrid, CELL_SIZE } from '../terrain/TerrainGrid';
import { TerrainManager } from '../terrain/TerrainManager';
import { TerrainType } from '../terrain/TerrainType';
import { PLAYER_CHARACTER_ID } from '../game/units/unit_defs/unitDef';
import { CORE_ITEM_IDS } from '../character_defs/items';
import { COMMAND_CORE_TREE_ID } from '../../../researchTrees/trees/command_core';
import { createUnitFromSpawnConfig } from '../game/units/index';
import { resolveSpawnPlacementPositions } from '../game/units/spawning/spawnUnit';
import type { Unit } from '../game/units/Unit';
import type { AdminCharacterSnapshot } from '../game/admin/adminCommandTypes';
import { buildAdminJoinSpawnInput, spawnPlayerCharacterUnit } from './playerCharacterSpawn';

const STICK = '002';
const BASIC_CORE = '004';

/** Two items (a core and a weapon) plus research in a weapon tree and a core tree (which grants a pet). */
const EQUIPMENT = [CORE_ITEM_IDS.CommandCore, STICK];
const RAW_RESEARCH: Record<string, string[]> = {
    weapons: ['throw_rock', 'more_power'],
    [COMMAND_CORE_TREE_ID]: ['loyal_companion'],
};

function newEngine(gridW = 12, gridH = 12): GameEngine {
    resetGameObjectIdCounter(1);
    const engine = new GameEngine();
    engine.prepareForNewGame({
        localPlayerId: 'p1',
        randomSeed: 1,
        terrainManager: new TerrainManager(new TerrainGrid(gridW, gridH, CELL_SIZE, TerrainType.Grass)),
    });
    return engine;
}

function heroOf(engine: GameEngine): Unit {
    return engine.units.find((u) => u.characterId === PLAYER_CHARACTER_ID && u.isPlayerControlled())!;
}

/** Unit JSON without the parts that may legitimately differ between the two spawns. */
function comparableJson(unit: Unit): Record<string, unknown> {
    const json = structuredClone(unit.toJSON()) as Record<string, unknown>;
    delete json.id;
    delete json.x;
    delete json.y;
    return json;
}

describe('equipment abilities in battle', () => {
    const TORCH = '005';
    const STICK_CARD = '0103';
    const TORCH_CARD = '0601';
    const PUNCH = '0120';

    function spawnWithPicks(prepPrimaries: string[]): string[] {
        const { unit } = spawnPlayerCharacterUnit(
            newEngine(),
            { playerId: 'p1', name: 'P1', equippedItemIds: [BASIC_CORE, STICK, TORCH], prepPrimaries, knowsReactions: false },
            { x: 100, y: 100 },
            'initialGameSpawn',
        );
        return unit.abilities;
    }

    it('are granted even when the prep picks leave them out', () => {
        expect(spawnWithPicks(['0101'])).toEqual(['0101', STICK_CARD, PUNCH, TORCH_CARD]);
        expect(spawnWithPicks([TORCH_CARD, PUNCH, STICK_CARD])).toEqual([TORCH_CARD, PUNCH, STICK_CARD]);
    });

    it('drops picks of items no longer equipped', () => {
        expect(spawnWithPicks(['0101', 'throw_rock'])).not.toContain('throw_rock');
    });

    it('Dark Awakening disables the Torch, even when it was picked', () => {
        const engine = newEngine();
        DARK_AWAKENING.initializeGameState(engine, {
            playerUnits: [{ playerId: 'p1', name: 'P1', portraitId: 'warrior' }],
            localPlayerId: 'p1',
            eventBus: engine.eventBus,
            equippedItemsByPlayer: { p1: [BASIC_CORE, STICK, TORCH] },
            missionPrepLoadoutsByPlayer: { p1: ['0101', TORCH_CARD, STICK_CARD, PUNCH] },
        });
        expect(heroOf(engine).abilities).toEqual(['0101', STICK_CARD, PUNCH]);
    });
});

describe('spawnPlayerCharacterUnit', () => {
    it('builds the same unit as mission start for the same player', () => {
        const missionEngine = newEngine();
        DARK_AWAKENING.initializeGameState(missionEngine, {
            playerUnits: [{ playerId: 'p1', name: 'P1', portraitId: 'warrior' }],
            localPlayerId: 'p1',
            eventBus: missionEngine.eventBus,
            equippedItemsByPlayer: { p1: EQUIPMENT },
            playerResearchTreesByPlayer: { p1: RAW_RESEARCH },
        });
        const missionHero = heroOf(missionEngine);

        const engine = newEngine();
        const snapshot: AdminCharacterSnapshot = {
            characterId: 'char_1',
            name: 'P1',
            portraitId: 'warrior',
            equippedItemIds: EQUIPMENT,
            researchTrees: RAW_RESEARCH,
        };
        const input = {
            ...buildAdminJoinSpawnInput(snapshot, 'p1', engine),
            // The mission starts its characters at partial Hunger; match it so only the spawn path is compared.
            hungerStartFraction: DARK_AWAKENING.startingHungerFraction,
        };
        const { unit, keywords } = spawnPlayerCharacterUnit(
            engine,
            input,
            { x: missionHero.x, y: missionHero.y },
            'initialGameSpawn',
        );

        expect(engine.units).toContain(unit);
        expect(keywords).toEqual([]);
        expect(comparableJson(unit)).toEqual(comparableJson(missionHero));
        // The research pet came along too.
        const petsOf = (e: GameEngine) => e.units.filter((u) => u.teamId === 'player' && !u.isPlayerControlled());
        expect(petsOf(engine).length).toBe(petsOf(missionEngine).length);
        expect(petsOf(engine).length).toBeGreaterThan(0);

        missionEngine.destroy();
        engine.destroy();
    });
});

describe('buildAdminJoinSpawnInput', () => {
    it('drops research that is inactive for the equipped weapon', () => {
        const engine = newEngine();
        const input = buildAdminJoinSpawnInput(
            {
                characterId: 'char_1',
                name: 'Admin',
                portraitId: 'warrior',
                equippedItemIds: [BASIC_CORE, STICK],
                researchTrees: { weapons: ['throw_rock', 'more_power'], earth: ['x'] },
                researchNodeLevels: { weapons: { more_power: 2 }, earth: { x: 1 } },
            },
            'admin_p',
            engine,
        );
        expect(input.playerId).toBe('admin_p');
        expect(input.activeResearchTrees?.weapons).toEqual(['swing_stick']);
        expect(input.activeResearchTrees?.earth).toEqual(['x']);
        expect(input.activeResearchNodeLevels?.weapons).toEqual({});
        expect(input.activeResearchNodeLevels?.earth).toEqual({ x: 1 });
        expect(input.prepPrimaries).toBeUndefined();
        expect(input.temporaryBuffs).toBeUndefined();
        expect(input.hungerDelta).toBeUndefined();
        expect(input.knowsReactions).toBe(false);
        engine.destroy();
    });

    it('takes Reactions from the snapshot knowledge keys', () => {
        const engine = newEngine();
        const input = buildAdminJoinSpawnInput(
            {
                characterId: 'char_1',
                name: 'Admin',
                portraitId: 'warrior',
                equippedItemIds: [],
                researchTrees: {},
                knowledgeKeys: ['Reactions'],
            },
            'admin_p',
            engine,
        );
        expect(input.knowsReactions).toBe(true);
        engine.destroy();
    });
});

describe('nearestOpenTo placement', () => {
    /** 12x12 grass; the clicked cell (5,5) and (4,4) are rock, and a unit stands on (5,4). */
    function blockedEngine(): GameEngine {
        const engine = newEngine();
        const grid = engine.terrainManager!.grid;
        grid.set(5, 5, TerrainType.Rock);
        grid.set(4, 4, TerrainType.Rock);
        const blocker = createUnitFromSpawnConfig(
            {
                characterId: 'dark_wolf',
                name: 'Blocker',
                ...grid.gridToWorld(5, 4),
                teamId: 'enemy',
                ownerId: 'ai',
                abilities: [],
            },
            engine.eventBus,
            engine,
        );
        engine.addUnit(blocker, 'initialGameSpawn');
        return engine;
    }

    it('snaps a click on a wall to the nearest passable, unit-free cell centre in ring order', () => {
        const engine = blockedEngine();
        const grid = engine.terrainManager!.grid;
        const click = { x: 5 * CELL_SIZE + 3, y: 5 * CELL_SIZE + 7 };
        const [pos] = resolveSpawnPlacementPositions(engine, { kind: 'nearestOpenTo', ...click }, 1);
        // Ring 1 starts with the top row: (4,4) is rock, (5,4) holds a unit, so (6,4) is first.
        expect(pos).toEqual(grid.gridToWorld(6, 4));
        engine.destroy();
    });

    it('gives each unit of a stack its own tile and returns nothing when the radius holds no open cell', () => {
        const engine = blockedEngine();
        const grid = engine.terrainManager!.grid;
        const click = grid.gridToWorld(5, 5);
        const positions = resolveSpawnPlacementPositions(engine, { kind: 'nearestOpenTo', ...click }, 3);
        expect(positions).toEqual([grid.gridToWorld(6, 4), grid.gridToWorld(4, 6), grid.gridToWorld(5, 6)]);
        expect(
            resolveSpawnPlacementPositions(engine, { kind: 'nearestOpenTo', ...click, maxRadiusTiles: 0 }, 1),
        ).toEqual([]);
        engine.destroy();
    });

    it('is deterministic across two engines and consumes no RNG', () => {
        const a = blockedEngine();
        const b = blockedEngine();
        const click = { x: 5 * CELL_SIZE, y: 5 * CELL_SIZE };
        const fromA = resolveSpawnPlacementPositions(a, { kind: 'nearestOpenTo', ...click }, 2);
        const fromB = resolveSpawnPlacementPositions(b, { kind: 'nearestOpenTo', ...click }, 2);
        expect(fromA).toEqual(fromB);
        expect(a.generateRandomInteger(0, 1_000_000)).toBe(b.generateRandomInteger(0, 1_000_000));

        const [spawned] = a.spawnUnit({
            characterId: 'dark_wolf',
            teamId: 'enemy',
            abilities: [],
            placement: { kind: 'nearestOpenTo', ...click },
        });
        expect(spawned).toBeDefined();
        expect({ x: spawned!.x, y: spawned!.y }).toEqual(fromA[0]);
        a.destroy();
        b.destroy();
    });
});
