import React, { useRef, useState } from 'react';
import { Eclipse, Lamp, Moon, Mountain, Sparkles, Sun, Wind, type LucideIcon } from 'lucide-react';
import { BOTTOM_BAND_HEIGHT_PX } from '../../../../../components/battleUILayout/BattleUISlotLayout';
import type { LightIconId } from '../../../game/lighting/lightTypes';
import type { SpecialTileHint } from '../../../storylines/specialTileHints';
import { AnchoredPortalTooltip } from '../AnchoredPortalTooltip';
import TerrainTilePreview from './TerrainTilePreview';
import type { TerrainDetailsData, TerrainLayerDetail, TerrainLightDetail } from './terrainDetailsModel';

/**
 * Height the panel is laid out for: the battle's bottom-right corner slot, which is the bottom band
 * (`BOTTOM_BAND_HEIGHT_PX`) less the band's 1px top border. The panel itself is `h-full`.
 */
export const TERRAIN_DETAILS_HEIGHT_PX = BOTTOM_BAND_HEIGHT_PX - 1;
/** Square preview; tall enough for the name plus the three-line description beside it. */
const TILE_PREVIEW_PX = 64;
const OBJECT_ICON_PX = 28;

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
            title={`Light ${pct}% (${what})`}
            data-light-type={light.type ?? 'none'}
            aria-label={`Light ${pct}%, ${what}`}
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
                className="flex h-10 items-center gap-2 rounded-md border border-border-custom/40 px-2"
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
            className="flex h-10 items-center gap-2 rounded-md border border-gray-500 bg-dark-700/80 px-2"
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

/** A special tile on the cell: its state-aware icon, with its hint in a tooltip on hover or focus. */
function ObjectIcon({ hint }: { hint: SpecialTileHint }) {
    const ref = useRef<HTMLDivElement>(null);
    const [open, setOpen] = useState(false);
    return (
        <>
            <div
                ref={ref}
                tabIndex={0}
                className="flex shrink-0 cursor-help items-center justify-center rounded border border-border-custom bg-dark-800"
                style={{ width: OBJECT_ICON_PX, height: OBJECT_ICON_PX }}
                onPointerEnter={() => setOpen(true)}
                onPointerLeave={() => setOpen(false)}
                onFocus={() => setOpen(true)}
                onBlur={() => setOpen(false)}
                data-testid="terrain-details-object"
                data-def-id={hint.defId}
                data-state={hint.state}
                aria-label={`${hint.name}: ${hint.text}`}
            >
                <img src={hint.image} alt="" className="h-6 w-6 object-contain" draggable={false} />
            </div>
            <AnchoredPortalTooltip anchorRef={ref} open={open} placement="top" className="max-w-[240px] px-2 py-1.5">
                <div className="text-xs font-semibold text-gray-100">{hint.name}</div>
                <div className="text-[11px] leading-4 text-gray-300">{hint.text}</div>
            </AnchoredPortalTooltip>
        </>
    );
}

export interface TerrainDetailsViewProps {
    /** The selected tile's details, or null when no tile is selected. */
    details: TerrainDetailsData | null;
    /** Admins also see the tile's "col, row". */
    isAdmin?: boolean;
}

/**
 * Terrain Details panel body: the selected tile's light bar (plus "col, row" for admins), terrain
 * (square preview with the name and what it does beside it, then the special-tile icons right-aligned
 * underneath) and its Air and Ground layers. A hidden tile shows "?" and no description. Borderless and
 * `h-full`: it fills the battle's bottom-right corner slot, which draws the borders. Every row is
 * reserved, so it never jumps between tiles; laid out to fit {@link TERRAIN_DETAILS_HEIGHT_PX}.
 */
export default function TerrainDetailsView({ details, isAdmin = false }: TerrainDetailsViewProps) {
    return (
        <div
            className="flex h-full w-full flex-col gap-1.5 overflow-hidden bg-surface px-3 py-2"
            data-testid="terrain-details-panel"
        >
            <div className="flex h-4 items-center justify-between">
                <h3 className={HEADING_CLASS}>Terrain</h3>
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
                        className="flex shrink-0 items-center justify-end gap-1"
                        style={{ height: OBJECT_ICON_PX }}
                        data-testid="terrain-details-objects"
                    >
                        {details.objects.map((o) => (
                            <ObjectIcon key={o.tileId} hint={o} />
                        ))}
                    </div>
                    <div className="mt-auto flex shrink-0 flex-col gap-1">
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
