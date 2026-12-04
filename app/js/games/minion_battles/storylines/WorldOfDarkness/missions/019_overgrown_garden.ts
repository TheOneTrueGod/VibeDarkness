/**
 * The Overgrown Garden - Chapter 3. Through the courtyard's east door into the garden: the herb
 * garden (62_48) and the orchard (63_48) have run wild. Thirteen Garden plants (Thornspitters,
 * Creepers and Pod Mortars, some chained) are rooted in the ground across both rooms, the Pod
 * Mortars only from the middle eastward; two Thornbinders guard the east cluster. The one objective
 * is to clean up the plants (`noLivingUnitWithTag` on `UnitTag.GardenNode`, counted as `(#/13)`,
 * with a "!" over the plant nearest the local hero). There is no exit: the waves keep coming
 * (`castle_garden`, stacked wolves and swarmlings) until the last plant dies, and that wins. The
 * Garden Heart (boss) unlocks after it.
 */

import { chapter3Scripts } from '../../../../../storylines/worldOfDarkness/chapter3.script';
import { CELL_SIZE } from '../../../terrain/TerrainGrid';
import { UnitTag } from '../../../game/units/unitTag';
import type { GardenNodeSpec } from '../../../game/gardenHeart/gardenTreeLayouts';
import { CREEPER_ID, POD_MORTAR_ID, THORNSPITTER_ID } from '../../../card_defs/16_enemy_garden_heart/gardenHeartConstants';
import { ENEMY_THORNBINDER } from '../../../constants/enemyConstants';
import { ObjectiveType } from '../../objectiveTypes';
import { SEGMENT_62_48_HERB_GARDEN } from '../MapSegments/castle/62_48_herb_garden';
import { SEGMENT_63_48_ORCHARD } from '../MapSegments/castle/63_48_orchard';
import { castlePoi, defineCastleMission, type CastleGroundedNodeTreeSpec, type CastlePlacedEnemySpec, type CastlePoiRef } from './castle/castleMission';
import { MISSION_MAP_DISABLED } from '../../types';

export const OVERGROWN_GARDEN_MISSION_ID = 'overgrown_garden';
export const OVERGROWN_GARDEN_CLEAN_UP_OBJECTIVE_ID = 'clean_up_garden';

const SCRIPT = chapter3Scripts.overgrown_garden;

/** Wall crystals this close (tiles) to the entry start lit: the two beside the courtyard door. */
export const OVERGROWN_GARDEN_LIT_CRYSTAL_RANGE_TILES = 4;

/** A plant spot: a segment-local cell in one of the garden rooms. */
function spot(room: { id: string }, id: string, col: number, row: number): CastlePoiRef {
    return { id, col, row, room: room.id };
}

// The plants run west to east: Thornspitters and Creepers near the entry, the first Pod Mortar in the
// middle (south of the pond), and at the orchard's east end two Creepers screening a cluster of Pod
// Mortars and Thornbinders.
// Herb garden (entry is at 2,14 on the west edge).
/** The first plant: on the dirt walk 6 tiles east of the entry. */
const HERB_THORNSPITTER = spot(SEGMENT_62_48_HERB_GARDEN, 'garden_herb_thornspitter', 8, 14);
/** Open grass between the west beds, room beside it for the Thornspitter's bud. */
const HERB_CREEPER_CHAIN = spot(SEGMENT_62_48_HERB_GARDEN, 'garden_herb_creeper_chain', 6, 7);
/** Dirt path south of the pond, at the herb garden's east edge. */
const HERB_POND_THORNSPITTER = spot(SEGMENT_62_48_HERB_GARDEN, 'garden_herb_pond_thornspitter', 19, 11);
// Orchard, west half: the middle of the map.
/** Dirt path south of the pond, at the orchard's west edge. */
const ORCHARD_POND_CREEPER = spot(SEGMENT_63_48_ORCHARD, 'garden_orchard_pond_creeper', 3, 11);
/** Dirt track in the west of the orchard. */
const ORCHARD_THORNSPITTER = spot(SEGMENT_63_48_ORCHARD, 'garden_orchard_thornspitter', 5, 10);
/** Open grass just past the room seam: the first Pod Mortar. */
const MIDDLE_POD_MORTAR = spot(SEGMENT_63_48_ORCHARD, 'garden_middle_pod_mortar', 1, 15);
// Orchard, east end: the cluster.
/** Open grass in front (west) of the cluster. */
const CLUSTER_CREEPER_NORTH = spot(SEGMENT_63_48_ORCHARD, 'garden_cluster_creeper_north', 13, 11);
const CLUSTER_CREEPER_SOUTH = spot(SEGMENT_63_48_ORCHARD, 'garden_cluster_creeper_south', 13, 15);
/** Open grass between the tree rows, room beside it for two buds. */
const CLUSTER_MORTAR_CHAIN = spot(SEGMENT_63_48_ORCHARD, 'garden_cluster_mortar_chain', 17, 15);
const CLUSTER_POD_MORTAR = spot(SEGMENT_63_48_ORCHARD, 'garden_cluster_pod_mortar', 19, 11);
/** Thornbinders guarding the back of the cluster, against the east wall. */
const CLUSTER_THORNBINDER_NORTH = spot(SEGMENT_63_48_ORCHARD, 'garden_cluster_thornbinder_north', 20, 13);
const CLUSTER_THORNBINDER_SOUTH = spot(SEGMENT_63_48_ORCHARD, 'garden_cluster_thornbinder_south', 20, 17);

