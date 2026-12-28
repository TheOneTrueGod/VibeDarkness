import { useCallback, useRef, useState, type RefObject } from 'react';
import type { ResourceDisplay } from '../../../resources/Resource';
import { ResourceIcon } from './ResourceIcon';
import { AmmoBar } from './AmmoBar';
import { RockBar } from './RockBar';
import { GravityBar } from './GravityBar';
import { LightBar } from './LightBar';
import { GenericResourceBar } from './GenericResourceBar';
import { PipResourceBar } from './PipResourceBar';
import { LiquidResourceBar } from './LiquidResourceBar';
import { AnchoredPortalTooltip } from '../AnchoredPortalTooltip';
import { resourceBarHudAnchorId, useHudAnchorRef } from '../hudAnchors';

interface ResourceBarRowProps {
    resource: ResourceDisplay;
    /** Hold the tooltip open (the storybook). Hover opens it otherwise. */
    tooltipOpen?: boolean;
    /** Small icon and a narrow bar, for tight spots such as the timeline. Does not register tutorial HUD anchors. */
    compact?: boolean;
}

/** The bar that draws `resource`. `width` sizes the liquid bar; the others fill their box or have a size of their own. */
export function ResourceBarContent({ resource, width }: { resource: ResourceDisplay; width?: number }) {
    switch (resource.id) {
        case 'ammo':
            return <AmmoBar current={resource.current} max={resource.max} />;
        case 'rock':
            return <RockBar current={resource.current} max={resource.max} />;
        case 'gravity':
            return <GravityBar current={resource.current} max={resource.max} />;
        case 'light':
            return <LightBar current={resource.current} max={resource.max} />;
        default:
            switch (resource.barStyle) {
                case 'pips':
                    return <PipResourceBar resource={resource} />;
                case 'liquid':
                    return <LiquidResourceBar resource={resource} width={width} />;
                default:
                    return <GenericResourceBar resource={resource} />;
            }
    }
}

/** A leading "+N" (e.g. "+0.5/s in or beside water") is drawn in the resource colour. */
const LEADING_GAIN_RE = /^\+(\d+(?:\.\d+)?)(.*)$/;

/** One `tooltipLines` entry. The first line reads as the headline; later lines are muted. */
function TooltipLine({ line, color, muted }: { line: string; color: string; muted: boolean }) {
    const gain = LEADING_GAIN_RE.exec(line);
    return (
        <div className={`whitespace-nowrap${muted ? ' text-gray-400' : ''}`}>
            {gain ? (
                <>
                    +<span style={{ color }}>{gain[1]}</span>{gain[2]}
                </>
            ) : (
                line
            )}
        </div>
    );
}

/**
 * The element a resource's tooltip hangs from. Its `anchorRef` also registers the tutorial HUD anchors, unless
 * `registerAnchors` is off.
 */
export function useResourceRowAnchor(resourceId: string, registerAnchors = true) {
    const tooltipAnchorRef = useRef<HTMLDivElement | null>(null);
    // The Reactions tutorial points at the Reflex row; resource cost tutorials point at any row.
    const reflexAnchorRef = useHudAnchorRef('reflexDisplay');
    const rowAnchorRef = useHudAnchorRef(resourceBarHudAnchorId(resourceId));
    const isReflex = resourceId === 'reflex';
    const anchorRef = useCallback(
        (el: HTMLDivElement | null) => {
            tooltipAnchorRef.current = el;
            if (!registerAnchors) return;
            rowAnchorRef(el);
            if (isReflex) reflexAnchorRef(el);
        },
        [rowAnchorRef, reflexAnchorRef, isReflex, registerAnchors],
    );
    return { anchorRef, tooltipAnchorRef };
}

/** Portaled, so a clipped HUD corner cannot cut it off. */
export function ResourceTooltip({ resource, anchorRef, open }: { resource: ResourceDisplay; anchorRef: RefObject<HTMLDivElement | null>; open: boolean }) {
    return (
        <AnchoredPortalTooltip
            anchorRef={anchorRef}
            open={open}
            placement="top"
            className="px-1.5 py-0.5 text-[10px] text-gray-200"
        >
            <div className="whitespace-nowrap">
                {resource.name}
                {resource.perRoundGain !== undefined && (
                    <>
                        : +<span style={{ color: '#fef08a' }}>{resource.perRoundGain}</span> per round
                    </>
                )}
            </div>
            {resource.tooltipLines?.map((line, i) => (
                <TooltipLine key={i} line={line} color={resource.color} muted={i > 0} />
            ))}
            {/* `tooltipLines` already say how the resource fills, so they replace the live "+N/s" line. */}
            {resource.tooltipLines === undefined && resource.perSecondGain !== undefined && resource.perSecondGain > 0 && (
                <div className="whitespace-nowrap">
                    + <span style={{ color: resource.color }}>{resource.perSecondGain.toFixed(1)}</span>/s
                </div>
            )}
            {resource.reservedSlots && (
                <div className="whitespace-nowrap">
                    <span style={{ color: resource.reservedSlots.color }}>{resource.reservedSlots.count}</span>{' '}
                    {resource.reservedSlots.name}
                    {resource.reservedSlots.perRoundLoss !== undefined && (
                        <>
                            : -<span style={{ color: resource.reservedSlots.color }}>{resource.reservedSlots.perRoundLoss}</span>{' '}
                            per round
                        </>
                    )}
                </div>
            )}
            {resource.tooltipNotes?.map((line, i) => (
                <div key={`note-${i}`} className="whitespace-nowrap text-gray-400">
                    {line}
                </div>
            ))}
        </AnchoredPortalTooltip>
    );
}

export function ResourceBarRow({ resource, tooltipOpen = false, compact = false }: ResourceBarRowProps) {
    const [hovered, setHovered] = useState(false);
    const { anchorRef, tooltipAnchorRef } = useResourceRowAnchor(resource.id, !compact);
    return (
        <div
            ref={anchorRef}
            data-testid={`resource-row-${resource.id}`}
            className="relative flex items-center gap-1.5"
            onMouseEnter={() => setHovered(true)}
            onMouseLeave={() => setHovered(false)}
        >
            <ResourceTooltip resource={resource} anchorRef={tooltipAnchorRef} open={tooltipOpen || hovered} />
            {/* Icon with current-value badge overlaid */}
            <div className="relative shrink-0">
                <ResourceIcon
                    resourceId={resource.id}
                    size={compact ? 14 : 20}
                />
                <span
                    className="absolute -bottom-0.5 -right-1 rounded px-0.5 text-[8px] font-bold leading-none text-white"
                    style={{ textShadow: '0 0 3px #000, 0 0 3px #000' }}
                >
                    {Math.floor(resource.current)}
                </span>
            </div>
            {/* Bar — fixed width so all resource types align */}
            <div className={compact ? 'w-[64px] shrink-0' : 'w-[160px] shrink-0'}>
                <ResourceBarContent resource={resource} />
            </div>
        </div>
    );
}
