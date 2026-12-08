/**
 * Single-cell terrain painting shared by `TerrainRenderer.repaintCell` and UI previews
 * (`ui/components/terrainDetails/TerrainTilePreview`).
 *
 * Paints one cell exactly as the battle map does: a dirt base, then every layer renderer in
 * `LAYER_ORDER` through its neighbour-aware `drawCell`, so edges, corner cuts and surface patterns
 * match the map around it. Grid lines, noise and the Impassable void stay with `TerrainRenderer`.
 */

import { TerrainType, TERRAIN_PROPERTIES } from './TerrainType';
import type { TerrainLayerRenderer } from './TerrainLayerRenderer';
import { MarchingSquaresLayerRenderer } from './MarchingSquaresLayerRenderer';
import { HardEdgeLayerRenderer } from './HardEdgeLayerRenderer';
import { LAYER_ORDER } from './terrainLayerOrder';

export type TerrainTypeAt = (col: number, row: number) => TerrainType;

/** A new layer renderer for `type`, chosen from its `renderStrategy`. */
export function createTerrainLayerRenderer(type: TerrainType): TerrainLayerRenderer {
    return TERRAIN_PROPERTIES[type].renderStrategy === 'hard-edge'
        ? new HardEdgeLayerRenderer(type)
        : new MarchingSquaresLayerRenderer(type);
}

const sharedRenderers = new Map<TerrainType, TerrainLayerRenderer>();

/** Process-wide cached layer renderer for `type` (renderers hold no per-map state). */
export function getSharedTerrainLayerRenderer(type: TerrainType): TerrainLayerRenderer {
    let r = sharedRenderers.get(type);
    if (!r) {
        r = createTerrainLayerRenderer(type);
        sharedRenderers.set(type, r);
    }
    return r;
}

export interface PaintTerrainCellOptions {
    /** Grid size, so marching squares can skip off-grid neighbours. Omit when unknown. */
    gridWidth?: number;
    gridHeight?: number;
    /** Renderer lookup; defaults to {@link getSharedTerrainLayerRenderer}. */
    getRenderer?: (type: TerrainType) => TerrainLayerRenderer;
}

/**
 * Paint cell (`col`, `row`) at canvas position (`x`, `y`), `cellSize` px square: dirt base, then
 * every layer in `LAYER_ORDER`. Callers clip to the cell when neighbours must not be touched.
 */
export function paintTerrainCell(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    cellSize: number,
    col: number,
    row: number,
    getTypeAt: TerrainTypeAt,
    options: PaintTerrainCellOptions = {},
): void {
    const getRenderer = options.getRenderer ?? getSharedTerrainLayerRenderer;
    ctx.fillStyle = TERRAIN_PROPERTIES[TerrainType.Dirt].color;
    ctx.fillRect(x, y, cellSize, cellSize);
    for (const terrainType of LAYER_ORDER) {
        getRenderer(terrainType).drawCell(
            ctx, x, y, cellSize, col, row, getTypeAt, options.gridWidth, options.gridHeight,
        );
    }
}
