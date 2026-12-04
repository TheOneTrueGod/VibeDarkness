/**
 * TerrainRenderer - Renders terrain using per-type layer renderers to a cached PixiJS Sprite.
 *
 * Each terrain type declares a render strategy in TERRAIN_PROPERTIES. TerrainRenderer obtains
 * the correct TerrainLayerRenderer via getRenderer() and delegates all drawing to it. The
 * result is baked into an offscreen canvas and converted to a PixiJS Sprite once per battle.
 *
 * Dynamic updates: `update(tm)` runs each frame and repaints dirty cells using effective terrain
 * (floor + bedrock). Cells become dirty through `invalidateTile(col, row)` (wired to
 * `terrain_stone_damaged`), and also when `update` finds a cell whose effective terrain differs
 * from what was last painted. That scan runs only when `tm.navEpoch` (bumped on every passability
 * change) or the TerrainManager instance changes, so rock raised with `createOrMarkRock` (which
 * emits no event) and rock removed by a checkpoint restore are drawn too.
 */

import { Sprite, Texture } from 'pixi.js';
import { TerrainType, TERRAIN_PROPERTIES } from './TerrainType';
import type { TerrainManager } from './TerrainManager';
import type { TerrainLayerRenderer } from './TerrainLayerRenderer';
import { MarchingSquaresLayerRenderer } from './MarchingSquaresLayerRenderer';
import { HardEdgeLayerRenderer } from './HardEdgeLayerRenderer';
import { LAYER_ORDER } from './terrainLayerOrder';

export { LAYER_ORDER };

/**
 * Cells around a changed tile that are repainted. Corner owners (`cornerOwner.ts`) read a vertex's four
 * cells and each of their sides, so a change can alter corner cuts up to two cells away.
 */
const REPAINT_RADIUS = 2;

function cellKey(col: number, row: number): string {
    return `${col},${row}`;
}

export class TerrainRenderer {
    private cachedSprite: Sprite | null = null;
    /** TerrainManager the cached sprite was built from. */
    private builtTm: TerrainManager | null = null;
    private canvas: HTMLCanvasElement | null = null;
    private ctx: CanvasRenderingContext2D | null = null;
    private gridWidth: number = 0;
    private gridHeight: number = 0;
    private cellSize: number = 0;
    private dirtyTiles: Set<string> = new Set();
    /** Effective terrain of each cell as last painted, row-major. */
    private paintedTypes: TerrainType[] = [];
    /** TerrainManager and navEpoch at the last change scan (see `update`). */
    private scannedTm: TerrainManager | null = null;
    private scannedNavEpoch: number = -1;

    private readonly layerRenderers = new Map<TerrainType, TerrainLayerRenderer>();

    /**
     * Returns the cached layer renderer for a terrain type, creating it on first use.
     * The concrete class is chosen from the type's renderStrategy in TERRAIN_PROPERTIES.
     */
    private getRenderer(terrainType: TerrainType): TerrainLayerRenderer {
        let r = this.layerRenderers.get(terrainType);
        if (!r) {
            r = TERRAIN_PROPERTIES[terrainType].renderStrategy === 'hard-edge'
                ? new HardEdgeLayerRenderer(terrainType)
                : new MarchingSquaresLayerRenderer(terrainType);
            this.layerRenderers.set(terrainType, r);
        }
        return r;
    }

