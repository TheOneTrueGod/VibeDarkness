/**
 * Special tiles that abilities wake by hitting them: a def lists ability ids in `wokenByAbilities`, and the
 * sweep of one of those abilities wakes the dormant tiles it crosses.
 */
import { getSpecialTileDef } from '../../storylines/specialTileDefs';
import { CELL_SIZE } from '../../terrain/TerrainGrid';
import type { TerrainManager } from '../../terrain/TerrainManager';
import type { EventBus } from '../EventBus';
import type { SpecialTile } from './SpecialTile';
import { wakeSpecialTile } from './wakeSpecialTile';

/** The slice of the engine this needs; an engine without special tiles (test stubs) wakes nothing. */
export interface TileImpactEngine {
    specialTiles?: readonly SpecialTile[];
    eventBus: Pick<EventBus, 'emit'>;
    terrainManager?: TerrainManager | null;
}

interface Point {
    x: number;
    y: number;
}

function pointToSegmentDistance(p: Point, from: Point, to: Point): number {
    const dx = to.x - from.x;
    const dy = to.y - from.y;
    const lenSq = dx * dx + dy * dy;
    const t = lenSq === 0 ? 0 : Math.max(0, Math.min(1, ((p.x - from.x) * dx + (p.y - from.y) * dy) / lenSq));
    return Math.hypot(p.x - from.x - dx * t, p.y - from.y - dy * t);
}

/** Whether the segment passes through the square (slab clipping). */
function segmentCrossesSquare(from: Point, to: Point, left: number, top: number, size: number): boolean {
    let enter = 0;
    let exit = 1;
    for (const [start, delta, min] of [[from.x, to.x - from.x, left], [from.y, to.y - from.y, top]] as const) {
        if (delta === 0) {
            if (start < min || start > min + size) return false;
            continue;
        }
        const a = (min - start) / delta;
        const b = (min + size - start) / delta;
        enter = Math.max(enter, Math.min(a, b));
        exit = Math.min(exit, Math.max(a, b));
    }
    return enter <= exit;
}

/** Whether a circle of `radiusPx` swept from `from` to `to` overlaps the square cell at (`col`, `row`). */
function capsuleOverlapsCell(from: Point, to: Point, radiusPx: number, col: number, row: number, size: number): boolean {
    const left = col * size;
    const top = row * size;
    if (segmentCrossesSquare(from, to, left, top, size)) return true;
    // Apart, the closest pair includes a segment end or a square corner.
    const endDistance = (p: Point) =>
        Math.hypot(p.x - Math.max(left, Math.min(left + size, p.x)), p.y - Math.max(top, Math.min(top + size, p.y)));
    if (endDistance(from) <= radiusPx || endDistance(to) <= radiusPx) return true;
    const corners = [
        { x: left, y: top },
        { x: left + size, y: top },
        { x: left, y: top + size },
        { x: left + size, y: top + size },
    ];
    return corners.some((corner) => pointToSegmentDistance(corner, from, to) <= radiusPx);
}

/**
 * Wakes every standing, dormant tile whose def lists `abilityId` in `wokenByAbilities` and whose cell overlaps
 * the capsule swept from `from` to `to`. `activationLocked` only blocks proximity, so it is ignored here.
 * Returns the tiles woken.
 */
export function wakeTilesHitBy(
    engine: TileImpactEngine,
    abilityId: string,
    from: Point,
    to: Point,
    radiusPx: number,
): SpecialTile[] {
    const candidates = engine.specialTiles?.filter(
        (tile) => tile.dormant === true && tile.hp > 0 && getSpecialTileDef(tile.defId)?.wokenByAbilities?.includes(abilityId),
    );
    if (!candidates?.length) return [];
    const size = engine.terrainManager?.grid.cellSize ?? CELL_SIZE;
    const woken = candidates.filter((tile) => capsuleOverlapsCell(from, to, radiusPx, tile.col, tile.row, size));
    for (const tile of woken) wakeSpecialTile(engine.eventBus, tile);
    return woken;
}
