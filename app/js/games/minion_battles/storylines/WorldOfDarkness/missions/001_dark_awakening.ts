/**
 * Dark Awakening - Mission enemy and terrain definitions.
 *
 * Dark Wolves placed on the right side of the arena.
 * Terrain: Grassy open area with patches of thick grass, small stone outcrops,
 * and one large irregular rock formation in the center.
 */

import { BaseMissionDef, type InitializeGameStateParams } from '../../BaseMissionDef';
import type { GameEngine } from '../../../game/GameEngine';
import { throwTorchUtilityItem } from '../../../character_defs/items/utility/005_throw_torch';
import {
	EARLY_MISSION_STARTING_HUNGER_FRACTION,
} from '../earlyMissionFood';
import { ObjectiveType } from '../../objectiveTypes';
import { WOD_CH1_MAP_X_COL0, WOD_CH1_MAP_Y_ROW0 } from '../chapter1Map';
import type { BattleObjectiveDef, LevelEvent, SpecialTilePlacement } from '../../types';
import { ENEMY_DARK_WOLF } from '../../../constants/enemyConstants';
import { NINJUTSU_DISABLED } from '../../../game/ninjutsu/ninjutsuConfig';
import { chapter1Scripts } from '../../../../../storylines/worldOfDarkness/chapter1.script';
import { TerrainGrid, CELL_SIZE } from '../../../terrain/TerrainGrid';
import { TerrainType } from '../../../terrain/TerrainType';

/** Scraps gathered after surviving the first night. */
export const DARK_AWAKENING_VIGOR_REWARD = 2;
export const DARK_AWAKENING_METAL_REWARD = 2;

// Grid: 30 columns × 22 rows (40px cells)
const COLS = 30;
const ROWS = 22;
const WORLD_WIDTH = COLS * CELL_SIZE;
const WORLD_HEIGHT = ROWS * CELL_SIZE;

