/**
 * The resource bar moved into the powers' section, over the hand (plan 0019). It draws the battle's own bars. One takes
 * the left half of the row, a second the right half, and three take a third each. Bars take the room they get, and pips
 * grow or shrink together to fill it.
 */
import React, { useContext, useLayoutEffect, useRef, useState } from 'react';
import type { ResourceDisplay } from '../../../../../games/minion_battles/resources/Resource';
import { GenericResourceBar } from '../../../../../games/minion_battles/ui/components/resources/GenericResourceBar';
import { GravityBar } from '../../../../../games/minion_battles/ui/components/resources/GravityBar';
import { LightBar } from '../../../../../games/minion_battles/ui/components/resources/LightBar';
import { shouldRenderLightAsOrbs } from '../../../../../games/minion_battles/ui/components/resources/lightBarDisplay';
import { LiquidResourceBar } from '../../../../../games/minion_battles/ui/components/resources/LiquidResourceBar';
import { PipResourceBar } from '../../../../../games/minion_battles/ui/components/resources/PipResourceBar';
import { ResourceIcon } from '../../../../../games/minion_battles/ui/components/resources/ResourceIcon';
import { RockBar } from '../../../../../games/minion_battles/ui/components/resources/RockBar';
import { CoreContext } from './coreSkins';

/** Where the hero's resource is drawn. */
export type ResourceSpot = 'runes' | 'hero';

export const RESOURCE_SPOTS: readonly { id: ResourceSpot; name: string }[] = [
    { id: 'runes', name: 'Over the runes' },
    { id: 'hero', name: 'Under the hero' },
];

export function getResourceSpot(id: string): ResourceSpot {
    return RESOURCE_SPOTS.find((s) => s.id === id)?.id ?? 'runes';
}

export const RESOURCE_STRIP_H = 24;
const STRIP_GAP = 6;
const ICON_PX = 18;
/** Border, padding and the gap after the icon. */
const CELL_PAD = 2 + 4 + 8 + 7;
const BAR_H = 16;
/** Width the liquid bar is always drawn at. */
const LIQUID_W = 160;
const MAX_PIP_SCALE = 1.4;

function isPips(r: ResourceDisplay): boolean {
    return r.barStyle === 'pips' || (r.id === 'light' && shouldRenderLightAsOrbs(r.max));
}

function BattleBar({ resource }: { resource: ResourceDisplay }) {
    const { id, current, max, barStyle } = resource;
    if (id === 'light') return <LightBar current={current} max={max} />;
    if (id === 'rock') return <RockBar current={current} max={max} />;
    if (id === 'gravity') return <GravityBar current={current} max={max} />;
    if (barStyle === 'pips') return <PipResourceBar resource={resource} />;
    if (barStyle === 'liquid') return <LiquidResourceBar resource={resource} />;
    return <GenericResourceBar resource={resource} />;
}

/** Pips have a size of their own, so they are measured and scaled as a row. */
function PipRow({ resource, width }: { resource: ResourceDisplay; width: number }) {
    const ref = useRef<HTMLDivElement | null>(null);
    const [natural, setNatural] = useState(0);
    useLayoutEffect(() => setNatural(ref.current?.offsetWidth ?? 0), [resource.id, resource.max]);
    const scale = natural > 0 ? Math.min(MAX_PIP_SCALE, width / natural) : 1;
    return <div ref={ref} className="w-max origin-left [&>div]:flex-nowrap" style={{ transform: `scale(${scale})` }}><BattleBar resource={resource} /></div>;
}

function BarFill({ resource, width }: { resource: ResourceDisplay; width: number }) {
    if (isPips(resource)) return <PipRow resource={resource} width={width} />;
    if (resource.barStyle === 'liquid') return <div className="origin-left" style={{ width: LIQUID_W, transform: `scaleX(${width / LIQUID_W})` }}><BattleBar resource={resource} /></div>;
    return <BattleBar resource={resource} />;
}

function Cell({ resource, width }: { resource: ResourceDisplay; width: number }) {
    const { glow } = useContext(CoreContext);
    const barW = width - ICON_PX - CELL_PAD;
    return (
        <div
            className="flex shrink-0 items-center rounded-full border bg-black/50 pl-1 pr-2"
            style={{ width, height: RESOURCE_STRIP_H, gap: 7, borderColor: `${glow.rim}66` }}
            title={`${resource.name}: ${resource.current} of ${resource.max}`}
        >
            <span className="relative shrink-0" style={{ width: ICON_PX, height: ICON_PX }}>
                <ResourceIcon resourceId={resource.id} size={ICON_PX} />
                <span className="absolute -bottom-1 -right-1.5 text-[11px] font-bold leading-none text-white" style={{ textShadow: '0 0 2px #000, 0 0 2px #000, 0 0 3px #000' }}>{resource.current}</span>
            </span>
            <span className="flex shrink-0 items-center" style={{ width: barW, height: BAR_H }}><BarFill resource={resource} width={barW} /></span>
        </div>
    );
}

/** A resource on its own still takes half the row. */
const MIN_CELLS = 2;

/** Resources from the left. The row keeps its height with none. */
export function ResourceStrip({ resources, width }: { resources: readonly ResourceDisplay[]; width: number }) {
    const cells = Math.max(MIN_CELLS, resources.length);
    const cellW = Math.floor((width - (cells - 1) * STRIP_GAP) / cells);
    return (
        <div className="flex w-full shrink-0" style={{ height: RESOURCE_STRIP_H, gap: STRIP_GAP }}>
            {resources.map((r) => <Cell key={r.id} resource={r} width={cellW} />)}
        </div>
    );
}
