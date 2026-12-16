/**
 * The Overgrown Garden - Chapter 3. Through the courtyard's east door into the garden: the herb
 * garden (62_48) and the orchard (63_48) have run wild. Six Garden plants (a Snapjaw and a Thornspitter by
 * the entry, a Creeper, two Pod Mortars, and a Snapjaw screening the last one) are rooted in the ground across both rooms, the Pod Mortars only from
 * the middle eastward. No enemies wait in the garden at the start. The one objective is to clean up
 * the plants (`noLivingUnitWithTag` on `UnitTag.GardenNode`, counted as `(#/6)`,
 * with a "!" over the plant nearest the local hero). There is no exit: the waves keep coming
 * (`castle_garden`: stacked wolves and slimes, no swarmlings or Thornbinders) until the last plant dies, and that wins. The
 * Garden Heart (boss) unlocks after it.
 */

import { chapter3Scripts } from '../../../../../storylines/worldOfDarkness/chapter3.script';
import { UnitTag } from '../../../game/units/unitTag';
import type { GardenNodeSpec } from '../../../game/gardenHeart/gardenTreeLayouts';
import { CREEPER_ID, POD_MORTAR_ID, SNAPJAW_ID, THORNSPITTER_ID } from '../../../card_defs/16_enemy_garden_heart/gardenHeartConstants';
import { ObjectiveType } from '../../objectiveTypes';
import { SEGMENT_62_48_HERB_GARDEN } from '../MapSegments/castle/62_48_herb_garden';
import { SEGMENT_63_48_ORCHARD } from '../MapSegments/castle/63_48_orchard';
import { castlePoi, castlePoiCell, castleRoomLayout, defineCastleMission, type CastleGroundedNodeTreeSpec, type CastlePoiRef } from './castle/castleMission';
import { WALL_CRYSTAL_TILE_DEFAULTS } from '../../specialTileDefs';

export const OVERGROWN_GARDEN_MISSION_ID = 'overgrown_garden';
export const OVERGROWN_GARDEN_CLEAN_UP_OBJECTIVE_ID = 'clean_up_garden';

const SCRIPT = chapter3Scripts.overgrown_garden;

/** Wall crystals this close (tiles) to the entry start lit: the two beside the courtyard door. */
export const OVERGROWN_GARDEN_LIT_CRYSTAL_RANGE_TILES = 4;

const ROOMS = [SEGMENT_62_48_HERB_GARDEN.id, SEGMENT_63_48_ORCHARD.id];

/**
 * Mission-global cells of the herb garden's walk crystals (segment `crystal` POIs, set in lone rocks
 * on the gravel walks), so the west side has lights to wake.
 */
export const OVERGROWN_GARDEN_WALK_CRYSTAL_CELLS = SEGMENT_62_48_HERB_GARDEN.pointsOfInterest
    .filter((p) => p.type === 'crystal')
    .map((p) => castlePoiCell(castleRoomLayout(ROOMS), castlePoi(SEGMENT_62_48_HERB_GARDEN, p.id)));

/** A plant spot: a segment-local cell in one of the garden rooms. */
function spot(room: { id: string }, id: string, col: number, row: number): CastlePoiRef {
    return { id, col, row, room: room.id };
}

// The plants run west to east: a Snapjaw and a Thornspitter near the entry, a Creeper by the pond, the first Pod Mortar in the
// middle (south of the pond), and at the orchard's east end a Snapjaw screening a Pod Mortar.
// Herb garden (entry is at 2,14 on the west edge).
/** The first plant: a Snapjaw on the dirt walk 6 tiles east of the entry. */
const HERB_SNAPJAW = spot(SEGMENT_62_48_HERB_GARDEN, 'garden_herb_snapjaw', 8, 14);
/** In the west herb beds, north-east of the entry. */
const HERB_BED_THORNSPITTER = spot(SEGMENT_62_48_HERB_GARDEN, 'garden_herb_bed_thornspitter', 6, 12);
// Orchard, west half: the middle of the map.
/** Dirt path south of the pond, at the orchard's west edge. */
const ORCHARD_POND_CREEPER = spot(SEGMENT_63_48_ORCHARD, 'garden_orchard_pond_creeper', 3, 11);
/** Open grass just past the room seam: the first Pod Mortar. */
const MIDDLE_POD_MORTAR = spot(SEGMENT_63_48_ORCHARD, 'garden_middle_pod_mortar', 1, 15);
// Orchard, east end: the cluster.
/** Open grass in front (west) of the cluster: a Snapjaw that bites whoever walks up to the Pod Mortar. */
const CLUSTER_SNAPJAW = spot(SEGMENT_63_48_ORCHARD, 'garden_cluster_snapjaw', 13, 11);
const CLUSTER_POD_MORTAR = spot(SEGMENT_63_48_ORCHARD, 'garden_cluster_pod_mortar', 19, 11);

const lone = (kind: GardenNodeSpec['kind']): readonly GardenNodeSpec[] => [
    { key: 'top', kind, parent: null, angleDeg: 0, distancePx: 0 },
];

/** The garden's plants: 6 lone nodes. */
export const OVERGROWN_GARDEN_TREES: readonly CastleGroundedNodeTreeSpec[] = [
    { at: HERB_SNAPJAW, layout: lone(SNAPJAW_ID) },
    { at: HERB_BED_THORNSPITTER, layout: lone(THORNSPITTER_ID) },
    { at: ORCHARD_POND_CREEPER, layout: lone(CREEPER_ID) },
    { at: MIDDLE_POD_MORTAR, layout: lone(POD_MORTAR_ID) },
    { at: CLUSTER_SNAPJAW, layout: lone(SNAPJAW_ID) },
    { at: CLUSTER_POD_MORTAR, layout: lone(POD_MORTAR_ID) },
];

export const OVERGROWN_GARDEN = defineCastleMission({
    id: OVERGROWN_GARDEN_MISSION_ID,
    name: SCRIPT.name,
    description: SCRIPT.description,
    preMissionStory: SCRIPT.preMissionStory,
    rooms: ROOMS,
    entry: castlePoi(SEGMENT_62_48_HERB_GARDEN, '62_48_entry_west'),
    spawnPreset: 'castle_garden',
    // The centre of the herb garden, the garden quadrant's bottom-left tile; Pick the Orchard sits to its right.
    mapNode: { col: 62, row: 48 },
    litWallCrystalsNearEntryTiles: OVERGROWN_GARDEN_LIT_CRYSTAL_RANGE_TILES,
    // The walk crystals start dormant, like the wall crystals: heroes wake them by standing near.
    specialTiles: OVERGROWN_GARDEN_WALK_CRYSTAL_CELLS.map((cell) => ({ ...WALL_CRYSTAL_TILE_DEFAULTS, ...cell, dormant: true })),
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
