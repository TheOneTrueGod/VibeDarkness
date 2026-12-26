/**
 * The Long Walk (`026_west_wall_walk`), the lane prisoners were walked up one at a time: where everything is, and the
 * traps, gates and rats that move while it is played.
 *
 * All cells are mission-global over the two rooms: the long lane (58_45) is rows 0-21, the way in and the drain room
 * (58_46) are rows 22-43. The party comes in from the east at the portcullis, goes round by the south and north through
 * the drain room, then up the long lane beside the open cells to the winch room and out east.
 */

import { WARDEN_CALL_VARIABLE } from '../../../../card_defs/12_enemy_warden/wardenConstants';
import { ENEMY_CELL_RAT } from '../../../../constants/enemyConstants';
import {
    IRON_RING,
    PLATE_RESET_SEC,
    RING_RESET_SEC,
    WALL_ARROW,
    WALL_ARROW_ID,
} from '../../../../card_defs/20_castle_traps/trapConstants';
import type { DirectorConfig } from '../../../../game/directors/directorConfig';
import type { FloorTrigger } from '../../../../game/directors/floorTriggers/floorTriggersDirector';
import type { CellArea } from '../../../../game/directors/gate/gateDirector';
import type { ArrowSlit, SlitFacing, WallTrapVolley } from '../../../../game/directors/wallTraps/wallTrapsDirector';
import { WINCH_TILE_DEFAULTS } from '../../../specialTileDefs';
import type { SpecialTilePlacement } from '../../../types';
import { gaolLamps } from './gaolLamps';

type Cell = { col: number; row: number };

// ---------------------------------------------------------------------------
// Battle variables
// ---------------------------------------------------------------------------

/** 1 = somebody has come into the drain room: the grates open and the rats start. */
export const LONG_WALK_DRAIN_OPEN = 'long_walk_drain_open';
/** 1 = the winch has been turned: the way out opens and no more rats come. */
export const LONG_WALK_WINCH_TURNED = 'long_walk_winch_turned';

// ---------------------------------------------------------------------------
// Where things are
// ---------------------------------------------------------------------------

/** The lane north of the first bend. A hero here is about to walk over the first plate: the rat goes first. */
export const LONG_WALK_RAT_CUE_AREA: Readonly<CellArea> = { col: 11, row: 35, cols: 4, rows: 3 };
/** That rat appears here and runs south to the other cell, straight over the plate between them. */
export const LONG_WALK_FIRST_RAT: Readonly<{ from: Cell; to: Cell }> = { from: { col: 12, row: 27 }, to: { col: 12, row: 40 } };
/** The drain room's floor. */
export const LONG_WALK_DRAIN_ROOM: Readonly<CellArea> = { col: 11, row: 20, cols: 10, rows: 8 };
/** The open floor in front of the two drain grates in its side walls. */
export const LONG_WALK_DRAINS: readonly Cell[] = [
    { col: 11, row: 23 },
    { col: 20, row: 23 },
];
/** His call at half health brings a pack out of the open cells beside the lane as well. */
export const LONG_WALK_CALL_HOLES: readonly Cell[] = [
    { col: 11, row: 8 },
    { col: 11, row: 12 },
];
/** The Warden stands at the top of the lane, in front of the winch room. */
export const LONG_WALK_WARDEN_CELL: Readonly<Cell> = { col: 17, row: 4 };
/** Middle of the winch, 3 x 3 on the floor of the winch room. */
export const LONG_WALK_WINCH_CELL: Readonly<Cell> = { col: 12, row: 3 };

// ---------------------------------------------------------------------------
// Light: every lamp in the lane is lit
// ---------------------------------------------------------------------------

/**
 * Warnings on the floor are only drawn where there is light and full darkness hurts, so every tile the party can stand
 * on is lit. No lamp in a slit, a gate or a grate. `longWalkMission.test.ts` finds what is left dark.
 */
export const LONG_WALK_LAMPS: readonly SpecialTilePlacement[] = gaolLamps([
    // The way in and round by the south.
    [16, 28, 5], [20, 28, 5], [21, 41, 5], [16, 35, 4], [11, 42, 5], [10, 36, 5], [15, 36, 4], [10, 28, 5],
    // The drain room.
    [10, 20, 6], [21, 20, 6], [21, 27, 6], [15, 19, 5],
    // The long lane, from the walls between the open cells: its east wall is full of slits.
    [15, 18, 6], [15, 14, 6], [15, 10, 6], [15, 6, 6], [10, 8, 5], [10, 12, 5], [10, 16, 5],
    // The winch room.
    [10, 2, 5], [15, 2, 5], [10, 5, 5],
]);

export const LONG_WALK_WINCH: SpecialTilePlacement = { ...WINCH_TILE_DEFAULTS, ...LONG_WALK_WINCH_CELL };

// ---------------------------------------------------------------------------
// Traps
// ---------------------------------------------------------------------------

/** Slits one above the other in the same wall. */
const slitsInRows = (col: number, rows: readonly number[], facing: SlitFacing, reachTiles: number): ArrowSlit[] =>
    rows.map((row) => ({ col, row, facing, reachTiles }));

/** The first thing they meet: three slits in the east wall, each on the same slow beat, one after another. */
const FIRST_SLITS: readonly WallTrapVolley[] = [35, 37, 39].map((row, i) => ({
    id: `first_slit_${i + 1}`,
    slits: slitsInRows(21, [row], 'west', 10),
    cue: { kind: 'beat', everySec: 2.1, firstSec: i * 0.7 },
}));

