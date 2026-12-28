import React from 'react';
import { Eclipse, Lamp, Moon, Mountain, Sparkles, Sun, Wind, type LucideIcon } from 'lucide-react';
import type { LightIconId } from '../../../game/lighting/lightTypes';
import type { SpecialTileHint } from '../../../storylines/specialTileHints';
import TerrainTilePreview from './TerrainTilePreview';
import {
    LIGHT_BAR_FULL_LEVEL,
    type TerrainDetailsData,
    type TerrainLayerDetail,
    type TerrainLightDetail,
} from './terrainDetailsModel';

/** The smallest height that shows everything. The panel is `h-full`; height beyond this stays empty at its foot. */
export const TERRAIN_DETAILS_HEIGHT_PX = 237;
/** Square preview; tall enough for the name plus the three-line description beside it. */
const TILE_PREVIEW_PX = 64;
const OBJECT_ICON_PX = 28;
/** Room for one special tile (a second one scrolls): what is left at `TERRAIN_DETAILS_HEIGHT_PX`. */
const OBJECTS_MAX_H_PX = 47;

const HEADING_CLASS = 'text-[10px] font-semibold uppercase tracking-wide text-gray-500';

function svgDataUri(svg: string): string {
    return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
}

function formatRemaining(sec: number): string {
    return `${Math.ceil(sec)}s`;
}

/** Icon per `LightIconId` (`LIGHT_TYPE_DISPLAY` in `game/lighting/lightTypes.ts`). */
const LIGHT_ICONS: Record<LightIconId, LucideIcon> = {
    sun: Sun,
    sparkles: Sparkles,
    eclipse: Eclipse,
    lamp: Lamp,
};

/** Light bar colours: yellow fill on a purple (dark) track. */
const LIGHT_FILL_COLOR = '#facc15';
const LIGHT_TRACK_COLOR = '#3b1f5c';

function TileLightBar({ light }: { light: TerrainLightDetail }) {
    const Icon = LIGHT_ICONS[light.iconId];
    const pct = Math.round(light.level * 100);
    const what = light.type ? light.label : 'ambient light';
    return (
        <div
            className="flex items-center gap-1"
            title={`Light ${light.amount} (${what}); the bar is full at ${LIGHT_BAR_FULL_LEVEL}`}
            data-light-type={light.type ?? 'none'}
            aria-label={`Light ${light.amount}, ${what}`}
        >
            <Icon
                className="h-3 w-3 shrink-0 text-yellow-300"
                style={light.iconColor ? { color: light.iconColor } : undefined}
                aria-hidden
            />
            <div className="h-1.5 w-16 overflow-hidden rounded-full" style={{ backgroundColor: LIGHT_TRACK_COLOR }}>
                <div className="h-full rounded-full" style={{ width: `${pct}%`, backgroundColor: LIGHT_FILL_COLOR }} />
            </div>
            <Moon className="h-3 w-3 shrink-0 text-purple-300" aria-hidden />
        </div>
    );
}

type LayerKind = 'air' | 'ground';

/** Empty-row hint icon per layer: muted when empty, bright when the layer holds an effect. */
const LAYER_ICONS: Record<LayerKind, { icon: LucideIcon; label: string }> = {
    air: { icon: Wind, label: 'Air' },
    ground: { icon: Mountain, label: 'Ground' },
};

function LayerRow({ layer, detail }: { layer: LayerKind; detail: TerrainLayerDetail | null }) {
    const { icon: LayerIcon, label } = LAYER_ICONS[layer];
    if (!detail) {
        return (
            <div
                className="flex h-9 items-center gap-2 rounded-md border border-border-custom/40 px-2"
                data-layer={layer}
                data-empty="true"
                title={`${label}: nothing`}
                aria-label={`${label}: nothing`}
            >
                <LayerIcon className="h-4 w-4 shrink-0 text-gray-700" aria-hidden />
            </div>
        );
    }
    return (
        <div
            className="flex h-9 items-center gap-2 rounded-md border border-gray-500 bg-dark-700/80 px-2"
            data-layer={layer}
            title={`${label}: ${detail.name}. ${detail.description}`}
        >
            <LayerIcon className="h-3.5 w-3.5 shrink-0 text-gray-300" aria-label={label} />
            <div className="flex h-7 w-7 shrink-0 items-center justify-center overflow-hidden rounded bg-dark-800">
                {detail.iconSvg ? (
                    <img src={svgDataUri(detail.iconSvg)} alt="" className="h-7 w-7 object-contain" draggable={false} />
                ) : null}
            </div>
            <div className="min-w-0 flex-1">
                <div className="flex items-baseline gap-1.5 text-xs leading-4">
                    <span className="truncate font-medium text-gray-100">{detail.name}</span>
                    {detail.remainingSec !== undefined && (
                        <span className="ml-auto shrink-0 text-[10px] tabular-nums text-gray-300">
                            {formatRemaining(detail.remainingSec)}
                        </span>
                    )}
                </div>
                <div className="truncate text-[11px] leading-4 text-gray-300">{detail.description}</div>
            </div>
        </div>
    );
}

