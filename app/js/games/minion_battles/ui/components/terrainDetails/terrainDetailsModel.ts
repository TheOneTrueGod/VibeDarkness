/**
 * Plain data for the Terrain Details panel, built from any terrain source (the live engine, or a
 * hand-made patch in the Storybook) so the view never touches the engine.
 */

import { TERRAIN_PROPERTIES, TerrainType } from '../../../terrain/TerrainType';
import {
    describeTerrain,
    describeTerrainEffect,
    terrainEffectDisplayName,
    type TerrainEffectLike,
} from '../../../terrain/terrainDescription';
import type { TerrainTypeAt } from '../../../terrain/terrainCellPaint';
import { TERRAIN_EFFECT_VISUAL_DEFS } from '../../../game/GameRenderer/terrainEffectDefs';

/** A ground or air layer effect on a cell, ready to show. */
export interface TerrainLayerDetail {
    effectType: string;
    name: string;
    description: string;
    /** SVG markup used as the row icon (the effect's map visual), when it has one. */
    iconSvg?: string;
    /** World seconds until it expires; undefined for permanent effects. */
    remainingSec?: number;
}

export interface TerrainDetailsData {
    col: number;
    row: number;
    terrainType: TerrainType;
    name: string;
    description: string;
    air: TerrainLayerDetail | null;
    ground: TerrainLayerDetail | null;
    /** Neighbour-aware terrain lookup for the tile preview. */
    getTypeAt: TerrainTypeAt;
    gridWidth?: number;
    gridHeight?: number;
    /**
     * Changes whenever anything the panel shows changes (terrain around the cell, layers, whole
     * seconds left), so a poller can skip re-rendering when it is unchanged.
     */
    signature: string;
}

/** A layer record as the panel reads it (`TerrainEffectRecord` fits). */
export interface TerrainLayerRecordLike extends TerrainEffectLike {
    expiresAtGameTime?: number;
}

/** What the panel needs to know about a map. `GameEngine` adapts to it in `TerrainDetailsPanel`. */
export interface TerrainDetailsSource {
    getTypeAt: TerrainTypeAt;
    gridWidth?: number;
    gridHeight?: number;
    getGroundEffectAt?: (col: number, row: number) => TerrainLayerRecordLike | null;
    getAirEffectAt?: (col: number, row: number) => TerrainLayerRecordLike | null;
    /** World time, for remaining seconds. */
    gameTime?: number;
}

/** Cells either side of the selected one whose terrain affects its preview (corner owners read two out). */
const PREVIEW_NEIGHBOURHOOD = 2;

/** Build one layer row from a record, or null when the layer is empty. */
export function describeLayerRecord(
    record: TerrainLayerRecordLike | null | undefined,
    gameTime?: number,
): TerrainLayerDetail | null {
    if (!record) return null;
    const remaining =
        record.expiresAtGameTime !== undefined && gameTime !== undefined
            ? Math.max(0, record.expiresAtGameTime - gameTime)
            : undefined;
    return {
        effectType: record.effectType,
        name: terrainEffectDisplayName(record.effectType),
        description: describeTerrainEffect(record),
        iconSvg: TERRAIN_EFFECT_VISUAL_DEFS[record.effectType]?.svgString,
        remainingSec: remaining,
    };
}

function layerSignature(d: TerrainLayerDetail | null): string {
    if (!d) return '-';
    const secs = d.remainingSec === undefined ? '' : Math.ceil(d.remainingSec);
    return `${d.effectType}:${d.description}:${secs}`;
}

/** Everything the panel shows for cell (`col`, `row`) of `source`. */
export function buildTerrainDetails(source: TerrainDetailsSource, col: number, row: number): TerrainDetailsData {
    const terrainType = source.getTypeAt(col, row);
    const props = TERRAIN_PROPERTIES[terrainType];
    const air = describeLayerRecord(source.getAirEffectAt?.(col, row), source.gameTime);
    const ground = describeLayerRecord(source.getGroundEffectAt?.(col, row), source.gameTime);

    const around: number[] = [];
    for (let dr = -PREVIEW_NEIGHBOURHOOD; dr <= PREVIEW_NEIGHBOURHOOD; dr++) {
        for (let dc = -PREVIEW_NEIGHBOURHOOD; dc <= PREVIEW_NEIGHBOURHOOD; dc++) {
            around.push(source.getTypeAt(col + dc, row + dr));
        }
    }

    return {
        col,
        row,
        terrainType,
        name: props?.name ?? 'Unknown',
        description: describeTerrain(terrainType),
        air,
        ground,
        getTypeAt: source.getTypeAt,
        gridWidth: source.gridWidth,
        gridHeight: source.gridHeight,
        signature: `${col},${row}|${around.join('.')}|${layerSignature(air)}|${layerSignature(ground)}`,
    };
}
