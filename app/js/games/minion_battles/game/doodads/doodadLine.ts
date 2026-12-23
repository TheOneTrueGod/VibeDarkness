import type { DoodadPlacement, DoodadRotation } from '../managers/DoodadManager';

/**
 * One doodad per step along a straight line of cells, `from` to `to` inclusive (a row, a column or a
 * 45-degree diagonal), every `step` cells: a table along a run of Brick, a carpet down an aisle, banners
 * along a wall. For a doodad wider or taller than one cell, pass its size as the step so they butt up.
 * Give several def ids to cycle through them (bookshelf slices), and `rotation` to turn each piece.
 */
export function doodadLine(
    defIds: string | readonly string[],
    from: { col: number; row: number },
    to: { col: number; row: number },
    step = 1,
    rotation: DoodadRotation = 0,
): DoodadPlacement[] {
    const ids = typeof defIds === 'string' ? [defIds] : defIds;
    const dc = Math.sign(to.col - from.col);
    const dr = Math.sign(to.row - from.row);
    const length = Math.max(Math.abs(to.col - from.col), Math.abs(to.row - from.row));
    if (dc !== 0 && dr !== 0 && Math.abs(to.col - from.col) !== Math.abs(to.row - from.row)) {
        throw new Error(`doodadLine ${ids.join('/')}: ${from.col},${from.row} to ${to.col},${to.row} is not straight`);
    }
    const placements: DoodadPlacement[] = [];
    for (let i = 0; i <= length; i += Math.max(1, step)) {
        placements.push({
            defId: ids[placements.length % ids.length]!,
            col: from.col + dc * i,
            row: from.row + dr * i,
            ...(rotation !== 0 ? { rotation } : {}),
        });
    }
    return placements;
}