    /**
     * Build the terrain sprite for `tm`. Returns the cached sprite when it was built for this same
     * TerrainManager; a different one (another mission, or a rebuilt preview on a renderer that
     * outlives it) gets a fresh sprite, since the old canvas has the old map's size and terrain.
     * Returns a PixiJS Sprite that should be added at the bottom of the scene.
     */
    buildSprite(tm: TerrainManager): Sprite {
        if (this.cachedSprite && this.builtTm === tm) return this.cachedSprite;
        if (this.cachedSprite) this.destroy();

        const { grid } = tm;
        const worldW = grid.width * grid.cellSize;
        const worldH = grid.height * grid.cellSize;

        const canvas = document.createElement('canvas');
        canvas.width = worldW;
        canvas.height = worldH;
        // The noise pass reads pixels back (getImageData) on build and on every repainted cell, so
        // keep this offscreen canvas in CPU memory, where readback is cheap.
        const ctx = canvas.getContext('2d', { willReadFrequently: true })!;

        // Base layer: fill with dirt
        ctx.fillStyle = TERRAIN_PROPERTIES[TerrainType.Dirt].color;
        ctx.fillRect(0, 0, worldW, worldH);

        const getTypeAt = (c: number, r: number): TerrainType => tm.getEffectiveTerrainType(c, r);

        for (const terrainType of LAYER_ORDER) {
            this.getRenderer(terrainType).drawLayer(ctx, getTypeAt, grid.width, grid.height, grid.cellSize);
        }

        this.drawGridOverlay(ctx, grid.cellSize, grid.width, grid.height);
        this.drawNoiseOverlay(ctx, 0, 0, worldW, worldH);
        this.clearImpassableCells(ctx, getTypeAt, grid.width, grid.height, grid.cellSize);

        const texture = Texture.from({ resource: canvas, label: 'terrain' });
        const sprite = new Sprite(texture);
        sprite.x = 0;
        sprite.y = 0;
        sprite.label = 'terrain';

        this.cachedSprite = sprite;
        this.builtTm = tm;
        this.canvas = canvas;
        this.ctx = ctx;
        this.gridWidth = grid.width;
        this.gridHeight = grid.height;
        this.cellSize = grid.cellSize;
        this.paintedTypes = new Array<TerrainType>(grid.width * grid.height);
        for (let row = 0; row < grid.height; row++) {
            for (let col = 0; col < grid.width; col++) {
                this.paintedTypes[row * grid.width + col] = getTypeAt(col, row);
            }
        }
        this.scannedTm = tm;
        this.scannedNavEpoch = tm.navEpoch;
        return sprite;
    }

    /**
     * Marks every cell whose effective terrain differs from what was last painted. Skipped unless the
     * TerrainManager or its navEpoch changed since the last scan, so it costs nothing on most frames.
     */
    private invalidateChangedCells(tm: TerrainManager): void {
        if (tm === this.scannedTm && tm.navEpoch === this.scannedNavEpoch) return;
        this.scannedTm = tm;
        this.scannedNavEpoch = tm.navEpoch;
        for (let row = 0; row < this.gridHeight; row++) {
            for (let col = 0; col < this.gridWidth; col++) {
                if (tm.getEffectiveTerrainType(col, row) !== this.paintedTypes[row * this.gridWidth + col]) {
                    this.invalidateTile(col, row);
                }
            }
        }
    }

    /**
     * Mark a tile and its neighbourhood (`REPAINT_RADIUS`) as needing a redraw.
     * Call when a floor tile changes effective terrain (e.g. rock → rubble).
     */
    invalidateTile(col: number, row: number): void {
        for (let dr = -REPAINT_RADIUS; dr <= REPAINT_RADIUS; dr++) {
            for (let dc = -REPAINT_RADIUS; dc <= REPAINT_RADIUS; dc++) {
                const nc = col + dc;
                const nr = row + dr;
                if (nc >= 0 && nc < this.gridWidth && nr >= 0 && nr < this.gridHeight) {
                    this.dirtyTiles.add(cellKey(nc, nr));
                }
            }
        }
    }

    /**
     * Repaint all dirty tiles using effective terrain from the TerrainManager.
     * Call once per render frame after the engine has ticked.
     */
    update(tm: TerrainManager): void {
        if (!this.canvas || !this.ctx || !this.cachedSprite) return;
        this.invalidateChangedCells(tm);
        if (this.dirtyTiles.size === 0) return;

        for (const key of this.dirtyTiles) {
            const [col, row] = key.split(',').map(Number);
            this.repaintCell(this.ctx, tm, col, row);
            this.paintedTypes[row * this.gridWidth + col] = tm.getEffectiveTerrainType(col, row);
        }
        this.dirtyTiles.clear();

        // Push canvas changes to the GPU.
        this.cachedSprite.texture.source.update();
    }

    /**
     * Repaint a single cell using effective terrain, applying the same
     * post-processing (grid lines, noise) as the initial full-canvas build.
     * A clip region restricts all drawing to the cell's exact pixel bounds so
     * shared boundary lines between neighbouring repainted cells don't double up.
     */
    private repaintCell(
        ctx: CanvasRenderingContext2D,
        tm: TerrainManager,
        col: number,
        row: number,
    ): void {
        const cs = this.cellSize;
        const x = col * cs;
        const y = row * cs;

        ctx.save();
        ctx.beginPath();
        ctx.rect(x, y, cs, cs);
        ctx.clip();

        ctx.clearRect(x, y, cs, cs);

        const getTypeAt = (c: number, r: number): TerrainType => tm.getEffectiveTerrainType(c, r);

        // Impassable renders as void (transparent, no fill/grid/noise) — same as the area outside
        // the map bounds. Leaving the clearRect above as the only drawing achieves that.
        if (getTypeAt(col, row) !== TerrainType.Impassable) {
            ctx.fillStyle = TERRAIN_PROPERTIES[TerrainType.Dirt].color;
            ctx.fillRect(x, y, cs, cs);

            for (const terrainType of LAYER_ORDER) {
                this.getRenderer(terrainType).drawCell(ctx, x, y, cs, col, row, getTypeAt, this.gridWidth, this.gridHeight);
            }

            this.drawGridOverlayCell(ctx, col, row, cs);
        }

        ctx.restore();

        // Noise is applied via getImageData/putImageData which ignore clip; apply after restore.
        if (getTypeAt(col, row) !== TerrainType.Impassable) {
            this.drawNoiseOverlay(ctx, x, y, cs, cs);
        }
    }

