import React from 'react';
import TerrainTilePreview from './TerrainTilePreview';
import type { TerrainDetailsData, TerrainLayerDetail } from './terrainDetailsModel';

/** Fixed panel height, so selecting tiles never moves the column below or above it. */
export const TERRAIN_DETAILS_HEIGHT_PX = 260;
const TILE_PREVIEW_PX = 56;

const HEADING_CLASS = 'text-[10px] font-semibold uppercase tracking-wide text-gray-500';

function svgDataUri(svg: string): string {
    return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
}

function formatRemaining(sec: number): string {
    return `${Math.ceil(sec)}s`;
}

function LayerRow({ label, detail }: { label: 'Air' | 'Ground'; detail: TerrainLayerDetail | null }) {
    return (
        <div
            className="flex h-11 items-center gap-2 rounded-md border border-border-custom bg-dark-900/60 px-2"
            data-layer={label.toLowerCase()}
        >
            <div className="flex h-7 w-7 shrink-0 items-center justify-center overflow-hidden rounded bg-dark-800">
                {detail?.iconSvg ? (
                    <img src={svgDataUri(detail.iconSvg)} alt="" className="h-7 w-7 object-contain" draggable={false} />
                ) : (
                    <span className="text-[10px] text-gray-600" aria-hidden>
                        -
                    </span>
                )}
            </div>
            {detail ? (
                <div className="min-w-0 flex-1" title={`${detail.name}: ${detail.description}`}>
                    <div className="flex items-baseline gap-1.5 text-xs leading-4">
                        <span className="shrink-0 text-gray-500">{label}:</span>
                        <span className="truncate font-medium text-gray-100">{detail.name}</span>
                        {detail.remainingSec !== undefined && (
                            <span className="ml-auto shrink-0 text-[10px] tabular-nums text-gray-500">
                                {formatRemaining(detail.remainingSec)}
                            </span>
                        )}
                    </div>
                    <div className="truncate text-[11px] leading-4 text-gray-400">{detail.description}</div>
                </div>
            ) : (
                <div className="min-w-0 flex-1 text-xs italic leading-4 text-gray-600">{label}: none</div>
            )}
        </div>
    );
}

export interface TerrainDetailsViewProps {
    /** The selected tile's details, or null when no tile is selected. */
    details: TerrainDetailsData | null;
}

/**
 * Terrain Details panel body: the selected tile's terrain (preview, name, what it does) and its Air
 * and Ground layers. Fixed height with every row reserved, so it never jumps between tiles.
 */
export default function TerrainDetailsView({ details }: TerrainDetailsViewProps) {
    return (
        <div
            className="flex w-full flex-col gap-2 overflow-hidden rounded-lg border border-border-custom bg-dark-800/60 px-3 py-2"
            style={{ height: TERRAIN_DETAILS_HEIGHT_PX }}
            data-testid="terrain-details-panel"
        >
            <div className="flex items-baseline justify-between">
                <h3 className={HEADING_CLASS}>Terrain</h3>
                {details && (
                    <span className="text-[10px] tabular-nums text-gray-600">
                        {details.col}, {details.row}
                    </span>
                )}
            </div>
            {details ? (
                <>
                    <div className="flex h-14 shrink-0 items-center gap-3">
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
                        <span className="truncate text-sm font-semibold text-gray-100">{details.name}</span>
                    </div>
                    <p className="line-clamp-3 h-12 shrink-0 text-xs leading-4 text-gray-300" title={details.description}>
                        {details.description}
                    </p>
                    <div className="mt-auto flex shrink-0 flex-col gap-1.5">
                        <LayerRow label="Air" detail={details.air} />
                        <LayerRow label="Ground" detail={details.ground} />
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
