/**
 * Rock Slide (0537) pick geometry. Imports no ability modules so the ability, its preview and its
 * tests all share one definition of where the picks land.
 *
 * Terrain checks live on TerrainManager (`isIntactRockAt`, `isInBounds`, `getEffectiveTerrainType`),
 * not here. The rock pick and direction pick hitboxes live here too.
 */

import { baseTerrainOf, TERRAIN_PROPERTIES, TerrainType } from '../../../terrain/TerrainType';
import type { TerrainManager } from '../../../terrain/TerrainManager';
import { wallAxisAcross, worldToTile, type TileCoord } from '../../../abilities/tileAreaHelpers';
import { TELEGRAPH_STYLES } from '../../../abilities/telegraphStyles';
import { cellsAroundTile, tileAreaHitbox, tileShapes } from '../../../hitboxes/TileAreaHitboxSpec';
import { ROCK_SLIDE_ROCK_MAX_TILE_OFFSET, ROCK_SLIDE_CAST_RANGE, STONE_WALL_LENGTH } from '../earthCoreConstants';

/** Rock pick: one tile within 2 tiles (Chebyshev) of the caster. */
export const ROCK_PICK_HITBOX = tileAreaHitbox({
    anchor: { kind: 'chebyshev', maxTileOffset: ROCK_SLIDE_ROCK_MAX_TILE_OFFSET },
    shape: tileShapes.single(),
    castRange: ROCK_SLIDE_CAST_RANGE,
    style: TELEGRAPH_STYLES.danger,
});

/** Direction pick: the caster-adjacent cardinal tile, with the slide arrow drawn on it. */
export const DIRECTION_PICK_HITBOX = tileAreaHitbox({
    anchor: { kind: 'adjacentCardinal' },
    shape: tileShapes.single(),
    castRange: ROCK_SLIDE_CAST_RANGE,
    style: TELEGRAPH_STYLES.danger,
    directionArrow: true,
});

/** Impact Wall offsets: the direction tile and the tiles beside it, across the slide (centre first). */
function laneOffsets(dirCol: number, dirRow: number) {
    return tileShapes.wall(STONE_WALL_LENGTH, wallAxisAcross({ x: 0, y: 0 }, { x: dirCol, y: dirRow }));
}

/** Impact Wall direction pick: the same anchor and arrow, with the side lanes' tiles telegraphed too. */
export const DIRECTION_PICK_WALL_HITBOX = tileAreaHitbox({
    anchor: { kind: 'adjacentCardinal' },
    shape: tileShapes.single(),
    shapeFor: (caster, aim) => {
        const dir = resolveSlideDirection(caster, aim);
        return dir ? laneOffsets(dir.dirCol, dir.dirRow) : tileShapes.single();
    },
    castRange: ROCK_SLIDE_CAST_RANGE,
    style: TELEGRAPH_STYLES.danger,
    directionArrow: true,
});

/**
 * Tiles the rocks start on: the direction tile, and with Impact Wall the tiles beside it across the
 * slide (centre first). Side tiles are not filtered here; the launch skips ones that are not spawnable.
 */
export function slideLaneTiles(dir: { tile: TileCoord; dirCol: number; dirRow: number }, walled: boolean): TileCoord[] {
    return walled ? cellsAroundTile(dir.tile, laneOffsets(dir.dirCol, dir.dirRow)) : [dir.tile];
}

/** Tile of the rock pick, or null if the aim does not resolve to a tile. */
export function resolveRockTile(caster: { x: number; y: number }, aim: { x: number; y: number }): TileCoord | null {
    return ROCK_PICK_HITBOX.resolveAnchor(caster, aim);
}

/** Direction pick: the caster-adjacent cardinal tile the aim points at, plus its unit direction. */
export function resolveSlideDirection(
    caster: { x: number; y: number },
    aim: { x: number; y: number },
): { tile: TileCoord; dirCol: number; dirRow: number } | null {
    const tile = DIRECTION_PICK_HITBOX.resolveAnchor(caster, aim);
    if (!tile) return null;
    const c = worldToTile(caster.x, caster.y);
    return { tile, dirCol: tile.col - c.col, dirRow: tile.row - c.row };
}

/**
 * Source tiles Rock Slide draws from without breaking: any caster may pick them, whatever its access,
 * and they stay standing.
 */
export const UNBROKEN_SLIDE_SOURCE_TYPES: readonly TerrainType[] = [TerrainType.Brick];

/** True when `tile` is a source the slide uses but leaves standing (Brick). */
export function isUnbrokenSlideSource(tm: TerrainManager, tile: TileCoord): boolean {
    return tm.isInBounds(tile.col, tile.row) && UNBROKEN_SLIDE_SOURCE_TYPES.includes(tm.getEffectiveTerrainType(tile.col, tile.row));
}

/** A legal rock pick: rock the caster may break, or an unbroken source (Brick). */
export function isSlideSourceTile(tm: TerrainManager, tile: TileCoord, casterId: string): boolean {
    return isUnbrokenSlideSource(tm, tile) || tm.canSourceAffectRockAt(tile.col, tile.row, casterId);
}

/** The rock may spawn on `tile` iff it is in bounds, not rock (or a Rock variant) and otherwise walkable. */
export function isSlideSpawnTile(tm: TerrainManager, tile: TileCoord): boolean {
    if (!tm.isInBounds(tile.col, tile.row)) return false;
    const type = tm.getEffectiveTerrainType(tile.col, tile.row);
    return baseTerrainOf(type) !== TerrainType.Rock && TERRAIN_PROPERTIES[type].passable;
}
