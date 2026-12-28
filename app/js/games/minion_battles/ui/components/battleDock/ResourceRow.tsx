/**
 * The hero's resources in the dock, over the powers. One takes the left half of the row, a second the right half,
 * and three or more share it evenly. Bars take the room they get; pips are scaled as a row to fill it.
 */
import { useLayoutEffect, useRef, useState } from 'react';
import type { ResourceDisplay } from '../../../resources/Resource';
import { ResourceBarContent, ResourceTooltip, useResourceRowAnchor } from '../resources/ResourceBarRow';
import { ResourceIcon } from '../resources/ResourceIcon';
import { DOCK_RESOURCE_ROW_H_PX } from './battleDockLayout';
import {
    RESOURCE_CELL_GAP_PX,
    RESOURCE_CELL_PAD_LEFT_PX,
    RESOURCE_CELL_PAD_RIGHT_PX,
    RESOURCE_ICON_GAP_PX,
    RESOURCE_ICON_PX,
    hasFixedSizeBar,
    resourceBarWidth,
    resourceCellWidth,
} from './resourceRowLayout';

const BAR_H = 16;
/** Past this, pips look like a different control. */
const MAX_PIP_SCALE = 1.4;

/** Measured at its own size, then scaled into `width`. */
function ScaledBar({ resource, width }: { resource: ResourceDisplay; width: number }) {
    const ref = useRef<HTMLDivElement | null>(null);
    const [natural, setNatural] = useState(0);
    const reserved = resource.reservedSlots?.count;
    useLayoutEffect(() => setNatural(ref.current?.offsetWidth ?? 0), [resource.id, resource.max, reserved]);
    const scale = natural > 0 ? Math.min(MAX_PIP_SCALE, width / natural) : 1;
    return (
        <div ref={ref} className="w-max origin-left [&>div]:flex-nowrap" style={{ transform: `scale(${scale})` }}>
            <ResourceBarContent resource={resource} />
        </div>
    );
}

function ResourceCell({ resource, width, rimColor }: { resource: ResourceDisplay; width: number; rimColor: string }) {
    const [hovered, setHovered] = useState(false);
    const { anchorRef, tooltipAnchorRef } = useResourceRowAnchor(resource.id);
    const barW = resourceBarWidth(width);
    return (
        <div
            ref={anchorRef}
            data-testid={`resource-row-${resource.id}`}
            className="flex shrink-0 items-center rounded-full border bg-black/50"
            style={{
                width,
                height: DOCK_RESOURCE_ROW_H_PX,
                gap: RESOURCE_ICON_GAP_PX,
                paddingLeft: RESOURCE_CELL_PAD_LEFT_PX,
                paddingRight: RESOURCE_CELL_PAD_RIGHT_PX,
                borderColor: `color-mix(in srgb, ${rimColor} 40%, transparent)`,
            }}
            onMouseEnter={() => setHovered(true)}
            onMouseLeave={() => setHovered(false)}
        >
            <ResourceTooltip resource={resource} anchorRef={tooltipAnchorRef} open={hovered} />
            <span className="relative shrink-0" style={{ width: RESOURCE_ICON_PX, height: RESOURCE_ICON_PX }}>
                <ResourceIcon resourceId={resource.id} size={RESOURCE_ICON_PX} />
                <span
                    className="absolute -bottom-1 -right-1.5 text-[11px] font-bold leading-none text-white"
                    style={{ textShadow: '0 0 2px #000, 0 0 2px #000, 0 0 3px #000' }}
                >
                    {Math.floor(resource.current)}
                </span>
            </span>
            <span className="flex shrink-0 items-center" style={{ width: barW, height: BAR_H }}>
                {hasFixedSizeBar(resource) ? (
                    <ScaledBar resource={resource} width={barW} />
                ) : (
                    <ResourceBarContent resource={resource} width={barW} />
                )}
            </span>
        </div>
    );
}

/** The row keeps its height with no resources. */
export function ResourceRow({ resources, width, rimColor }: { resources: readonly ResourceDisplay[]; width: number; rimColor: string }) {
    const cellW = resourceCellWidth(resources.length, width);
    return (
        <div className="flex shrink-0" style={{ width, height: DOCK_RESOURCE_ROW_H_PX, gap: RESOURCE_CELL_GAP_PX }}>
            {resources.map((r) => (
                <ResourceCell key={r.id} resource={r} width={cellW} rimColor={rimColor} />
            ))}
        </div>
    );
}
