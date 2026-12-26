/**
 * The Long Walk (`026_west_wall_walk`), the lane prisoners were walked up one at a time: where everything is, and the
 * traps, gates and rats that move while it is played.
 *
 * All cells are mission-global over the two rooms: the long lane (58_45) is rows 0-21, the way in and the drain room
 * (58_46) are rows 22-43. The party comes in from the east at the portcullis, goes round by the south and north through
 * the drain room, then up the long lane beside the open cells to the winch room and out east.
 */

import { ENEMY_CELL_RAT, ENEMY_HUSK } from '../../../../constants/enemyConstants';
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

/** 1 = the first rat has shown what the stones do: a crowd comes the same way. */
export const LONG_WALK_CROWD_COMES = 'long_walk_crowd_comes';
/** 1 = somebody has come into the drain room: the grates open and the rats start. */
export const LONG_WALK_DRAIN_OPEN = 'long_walk_drain_open';
/** 1 = the winch in the drain room has been turned: the bars at the foot of the lane go up. */
export const LONG_WALK_LANE_OPEN = 'long_walk_lane_open';
/** 1 = somebody is in the lowest cell: whoever lies in it gets up. */
export const LONG_WALK_CELL_ENTERED = 'long_walk_cell_entered';
/** 1 = the winch in the lowest cell has been turned: the bars across the lane go up. */
export const LONG_WALK_LANE_CLEAR = 'long_walk_lane_clear';
/** 1 = the Warden has called, or somebody is at the last winch: rats come out of the open cells as well. */
export const LONG_WALK_CELLS_STIR = 'long_walk_cells_stir';
/** 1 = somebody is at the last winch: whoever is in the upper cell comes. */
export const LONG_WALK_WINCH_ROOM_ENTERED = 'long_walk_winch_room_entered';
/** 1 = the last winch has been turned: the way out opens and no more rats come. */
export const LONG_WALK_WINCH_TURNED = 'long_walk_winch_turned';

// ---------------------------------------------------------------------------
// Where things are
// ---------------------------------------------------------------------------

/** Round the bend, in sight of the lane north. A hero here is about to walk over the first plate: the rat goes first. */
export const LONG_WALK_RAT_CUE_AREA: Readonly<CellArea> = { col: 11, row: 38, cols: 5, rows: 4 };
/** That rat appears here and runs south to the other cell, straight over the plate between them. */
export const LONG_WALK_FIRST_RAT: Readonly<{ from: Cell; to: Cell }> = { from: { col: 12, row: 28 }, to: { col: 12, row: 40 } };
/** The crowd comes out of the drain room, the way the first one went. */
export const LONG_WALK_CROWD_HOLE: Readonly<Cell> = { col: 12, row: 26 };
/** The drain room's floor. */
export const LONG_WALK_DRAIN_ROOM: Readonly<CellArea> = { col: 11, row: 20, cols: 10, rows: 8 };
/** The open floor in front of the two drain grates in its side walls. */
export const LONG_WALK_DRAINS: readonly Cell[] = [
    { col: 11, row: 23 },
    { col: 20, row: 23 },
];
/** The lowest cell's floor, with the second winch in it. */
export const LONG_WALK_LOWEST_CELL: Readonly<CellArea> = { col: 11, row: 15, cols: 5, rows: 3 };
/** It is not empty: they get up out of the straw behind the winch, where the arrows of its corner go through. */
export const LONG_WALK_HUSK_CELLS: readonly Cell[] = [
    { col: 11, row: 15 },
    { col: 11, row: 17 },
];
/** The ones of the middle cell, behind the bars across the lane. */
export const LONG_WALK_LANE_HUSK_CELLS: readonly Cell[] = [
    { col: 13, row: 11 },
    { col: 13, row: 13 },
];
/** And the ones of the upper cell, who come for whoever is at the last winch. */
export const LONG_WALK_LAST_HUSK_CELLS: readonly Cell[] = [
    { col: 13, row: 7 },
    { col: 13, row: 9 },
];
/** The holes in the open cells beside the lane. The Warden's call at half health sets them off. */
export const LONG_WALK_CELL_HOLES: readonly Cell[] = [
    { col: 11, row: 8 },
    { col: 11, row: 12 },
];
/** The Warden stands at the top of the lane, in front of the winch room. */
export const LONG_WALK_WARDEN_CELL: Readonly<Cell> = { col: 17, row: 4 };
/** The winch room's floor. */
export const LONG_WALK_WINCH_ROOM: Readonly<CellArea> = { col: 11, row: 2, cols: 4, rows: 4 };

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
    [10, 21, 6], [21, 21, 6], [21, 27, 6], [15, 19, 5],
    // The long lane, from the walls between the open cells: its east wall is full of slits.
    [15, 18, 6], [15, 14, 6], [15, 10, 6], [15, 6, 6], [10, 8, 5], [10, 12, 5], [10, 16, 5],
    // The winch room.
    [10, 3, 6], [15, 2, 5],
]);

