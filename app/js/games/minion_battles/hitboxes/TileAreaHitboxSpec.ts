/**
 * TileAreaHitboxSpec — ground-only tile-area select hitbox.
 *
 * One hitbox covers every tile-area select: an anchor tile picked by the player, plus a shape of
 * cell offsets around it. Ground-only: it never produces a unit lock-on. The committed order is the
 * pixel, and the ability derives its cells from that pixel with `resolveCells`, the same call the
 * preview uses, so preview and effect cannot drift.
 *
 * Anchors:
 * - `chebyshev`: the aim tile clamped to `maxTileOffset` tiles from the caster on each axis.
 * - `adjacentCardinal`: the caster-adjacent tile the aim points at, by dominant axis. Null when the
 *   aim sits exactly on the caster.
 *
 * Shapes (`tileShapes`): `single()`, `square(half)`, `rect(width, height)`, `plus()`, `disc(radiusTiles)`, `wall(length, axis)`,
 * `surround(core)`. A custom shape is a list of offsets. `cellsAroundTile` applies a shape to any anchor
 * tile (e.g. a projectile's landing tile), so non-select effects share the same tile footprint as their
 * previews. `shapeFor` replaces the static shape in previews and `resolveCells` when the footprint turns
 * with the aim (a wall across the caster's front). `zonesFor` splits the footprint into zones, each
 * telegraphed in its own style (a dark-red stone core inside a light-red gravel ring).
 * Cell order is shape order, so `plus()` puts the centre first.
 */

import type { Unit } from '../game/units/Unit';
import type { IAbilityPreviewGraphics } from '../abilities/Ability';
import {
    snapSquareTileAreaCenter,
    snapAdjacentCardinalTile,
    worldToTile,
    tileCentre,
    type TileCoord,
    type WallAxis,
} from '../abilities/tileAreaHelpers';
import { drawArrow, drawTileAreaTelegraph, drawTileAreaZones } from '../abilities/previewHelpers';
import { TELEGRAPH_STYLES, type TelegraphStyle } from '../abilities/telegraphStyles';
import { CELL_SIZE } from '../terrain/TerrainGrid';
import type { HitboxEngineContext, HitboxPreviewCaster } from './Hitbox';
import { HitboxSpec } from './HitboxSpec';
import { drawInvalidPickCross } from './invalidPickPreview';

/** Inset of the invalid cross from the anchor tile's edges, in px. */
const INVALID_TILE_CROSS_INSET = 6;

/** A cell offset from the anchor tile. */
export interface TileOffset {
    dCol: number;
    dRow: number;
}

/** One tile's step along each wall axis (the `+` side; the `-` side mirrors it). */
const WALL_AXIS_STEP: Record<WallAxis, TileOffset> = {
    horizontal: { dCol: 1, dRow: 0 },
    vertical: { dCol: 0, dRow: 1 },
    diagonalRising: { dCol: 1, dRow: -1 },
    diagonalFalling: { dCol: 1, dRow: 1 },
};

