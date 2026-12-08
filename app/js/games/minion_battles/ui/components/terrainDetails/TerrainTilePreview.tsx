import React, { useEffect, useRef } from 'react';
import { CELL_SIZE } from '../../../terrain/TerrainGrid';
import { TERRAIN_PROPERTIES, TerrainType } from '../../../terrain/TerrainType';
import { paintTerrainCell, type TerrainTypeAt } from '../../../terrain/terrainCellPaint';

export interface TerrainTilePreviewProps {
    /** Neighbour-aware terrain lookup (the map's effective terrain), so the tile's edges match the map. */
    getTypeAt: TerrainTypeAt;
    col: number;
    row: number;
    /** Rendered width and height in CSS px. */
    sizePx: number;
    /** Grid size, so soft edges skip off-map neighbours like the battle map does. */
    gridWidth?: number;
    gridHeight?: number;
    /** Change to force a redraw when neighbours change but `getTypeAt` is the same function. */
    revision?: string | number;
    className?: string;
}

/** Colour shown for void (Impassable) cells, like the darkness outside the map. */
const VOID_COLOR = '#0b0f1a';

/**
 * One terrain cell drawn by the real layer renderers (`paintTerrainCell`), scaled to `sizePx`.
 * Falls back to the terrain's flat colour if the renderers throw.
 */
export default function TerrainTilePreview({
    getTypeAt,
    col,
    row,
    sizePx,
    gridWidth,
    gridHeight,
    revision,
    className,
}: TerrainTilePreviewProps) {
    const ref = useRef<HTMLCanvasElement>(null);
    const type = getTypeAt(col, row);
    const fallbackColor =
        type === TerrainType.Impassable ? VOID_COLOR : (TERRAIN_PROPERTIES[type]?.color ?? VOID_COLOR);

    useEffect(() => {
        const canvas = ref.current;
        const ctx = canvas?.getContext('2d');
        if (!canvas || !ctx) return;
        const dpr = typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1;
        const px = Math.max(1, Math.round(sizePx * dpr));
        canvas.width = px;
        canvas.height = px;
        ctx.setTransform(px / CELL_SIZE, 0, 0, px / CELL_SIZE, 0, 0);
        ctx.clearRect(0, 0, CELL_SIZE, CELL_SIZE);
        if (type === TerrainType.Impassable) {
            ctx.fillStyle = VOID_COLOR;
            ctx.fillRect(0, 0, CELL_SIZE, CELL_SIZE);
            return;
        }
        ctx.save();
        ctx.beginPath();
        ctx.rect(0, 0, CELL_SIZE, CELL_SIZE);
        ctx.clip();
        try {
            paintTerrainCell(ctx, 0, 0, CELL_SIZE, col, row, getTypeAt, { gridWidth, gridHeight });
        } catch {
            ctx.fillStyle = fallbackColor;
            ctx.fillRect(0, 0, CELL_SIZE, CELL_SIZE);
        }
        ctx.restore();
    }, [getTypeAt, col, row, sizePx, gridWidth, gridHeight, revision, type, fallbackColor]);

    return (
        <canvas
            ref={ref}
            width={sizePx}
            height={sizePx}
            className={className}
            style={{ width: sizePx, height: sizePx, backgroundColor: fallbackColor }}
            aria-hidden
        />
    );
}
