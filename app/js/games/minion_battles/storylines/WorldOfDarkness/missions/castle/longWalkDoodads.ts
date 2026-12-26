/**
 * How The Long Walk is furnished (map doodads, pure decoration): the guard's corner by the portcullis, the drain with its
 * two grates, the open cells beside the lane, the track worn up the lane, the winch room and the chains of the winches. Gates, slits, plates, rings
 * and lamps are not doodads, and the winch draws itself.
 *
 * Only flat things lie on open floor, because units walk over them; the rest is in the walls (`longWalkLayout.ts`).
 */

import { DOODAD_RUNS } from '../../../../game/doodads/doodadDefs';
import { doodadLine } from '../../../../game/doodads/doodadLine';
import { doodadRun } from '../../../../game/doodads/doodadRun';
import type { DoodadPlacement, DoodadRotation } from '../../../../game/managers/DoodadManager';
import { LONG_WALK_DRAIN_ROOM, LONG_WALK_DRAINS } from './longWalkLayout';

/** `rotation` turns a piece drawn for a north wall: 90 for an east wall, 180 for a south wall, 270 for a west wall. */
function place(defId: string, col: number, row: number, rotation: DoodadRotation = 0): DoodadPlacement {
    return { defId, col, row, ...(rotation !== 0 ? { rotation } : {}) };
}

// --- The way in ----------------------------------------------------------------------

/** Where a guard sat by the portcullis: a bench along the wall, hooks over it and beside the gate. */
function guardCorner(): DoodadPlacement[] {
    return [
        place('WallHooks', 17, 28),
        place('WallBench', 18, 28),
        place('WallHooks', 21, 29, 90),
        place('WallHooks', 21, 30, 90),
    ];
}

// --- The drain -----------------------------------------------------------------------

/**
 * A grate in the wall beside each hole, and the channel's stone lips from one to the other. The winch between them (cols
 * 14 to 16) lets its chain out along its east side, north under the bars at the foot of the lane.
 */
function drain(): DoodadPlacement[] {
    const [west, east] = LONG_WALK_DRAINS;
    const { col, cols } = LONG_WALK_DRAIN_ROOM;
    return [
        ...doodadLine('DrainChannel', { col, row: west!.row }, { col: col + cols - 1, row: west!.row }),
        place('RatGrate', west!.col - 1, west!.row, 90),
        place('RatGrate', east!.col + 1, east!.row, 90),
        place('ClawMarks', 11, 22),
        place('ClawMarks', 19, 22),
        ...doodadRun(DOODAD_RUNS.winchChain, { col: 17, row: 20 }, { col: 17, row: 21 }, { start: false }),
    ];
}

// --- The open cells ------------------------------------------------------------------

/** Top row of the upper and the middle cell's floor (cols 11 to 15, three rows). */
const OPEN_CELL_ROWS = [7, 11] as const;

/** Straw, irons on the back wall and days counted on the wall above. */
function openCells(): DoodadPlacement[] {
    return OPEN_CELL_ROWS.flatMap((row, i) => [
        place('PenStraw', 11, row + (i % 2) * 2, i % 2 === 0 ? 0 : 180),
        place('PenStraw', 12, row + 2 - (i % 2) * 2),
        place('WallShackles', 10, row + (i % 2 === 0 ? 0 : 2), 270),
        place('TallyScratches', 11 + (i % 2), row - 1),
        place('ClawMarks', 13, row + 1),
    ]);
}

/**
 * The lowest cell (rows 15 to 17) has a winch in it (cols 12 to 14): straw along the back wall, where whoever lies in it
 * gets up. Its chain goes to a ring in the floor by the corner, and from there north under the bars across the lane.
 */
function lowestCell(): DoodadPlacement[] {
    return [
        place('PenStraw', 11, 15, 90),
        place('WallShackles', 10, 15, 270),
        place('WallShackles', 10, 17, 270),
        place('TallyScratches', 11, 14),
        place('WinchChain', 15, 16),
        ...doodadRun(DOODAD_RUNS.winchChain, { col: 16, row: 15 }, { col: 16, row: 16 }, { start: false }),
    ];
}

// --- The worn track ------------------------------------------------------------------

/** The lane's rows the track runs up, south to north. */
const TRACK_SOUTH_ROW = 22;
const TRACK_NORTH_ROW = 4;
/**
 * The rows in which the track steps a column over, and which way, going north. Between the steps it goes straight. It
 * passes beside every plate and ring of the lane.
 */
const TRACK_SHIFTS: Readonly<Record<number, -1 | 1>> = { 18: -1, 13: 1, 7: -1, 5: -1 };
const TRACK_SOUTH_COL = 18;

function wornTrack(): DoodadPlacement[] {
    const track: DoodadPlacement[] = [];
    let col = TRACK_SOUTH_COL;
    for (let row = TRACK_SOUTH_ROW; row >= TRACK_NORTH_ROW; row--) {
        const shift = TRACK_SHIFTS[row];
        if (shift === undefined) {
            track.push(place('WornTrack', col, row));
            continue;
        }
        track.push(shift > 0 ? place('WornTrackShiftEast', col, row) : place('WornTrackShiftWest', col - 1, row));
        col += shift;
    }
    return track;
}

// --- The winch room ------------------------------------------------------------------

/**
 * The winch (cols 11 to 13) lets its chain out to the east: it lies along the floor to the door it holds. Tools on the
 * walls, and the keeper's stool where it fell.
 */
function winchRoom(): DoodadPlacement[] {
    return [
        // No cap at the west end: the chain comes out of the winch.
        ...doodadRun(DOODAD_RUNS.winchChain, { col: 14, row: 3 }, { col: 20, row: 3 }, { start: false }),
        place('ToolRack', 11, 1),
        place('WallHooks', 10, 5, 270),
        place('KeyRack', 12, 1),
        place('TippedStool', 14, 5),
    ];
}

/** Doodads of mission 2. */
export function longWalkDoodads(): DoodadPlacement[] {
    return [...wornTrack(), ...drain(), ...openCells(), ...lowestCell(), ...guardCorner(), ...winchRoom()];
}