export const tileShapes = {
    /** The anchor tile only. */
    single(): TileOffset[] {
        return [{ dCol: 0, dRow: 0 }];
    },
    /** A (2*half+1) x (2*half+1) block, row-major. */
    square(half: number): TileOffset[] {
        const offsets: TileOffset[] = [];
        for (let dRow = -half; dRow <= half; dRow++) {
            for (let dCol = -half; dCol <= half; dCol++) offsets.push({ dCol, dRow });
        }
        return offsets;
    },
    /**
     * A `width` x `height` block, row-major. Odd sides are centred on the anchor tile; an even side
     * covers the anchor and the cells before it (up / left), so it is centred on the anchor tile's
     * top-left corner. Pair with {@link rectFootprintAnchor} to centre the block on a point.
     * e.g. rect(3, 3) = square(1); rect(2, 2) = the anchor and its west, north and north-west cells.
     */
    rect(width: number, height: number): TileOffset[] {
        const w = Math.max(1, Math.floor(width));
        const h = Math.max(1, Math.floor(height));
        const offsets: TileOffset[] = [];
        for (let dRow = -Math.floor(h / 2); dRow < Math.ceil(h / 2); dRow++) {
            for (let dCol = -Math.floor(w / 2); dCol < Math.ceil(w / 2); dCol++) offsets.push({ dCol, dRow });
        }
        return offsets;
    },
    /**
     * Every cell whose centre lies within `radiusTiles` (in tiles, centre to centre) of the anchor
     * tile's centre: the tile-snapped equivalent of a circle AoE centred on a tile. Centre first.
     * e.g. disc(1.5) = 3x3, disc(2) = 13-cell diamond, disc(2.375) = 5x5 minus corners.
     */
    disc(radiusTiles: number): TileOffset[] {
        const r = Math.max(0, radiusTiles);
        const span = Math.floor(r);
        const offsets: TileOffset[] = [{ dCol: 0, dRow: 0 }];
        for (let dRow = -span; dRow <= span; dRow++) {
            for (let dCol = -span; dCol <= span; dCol++) {
                if (dCol === 0 && dRow === 0) continue;
                if (dCol * dCol + dRow * dRow <= r * r) offsets.push({ dCol, dRow });
            }
        }
        return offsets;
    },
    /** Centre, then north, east, south and west. The centre is always first. */
    plus(): TileOffset[] {
        return [
            { dCol: 0, dRow: 0 },
            { dCol: 0, dRow: -1 },
            { dCol: 1, dRow: 0 },
            { dCol: 0, dRow: 1 },
            { dCol: -1, dRow: 0 },
        ];
    },
    /**
     * A line of `length` tiles through the anchor (centre first, then alternating sides).
     * `horizontal` runs along the row; `vertical` runs along the column; the diagonals step one column
     * and one row per tile (`diagonalRising` "/" up-right, `diagonalFalling` "\" down-right), so a
     * diagonal wall has the same number of tiles. Odd lengths keep the anchor centred.
     */
    wall(length: number, axis: WallAxis): TileOffset[] {
        const span = Math.max(0, Math.floor((Math.max(1, length) - 1) / 2));
        const step = WALL_AXIS_STEP[axis];
        const offsets: TileOffset[] = [{ dCol: 0, dRow: 0 }];
        for (let i = 1; i <= span; i++) {
            // `0 -` keeps the unused axis +0 rather than -0.
            offsets.push({ dCol: 0 - i * step.dCol, dRow: 0 - i * step.dRow }, { dCol: i * step.dCol, dRow: i * step.dRow });
        }
        return offsets;
    },
    /** Every cell that touches `core` (8-neighbour), excluding the core itself. */
    surround(core: readonly TileOffset[]): TileOffset[] {
        const coreKeys = new Set(core.map((o) => `${o.dCol},${o.dRow}`));
        const out: TileOffset[] = [];
        const seen = new Set<string>();
        for (const cell of core) {
            for (let dRow = -1; dRow <= 1; dRow++) {
                for (let dCol = -1; dCol <= 1; dCol++) {
                    if (dCol === 0 && dRow === 0) continue;
                    const key = `${cell.dCol + dCol},${cell.dRow + dRow}`;
                    if (coreKeys.has(key) || seen.has(key)) continue;
                    seen.add(key);
                    out.push({ dCol: cell.dCol + dCol, dRow: cell.dRow + dRow });
                }
            }
        }
        return out;
    },
};

/** Part of a tile-area footprint telegraphed in its own style. */
export interface TileAreaZone {
    shape: readonly TileOffset[];
    /** Overrides on the hitbox's style for this zone. */
    style?: Partial<TelegraphStyle>;
}

export type TileAreaAnchor =
    | { kind: 'chebyshev'; maxTileOffset: number }
    | { kind: 'adjacentCardinal' };

