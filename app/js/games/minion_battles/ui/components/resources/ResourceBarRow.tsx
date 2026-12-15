import { useCallback, useRef, useState } from 'react';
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

function ResourceBarContent({ resource }: { resource: ResourceDisplay }) {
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
                    return <LiquidResourceBar resource={resource} />;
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

export function ResourceBarRow({ resource, tooltipOpen = false, compact = false }: ResourceBarRowProps) {
    const tooltipAnchorRef = useRef<HTMLDivElement | null>(null);
    const [hovered, setHovered] = useState(false);
    // The Reactions tutorial points at the Reflex row; resource cost tutorials point at any row.
    const reflexAnchorRef = useHudAnchorRef('reflexDisplay');
    const rowAnchorRef = useHudAnchorRef(resourceBarHudAnchorId(resource.id));
    const isReflex = resource.id === 'reflex';
    const anchorRef = useCallback(
        (el: HTMLDivElement | null) => {
            tooltipAnchorRef.current = el;
            if (compact) return;
            rowAnchorRef(el);
            if (isReflex) reflexAnchorRef(el);
        },
        [rowAnchorRef, reflexAnchorRef, isReflex, compact],
    );
    return (
        <div
            ref={anchorRef}
            data-testid={`resource-row-${resource.id}`}
            className="relative flex items-center gap-1.5"
            onMouseEnter={() => setHovered(true)}
            onMouseLeave={() => setHovered(false)}
        >
            {/* Tooltip: portaled so the clipped bottom-left HUD corner cannot cut it off. */}
            <AnchoredPortalTooltip
                anchorRef={tooltipAnchorRef}
                open={tooltipOpen || hovered}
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