    /** Subtle grid lines across the full canvas. */
    private drawGridOverlay(
        ctx: CanvasRenderingContext2D,
        cs: number,
        gridWidth: number,
        gridHeight: number,
    ): void {
        ctx.strokeStyle = 'rgba(0, 0, 0, 0.06)';
        ctx.lineWidth = 1;

        for (let c = 1; c < gridWidth; c++) {
            ctx.beginPath();
            ctx.moveTo(c * cs, 0);
            ctx.lineTo(c * cs, gridHeight * cs);
            ctx.stroke();
        }

        for (let r = 1; r < gridHeight; r++) {
            ctx.beginPath();
            ctx.moveTo(0, r * cs);
            ctx.lineTo(gridWidth * cs, r * cs);
            ctx.stroke();
        }
    }

    /** Redraws the grid line segments that pass through or border a single cell. */
    private drawGridOverlayCell(
        ctx: CanvasRenderingContext2D,
        col: number,
        row: number,
        cs: number,
    ): void {
        ctx.strokeStyle = 'rgba(0, 0, 0, 0.06)';
        ctx.lineWidth = 1;

        const x = col * cs;
        const y = row * cs;

        if (col > 0) {
            ctx.beginPath();
            ctx.moveTo(x, y);
            ctx.lineTo(x, y + cs);
            ctx.stroke();
        }
        if (col + 1 < this.gridWidth) {
            ctx.beginPath();
            ctx.moveTo(x + cs, y);
            ctx.lineTo(x + cs, y + cs);
            ctx.stroke();
        }
        if (row > 0) {
            ctx.beginPath();
            ctx.moveTo(x, y);
            ctx.lineTo(x + cs, y);
            ctx.stroke();
        }
        if (row + 1 < this.gridHeight) {
            ctx.beginPath();
            ctx.moveTo(x, y + cs);
            ctx.lineTo(x + cs, y + cs);
            ctx.stroke();
        }
    }

    /**
     * Punches transparent holes for Impassable cells so they read as void — identical to the area
     * outside the map bounds — instead of the dirt/grid/noise base laid down for every cell above.
     */
    private clearImpassableCells(
        ctx: CanvasRenderingContext2D,
        getTypeAt: (c: number, r: number) => TerrainType,
        gridWidth: number,
        gridHeight: number,
        cellSize: number,
    ): void {
        for (let row = 0; row < gridHeight; row++) {
            for (let col = 0; col < gridWidth; col++) {
                if (getTypeAt(col, row) === TerrainType.Impassable) {
                    ctx.clearRect(col * cellSize, row * cellSize, cellSize, cellSize);
                }
            }
        }
    }

    /** Light noise overlay for visual texture, applied to the specified pixel region. */
    private drawNoiseOverlay(
        ctx: CanvasRenderingContext2D,
        x: number,
        y: number,
        width: number,
        height: number,
    ): void {
        const imageData = ctx.getImageData(x, y, width, height);
        const data = imageData.data;

        for (let i = 0; i < data.length; i += 4) {
            const noise = (Math.random() - 0.5) * 12;
            data[i] = Math.max(0, Math.min(255, data[i] + noise));
            data[i + 1] = Math.max(0, Math.min(255, data[i + 1] + noise));
            data[i + 2] = Math.max(0, Math.min(255, data[i + 2] + noise));
        }

        ctx.putImageData(imageData, x, y);
    }

    /** Clean up the cached sprite. */
    destroy(): void {
        if (this.cachedSprite) {
            this.cachedSprite.texture.destroy(true);
            this.cachedSprite.destroy();
            this.cachedSprite = null;
        }
        this.builtTm = null;
        this.canvas = null;
        this.ctx = null;
        this.dirtyTiles.clear();
        this.paintedTypes = [];
        this.scannedTm = null;
        this.scannedNavEpoch = -1;
        this.layerRenderers.clear();
    }
}
