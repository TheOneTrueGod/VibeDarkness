/**
 * The Training Grounds - Chapter 3, optional; the Combos mission. After The Kennels: a short, plain
 * fight in the sparring pit (60_48) so the Combos tutorial has room to land.
 *
 * The party starts in the middle of the pit, which is lit from the start: crystals at its centre and
 * rim corners (the segment's `crystal` POIs, placed awake) and every generated wall crystal starts
 * awake too. Five wolf stacks of 3 wait in a ring inside the pit, open to the south; defeat them to win.
 * No waves.
 *
 * It unlocks Combos: the battle start grants `Combos` knowledge (`startRewards`), the pre-mission story
 * grants Flurry (every weapon's basic ability gains Combo) to anyone without it, and the Combos tutorial
 * plays at the start of the fight (`TUTORIAL_COMBOS`).
 */

import { KNOWLEDGE_COMBOS } from '../../../../../accountKnowledge';
import { NODE_KNIFE_COMBO, WEAPONS_TREE_ID } from '../../../../../researchTrees/trees/weaponTreeIds';
import { chapter3Scripts } from '../../../../../storylines/worldOfDarkness/chapter3.script';
import { ENEMY_DARK_WOLF } from '../../../constants/enemyConstants';
import { ObjectiveType } from '../../objectiveTypes';
import { WALL_CRYSTAL_TILE_DEFAULTS } from '../../specialTileDefs';
import type { PreMissionStoryDef } from '../../storyTypes';
import { SEGMENT_60_48_SPARRING_PIT } from '../MapSegments/castle/60_48_sparring_pit';
import { castlePoi, castlePoiCell, castleRoomLayout, defineCastleMission, type CastlePoiRef } from './castle/castleMission';
import { SEGMENT_SIZE } from './castle/castleSpawnPresets';

export const TRAINING_GROUNDS_MISSION_ID = 'training_grounds';
export const TRAINING_GROUNDS_DEFEAT_WOLVES_OBJECTIVE_ID = 'defeat_wolves';
/** Evenly spaced slots on the wolf ring inside the pit, slot 0 due east, going clockwise (south first). */
const WOLF_RING_SLOTS = 8;
/** Ring slots left empty: the south three, so the ring is open on that side. */
const WOLF_RING_EMPTY_SLOTS: readonly number[] = [1, 2, 3];
/** Wolf stacks waiting in the ring (one per filled slot). */
export const TRAINING_GROUNDS_WOLF_STACKS = WOLF_RING_SLOTS - WOLF_RING_EMPTY_SLOTS.length;
/** Wolves per stack: bigger than the usual castle `WOLF_STACK_SIZE` (2), so there are fewer, tougher targets. */
export const TRAINING_GROUNDS_WOLF_STACK_SIZE = 3;

const SCRIPT = chapter3Scripts.training_grounds;
const ROOMS = [SEGMENT_60_48_SPARRING_PIT.id];
const pitPoi = (id: string): CastlePoiRef => castlePoi(SEGMENT_60_48_SPARRING_PIT, id);

/** The pit's crystal lights (segment `crystal` POIs): the centre and the four rim corners. */
export const SPARRING_PIT_CRYSTAL_POI_IDS = [
    '60_48_pit_crystal_centre',
    '60_48_pit_crystal_northwest',
    '60_48_pit_crystal_northeast',
    '60_48_pit_crystal_southwest',
    '60_48_pit_crystal_southeast',
] as const;

/** Mission-global cells of the pit crystals. */
export const TRAINING_GROUNDS_CRYSTAL_CELLS = SPARRING_PIT_CRYSTAL_POI_IDS.map((id) =>
    castlePoiCell(castleRoomLayout(ROOMS), pitPoi(id)),
);

/** Middle of the pit's dirt floor (segment-local, fractions allowed): the wolf ring's centre. */
const WOLF_RING_CENTRE = { col: 9.5, row: 9 };
/** Tiles from the ring's centre to each wolf stack: inside the pit, a few tiles from the party. */
export const TRAINING_GROUNDS_WOLF_RING_RADIUS_TILES = 4;

/** Segment-local cells of the wolf stacks: the filled slots of a circle inside the pit. */
export const TRAINING_GROUNDS_WOLF_CELLS: readonly { col: number; row: number }[] = Array.from(
    { length: WOLF_RING_SLOTS },
    (_, i) => i,
)
    .filter((i) => !WOLF_RING_EMPTY_SLOTS.includes(i))
    .map((i) => {
        const angle = (2 * Math.PI * i) / WOLF_RING_SLOTS;
        return {
            col: Math.round(WOLF_RING_CENTRE.col + TRAINING_GROUNDS_WOLF_RING_RADIUS_TILES * Math.cos(angle)),
            row: Math.round(WOLF_RING_CENTRE.row + TRAINING_GROUNDS_WOLF_RING_RADIUS_TILES * Math.sin(angle)),
        };
    });

const WOLVES = TRAINING_GROUNDS_WOLF_CELLS.map((cell, i) => ({
    at: { id: `60_48_training_wolf_${i + 1}`, room: SEGMENT_60_48_SPARRING_PIT.id, ...cell },
    template: ENEMY_DARK_WOLF,
    stackSize: TRAINING_GROUNDS_WOLF_STACK_SIZE,
}));

/** The script's narration, then a silent Flurry grant for every player who does not have it yet. */
const PRE_MISSION_STORY: PreMissionStoryDef = {
    phrases: [
        ...SCRIPT.preMissionStory.phrases,
        {
            type: 'grant_research_auto',
            treeId: WEAPONS_TREE_ID,
            nodeId: NODE_KNIFE_COMBO,
            skipIfResearched: [{ treeId: WEAPONS_TREE_ID, nodeIds: [NODE_KNIFE_COMBO] }],
        },
    ],
};

export const TRAINING_GROUNDS = defineCastleMission({
    id: TRAINING_GROUNDS_MISSION_ID,
    name: SCRIPT.name,
    description: SCRIPT.description,
    preMissionStory: PRE_MISSION_STORY,
    startRewards: { knowledgeKeys: [KNOWLEDGE_COMBOS] },
    rooms: ROOMS,
    entry: pitPoi('60_48_pit'),
    objectives: [
        {
            id: TRAINING_GROUNDS_DEFEAT_WOLVES_OBJECTIVE_ID,
            objectiveType: ObjectiveType.EliminateAll,
            label: SCRIPT.objectives.defeat_wolves,
            toComplete: { type: 'eliminateAllEnemies' },
        },
    ],
    // Lit from the start, so the mission is about the fight: the pit crystals and every wall crystal.
    specialTiles: TRAINING_GROUNDS_CRYSTAL_CELLS.map((cell) => ({ ...WALL_CRYSTAL_TILE_DEFAULTS, ...cell, dormant: false })),
    litWallCrystalsNearEntryTiles: SEGMENT_SIZE,
    spawnPreset: 'castle_scripted',
    placedEnemies: WOLVES,
    // The Mission Map node sits over the middle of the sparring pit.
    mapNodePoi: pitPoi('60_48_pit_crystal_centre'),
    isSideMission: true,
    // Reads as a Core Upgrade node on the map: the mission where Combos unlock.
    mapNodeType: 'coreUpgrade',
});