function createTerrain(): TerrainGrid {
	const grid = new TerrainGrid(COLS, ROWS, CELL_SIZE, TerrainType.Grass);

	// Large irregular rock formation in the center (~8×8, irregularly shaped)
	const bigRock: [number, number][] = [
		[17, 6], [18, 6], [19, 6],
		[16, 7], [17, 7], [18, 7], [19, 7], [20, 7],
		[16, 8], [17, 8], [18, 8], [19, 8], [20, 8], [21, 8],
		[16, 9], [17, 9], [18, 9], [19, 9], [20, 9], [21, 9],
		[16, 10], [17, 10], [18, 10], [19, 10], [20, 10],
		[16, 11], [17, 11], [18, 11], [19, 11], [20, 11],
		[17, 12], [18, 12], [19, 12],
	];
	for (const [c, r] of bigRock) grid.set(c, r, TerrainType.Rock);

	// Small rock patch — upper-left area (irregular 3×2)
	grid.set(4, 4, TerrainType.Rock);
	grid.set(5, 4, TerrainType.Rock);
	grid.set(4, 5, TerrainType.Rock);
	grid.set(5, 5, TerrainType.Rock);
	grid.set(6, 5, TerrainType.Rock);

	// Small rock patch — lower-right area (irregular 2×3)
	grid.set(24, 14, TerrainType.Rock);
	grid.set(25, 14, TerrainType.Rock);
	grid.set(24, 15, TerrainType.Rock);
	grid.set(25, 15, TerrainType.Rock);
	grid.set(25, 16, TerrainType.Rock);

	// Small rock patch — right side near enemies
	grid.set(27, 3, TerrainType.Rock);
	grid.set(28, 3, TerrainType.Rock);
	grid.set(28, 4, TerrainType.Rock);

	// Small, oddly shaped rocks — left side of the campfire (Campfire at col 13, row 10)
	// Create a few irregular stones just to the left and slightly above/below.
	grid.set(2, 9, TerrainType.Rock);
	grid.set(3, 9, TerrainType.Rock);
	grid.set(2, 10, TerrainType.Rock);
	grid.set(3, 10, TerrainType.Rock);
	grid.set(3, 11, TerrainType.Rock);
	grid.set(4, 11, TerrainType.Rock);

	// Thick grass patch — upper-left (irregular 3×3)
	grid.set(6, 2, TerrainType.ThickGrass);
	grid.set(7, 2, TerrainType.ThickGrass);
	grid.set(6, 3, TerrainType.ThickGrass);
	grid.set(7, 3, TerrainType.ThickGrass);
	grid.set(8, 3, TerrainType.ThickGrass);

	// Thick grass patch — lower-left (irregular 3×3)
	grid.set(7, 14, TerrainType.ThickGrass);
	grid.set(8, 14, TerrainType.ThickGrass);
	grid.set(7, 15, TerrainType.ThickGrass);
	grid.set(8, 15, TerrainType.ThickGrass);
	grid.set(8, 16, TerrainType.ThickGrass);

	// Thick grass patch — right side (irregular 2×3)
	grid.set(21, 4, TerrainType.ThickGrass);
	grid.set(22, 4, TerrainType.ThickGrass);
	grid.set(21, 5, TerrainType.ThickGrass);
	grid.set(22, 5, TerrainType.ThickGrass);
	grid.set(22, 6, TerrainType.ThickGrass);

	// Thick grass patch — lower-right (irregular 3×2)
	grid.set(22, 16, TerrainType.ThickGrass);
	grid.set(23, 16, TerrainType.ThickGrass);
	grid.set(22, 17, TerrainType.ThickGrass);
	grid.set(23, 17, TerrainType.ThickGrass);
	grid.set(24, 17, TerrainType.ThickGrass);

	// One rock along the top at the edge of the light (campfire at 13,10; radius 10) — half in, half out
	grid.set(12, 0, TerrainType.Rock);
	grid.set(13, 0, TerrainType.Rock);

	// Rocks along the new bottom edge (rows 20 and 21 after extending grid height)
	// Slightly irregular shapes near the center and right.
	grid.set(16, 20, TerrainType.Rock);
	grid.set(17, 20, TerrainType.Rock);
	grid.set(17, 21, TerrainType.Rock);

	grid.set(26, 20, TerrainType.Rock);
	grid.set(27, 20, TerrainType.Rock);
	grid.set(27, 21, TerrainType.Rock);

	return grid;
}

const ENEMIES = [
	{ ...ENEMY_DARK_WOLF, position: { x: 450, y: 370 }, unitAITreeId: 'hunt' },
	{ ...ENEMY_DARK_WOLF, position: { x: 530, y: 500 }, unitAITreeId: 'hunt' },
	{ ...ENEMY_DARK_WOLF, position: { x: 350, y: 600 }, unitAITreeId: 'hunt' },
];

const LEVEL_EVENTS: LevelEvent[] = [
	/** Halfway through round 1 / 2 (rounds are 10s each; see GameEngine ROUND_DURATION). */
	{
		type: 'spawnWave',
		trigger: { afterSeconds: 5 },
		spawns: [{ characterId: 'dark_wolf', spawnBehaviour: 'anywhere', inDarkness: true, spawnCount: 1, unitAITreeId: 'hunt' }],
		emittedByNpcId: '1',
	},
	{
		type: 'spawnWave',
		trigger: { afterSeconds: 15 },
		spawns: [{ characterId: 'dark_wolf', spawnBehaviour: 'anywhere', inDarkness: true, spawnCount: 1, unitAITreeId: 'hunt' }],
		emittedByNpcId: '1',
	},
	{
		type: 'spawnWave',
		trigger: { atRound: 2 },
		spawns: [{ characterId: 'dark_wolf', spawnBehaviour: 'anywhere', inDarkness: true, spawnCount: 2, unitAITreeId: 'hunt' }],
		emittedByNpcId: '1',
	},
	{
		type: 'spawnWave',
		trigger: { atRound: 3 },
		spawns: [{ characterId: 'dark_wolf', spawnBehaviour: 'anywhere', inDarkness: true, spawnCount: 2, unitAITreeId: 'hunt' }],
		emittedByNpcId: '1',
	},
	{
		type: 'victoryCheck',
		trigger: { afterRound: 3 },
		conditions: [{ type: 'eliminateAllEnemies' }],
		missionResult: 'victory',
	},
];

