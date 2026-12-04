/**
 * The Overgrown Garden - Chapter 3. Through the courtyard's east door into the garden: the herb
 * garden (62_48) and the orchard (63_48) have run wild. Eight Garden plants (Thornspitters, Pod
 * Mortars, Creepers, Gloam Lilies and Hive Gourds, some chained) are rooted in the ground across
 * both rooms; the one objective is to clean them all up (`noLivingUnitWithTag` on
 * `UnitTag.GardenNode`, counted as `(#/8)`, with a "!" over the plant nearest the local hero).
 * There is no exit: the waves keep coming (`castle_garden`, stacked wolves and swarmlings) until
 * the last plant dies, and that wins. The Garden Heart (boss) unlocks after it.
 */

import { chapter3Scripts } from '../../../../../storylines/worldOfDarkness/chapter3.script';
import { CELL_SIZE } from '../../../terrain/TerrainGrid';
import { UnitTag } from '../../../game/units/unitTag';
import type { GardenNodeSpec } from '../../../game/gardenHeart/gardenTreeLayouts';
import {
    CREEPER_ID,
    GLOAM_LILY_ID,
    HIVE_GOURD_ID,
    POD_MORTAR_ID,
    THORNSPITTER_ID,
} from '../../../card_defs/16_enemy_garden_heart/gardenHeartConstants';
import { ObjectiveType } from '../../objectiveTypes';
import { SEGMENT_62_48_HERB_GARDEN } from '../MapSegments/castle/62_48_herb_garden';
import { SEGMENT_63_48_ORCHARD } from '../MapSegments/castle/63_48_orchard';
import { castlePoi, defineCastleMission, type CastleGroundedNodeTreeSpec, type CastlePoiRef } from './castle/castleMission';
import { MISSION_MAP_DISABLED } from '../../types';

export const OVERGROWN_GARDEN_MISSION_ID = 'overgrown_garden';
export const OVERGROWN_GARDEN_CLEAN_UP_OBJECTIVE_ID = 'clean_up_garden';

const SCRIPT = chapter3Scripts.overgrown_garden;

/** A plant spot: a segment-local cell in one of the garden rooms. */
function spot(room: { id: string }, id: string, col: number, row: number): CastlePoiRef {
    return { id, col, row, room: room.id };
}

// Herb garden (entry is at 2,14 on the west edge; every spot is 8+ tiles from it).
/** Dirt walk north of the pond loop. */
const HERB_THORNSPITTER = spot(SEGMENT_62_48_HERB_GARDEN, 'garden_herb_thornspitter', 11, 5);
/** Open grass on the east side of the herb beds. */
const HERB_POD_MORTAR = spot(SEGMENT_62_48_HERB_GARDEN, 'garden_herb_pod_mortar', 16, 11);
/** Open grass in the north-west beds, room beside it for the Thornspitter's bud. */
const HERB_CREEPER_CHAIN = spot(SEGMENT_62_48_HERB_GARDEN, 'garden_herb_creeper_chain', 6, 3);
// Orchard.
/** Dirt track in the west of the orchard. */
const ORCHARD_GLOAM_LILY = spot(SEGMENT_63_48_ORCHARD, 'garden_orchard_gloam_lily', 5, 10);
/** Open grass between the tree rows, room beside it for two buds. */
const ORCHARD_GOURD_CHAIN = spot(SEGMENT_63_48_ORCHARD, 'garden_orchard_gourd_chain', 17, 15);

const BUD_DISTANCE = 3 * CELL_SIZE;

const lone = (kind: GardenNodeSpec['kind']): readonly GardenNodeSpec[] => [
    { key: 'top', kind, parent: null, angleDeg: 0, distancePx: 0 },
];

/** Thornspitter -> Creeper -> ground. */
const CREEPER_CHAIN: readonly GardenNodeSpec[] = [
    { key: 'creeper', kind: CREEPER_ID, parent: null, angleDeg: 0, distancePx: 0 },
    { key: 'spit', kind: THORNSPITTER_ID, parent: 'creeper', angleDeg: 90, distancePx: BUD_DISTANCE },
];

/** Thornspitter -> Pod Mortar -> Hive Gourd -> ground. */
const GOURD_CHAIN: readonly GardenNodeSpec[] = [
    { key: 'gourd', kind: HIVE_GOURD_ID, parent: null, angleDeg: 0, distancePx: 0 },
    { key: 'mortar', kind: POD_MORTAR_ID, parent: 'gourd', angleDeg: 90, distancePx: BUD_DISTANCE },
    { key: 'spit', kind: THORNSPITTER_ID, parent: 'mortar', angleDeg: 90, distancePx: BUD_DISTANCE },
];

/** The garden's plants: 8 nodes in 5 trees. */
export const OVERGROWN_GARDEN_TREES: readonly CastleGroundedNodeTreeSpec[] = [
    { at: HERB_THORNSPITTER, layout: lone(THORNSPITTER_ID) },
    { at: HERB_POD_MORTAR, layout: lone(POD_MORTAR_ID) },
    { at: HERB_CREEPER_CHAIN, layout: CREEPER_CHAIN },
    { at: ORCHARD_GLOAM_LILY, layout: lone(GLOAM_LILY_ID) },
    { at: ORCHARD_GOURD_CHAIN, layout: GOURD_CHAIN },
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
    groundedNodeTrees: OVERGROWN_GARDEN_TREES,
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