export interface TileAreaHitboxOptions {
    anchor: TileAreaAnchor;
    shape: readonly TileOffset[];
    /** Nominal px tether for the select step and range derivation (see `castRange` docs below). */
    castRange: number;
    /** Telegraph palette. Defaults to `TELEGRAPH_STYLES.danger`; any field may be overridden. */
    style?: Partial<TelegraphStyle>;
    /** Stroke the internal boundaries between cells. Default false. */
    gridLines?: boolean;
    /** Draw an arrow from the caster toward the anchor tile. Requires an `adjacentCardinal` anchor. */
    directionArrow?: boolean;
    /**
     * Footprint for this aim, used by previews and `resolveCells` instead of `shape`.
     * `shape` remains the fallback for `cellsAround`, which has no aim.
     */
    shapeFor?: (caster: { x: number; y: number }, aim: { x: number; y: number }) => readonly TileOffset[];
    /**
     * Footprint for this aim split into zones, each drawn in its own style. Takes precedence over
     * `shapeFor`: the footprint (and `resolveCells`) is every zone's shape, in zone order.
     */
    zonesFor?: (caster: { x: number; y: number }, aim: { x: number; y: number }) => readonly TileAreaZone[];
}

export class TileAreaHitboxSpec extends HitboxSpec {
    readonly anchor: TileAreaAnchor;
    readonly shape: readonly TileOffset[];
    /**
     * Nominal px tether for the select step / `defineAbility` range derivation. The authoritative
     * limit is the anchor (`maxTileOffset`), re-applied by `resolveAnchor`. Kept loose so the
     * targeting tool's radial clamp never trims a legal far pick onto a different tile.
     */
    readonly castRange: number;
    readonly gridLines: boolean;
    readonly directionArrow: boolean;
    private readonly shapeFor?: (caster: { x: number; y: number }, aim: { x: number; y: number }) => readonly TileOffset[];
    private readonly zonesFor?: (caster: { x: number; y: number }, aim: { x: number; y: number }) => readonly TileAreaZone[];
    private readonly style: TelegraphStyle;

    constructor(opts: TileAreaHitboxOptions) {
        super();
        if (opts.shape.length === 0) throw new Error('TileAreaHitboxSpec: shape must have at least one cell');
        if (opts.directionArrow && opts.anchor.kind !== 'adjacentCardinal') {
            throw new Error('TileAreaHitboxSpec: directionArrow requires an adjacentCardinal anchor');
        }
        this.anchor = opts.anchor;
        this.shape = opts.shape.map((o) => ({ dCol: o.dCol, dRow: o.dRow }));
        this.castRange = opts.castRange;
        this.gridLines = opts.gridLines ?? false;
        this.directionArrow = opts.directionArrow ?? false;
        this.shapeFor = opts.shapeFor;
        this.zonesFor = opts.zonesFor;
        this.style = { ...TELEGRAPH_STYLES.danger, ...opts.style };
    }

    /** The footprint for this aim: every zone (`zonesFor`), else `shapeFor`, else the static shape. */
    private shapeAt(caster: { x: number; y: number }, aim: { x: number; y: number }): readonly TileOffset[] {
        if (this.zonesFor) return this.zonesFor(caster, aim).flatMap((zone) => zone.shape);
        return this.shapeFor?.(caster, aim) ?? this.shape;
    }

    get maxRange(): number {
        return this.castRange;
    }

    /** Ground-only: never a unit lock-on. */
    override get numTargets(): number {
        return 0;
    }

    /**
     * The anchor tile for an aim point. Null only for an `adjacentCardinal` anchor aimed exactly at
     * the caster; a `chebyshev` anchor always exists.
     */
    resolveAnchor(caster: { x: number; y: number }, aim: { x: number; y: number }): TileCoord | null {
        if (this.anchor.kind === 'chebyshev') {
            return snapSquareTileAreaCenter(caster.x, caster.y, aim.x, aim.y, this.anchor.maxTileOffset);
        }
        return snapAdjacentCardinalTile(caster.x, caster.y, aim.x, aim.y);
    }

    /** The cells the shape covers around `anchor`. Not bounds-filtered: callers with grid access skip out-of-bounds cells. */
    cellsAround(anchor: TileCoord): TileCoord[] {
        return cellsAroundTile(anchor, this.shape);
    }