// ---------------------------------------------------------------------------
// Winches
// ---------------------------------------------------------------------------

interface LongWalkWinch {
    id: string;
    /** Its middle; it is 3 x 3. */
    cell: Cell;
    /** World seconds somebody has to stand at it. Each is heavier than the last. */
    seconds: number;
    /** The battle variable that becomes 1 when it has been turned. */
    turns: string;
}

/** Three sets of bars, each held by a winch on this side of it. The middle row of each is out of the way of the arrows. */
export const LONG_WALK_WINCHES: Readonly<Record<'drain' | 'cell' | 'top', LongWalkWinch>> = {
    // In the drain room, between the two grates.
    drain: { id: 'long_walk_winch_drain', cell: { col: 15, row: 21 }, seconds: 8, turns: LONG_WALK_LANE_OPEN },
    // At the back of the lowest open cell.
    cell: { id: 'long_walk_winch_cell', cell: { col: 13, row: 16 }, seconds: 9, turns: LONG_WALK_LANE_CLEAR },
    // In the winch room at the top.
    top: { id: 'long_walk_winch_top', cell: { col: 12, row: 3 }, seconds: 12, turns: LONG_WALK_WINCH_TURNED },
};

/** How fast a winch slips back when nobody is at it, as a share of how fast it is turned. */
const WINCH_SLIP = 0.5;

export const LONG_WALK_WINCH_TILES: readonly SpecialTilePlacement[] = Object.values(LONG_WALK_WINCHES).map(
    ({ id, cell, seconds }) => ({ ...WINCH_TILE_DEFAULTS, ...cell, groupId: id, activation: { durationSeconds: seconds, drainPerSecond: WINCH_SLIP / seconds } }),
);

// ---------------------------------------------------------------------------
// Traps
// ---------------------------------------------------------------------------

/** Slits one above the other in the same wall. */
const slitsInRows = (col: number, rows: readonly number[], facing: SlitFacing, reachTiles: number): ArrowSlit[] =>
    rows.map((row) => ({ col, row, facing, reachTiles }));

/**
 * The first thing they meet: three slits in the east wall, each on the same slow beat, one after another. The next arrow of
 * a slit is only announced when the last one has landed, in real time as well, or there is no way out between the two.
 */
const FIRST_BEAT_SEC = 3.9;
const FIRST_SLITS: readonly WallTrapVolley[] = [35, 37, 39].map((row, i) => ({
    id: `first_slit_${i + 1}`,
    slits: slitsInRows(21, [row], 'west', 10),
    cue: { kind: 'beat', everySec: FIRST_BEAT_SEC, firstSec: (i * FIRST_BEAT_SEC) / 3 },
}));

/** A plate and the row of slits it sets off. */
interface PlateTrap {
    id: string;
    plate: Cell;
    slits: readonly ArrowSlit[];
}

