/**
 * Pick the Orchard - the one mission of the optional chapter 3 food side quest. The party comes in
 * on the road at the orchard's south door (63_48) and picks an apple off every fruit tree: each Rock
 * trunk with a full ring of ThickGrass canopy holds one (`ORCHARD_APPLE_CELLS`). An apple is picked by
 * standing next to it for 2 s (`APPLE_ACTIVATION`, the Kennels' purify mechanic on a short timer) and
 * then it is gone. Picking every apple wins.
 *
 * Enemies rise out of the dark in four staged waves (`ORCHARD_WAVES`, one as each of rounds 1-4
 * starts): slimes, two husks, wolf pairs, lone wolves and about a dozen swarmlings. After that a lone
 * wolf and a lone swarmling rise every round (`ORCHARD_TRICKLE`) until the apples are in. A Thornbinder
 * already waits in the dark at the north end when the battle starts (`ORCHARD_THORNBINDER`), and two lone
 * Garden plants are rooted in the middle third of the orchard (`ORCHARD_GARDEN_NODES`).
 *
 * Quest-only: its own missionId and no Mission Map node (the quest bank is the map node).
 */

import { questScripts } from '../../../../../storylines/worldOfDarkness/quests.script';
import { SNAPJAW_ID, THORNSPITTER_ID } from '../../../card_defs/16_enemy_garden_heart/gardenHeartConstants';
import { ENEMY_DARK_WOLF, ENEMY_HUSK, ENEMY_SWARMLING, ENEMY_THORNBINDER } from '../../../constants/enemyConstants';
import type { GardenNodeSpec } from '../../../game/gardenHeart/gardenTreeLayouts';
import { SLIME } from '../../../game/units/dark_animals/slime';
import { TerrainType } from '../../../terrain/TerrainType';
import { ObjectiveType } from '../../objectiveTypes';
import { APPLE_TILE_DEFAULTS } from '../../specialTileDefs';
import type { LevelEvent, SpawnWaveEntry } from '../../types';
import { SEGMENT_63_48_ORCHARD } from '../MapSegments/castle/63_48_orchard';
import {
    castlePoi,
    castlePoiCell,
    castleRoomLayout,
    defineCastleMission,
    type CastleGroundedNodeTreeSpec,
    type CastlePlacedEnemySpec,
    type CastlePoiRef,
} from '../missions/castle/castleMission';
import { darknessSpawn, SWARMLING_STACK_SIZE, WOLF_STACK_SIZE } from '../missions/castle/castleSpawnPresets';

export const QUEST_CASTLE_ORCHARD_MISSION_ID = 'quest_castle_orchard';
export const ORCHARD_COLLECT_APPLES_OBJECTIVE_ID = 'collect_apples';

const SCRIPT = questScripts.quest_castle_orchard;
const ROOMS = [SEGMENT_63_48_ORCHARD.id];

type Cell = { col: number; row: number };

/**
 * Cells holding `centre` with a full ring of `ring` around it (all eight neighbours), in row order.
 * Edge cells never qualify.
 */
export function ringedCells(terrain: readonly (readonly TerrainType[])[], centre: TerrainType, ring: TerrainType): Cell[] {
    const cells: Cell[] = [];
    for (let row = 1; row < terrain.length - 1; row++) {
        for (let col = 1; col < terrain[row]!.length - 1; col++) {
            if (terrain[row]![col] !== centre) continue;
            const ringed = [-1, 0, 1].every((dr) =>
                [-1, 0, 1].every((dc) => (dr === 0 && dc === 0) || terrain[row + dr]?.[col + dc] === ring),
            );
            if (ringed) cells.push({ col, row });
        }
    }
    return cells;
}

/**
 * Mission-global cells of the apples: every fruit tree trunk (Rock) in a full 3x3 of ThickGrass. Read off
 * the terrain, so repainting the orchard moves them; the part-ringed trunks beside the road get none.
 */
export const ORCHARD_APPLE_CELLS: readonly Cell[] = ringedCells(
    SEGMENT_63_48_ORCHARD.terrain,
    TerrainType.Rock,
    TerrainType.ThickGrass,
).map((cell) => castlePoiCell(castleRoomLayout(ROOMS), { id: 'apple', room: SEGMENT_63_48_ORCHARD.id, ...cell }));

/** A segment-local cell of the orchard. */
function orchardCell(id: string, col: number, row: number): CastlePoiRef {
    return { id, col, row, room: SEGMENT_63_48_ORCHARD.id };
}

/**
 * Waiting when the battle starts: a Thornbinder on the open grass at the orchard's north end, the far side
 * from the party's south door and out of the light of the crystals lit beside it.
 */
export const ORCHARD_THORNBINDER: CastlePlacedEnemySpec = {
    at: orchardCell('orchard_thornbinder', 13, 3),
    template: ENEMY_THORNBINDER,
};