    /** Cells covered for an aim point, or an empty list when there is no anchor. */
    resolveCells(caster: { x: number; y: number }, aim: { x: number; y: number }): TileCoord[] {
        const anchor = this.resolveAnchor(caster, aim);
        return anchor ? cellsAroundTile(anchor, this.shapeAt(caster, aim)) : [];
    }

    renderTargetingPreview(
        gr: IAbilityPreviewGraphics,
        caster: HitboxPreviewCaster,
        mouseWorld: { x: number; y: number },
        _units: Unit[],
    ): Unit[] {
        gr.clear();
        const anchor = this.resolveAnchor(caster, mouseWorld);
        if (!anchor) return [];
        if (this.zonesFor) {
            const zones = this.zonesFor(caster, mouseWorld).map((zone) => ({
                cells: cellsAroundTile(anchor, zone.shape),
                style: { ...this.style, ...zone.style },
            }));
            drawTileAreaZones(gr, zones, { gridLines: this.gridLines });
        } else {
            drawTileAreaTelegraph(gr, cellsAroundTile(anchor, this.shapeAt(caster, mouseWorld)), this.style, { gridLines: this.gridLines });
        }
        if (this.directionArrow) {
            const from = worldToTile(caster.x, caster.y);
            drawArrow(gr, tileCentre(anchor), anchor.col - from.col, anchor.row - from.row, this.style.color);
        }
        return [];
    }

    /**
     * Greys the cells the pick would cover and draws one cross on the anchor tile. An aim with no
     * anchor (an adjacentCardinal aimed at the caster) gets the default cross at the aim point.
     */
    override renderInvalidPreview(
        gr: IAbilityPreviewGraphics,
        caster: HitboxPreviewCaster,
        aim: { x: number; y: number },
    ): void {
        const anchor = this.resolveAnchor(caster, aim);
        if (!anchor) {
            drawInvalidPickCross(gr, aim.x, aim.y);
            return;
        }
        drawTileAreaTelegraph(gr, cellsAroundTile(anchor, this.shapeAt(caster, aim)), TELEGRAPH_STYLES.invalid);
        const centre = tileCentre(anchor);
        drawInvalidPickCross(gr, centre.x, centre.y, CELL_SIZE / 2 - INVALID_TILE_CROSS_INSET);
    }

    resolveTargets(_caster: Unit, _aimPoint: { x: number; y: number }, _units: Unit[]): Unit[] {
        return [];
    }

    resolveHits(
        _engine: HitboxEngineContext,
        _caster: Unit,
        _aimX: number,
        _aimY: number,
        _lockOnId?: string,
    ): Unit[] {
        return [];
    }
}

/** The cells `shape` covers around `anchor` (not bounds-filtered). */
export function cellsAroundTile(anchor: TileCoord, shape: readonly TileOffset[]): TileCoord[] {
    return shape.map((o) => ({ col: anchor.col + o.dCol, row: anchor.row + o.dRow }));
}

/**
 * Where to anchor a `tileShapes.rect(width, height)` so the block sits on whole cells nearest to
 * `point`: an odd side snaps to the centre of the tile it is in, an even side to the nearest grid line.
 */
export function rectFootprintAnchor(point: { x: number; y: number }, width: number, height: number): { x: number; y: number } {
    const snap = (v: number, size: number): number =>
        Math.floor(size) % 2 === 0
            ? Math.round(v / CELL_SIZE) * CELL_SIZE
            : Math.floor(v / CELL_SIZE) * CELL_SIZE + CELL_SIZE / 2;
    return { x: snap(point.x, width), y: snap(point.y, height) };
}

/** The cells `shape` covers around the tile containing world point `point`. */
export function cellsAroundPoint(point: { x: number; y: number }, shape: readonly TileOffset[]): TileCoord[] {
    return cellsAroundTile(worldToTile(point.x, point.y), shape);
}

export function tileAreaHitbox(opts: TileAreaHitboxOptions): TileAreaHitboxSpec {
    return new TileAreaHitboxSpec(opts);
}