const BUD_DISTANCE = 3 * CELL_SIZE;

const lone = (kind: GardenNodeSpec['kind']): readonly GardenNodeSpec[] => [
    { key: 'top', kind, parent: null, angleDeg: 0, distancePx: 0 },
];

/** Thornspitter -> Creeper -> ground. */
const CREEPER_CHAIN: readonly GardenNodeSpec[] = [
    { key: 'creeper', kind: CREEPER_ID, parent: null, angleDeg: 0, distancePx: 0 },
    { key: 'spit', kind: THORNSPITTER_ID, parent: 'creeper', angleDeg: 90, distancePx: BUD_DISTANCE },
];

/** Thornspitter -> Pod Mortar -> Thornspitter -> ground. */
const MORTAR_CHAIN: readonly GardenNodeSpec[] = [
    { key: 'root', kind: THORNSPITTER_ID, parent: null, angleDeg: 0, distancePx: 0 },
    { key: 'mortar', kind: POD_MORTAR_ID, parent: 'root', angleDeg: 90, distancePx: BUD_DISTANCE },
    { key: 'spit', kind: THORNSPITTER_ID, parent: 'mortar', angleDeg: 90, distancePx: BUD_DISTANCE },
];

/** The garden's plants: 13 nodes in 10 trees. */
export const OVERGROWN_GARDEN_TREES: readonly CastleGroundedNodeTreeSpec[] = [
    { at: HERB_THORNSPITTER, layout: lone(THORNSPITTER_ID) },
    { at: HERB_CREEPER_CHAIN, layout: CREEPER_CHAIN },
    { at: HERB_POND_THORNSPITTER, layout: lone(THORNSPITTER_ID) },
    { at: ORCHARD_POND_CREEPER, layout: lone(CREEPER_ID) },
    { at: ORCHARD_THORNSPITTER, layout: lone(THORNSPITTER_ID) },
    { at: MIDDLE_POD_MORTAR, layout: lone(POD_MORTAR_ID) },
    { at: CLUSTER_CREEPER_NORTH, layout: lone(CREEPER_ID) },
    { at: CLUSTER_CREEPER_SOUTH, layout: lone(CREEPER_ID) },
    { at: CLUSTER_MORTAR_CHAIN, layout: MORTAR_CHAIN },
    { at: CLUSTER_POD_MORTAR, layout: lone(POD_MORTAR_ID) },
];

/** Thornbinders waiting at the back of the east cluster (not plants: the clean-up does not count them). */
export const OVERGROWN_GARDEN_PLACED_ENEMIES: readonly CastlePlacedEnemySpec[] = [
    { at: CLUSTER_THORNBINDER_NORTH, template: ENEMY_THORNBINDER },
    { at: CLUSTER_THORNBINDER_SOUTH, template: ENEMY_THORNBINDER },
];

export const OVERGROWN_GARDEN = defineCastleMission({
    disabled: MISSION_MAP_DISABLED,
    id: OVERGROWN_GARDEN_MISSION_ID,
    name: SCRIPT.name,
    description: SCRIPT.description,
    preMissionStory: SCRIPT.preMissionStory,
    rooms: [SEGMENT_62_48_HERB_GARDEN.id, SEGMENT_63_48_ORCHARD.id],
    entry: castlePoi(SEGMENT_62_48_HERB_GARDEN, '62_48_entry_west'),
    spawnPreset: 'castle_garden',
    litWallCrystalsNearEntryTiles: OVERGROWN_GARDEN_LIT_CRYSTAL_RANGE_TILES,
    groundedNodeTrees: OVERGROWN_GARDEN_TREES,
    placedEnemies: OVERGROWN_GARDEN_PLACED_ENEMIES,
    objectives: [
        {
            id: OVERGROWN_GARDEN_CLEAN_UP_OBJECTIVE_ID,
            objectiveType: ObjectiveType.KillTarget,
            label: SCRIPT.objectives.clean_up,
            toComplete: { type: 'noLivingUnitWithTag', tag: UnitTag.GardenNode },
            progress: { type: 'unitsWithTagKilled', tag: UnitTag.GardenNode },
            showObjectiveMarker: {
                enable: true,
                target: { type: 'nearestUnitTag', tag: UnitTag.GardenNode },
                showOffscreen: true,
            },
        },
    ],
});
