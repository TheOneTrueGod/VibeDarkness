/**
 * A 3-long line of stone standing across an approach, plus the gravel that rings it.
 * Stone Tomb's Tomb Wall places one. A diagonal approach (within 22.5° of one) gets a diagonal line
 * of the same 3 stones (`wallAxisAcrossWithDiagonals`); its gravel ring is every tile touching it.
 */

import { tileCentre, wallAxisAcrossWithDiagonals, type TileCoord } from '../../abilities/tileAreaHelpers';
import { cellsAroundTile, tileShapes } from '../../hitboxes/TileAreaHitboxSpec';
import { STONE_WALL_LENGTH } from './earthCoreConstants';

export interface StoneWallFootprint {
    /** The line of stone. The anchor tile is first. */
    stone: TileCoord[];
    /** Gravel tiles that touch the stone, and no stone tile. */
    gravel: TileCoord[];
}

/**
 * Wall centred on `anchor`, perpendicular to the line from `from` toward `toward`
 * (the caster toward the tomb, or back along a rock's travel toward where it stops).
 */
export function stoneWallAt(
    from: { x: number; y: number },
    toward: { x: number; y: number },
    anchor: TileCoord,
): StoneWallFootprint {
    const stoneOff = tileShapes.wall(STONE_WALL_LENGTH, wallAxisAcrossWithDiagonals(from, toward));
    return {
        stone: cellsAroundTile(anchor, stoneOff),
        gravel: cellsAroundTile(anchor, tileShapes.surround(stoneOff)),
    };
}

/** Offsets of the wall's stone and its gravel ring, relative to the anchor tile. */
export function stoneWallOffsets(
    from: { x: number; y: number },
    toward: { x: number; y: number },
): { stone: { dCol: number; dRow: number }[]; gravel: { dCol: number; dRow: number }[] } {
    const foot = stoneWallAt(from, toward, { col: 0, row: 0 });
    const toOffset = (cell: TileCoord) => ({ dCol: cell.col, dRow: cell.row });
    return { stone: foot.stone.map(toOffset), gravel: foot.gravel.map(toOffset) };
}

/** Offsets of the wall (stone, then the gravel ring) for a hitbox `shapeFor`. */
export function stoneWallShape(
    from: { x: number; y: number },
    toward: { x: number; y: number },
): { dCol: number; dRow: number }[] {
    // Stone first so the centre stays first.
    const { stone, gravel } = stoneWallOffsets(from, toward);
    return [...stone, ...gravel];
}

/** World point at the centre of a wall's anchor, for aiming the axis. */
export function wallAimPoint(anchor: TileCoord): { x: number; y: number } {
    return tileCentre(anchor);
}