const lone = (kind: GardenNodeSpec['kind']): readonly GardenNodeSpec[] => [
    { key: 'top', kind, parent: null, angleDeg: 0, distancePx: 0 },
];

/**
 * Two lone Garden plants on open grass in the orchard's middle third (cols and rows 7-14), either side of the
 * road: a Thornspitter west of it among the south-west trees, a Snapjaw north-east of it by the north trees.
 * Killing them is optional.
 */
export const ORCHARD_GARDEN_NODES: readonly CastleGroundedNodeTreeSpec[] = [
    { at: orchardCell('orchard_thornspitter', 8, 11), layout: lone(THORNSPITTER_ID) },
    { at: orchardCell('orchard_snapjaw', 13, 7), layout: lone(SNAPJAW_ID) },
];

const wolfPairs = (count: number) => darknessSpawn(ENEMY_DARK_WOLF, count, { stackSize: WOLF_STACK_SIZE });
const loneWolves = (count: number) => darknessSpawn(ENEMY_DARK_WOLF, count);
const swarmlingPairs = (count: number) => darknessSpawn(ENEMY_SWARMLING, count, { stackSize: SWARMLING_STACK_SIZE });
const slimes = (count: number) => darknessSpawn(SLIME, count);
/** Husks hunt the party (the template's `hunt` tree), rather than walking a sentry route. */
const huntingHusks = (count: number) => ({ ...darknessSpawn(ENEMY_HUSK, count), unitAITreeId: 'hunt' });

/**
 * The staged waves, keyed by the round whose start raises them. Totals: 3 slimes, 2 husks, 3 wolf pairs,
 * 3 lone wolves, 12 swarmlings (in pairs).
 */
export const ORCHARD_WAVES: Readonly<Record<number, readonly SpawnWaveEntry[]>> = {
    1: [slimes(1), swarmlingPairs(2), loneWolves(1)],
    2: [wolfPairs(1), loneWolves(1), swarmlingPairs(1), slimes(1)],
    3: [huntingHusks(1), wolfPairs(1), swarmlingPairs(2)],
    4: [huntingHusks(1), wolfPairs(1), loneWolves(1), slimes(1), swarmlingPairs(1)],
};

/** First round of the trickle: the round after the last staged wave. */
export const ORCHARD_TRICKLE_START_ROUND = Math.max(...Object.keys(ORCHARD_WAVES).map(Number)) + 1;
/** After the staged waves: a lone wolf and a lone swarmling every round, until the apples are picked. */
export const ORCHARD_TRICKLE: readonly SpawnWaveEntry[] = [loneWolves(1), darknessSpawn(ENEMY_SWARMLING, 1)];

function orchardLevelEvents(): LevelEvent[] {
    const waves: LevelEvent[] = Object.entries(ORCHARD_WAVES).map(([round, spawns]) => ({
        type: 'spawnWave',
        trigger: { atRound: Number(round) },
        spawns: spawns.map((s) => ({ ...s })),
    }));
    return [
        ...waves,
        {
            type: 'continuousSpawn',
            trigger: { intervalRounds: 1, startRound: ORCHARD_TRICKLE_START_ROUND },
            untilObjective: ORCHARD_COLLECT_APPLES_OBJECTIVE_ID,
            spawns: ORCHARD_TRICKLE.map((s) => ({ ...s })),
        },
    ];
}

export const QUEST_CASTLE_ORCHARD = defineCastleMission({
    id: QUEST_CASTLE_ORCHARD_MISSION_ID,
    name: SCRIPT.name,
    description: SCRIPT.description,
    preMissionStory: SCRIPT.preMissionStory,
    rooms: ROOMS,
    // On the road at the south door.
    entry: castlePoi(SEGMENT_63_48_ORCHARD, '63_48_exit_south'),
    // The party arrives in light, so the first wave does not rise at its feet.
    litWallCrystalsNearEntryTiles: 4,
    objectives: [
        {
            id: ORCHARD_COLLECT_APPLES_OBJECTIVE_ID,
            objectiveType: ObjectiveType.Activate,
            label: SCRIPT.objectives.collect_apples,
            toComplete: { type: 'allSpecialTilesActive', defId: APPLE_TILE_DEFAULTS.defId },
            progress: { type: 'specialTilesActive', defId: APPLE_TILE_DEFAULTS.defId },
        },
    ],
    specialTiles: ORCHARD_APPLE_CELLS.map((cell) => ({ ...APPLE_TILE_DEFAULTS, ...cell })),
    spawnPreset: 'castle_scripted',
    placedEnemies: [ORCHARD_THORNBINDER],
    groundedNodeTrees: ORCHARD_GARDEN_NODES,
    levelEvents: orchardLevelEvents(),
    mapNode: null,
});