/**
 * Every plate sets off every second row of slits, so the way out is one step, wherever somebody stands. North of the first
 * lane the rows between are always the same ones, and they are the rows with a lamp in the wall: so is the middle row of
 * each winch.
 */
export const LONG_WALK_PLATES: readonly PlateTrap[] = [
    // The rat goes first: it is three tiles further south by the time the arrows cross, four in real time.
    { id: 'lane', plate: { col: 12, row: 31 }, slits: slitsInRows(15, [30, 32, 34, 35], 'west', 5) },
    // In the drain room, one on each side between a grate and the winch.
    { id: 'drain_west', plate: { col: 13, row: 22 }, slits: slitsInRows(10, [20, 22, 24], 'east', 10) },
    { id: 'drain_east', plate: { col: 17, row: 22 }, slits: slitsInRows(21, [20, 22, 24], 'west', 10) },
    // At the corner of the lowest cell: through the cell, on both sides of its winch.
    { id: 'run_1', plate: { col: 16, row: 17 }, slits: slitsInRows(21, [15, 17, 19], 'west', 10) },
    // Up the long lane. The slits are in the east wall and shoot through the open cells.
    { id: 'run_2', plate: { col: 17, row: 11 }, slits: slitsInRows(21, [7, 9, 11, 13], 'west', 10) },
    { id: 'run_3', plate: { col: 19, row: 7 }, slits: slitsInRows(21, [5, 7, 9, 11], 'west', 10) },
    // In the doorway of the winch room, beside the chain. From behind the winch, and across the lane outside, where the
    // rats come up: whoever steps on it as they come gets the ones behind as well.
    {
        id: 'top',
        plate: { col: 15, row: 4 },
        slits: [...slitsInRows(10, [2, 4], 'east', 10), ...slitsInRows(21, [5, 7], 'west', 10)],
    },
];

const plateVariable = (id: string): string => `long_walk_plate_${id}`;
/** Goes up when the first plate goes off. */
export const LONG_WALK_FIRST_PLATE = plateVariable('lane');

