/**
 * Chapter 3 Mission Map fog of war: the castle shows dimly through the fog, and each node clears the
 * rooms around it once it is won or up next. Areas are whole world-grid tiles (one tile is one room).
 *
 * Kept apart from `chapter3Map.ts`, which the mission files import (node ids here would be a cycle).
 * A node with no entry clears a `defaultRevealSize` square around itself.
 */
import type { CampaignMapFogDef, CampaignMapRect } from '../types';
import { castleMapPosition, WOD_CH3_TILE_PX } from './chapter3Map';
import { CAMPSITE_CH3_TRAINING_MISSION_ID } from './questMissions/campsite';
import {
    CORE_UPGRADE_CH3_GARDEN_MISSION_ID,
    CORE_UPGRADE_CH3_MISSION_ID,
    CORE_UPGRADE_CH3_PRISON_MISSION_ID,
    CORE_UPGRADE_CH3_TOWER_MISSION_ID,
} from './questMissions/coreUpgrade';
import { THE_CASTLE_COURTYARD_MISSION_ID } from './missions/012_the_castle_courtyard';
import { CASTLE_CROSSROADS_MISSION_ID } from './missions/014_castle_crossroads';
import { GREAT_HALL_MISSION_ID } from './missions/015_great_hall';
import { THE_KINGS_COURT_MISSION_ID } from './missions/016_the_kings_court';
import { THE_LAST_LIGHT_MISSION_ID } from './missions/030_the_last_light';
import { TRAINING_GROUNDS_MISSION_ID } from './missions/017_training_grounds';
import { KENNELS_AND_RANGE_MISSION_ID } from './missions/018_kennels_and_range';
import { OVERGROWN_GARDEN_MISSION_ID } from './missions/019_overgrown_garden';
import { GARDEN_HEART_MISSION_ID } from './missions/020_garden_heart';
import { CHAPEL_WING_MISSION_ID } from './missions/021_chapel_wing';
import { EAST_WALL_WALK_MISSION_ID } from './missions/022_east_wall_walk';
import { WIZARDS_TOWER_MISSION_ID } from './missions/023_wizards_tower';
import { WIZARDS_TOWER_WEST_MISSION_ID } from './missions/029_wizards_tower_west';
import { COURT_MAGICIAN_TOWER_MISSION_ID } from './missions/024_court_magician_tower';
import { BARRACKS_WING_MISSION_ID } from './missions/025_barracks_wing';
import { WEST_WALL_WALK_MISSION_ID } from './missions/026_west_wall_walk';
import { ROYAL_CHAMBERS_MISSION_ID } from './missions/027_royal_chambers';
import { ROYAL_BEDCHAMBER_MISSION_ID } from './missions/028_royal_bedchamber';

/** Map-space rectangle of a block of tiles whose top-left tile is (`col`, `row`). */
function tiles(col: number, row: number, cols = 1, rows = 1): CampaignMapRect {
    const centre = castleMapPosition(col, row);
    return {
        x: centre.x - WOD_CH3_TILE_PX / 2,
        y: centre.y - WOD_CH3_TILE_PX / 2,
        width: cols * WOD_CH3_TILE_PX,
        height: rows * WOD_CH3_TILE_PX,
    };
}

/** Chapter 3 `mapFog`. */
export function chapter3MapFog(): CampaignMapFogDef {
    return {
        opacity: 0.68,
        defaultRevealSize: WOD_CH3_TILE_PX * 1.5,
        // The chapter's first node: the party's cave is always known.
        alwaysRevealed: [CORE_UPGRADE_CH3_MISSION_ID],
        revealAreas: {
            [CORE_UPGRADE_CH3_MISSION_ID]: [tiles(59, 50)],
            [THE_CASTLE_COURTYARD_MISSION_ID]: [tiles(61, 48, 1, 2)],
            [KENNELS_AND_RANGE_MISSION_ID]: [tiles(58, 48, 2, 1), tiles(59, 49)],
            [TRAINING_GROUNDS_MISSION_ID]: [tiles(60, 47, 1, 3)],
            [CAMPSITE_CH3_TRAINING_MISSION_ID]: [tiles(58, 47, 2, 1)],
            [OVERGROWN_GARDEN_MISSION_ID]: [tiles(62, 48, 2, 1), tiles(62, 49)],
            [GARDEN_HEART_MISSION_ID]: [tiles(62, 47, 2, 1)],
            [CORE_UPGRADE_CH3_GARDEN_MISSION_ID]: [tiles(63, 47)],
            [CASTLE_CROSSROADS_MISSION_ID]: [tiles(61, 46, 1, 2)],
            [CHAPEL_WING_MISSION_ID]: [tiles(62, 46, 2, 1)],
            [EAST_WALL_WALK_MISSION_ID]: [tiles(64, 43, 1, 7)],
            [WIZARDS_TOWER_MISSION_ID]: [tiles(63, 43, 1, 3)],
            [WIZARDS_TOWER_WEST_MISSION_ID]: [tiles(62, 43, 1, 3)],
            // The tower rooms round the node, all already cleared by the two Wizard's Tower nodes.
            [COURT_MAGICIAN_TOWER_MISSION_ID]: [tiles(62, 44, 2, 2)],
            [CORE_UPGRADE_CH3_TOWER_MISSION_ID]: [tiles(62, 43, 2, 1)],
            [BARRACKS_WING_MISSION_ID]: [tiles(59, 46, 2, 1)],
            [WEST_WALL_WALK_MISSION_ID]: [tiles(58, 43, 1, 7)],
            [ROYAL_CHAMBERS_MISSION_ID]: [tiles(59, 45, 2, 1)],
            [ROYAL_BEDCHAMBER_MISSION_ID]: [tiles(59, 44, 2, 1)],
            [CORE_UPGRADE_CH3_PRISON_MISSION_ID]: [tiles(59, 43, 2, 1)],
            [GREAT_HALL_MISSION_ID]: [tiles(61, 45, 1, 2)],
            [THE_KINGS_COURT_MISSION_ID]: [tiles(61, 43, 1, 2)],
            // The great hall, the churchyard and the chapel, and the node north of the throne room.
            [THE_LAST_LIGHT_MISSION_ID]: [tiles(61, 46, 3, 1), tiles(61, 43)],
        },
    };
}
