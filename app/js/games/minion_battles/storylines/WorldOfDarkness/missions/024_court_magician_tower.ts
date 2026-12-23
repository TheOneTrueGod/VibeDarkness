/**
 * The Court Magician - Chapter 3 boss, fought inside the great summoning circle where the finale of
 * `029_wizards_tower_west` leaves the party. All four tower rooms (62-63 x 44-45) load, but every floor cell
 * outside the circle is sealed (`sealedCircleTerrain`), so neither the party nor the magician can leave it.
 * He stands on its exact centre with his crystal ring (`courtMagicianBossSetup`, shared with the Chapter 0
 * test bed `013`); the `castle_boss` preset adds its opening escort, also inside.
 *
 * He summons his raven as the fight starts, and again 10 seconds after each time it dies (`magicianFamiliarSummon`).
 *
 * Light comes from lit crystals on the points of the circle's star; there are no wall crystals.
 *
 * The Mission Map node sits on the great circle, where the four rooms meet, clear of both Wizard's
 * Tower nodes. Both of those must be won to unlock it (`requiresAll` edges).
 */

import { chapter3Scripts } from '../../../../../storylines/worldOfDarkness/chapter3.script';
import { SEGMENT_62_44_GREAT_LIBRARY } from '../MapSegments/castle/62_44_great_library';
import { WALL_CRYSTAL_TILE_DEFAULTS } from '../../specialTileDefs';
import { courtMagicianBossSetup } from './castle/castleBosses';
import { defineCastleMission } from './castle/castleMission';
import { magicianFamiliarSummon } from './castle/wizardsTowerCast';
import { greatCircleDoodads } from './castle/wizardsTowerDoodads';
import {
    GREAT_CIRCLE_POINT_TILES,
    sealedCircleTerrain,
    WIZARDS_TOWER_CENTRE_CELL,
    WIZARDS_TOWER_ROOMS,
} from './castle/wizardsTowerLayout';

export const COURT_MAGICIAN_TOWER_MISSION_ID = 'court_magician_tower';

const SCRIPT = chapter3Scripts.court_magician_tower;

/** West of the magician, well inside the circle. In the north-west room's cells, which are also the map's. */
const PARTY_ENTRY = { id: 'great_circle_west', room: SEGMENT_62_44_GREAT_LIBRARY.id, col: 17, row: 21 };

export const COURT_MAGICIAN_TOWER = defineCastleMission({
    id: COURT_MAGICIAN_TOWER_MISSION_ID,
    name: SCRIPT.name,
    description: SCRIPT.description,
    preMissionStory: SCRIPT.preMissionStory,
    rooms: WIZARDS_TOWER_ROOMS,
    terrainOverrides: sealedCircleTerrain(),
    doodads: greatCircleDoodads(),
    entry: PARTY_ENTRY,
    wallCrystals: false,
    specialTiles: GREAT_CIRCLE_POINT_TILES.map((tile) => ({ ...WALL_CRYSTAL_TILE_DEFAULTS, ...tile, dormant: false })),
    directors: [magicianFamiliarSummon()],
    spawnPreset: 'castle_boss',
    boss: {
        kind: 'custom',
        poi: { id: 'great_circle_centre', room: SEGMENT_62_44_GREAT_LIBRARY.id, ...WIZARDS_TOWER_CENTRE_CELL },
        setup: (centre) => courtMagicianBossSetup(centre, SCRIPT.objectives.defeat_court_magician),
    },
    mapNode: { col: 62.5, row: 44.5 },
});
