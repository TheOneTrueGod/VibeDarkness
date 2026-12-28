/**
 * The hero in one circle: health is the lower half of the ring with its number at the foot, buffs sit along the
 * upper half, and movement points are at the top centre. Resources come in three forms for the layouts to pick from.
 */
import React, { useRef, useState } from 'react';
import { Clock, Footprints, Heart, Shield } from 'lucide-react';
import { AnchoredPortalTooltip } from '../../../../../games/minion_battles/ui/components/AnchoredPortalTooltip';
import { ResourceIcon } from '../../../../../games/minion_battles/ui/components/resources/ResourceIcon';
import { SHIELD_RESOURCE_COLOR } from '../../../../../games/minion_battles/resources/resourceDisplayDefs';
import type { ResourceDisplay } from '../../../../../games/minion_battles/resources/Resource';
import type { BuffHudIconModel } from '../../../../../games/minion_battles/ui/components/buffs/buffHud';
import { HeroPortrait } from '../bottomBarFrame';
import { arc } from '../bottomBarGear';
import type { HeroState } from './islandModel';

const RING_W = 8;
/** The health arc: 9 o'clock round the bottom to 3 o'clock, in degrees clockwise from the top. */
const HEALTH_FROM = 262;
const HEALTH_TO = 98;
const HEALTH_SEGMENTS = 4;
const SEGMENT_GAP_DEG = 3;
const BUFF_PX = 20;
const FOOT_PX = 10;
/** Room the movement pill and the health number take outside the ring. */
const OVERHANG_TOP = 4;
const OVERHANG_BOTTOM = 10;

export function heroTileHeight(size: number): number {
    return size + OVERHANG_TOP + OVERHANG_BOTTOM;
}

/** Same thresholds as the health bar in the battle today. */
function healthColor(hp: number, maxHp: number): string {
    const pct = (hp / maxHp) * 100;
    if (pct > 60) return '#22c55e';
    return pct > 30 ? '#eab308' : '#ef4444';
}

/** Health along the lower half, filled from the left as the bar is: shield over it, injury black at the right end. */
function HealthArc({ hero, size }: { hero: HeroState; size: number }) {
    const c = size / 2;
    const r = c - RING_W / 2 - 1;
    const span = HEALTH_FROM - HEALTH_TO;
    /** The arc between two shares of max health (0 at the left end). `arc` runs clockwise, so the ends swap. */
    const between = (from: number, to: number) => arc(r, c, HEALTH_FROM - to * span, HEALTH_FROM - from * span);
    const share = (v: number) => Math.max(0, Math.min(1, v / hero.maxHp));
    const gap = SEGMENT_GAP_DEG / span / 2;
    const paint = (from: number, to: number, color: string, width = RING_W) =>
        Array.from({ length: HEALTH_SEGMENTS }, (_, i) => {
            const a = Math.max(from, i / HEALTH_SEGMENTS + gap);
            const b = Math.min(to, (i + 1) / HEALTH_SEGMENTS - gap);
            return b > a ? <path key={`${color}-${i}`} d={between(a, b)} fill="none" stroke={color} strokeWidth={width} /> : null;
        });
    return (
        <svg width={size} height={size} className="absolute inset-0" aria-hidden>
            <circle cx={c} cy={c} r={c - 1} fill="#0b1120" />
            {/* The buffs' half, faint, so the ring still reads as whole with no buffs. */}
            <path d={arc(r, c, -78, 78)} fill="none" stroke="#263556" strokeWidth={RING_W} strokeLinecap="round" />
            {paint(0, 1, '#14321f')}
            {paint(0, share(hero.hp), healthColor(hero.hp, hero.maxHp))}
            {hero.shield > 0 && paint(0, Math.min(share(hero.shield), 1 - share(hero.injury)), SHIELD_RESOURCE_COLOR, 3)}
            {hero.injury > 0 && paint(1 - share(hero.injury), 1, '#000')}
        </svg>
    );
}