/**
 * A special tile on the cell, inline: its title (right-aligned, next to its state-aware icon) with the
 * hint underneath, a step smaller than the terrain's own name and description.
 */
function ObjectRow({ hint }: { hint: SpecialTileHint }) {
    return (
        <div
            className="flex shrink-0 items-start gap-2"
            data-testid="terrain-details-object"
            data-def-id={hint.defId}
            data-state={hint.state}
        >
            <div className="min-w-0 flex-1">
                <div className="truncate text-right text-xs font-semibold leading-4 text-gray-100">{hint.name}</div>
                <p className="line-clamp-2 text-[11px] leading-[14px] text-gray-300" title={hint.text}>
                    {hint.text}
                </p>
            </div>
            <div
                className="flex shrink-0 items-center justify-center rounded border border-border-custom bg-dark-800"
                style={{ width: OBJECT_ICON_PX, height: OBJECT_ICON_PX }}
            >
                <img src={hint.image} alt="" className="h-6 w-6 object-contain" draggable={false} />
            </div>
        </div>
    );
}

export interface TerrainDetailsViewProps {
    /** The selected tile's details, or null when no tile is selected. */
    details: TerrainDetailsData | null;
    /** Admins also see the tile's "col, row". */
    isAdmin?: boolean;
    /** Drop the "Terrain" title, where a tab already names the panel. The light bar and coordinates stay. */
    hideHeader?: boolean;
}

/**
 * Terrain Details panel body: the selected tile's light bar (plus "col, row" for admins), terrain
 * (square preview with the name and what it does beside it), the special tiles on it (title right-aligned
 * by its icon, hint underneath; a second one scrolls) and its Air and Ground layers. A hidden tile shows "?" and no description. Borderless and
 * `h-full`: it fills whatever holds it, which draws the borders. Every row is
 * reserved, so it never jumps between tiles; laid out to fit {@link TERRAIN_DETAILS_HEIGHT_PX}.
 */
export default function TerrainDetailsView({ details, isAdmin = false, hideHeader = false }: TerrainDetailsViewProps) {
    return (
        <div
            className="flex h-full w-full flex-col gap-1.5 overflow-hidden bg-surface px-3 py-2"
            data-testid="terrain-details-panel"
        >
            <div className={`flex h-4 shrink-0 items-center ${hideHeader ? 'justify-end' : 'justify-between'}`}>
                {!hideHeader && <h3 className={HEADING_CLASS}>Terrain</h3>}
                {details && (
                    <div className="flex items-center gap-2">
                        {isAdmin && (
                            <span className="text-[10px] tabular-nums text-gray-500" data-testid="terrain-details-coords">
                                {details.col}, {details.row}
                            </span>
                        )}
                        {details.light && <TileLightBar light={details.light} />}
                    </div>
                )}
            </div>
            {details ? (
                <>
                    <div className="flex shrink-0 items-start gap-2" style={{ height: TILE_PREVIEW_PX }}>
                        {details.hidden ? (
                            <div
                                className="flex shrink-0 items-center justify-center rounded border border-border-custom bg-dark-900 text-2xl font-bold text-gray-500"
                                style={{ width: TILE_PREVIEW_PX, height: TILE_PREVIEW_PX }}
                                data-testid="terrain-details-hidden-preview"
                                aria-label="Unknown terrain"
                            >
                                ?
                            </div>
                        ) : (
                            <TerrainTilePreview
                                getTypeAt={details.getTypeAt}
                                col={details.col}
                                row={details.row}
                                sizePx={TILE_PREVIEW_PX}
                                gridWidth={details.gridWidth}
                                gridHeight={details.gridHeight}
                                revision={details.signature}
                                className="shrink-0 rounded border border-border-custom"
                            />
                        )}
                        <div className="flex min-w-0 flex-1 flex-col">
                            <span className="truncate text-sm font-semibold leading-5 text-gray-100">{details.name}</span>
                            {details.description && (
                                <p className="line-clamp-3 text-xs leading-4 text-gray-300" title={details.description}>
                                    {details.description}
                                </p>
                            )}
                        </div>
                    </div>
                    <div
                        className={`flex min-h-0 flex-1 flex-col gap-1.5 overflow-y-auto ${
                            details.objects.length > 1 ? 'pr-2.5' : ''
                        }`}
                        style={{ maxHeight: OBJECTS_MAX_H_PX }}
                        data-testid="terrain-details-objects"
                    >
                        {details.objects.map((o) => (
                            <ObjectRow key={o.tileId} hint={o} />
                        ))}
                    </div>
                    <div className="flex shrink-0 flex-col gap-1">
                        <LayerRow layer="air" detail={details.air} />
                        <LayerRow layer="ground" detail={details.ground} />
                    </div>
                </>
            ) : (
                <div className="flex flex-1 items-center justify-center text-xs text-gray-500">
                    Click a tile to inspect it.
                </div>
            )}
        </div>
    );
}
