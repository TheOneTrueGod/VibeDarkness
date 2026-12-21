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
import { DarknessLevel } from '../../../game/darknessLevels';
import { TERRAIN_EFFECT_VISUAL_DEFS } from '../../../game/GameRenderer/terrainEffectDefs';
import { LIGHT_TYPE_TINT, lightTypeDisplay, type LightIconId, type LightType } from '../../../game/lighting/lightTypes';
import type { SpecialTile } from '../../../game/specialTiles/SpecialTile';
import {
    describeSpecialTile,
    type SpecialTileHint,
    type SpecialTileHintContext,
} from '../../../storylines/specialTileHints';

/** Tile light (`engine.getLightAt`) that fills the light bar; 0 is empty and values between scale linearly. */
export const LIGHT_BAR_FULL_LEVEL = 5;

/** Name shown for a tile the player cannot see (no light and outside their team's vision). */
export const HIDDEN_TERRAIN_NAME = '?????';

/** Most special tiles the panel describes for one cell. */
export const MAX_TERRAIN_OBJECT_HINTS = 2;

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

/** A tile's light, ready to show as a bar. */
export interface TerrainLightDetail {
    /** Bar fill 0..1: tile light over {@link LIGHT_BAR_FULL_LEVEL}, clamped (0 or less empty, 5 or more full). */
    level: number;
    /** The tile's light level itself, rounded to one decimal (can exceed {@link LIGHT_BAR_FULL_LEVEL}). */
    amount: number;
    /** Dominant light type, or null when no typed light reaches the tile (ambient only). */
    type: LightType | null;
    /** Plain-words light name (`LIGHT_TYPE_DISPLAY`), e.g. "firelight". */
    label: string;
    iconId: LightIconId;
    /** True when the dominant light is a special type, shown with its own icon. */
    special: boolean;
    /** CSS colour for a special type's icon (its `LIGHT_TYPE_TINT`); undefined for ordinary light. */
    iconColor?: string;
}

export interface TerrainDetailsData {
    col: number;
    row: number;
    terrainType: TerrainType;
    /**
     * True when the tile is in full darkness and outside the local team's vision: the panel shows
     * "?" and {@link HIDDEN_TERRAIN_NAME}, no description and empty layers. Objects still show.
     */
    hidden: boolean;
    name: string;
    description: string;
    air: TerrainLayerDetail | null;
    ground: TerrainLayerDetail | null;
    /** The tile's light, or null when the mission has lighting off. */
    light: TerrainLightDetail | null;
    /** Special tiles on the cell that have a hint (`SPECIAL_TILE_HINTS`), at most {@link MAX_TERRAIN_OBJECT_HINTS}. */
    objects: SpecialTileHint[];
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
    /** Tile visibility (`engine.getLightAt`), null when lighting is off. Omitted means lighting off. */
    getLightAt?: (col: number, row: number) => number | null;
    /** Whether the local team can see the cell (`TeamPerception.visibleTiles`). Omitted means always visible. */
    isTileVisible?: (col: number, row: number) => boolean;
    /** Dominant light type on the tile (`engine.getDominantLightType`). */
    getDominantLightType?: (col: number, row: number) => LightType | null;
    /** Live special tiles on a cell (`engine.specialTiles` filtered to the cell). */
    getSpecialTilesAt?: (col: number, row: number) => readonly SpecialTile[];
    /** World state the special-tile hints read (DayLight damage multiplier). */
    specialTileHintContext?: SpecialTileHintContext;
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

/** The tile's light bar, or null when the source has no lighting. */
export function describeTileLight(
    source: Pick<TerrainDetailsSource, 'getLightAt' | 'getDominantLightType'>,
    col: number,
    row: number,
): TerrainLightDetail | null {
    const raw = source.getLightAt?.(col, row);
    if (raw === null || raw === undefined) return null;
    const type = source.getDominantLightType?.(col, row) ?? null;
    const display = lightTypeDisplay(type);
    return {
        level: Math.min(1, Math.max(0, raw / LIGHT_BAR_FULL_LEVEL)),
        amount: Math.round(raw * 10) / 10,
        type,
        label: display.label,
        iconId: display.iconId,
        special: display.special,
        iconColor:
            display.special && type ? `#${LIGHT_TYPE_TINT[type].toString(16).padStart(6, '0')}` : undefined,
    };
}

/** Hints for the special tiles on a cell, capped at {@link MAX_TERRAIN_OBJECT_HINTS}. */
export function describeCellObjects(
    source: Pick<TerrainDetailsSource, 'getSpecialTilesAt' | 'specialTileHintContext'>,
    col: number,
    row: number,
): SpecialTileHint[] {
    const out: SpecialTileHint[] = [];
    for (const tile of source.getSpecialTilesAt?.(col, row) ?? []) {
        if (out.length >= MAX_TERRAIN_OBJECT_HINTS) break;
        const hint = describeSpecialTile(tile, source.specialTileHintContext);
        if (hint) out.push(hint);
    }
    return out;
}

function objectsSignature(objects: readonly SpecialTileHint[]): string {
    return objects.map((o) => `${o.tileId}:${o.state}:${o.name}:${o.text}`).join(';');
}

function lightSignature(d: TerrainLightDetail | null): string {
    return d ? `${d.amount}:${d.type ?? ''}` : '-';
}

/**
 * True when the player cannot make out the tile: lighting is on, no light reaches it
 * (`DarknessLevel.FULL_DARKNESS`) and it is outside the local team's vision.
 */
export function isTileHidden(
    source: Pick<TerrainDetailsSource, 'getLightAt' | 'isTileVisible'>,
    col: number,
    row: number,
): boolean {
    const raw = source.getLightAt?.(col, row);
    if (raw === null || raw === undefined || raw > DarknessLevel.FULL_DARKNESS) return false;
    return source.isTileVisible ? !source.isTileVisible(col, row) : false;
}

/** Everything the panel shows for cell (`col`, `row`) of `source`. */
export function buildTerrainDetails(source: TerrainDetailsSource, col: number, row: number): TerrainDetailsData {
    const terrainType = source.getTypeAt(col, row);
    const props = TERRAIN_PROPERTIES[terrainType];
    const hidden = isTileHidden(source, col, row);
    const air = hidden ? null : describeLayerRecord(source.getAirEffectAt?.(col, row), source.gameTime);
    const ground = hidden ? null : describeLayerRecord(source.getGroundEffectAt?.(col, row), source.gameTime);
    const light = describeTileLight(source, col, row);
    const objects = describeCellObjects(source, col, row);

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
        hidden,
        name: hidden ? HIDDEN_TERRAIN_NAME : (props?.name ?? 'Unknown'),
        description: hidden ? '' : describeTerrain(terrainType),
        air,
        ground,
        light,
        objects,
        getTypeAt: source.getTypeAt,
        gridWidth: source.gridWidth,
        gridHeight: source.gridHeight,
        signature: `${col},${row}|${hidden ? 'hidden' : around.join('.')}|${layerSignature(air)}|${layerSignature(ground)}|${lightSignature(light)}|${objectsSignature(objects)}`,
    };
}