/** A plate and the row of slits it sets off. */
interface PlateTrap {
    id: string;
    plate: Cell;
    slits: readonly ArrowSlit[];
}

export const LONG_WALK_PLATES: readonly PlateTrap[] = [
    // The rat goes first: it is two tiles further south by the time the arrows cross.
    { id: 'lane', plate: { col: 12, row: 31 }, slits: slitsInRows(15, [30, 31, 32, 33, 34], 'west', 5) },
    // In the middle of the drain room, across the way out of both drains.
    { id: 'drain', plate: { col: 15, row: 25 }, slits: [...slitsInRows(10, [22, 25, 27], 'east', 11), ...slitsInRows(21, [21, 26], 'west', 11)] },
    // Up the long lane. The slits are in the east wall and shoot through the open cells.
    { id: 'run_1', plate: { col: 18, row: 17 }, slits: slitsInRows(21, [15, 16, 17, 18, 19], 'west', 11) },
    { id: 'run_2', plate: { col: 17, row: 12 }, slits: slitsInRows(21, [10, 11, 12, 13, 14], 'west', 11) },
    { id: 'run_3', plate: { col: 19, row: 9 }, slits: slitsInRows(21, [7, 8, 9, 10, 11], 'west', 11) },
    { id: 'run_4', plate: { col: 18, row: 6 }, slits: slitsInRows(21, [5, 6, 7, 8], 'west', 11) },
];

const plateVariable = (id: string): string => `long_walk_plate_${id}`;

/** Iron rings in the floor of the long lane. */
export const LONG_WALK_RINGS: readonly Cell[] = [
    { col: 18, row: 14 },
    { col: 17, row: 8 },
];

const FLOOR_TRIGGERS: readonly FloorTrigger[] = [
    ...LONG_WALK_PLATES.map(({ id, plate }): FloorTrigger => ({
        id: `plate_${id}`,
        look: 'plate',
        area: { ...plate, cols: 1, rows: 1 },
        effect: { kind: 'cue', variable: plateVariable(id) },
        resetSec: PLATE_RESET_SEC,
    })),
    ...LONG_WALK_RINGS.map((cell, i): FloorTrigger => ({
        id: `ring_${i + 1}`,
        look: 'ring',
        area: { ...cell, cols: 1, rows: 1 },
        effect: IRON_RING,
        resetSec: RING_RESET_SEC,
    })),
];

// ---------------------------------------------------------------------------
// Gates, traps and rats
// ---------------------------------------------------------------------------

export function longWalkDirectors(): DirectorConfig[] {
    return [
        // Shut for good: the portcullis they came through, the old sally port and the two stairs.
        { type: 'gate', id: 'long_walk_portcullis', look: 'portcullis', area: { col: 21, row: 31, cols: 1, rows: 3 } },
        { type: 'gate', id: 'long_walk_sally_port', look: 'door', area: { col: 10, row: 32, cols: 1, rows: 2 } },
        { type: 'gate', id: 'long_walk_south_stair', look: 'door', area: { col: 15, row: 42, cols: 2, rows: 1 } },
        { type: 'gate', id: 'long_walk_guard_stair', look: 'door', area: { col: 13, row: 1, cols: 2, rows: 1 } },
        // Into the cell block, held by the winch.
        { type: 'gate', id: 'long_walk_exit', look: 'bars', area: { col: 21, row: 2, cols: 1, rows: 3 }, openVariable: LONG_WALK_WINCH_TURNED },
        // The plates come before the slits, so a volley is announced in the tick somebody steps on its plate.
        { type: 'floorTriggers', id: 'long_walk_floor', triggers: FLOOR_TRIGGERS },
        {
            type: 'wallTraps',
            id: 'long_walk_slits',
            arrow: { ...WALL_ARROW, abilityId: WALL_ARROW_ID },
            volleys: [
                ...FIRST_SLITS,
                ...LONG_WALK_PLATES.map(({ id, slits }): WallTrapVolley => ({
                    id: `row_${id}`,
                    slits,
                    cue: { kind: 'variable', variable: plateVariable(id) },
                })),
            ],
        },
        // The drain does not shut: a pack every twelve seconds until the winch is turned.
        {
            type: 'packs',
            id: 'long_walk_rats',
            template: ENEMY_CELL_RAT,
            holes: LONG_WALK_DRAINS,
            size: [{ minPlayers: 1, count: 5 }, { minPlayers: 2, count: 6 }, { minPlayers: 3, count: 7 }, { minPlayers: 4, count: 8 }],
            maxAliveByPlayers: [{ minPlayers: 1, count: 10 }, { minPlayers: 2, count: 12 }, { minPlayers: 4, count: 16 }],
            clock: { everySeconds: 12, firstDelaySeconds: 1.5 },
            warnSeconds: 1.5,
            startVariable: LONG_WALK_DRAIN_OPEN,
            stopWhenVariable: LONG_WALK_WINCH_TURNED,
        },
        {
            type: 'packs',
            id: 'long_walk_called_rats',
            template: ENEMY_CELL_RAT,
            holes: LONG_WALK_CALL_HOLES,
            size: [{ minPlayers: 1, count: 4 }, { minPlayers: 3, count: 6 }],
            clock: { cueVariable: WARDEN_CALL_VARIABLE, delaySeconds: 1.5 },
            warnSeconds: 1.5,
        },
    ];
}
