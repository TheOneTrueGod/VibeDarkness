/**
 * Long furniture (a bookshelf, a desk, a rack) built from **center** pieces that tile, closed off with a **cap** piece
 * at each end, so it never looks sawn off. See "Repeating pieces" in `AGENTS.md`.
 */

import type { DoodadPlacement } from '../managers/DoodadManager';
import { doodadLine } from './doodadLine';

/** The pieces of one kind of long furniture. All are 1x1. */
export interface DoodadRunPieces {
    /** The way the art runs. Default east-west. A run the other way turns the pieces. */
    drawn?: 'eastWest' | 'northSouth';
    /** Tiling pieces with no edge where they meet, cycled through along the run. */
    centers: readonly string[];
    /** Replaces the first cell's piece: closed on its west side (north in a column). */
    capStart: string;
    /** Replaces the last cell's piece: closed on its east side (south in a column). */
    capEnd: string;
}

/** An end that is `false` stays open: only where the run branches off the middle of another. At a corner, cap both runs. */
export interface DoodadRunEnds {
    start?: boolean;
    end?: boolean;
}

/**
 * One run from `from` east or south to `to`, both inclusive. Capped at both ends unless told otherwise. Pieces are
 * turned when the run does not go the way they are drawn. Needs two cells or more, so each cap has its own.
 */
export function doodadRun(
    pieces: DoodadRunPieces,
    from: { col: number; row: number },
    to: { col: number; row: number },
    { start = true, end = true }: DoodadRunEnds = {},
): DoodadPlacement[] {
    const south = to.col === from.col && to.row > from.row;
    const east = to.row === from.row && to.col > from.col;
    if (!south && !east) {
        throw new Error(`doodadRun ${pieces.capStart}: ${from.col},${from.row} to ${to.col},${to.row} must run east or south over 2+ cells`);
    }
    // Quarter turns that keep the start cap at the start: west to north, or north to west.
    const turned = pieces.drawn === 'northSouth' ? (east ? 270 : 0) : south ? 90 : 0;
    const run = doodadLine(pieces.centers, from, to, 1, turned);
    if (start) run[0]!.defId = pieces.capStart;
    if (end) run[run.length - 1]!.defId = pieces.capEnd;
    return run;
}