/** Iron rings in the floor of the long lane. */
export const LONG_WALK_RINGS: readonly Cell[] = [
    { col: 19, row: 12 },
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

/** Who comes, by how many play. */
const byPlayers = (one: number, two: number, three: number, four: number) =>
    [one, two, three, four].map((count, i) => ({ minPlayers: i + 1, count }));
const CROWD = byPlayers(5, 7, 8, 10);
const DRAIN_PACK = byPlayers(3, 4, 5, 5);
const CELL_PACK = byPlayers(3, 4, 4, 4);
/** Never more alive of each than this: together 8, 10 for two and 12 for more. */
const MOST_DRAIN_RATS = byPlayers(5, 6, 8, 8);
const MOST_CELL_RATS = CELL_PACK;
const CROWD_HUSKS = byPlayers(1, 1, 2, 2);
const CELL_HUSKS = byPlayers(1, 2, 3, 4);
const LANE_HUSKS = byPlayers(1, 2, 3, 3);

export function longWalkDirectors(): DirectorConfig[] {
    return [
        // Shut for good: the portcullis they came through, the old sally port and the two stairs.
        { type: 'gate', id: 'long_walk_portcullis', look: 'portcullis', area: { col: 21, row: 31, cols: 1, rows: 3 } },
        { type: 'gate', id: 'long_walk_sally_port', look: 'door', area: { col: 10, row: 32, cols: 1, rows: 2 } },
        { type: 'gate', id: 'long_walk_south_stair', look: 'door', area: { col: 15, row: 42, cols: 2, rows: 1 } },
        { type: 'gate', id: 'long_walk_guard_stair', look: 'door', area: { col: 13, row: 1, cols: 2, rows: 1 } },
        // Held by the winches: the foot of the lane, the lane above the lowest cell, and the way into the cell block.
        { type: 'gate', id: 'long_walk_lane_foot', look: 'bars', area: { col: 16, row: 19, cols: 5, rows: 1 }, openVariable: LONG_WALK_LANE_OPEN },
        { type: 'gate', id: 'long_walk_lane_bars', look: 'bars', area: { col: 16, row: 14, cols: 5, rows: 1 }, openVariable: LONG_WALK_LANE_CLEAR },
        {
            type: 'gate',
            id: 'long_walk_exit',
            look: 'bars',
            area: { col: 21, row: 2, cols: 1, rows: 3 },
            openVariable: LONG_WALK_WINCH_TURNED,
            moveSeconds: 2,
        },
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
        // After the first rat, a crowd over the same stone.
        {
            type: 'packs',
            id: 'long_walk_crowd',
            template: ENEMY_CELL_RAT,
            holes: [LONG_WALK_CROWD_HOLE],
            size: CROWD,
            clock: { cueVariable: LONG_WALK_CROWD_COMES },
            // Out of sight, and the first rat is warning enough.
            warnSeconds: 0,
        },
        // Behind the crowd, slow and right over the stone: one volley does not stop it.
        {
            type: 'packs',
            id: 'long_walk_crowd_husks',
            template: ENEMY_HUSK,
            holes: [LONG_WALK_CROWD_HOLE],
            size: CROWD_HUSKS,
            clock: { cueVariable: LONG_WALK_CROWD_COMES, delaySeconds: 2 },
            warnSeconds: 0,
        },
        // The drain does not shut: a pack every eight seconds, out of one grate and the other by turns, until the last winch is turned.
        {
            type: 'packs',
            id: 'long_walk_rats',
            template: ENEMY_CELL_RAT,
            holes: LONG_WALK_DRAINS,
            from: 'inTurn',
            size: DRAIN_PACK,
            maxAliveByPlayers: MOST_DRAIN_RATS,
            clock: { everySeconds: 8, firstDelaySeconds: 1.5 },
            warnSeconds: 1.5,
            startVariable: LONG_WALK_DRAIN_OPEN,
            stopWhenVariable: LONG_WALK_WINCH_TURNED,
        },
        // In the cell with the second winch: slow, large, and in the rows of the stone at its corner.
        {
            type: 'packs',
            id: 'long_walk_husks',
            template: ENEMY_HUSK,
            holes: LONG_WALK_HUSK_CELLS,
            size: CELL_HUSKS,
            clock: { cueVariable: LONG_WALK_CELL_ENTERED, delaySeconds: 1 },
            warnSeconds: 1.5,
        },
        // The middle cell lets go of its own when the bars across the lane go up, the upper one when somebody is at the last winch.
        {
            type: 'packs',
            id: 'long_walk_lane_husks',
            template: ENEMY_HUSK,
            holes: LONG_WALK_LANE_HUSK_CELLS,
            size: LANE_HUSKS,
            clock: { cueVariable: LONG_WALK_LANE_CLEAR, delaySeconds: 1.5 },
            warnSeconds: 1.5,
        },
        {
            type: 'packs',
            id: 'long_walk_last_husks',
            template: ENEMY_HUSK,
            holes: LONG_WALK_LAST_HUSK_CELLS,
            size: LANE_HUSKS,
            clock: { cueVariable: LONG_WALK_WINCH_ROOM_ENTERED, delaySeconds: 1.5 },
            warnSeconds: 1.5,
        },
        // From the Warden's call on, or from when somebody is at the last winch, they come out of the open cells as well.
        {
            type: 'packs',
            id: 'long_walk_cell_rats',
            template: ENEMY_CELL_RAT,
            holes: LONG_WALK_CELL_HOLES,
            size: CELL_PACK,
            maxAliveByPlayers: MOST_CELL_RATS,
            clock: { everySeconds: 8, firstDelaySeconds: 1.5 },
            warnSeconds: 1.5,
            startVariable: LONG_WALK_CELLS_STIR,
            stopWhenVariable: LONG_WALK_WINCH_TURNED,
        },
    ];
}