const GLYPHS = { clock: Clock, shield: Shield } as const;

/** One buff on the ring: smaller than today's icon, with its time as the ring's sweep. The seconds are in the tooltip. */
function RingBuff({ buff, x, y }: { buff: BuffHudIconModel; x: number; y: number }) {
    const ref = useRef<HTMLDivElement | null>(null);
    const [hovered, setHovered] = useState(false);
    const Glyph = GLYPHS[buff.icon];
    const color = buff.polarity === 'debuff' ? '#ef4444' : '#22c55e';
    const left = Math.min(1, buff.remainingSeconds / 10);
    return (
        <div
            ref={ref}
            className="absolute flex items-center justify-center rounded-full"
            style={{
                width: BUFF_PX,
                height: BUFF_PX,
                left: x - BUFF_PX / 2,
                top: y - BUFF_PX / 2,
                background: `conic-gradient(${color} ${left * 360}deg, #1f2937 0deg)`,
                boxShadow: '0 0 0 1px #0b1120',
            }}
            onMouseEnter={() => setHovered(true)}
            onMouseLeave={() => setHovered(false)}
            role="img"
            aria-label={buff.label}
        >
            <span className="flex h-[15px] w-[15px] items-center justify-center rounded-full" style={{ backgroundColor: buff.backgroundColor }}>
                {buff.count !== undefined ? (
                    <span className={`text-[10px] font-bold leading-none ${buff.foreground === 'dark' ? 'text-black' : 'text-white'}`}>{buff.count}</span>
                ) : (
                    <Glyph size={10} strokeWidth={3} className={buff.foreground === 'dark' ? 'text-black' : 'text-white'} aria-hidden />
                )}
            </span>
            <AnchoredPortalTooltip anchorRef={ref} open={hovered} placement="top" className="max-w-[220px] px-2 py-1 text-[11px] leading-tight">
                <div className="font-semibold text-gray-100">{buff.label}</div>
                <div className="text-gray-300">{buff.description}</div>
                <div className="text-gray-400">{buff.remainingSeconds}s left</div>
            </AnchoredPortalTooltip>
        </div>
    );
}

function moveWidth(maxMoves: number): number {
    return maxMoves * (FOOT_PX + 1) + 9;
}

const DEG = 180 / Math.PI;

/** Seats on the upper half, each side of the movement points: nearest the top first, left then right. */
function buffSeats(size: number, maxMoves: number): { x: number; y: number }[] {
    const c = size / 2;
    const r = c - RING_W / 2 - 1;
    const first = Math.asin((moveWidth(maxMoves) / 2 + BUFF_PX / 2) / r) * DEG;
    const step = 2 * Math.asin((BUFF_PX + 1) / 2 / r) * DEG;
    const seats: { x: number; y: number }[] = [];
    for (let deg = first; deg + step / 2 < HEALTH_TO; deg += step) {
        for (const side of [-1, 1]) {
            const rad = (deg * side) / DEG;
            seats.push({ x: c + r * Math.sin(rad), y: c - r * Math.cos(rad) });
        }
    }
    return seats;
}