const BATTLE_OBJECTIVES: BattleObjectiveDef[] = [
	{
		id: 'survive_wolves',
		objectiveType: ObjectiveType.Survive,
		label: chapter1Scripts.dark_awakening.objectives.survive_wolves,
		toComplete: { type: 'atLeastRound', round: 3 },
	},
	{
		id: 'eliminate_enemies',
		objectiveType: ObjectiveType.EliminateAll,
		label: chapter1Scripts.dark_awakening.objectives.eliminate_enemies,
		requiresCompletedId: 'survive_wolves',
		toComplete: { type: 'eliminateAllEnemies' },
	},
];

/** Campfire slightly right of player spawn (5 HP). Defend point; destructible; emits light. */
const SPECIAL_TILES: SpecialTilePlacement[] = [
	{
		defId: 'Campfire',
		col: 13,
		row: 10,
		defendPoint: true,
		hp: 5,
		tags: { destructible: true },
		emitsLight: { lightAmount: 6, radius: 2.5 },
	},
];

const DARK_AWAKENING_SCRIPT = chapter1Scripts.dark_awakening;

/** Equipment that works in Dark Awakening: the Torch is disabled there (mission 2 introduces it). */
export function darkAwakeningEquipment(equipment: readonly string[]): string[] {
	return equipment.filter((id) => id !== throwTorchUtilityItem.id);
}

export class DarkAwakeningMission extends BaseMissionDef {
	missionId = 'dark_awakening';
	mapPosition = { x: WOD_CH1_MAP_X_COL0, y: WOD_CH1_MAP_Y_ROW0 };
	missionType = 'battle' as const;
	startingHungerFraction = EARLY_MISSION_STARTING_HUNGER_FRACTION;
	description = DARK_AWAKENING_SCRIPT.description;
	campaignId = 'world_of_darkness';
	name = DARK_AWAKENING_SCRIPT.name;
	completionRewards = {
		resourceDelta: {
			vigor: DARK_AWAKENING_VIGOR_REWARD,
			metal: DARK_AWAKENING_METAL_REWARD,
		},
		unlockItemTiers: [{ slot: 'weapon' as const, tier: 1 }],
	};
	worldWidth = WORLD_WIDTH;
	worldHeight = WORLD_HEIGHT;
	enemies = ENEMIES;
	levelEvents = LEVEL_EVENTS;
	battleObjectives = BATTLE_OBJECTIVES;
	createTerrain = createTerrain;
	specialTiles = SPECIAL_TILES;
	aiController = 'stateBased' as const;
	preMissionStory = DARK_AWAKENING_SCRIPT.preMissionStory;
	lightLevelEnabled = true;
	ninjutsuPools = { shadow: NINJUTSU_DISABLED };
	globalLightLevel = 0;
	/** Player spawn points: eight positions around the campfire in a square. */
	playerSpawnPoints = [
		{ col: 12, row: 9 },
		{ col: 13, row: 9 },
		{ col: 14, row: 9 },
		{ col: 12, row: 10 },
		{ col: 14, row: 10 },
		{ col: 12, row: 11 },
		{ col: 13, row: 11 },
		{ col: 14, row: 11 },
	];

	initializeGameState(engine: GameEngine, params: InitializeGameStateParams): void {
		super.initializeGameState(engine, {
			...params,
			equippedItemsByPlayer: Object.fromEntries(
				Object.entries(params.equippedItemsByPlayer ?? {}).map(([id, items]) => [id, darkAwakeningEquipment(items)]),
			),
		});
	}
}

/** Mission instance for use in MISSION_MAP and mission select. */
export const DARK_AWAKENING = new DarkAwakeningMission();
