/**
 * A 3-long line of stone standing across an approach, plus the gravel that rings it.
 * Stone Tomb's Tomb Wall and Rock Slide's Impact Wall both place one.
 */

import { tileCentre, wallAxisAcross, type TileCoord } from '../../abilities/tileAreaHelpers';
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
    const stoneOff = tileShapes.wall(STONE_WALL_LENGTH, wallAxisAcross(from, toward));
    return {
        stone: cellsAroundTile(anchor, stoneOff),
        gravel: cellsAroundTile(anchor, tileShapes.surround(stoneOff)),
    };
}

/** Offsets of the wall (stone, then the gravel ring) for a hitbox `shapeFor`. */
export function stoneWallShape(
    from: { x: number; y: number },
    toward: { x: number; y: number },
): { dCol: number; dRow: number }[] {
    const anchor = { col: 0, row: 0 };
    const foot = stoneWallAt(from, toward, anchor);
    // Offsets relative to the anchor, stone first so the centre stays first.
    const toOffset = (cell: TileCoord) => ({ dCol: cell.col - anchor.col, dRow: cell.row - anchor.row });
    return [...foot.stone.map(toOffset), ...foot.gravel.map(toOffset)];
}

/** World point at the centre of a wall's anchor, for aiming the axis. */
export function wallAimPoint(anchor: TileCoord): { x: number; y: number } {
    return tileCentre(anchor);
}