export function HeroTile({ hero, size }: { hero: HeroState; size: number }) {
    const ref = useRef<HTMLDivElement | null>(null);
    const [hovered, setHovered] = useState(false);
    const seats = buffSeats(size, hero.maxMoves);
    // More buffs than seats: the last seat counts the rest.
    const overflow = hero.buffs.length > seats.length ? hero.buffs.length - seats.length + 1 : 0;
    const shown = hero.buffs.slice(0, seats.length - (overflow > 0 ? 1 : 0));
    const last = seats[seats.length - 1]!;
    return (
        <div className="relative shrink-0" style={{ width: size, height: heroTileHeight(size), paddingTop: OVERHANG_TOP }}>
            <div className="relative flex items-center justify-center" style={{ width: size, height: size }}>
                <HealthArc hero={hero} size={size} />
                <HeroPortrait size={size - 2 * RING_W - 8} round />
                {shown.map((b, i) => <RingBuff key={b.key} buff={b} x={seats[i]!.x} y={seats[i]!.y} />)}
                {overflow > 0 && (
                    <span
                        className="absolute flex items-center justify-center rounded-full border border-gray-400 bg-black text-[9px] font-bold text-white"
                        style={{ width: BUFF_PX, height: BUFF_PX, left: last.x - BUFF_PX / 2, top: last.y - BUFF_PX / 2 }}
                        title={hero.buffs.slice(shown.length).map((b) => b.label).join(', ')}
                    >
                        +{overflow}
                    </span>
                )}
                <span
                    className="absolute left-1/2 flex h-[15px] -translate-x-1/2 items-center justify-center gap-px rounded-full border border-emerald-700 bg-black"
                    style={{ top: RING_W / 2 + 1 - 7.5, width: moveWidth(hero.maxMoves) }}
                    title={`Movement points: ${hero.moves} of ${hero.maxMoves}`}
                >
                    {Array.from({ length: hero.maxMoves }, (_, i) => (
                        <Footprints key={i} size={FOOT_PX} className={i < hero.moves ? 'text-green-400' : 'text-gray-600'} aria-hidden />
                    ))}
                </span>
                <span
                    ref={ref}
                    className="absolute left-1/2 flex -translate-x-1/2 items-center gap-1 whitespace-nowrap rounded-full border bg-black px-2 text-[11px] font-semibold leading-[15px] tabular-nums text-gray-100"
                    style={{ bottom: -OVERHANG_BOTTOM, borderColor: healthColor(hero.hp, hero.maxHp) }}
                    onMouseEnter={() => setHovered(true)}
                    onMouseLeave={() => setHovered(false)}
                >
                    <Heart size={11} className="text-red-400" aria-hidden />
                    {hero.hp}/{hero.maxHp - hero.injury}
                    {hero.shield > 0 && <span style={{ color: SHIELD_RESOURCE_COLOR }}>+{hero.shield}</span>}
                </span>
                <AnchoredPortalTooltip anchorRef={ref} open={hovered} placement="top" className="px-2 py-1 text-[11px] leading-tight text-gray-200">
                    <div>Current health: {hero.hp}</div>
                    <div>Max health: {hero.maxHp - hero.injury}</div>
                    {hero.injury > 0 && <div>Injury: {hero.injury}</div>}
                    {hero.shield > 0 && <div>Shield: {hero.shield}</div>}
                </AnchoredPortalTooltip>
            </div>
        </div>
    );
}

// ---- Resources ----

const SMALL_PIP_PX = 9;
/** Past this many, a resource is drawn as a bar instead of pips. */
const MAX_PIPS = 8;

/** Icon and small pips, one row per resource: about half the width of today's bars. */
export function ResourcePips({ resources }: { resources: readonly ResourceDisplay[] }) {
    return (
        <div className="flex flex-col gap-1">
            {resources.map((r) => (
                <div key={r.id} className="flex h-4 items-center gap-1.5" title={`${r.name}: ${r.current} of ${r.max}`}>
                    <ResourceIcon resourceId={r.id} size={16} />
                    {r.max <= MAX_PIPS ? (
                        <span className="flex gap-0.5">
                            {Array.from({ length: r.max }, (_, i) => {
                                const taken = i >= r.max - (r.reservedSlots?.count ?? 0);
                                return <Pip key={i} on={taken || i < r.current} color={taken ? r.reservedSlots!.color : r.color} size={SMALL_PIP_PX} />;
                            })}
                        </span>
                    ) : (
                        <span className="h-2 w-[72px] overflow-hidden rounded-full bg-[#0b1120]"><span className="block h-full" style={{ width: `${(100 * r.current) / r.max}%`, backgroundColor: r.color }} /></span>
                    )}
                </div>
            ))}
        </div>
    );
}

function Pip({ on, color, size, className = '', style }: { on: boolean; color: string; size: number; className?: string; style?: React.CSSProperties }) {
    return (
        <span
            className={`rounded-full border ${className}`}
            style={{ width: size, height: size, backgroundColor: on ? color : '#0b1120', borderColor: on ? '#fff8' : '#475569', boxShadow: on ? `0 0 5px ${color}` : undefined, ...style }}
        />
    );
}

/** One line whatever the hero has: pips for a single resource, counts for two, numbers alone for three. */
export function ResourceLine({ resources }: { resources: readonly ResourceDisplay[] }) {
    return (
        <div className="flex shrink-0 items-center" style={{ height: RESOURCE_LINE_H }}>
            {resources.length > 1 ? <ResourceCounts resources={resources} brief={resources.length > 2} /> : <ResourcePips resources={resources} />}
        </div>
    );
}

export const RESOURCE_LINE_H = 18;

/** Icon and number only. `brief` leaves the most you can hold to the tooltip. */
export function ResourceCounts({ resources, column = false, brief = false }: { resources: readonly ResourceDisplay[]; column?: boolean; brief?: boolean }) {
    return (
        <div className={`flex gap-1 ${column ? 'flex-col items-start' : 'items-center'}`}>
            {resources.map((r) => (
                <span key={r.id} title={`${r.name}: ${r.current} of ${r.max}`} className="flex items-center gap-0.5 whitespace-nowrap rounded-full border bg-black/60 pl-0.5 pr-1.5 text-[11px] font-semibold leading-4 tabular-nums text-gray-100" style={{ borderColor: `${r.color}88` }}>
                    <ResourceIcon resourceId={r.id} size={16} />
                    {r.current}
                    {!brief && <span className="-ml-0.5 font-normal text-gray-400">/{r.max}</span>}
                </span>
            ))}
        </div>
    );
}

const PIP_PX = 10;
/** The arc climbs from beside the health number to beside the movement points. */
const PIP_FROM = 226;
const PIP_TO = 322;
const ARC_STEP = PIP_PX + 7;

/** How far the resource arcs reach out from the hero tile's edge. */
export function resourceArcReach(count: number): number {
    return count * ARC_STEP + 3;
}

/** Pips climbing the left side of the hero tile, one arc per resource. Sits in a box the size of the tile. */
export function ResourceArc({ resources, size }: { resources: readonly ResourceDisplay[]; size: number }) {
    return (
        <div className="pointer-events-none absolute left-0" style={{ top: OVERHANG_TOP, width: size, height: size }}>
            {resources.map((r, ring) => {
                const radius = size / 2 + 10 + ring * ARC_STEP;
                const box = 2 * (radius + ARC_STEP);
                const at = (deg: number) => ({ left: size / 2 + radius * Math.sin(deg / DEG), top: size / 2 - radius * Math.cos(deg / DEG) });
                const step = (PIP_TO - PIP_FROM) / r.max;
                return (
                    <div key={r.id} title={`${r.name}: ${r.current} of ${r.max}`} className="pointer-events-auto">
                        {/* A dark track, so spent pips still show over the battlefield. */}
                        <svg width={box} height={box} className="absolute" style={{ left: (size - box) / 2, top: (size - box) / 2 }} aria-hidden>
                            <path d={arc(radius, box / 2, PIP_FROM, PIP_TO)} fill="none" stroke="#0b1120" strokeOpacity={0.85} strokeWidth={PIP_PX + 5} strokeLinecap="round" />
                        </svg>
                        <span className="absolute -translate-x-1/2 -translate-y-1/2" style={at(PIP_FROM)}><ResourceIcon resourceId={r.id} size={16} /></span>
                        {Array.from({ length: r.max }, (_, i) => (
                            <Pip key={i} on={i < r.current} color={r.color} size={PIP_PX} className="absolute -translate-x-1/2 -translate-y-1/2" style={at(PIP_FROM + (i + 1) * step)} />
                        ))}
                    </div>
                );
            })}
        </div>
    );
}
