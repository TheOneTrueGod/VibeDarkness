/**
 * Eight ways to draw a compact ability card (plan 0019). Every style shows the same things: art, cost, uses, the use
 * coming back, selected, cannot afford, the real time key and a Combo badge. Only some show the name.
 */
import React, { useRef, useState } from 'react';
import { AbilityIconBox } from '../../../../../games/minion_battles/ui/components/AbilityIconBox';
import { ResourceIcon } from '../../../../../games/minion_battles/ui/components/resources/ResourceIcon';
import { getAbilityResourceCosts } from '../../../../../games/minion_battles/abilities/Ability';
import { getAbilityTheme } from '../../../../../games/minion_battles/themes/abilityTheme';
import {
    abilityOf,
    borderClass,
    CardTooltip,
    ComboBadge,
    CompactFace,
    CostDiscs,
    KeyBadge,
    RecoveringPip,
    UsePip,
    UsePips,
    type UsesSample,
} from '../bottomBarCards';
import type { CardSample } from '../bottomBarModel';

export interface CardFaceProps {
    art: React.ReactNode;
    /** Left out when the card is drawn too small to read it. */
    name?: string;
    /** The research tree's colour, or an item's. */
    color: string;
    uses: UsesSample;
    /** The ability whose cost is shown. Items have none. */
    costOf?: string;
    state?: CardSample['state'];
    lit?: boolean;
    hotkey?: string;
    badge?: string;
    w: number;
}

export interface CardStyleDef {
    id: string;
    name: string;
    look: string;
    /** The honest catch. */
    risk: string;
    w: number;
    h: number;
    /** Width in the layouts that are short of room. */
    tightW: number;
    /** Room under the card for what hangs off its edge. */
    hang: number;
    /** Cards per row, when the hand is more than one row. */
    cols?: number;
    Face: React.ComponentType<CardFaceProps>;
}

const YELLOW = '#facc15';
const BLUE = '#38bdf8';
const SPENT = '#334155';
const WHITE = '#f8fafc';

const isOff = (state: CardSample['state']) => state === 'unaffordable';

/** What every style shares: its box, the lift when pointed at or selected, and the key badge. */
function Shell({ w, h, state, lit = false, hotkey, children }: Pick<CardFaceProps, 'w' | 'state' | 'lit' | 'hotkey'> & { h: number; children: React.ReactNode }) {
    const off = isOff(state);
    const lift = state === 'selected' ? -5 : lit && !off ? -3 : 0;
    return (
        <div className={`relative shrink-0 transition-transform duration-150 ${off ? 'cursor-not-allowed' : 'cursor-pointer'}`} style={{ width: w, height: h, transform: `translateY(${lift}px)` }}>
            {children}
            {hotkey && <KeyBadge label={hotkey} />}
        </div>
    );
}

function Art({ size, state, uses, children }: { size: number; state: CardSample['state']; uses: UsesSample; children: React.ReactNode }) {
    return <div className={`shrink-0 ${isOff(state) ? 'opacity-40 grayscale' : uses.usesLeft === 0 ? 'opacity-50 grayscale' : ''}`} style={{ width: size, height: size }}>{children}</div>;
}

function Cost({ costOf, state, size }: Pick<CardFaceProps, 'costOf' | 'state'> & { size?: number }) {
    return costOf ? <CostDiscs abilityId={costOf} size={size} missing={isOff(state)} /> : null;
}

/** One resource id per point of cost, for the styles that place each disc themselves. */
function costPoints(costOf: string | undefined): string[] {
    return costOf ? getAbilityResourceCosts(abilityOf(costOf)).flatMap((c) => Array.from({ length: c.amount }, () => c.resourceId)) : [];
}

function MissingRing({ resourceId, size, missing }: { resourceId: string; size: number; missing: boolean }) {
    return <ResourceIcon resourceId={resourceId} size={size} style={missing ? { borderColor: '#f87171', boxShadow: '0 0 0 1px #f87171' } : undefined} />;
}

/** Cards without a name have no spare room over the art: the badge is cut to its count and sits on the top edge. */
function ShortComboBadge({ label, top = -6, shift = 0 }: { label: string; top?: number; shift?: number }) {
    return <ComboBadge label={label === 'FINISHER' ? 'FIN' : label.replace(/^COMBO /, '')} style={{ top, marginLeft: shift }} />;
}

const usesLabel = (uses: UsesSample) => `${uses.usesLeft} of ${uses.maxUses} uses`;

// ---- 1. Named Card, 2. No Name ----

const NAMED_H = 88;
const NO_NAME_H = 64;

function NamedFace({ costOf, color, w, ...rest }: CardFaceProps) {
    return <CompactFace {...rest} width={w} height={NAMED_H} glow={`radial-gradient(circle at 50% 45%, ${color}55, transparent 72%)`} cost={<Cost costOf={costOf} state={rest.state} />} />;
}

function NoNameFace({ costOf, color, w, badge, ...rest }: CardFaceProps) {
    return (
        <div className="relative">
            <CompactFace {...rest} name={undefined} width={w} height={NO_NAME_H} glow={`radial-gradient(circle at 50% 45%, ${color}55, transparent 72%)`} cost={<Cost costOf={costOf} state={rest.state} />} />
            {badge && <ShortComboBadge label={badge} />}
        </div>
    );
}

// ---- 3. Round Token ----

const TOKEN = { h: 80, circle: 54, cy: 36, detailR: 35 } as const;

/** A small circle round the art. Everything else sits around it: uses below, cost at the upper right. */
function TokenFace({ art, color, uses, costOf, state, lit, hotkey, badge, w }: CardFaceProps) {
    const at = (deg: number): React.CSSProperties => ({
        left: w / 2 + TOKEN.detailR * Math.sin((deg * Math.PI) / 180),
        top: TOKEN.cy - TOKEN.detailR * Math.cos((deg * Math.PI) / 180),
        transform: 'translate(-50%,-50%)',
    });
    const step = Math.min(25, 130 / uses.maxUses);
    const costs = costPoints(costOf);
    const off = isOff(state);
    const rim = state === 'selected' ? YELLOW : off ? '#475569' : lit ? WHITE : color;
    return (
        <Shell w={w} h={TOKEN.h} state={state} lit={lit} hotkey={hotkey}>
            <div
                className="absolute flex items-center justify-center rounded-full"
                style={{
                    width: TOKEN.circle,
                    height: TOKEN.circle,
                    left: (w - TOKEN.circle) / 2,
                    top: TOKEN.cy - TOKEN.circle / 2,
                    border: `2px solid ${rim}`,
                    background: `radial-gradient(circle at 50% 40%, ${off ? '#1f2937' : `${color}55`}, #0f172a 78%)`,
                    boxShadow: state === 'selected' ? `0 0 12px ${YELLOW}99` : undefined,
                }}
            >
                <Art size={44} state={state} uses={uses}>{art}</Art>
            </div>
            <div role="img" aria-label={usesLabel(uses)} className={off ? 'opacity-50' : ''}>
                {Array.from({ length: uses.maxUses }, (_, i) => (
                    <span key={i} className="absolute" style={at(180 - (i - (uses.maxUses - 1) / 2) * step)}><UsePip sample={uses} index={i} size={10} /></span>
                ))}
            </div>
            {costs.map((id, i) => <span key={i} className="absolute" style={at(48 - (i - (costs.length - 1) / 2) * 28)}><MissingRing resourceId={id} size={15} missing={off} /></span>)}
            {badge && <ShortComboBadge label={badge} top={0} />}
        </Shell>
    );
}

// ---- 4. Hex Rune ----

const HEX_H = 74;

/** Pointy hexagon outline from the top, clockwise, `inset` px inside a w x h box. */
function hexPath(w: number, h: number, inset: number): string {
    const l = inset;
    const r = w - inset;
    const t = inset;
    const b = h - inset;
    const q = (b - t) / 4;
    return `M${w / 2} ${t}L${r} ${t + q}V${b - q}L${w / 2} ${b}L${l} ${b - q}V${t + q}Z`;
}

/** A rune whose edge is its uses: one stretch of the outline each, so nothing hangs off it. */
function HexFace({ art, color, uses, costOf, state, lit, hotkey, badge, w }: CardFaceProps) {
    const off = isOff(state);
    const gap = uses.maxUses > 1 ? 0.14 : 0;
    const edge = (i: number, share: number, stroke: string) => (
        <path
            key={`${stroke}-${i}`}
            d={hexPath(w, HEX_H, 5)}
            pathLength={uses.maxUses}
            fill="none"
            stroke={stroke}
            strokeWidth={3.5}
            strokeDasharray={`${(1 - gap) * share} ${uses.maxUses}`}
            strokeDashoffset={-(i + gap / 2)}
        />
    );
    return (
        <Shell w={w} h={HEX_H} state={state} lit={lit} hotkey={hotkey}>
            <svg width={w} height={HEX_H} className={`absolute inset-0 ${off ? 'opacity-50' : ''}`} style={{ filter: state === 'selected' ? `drop-shadow(0 0 5px ${YELLOW}aa)` : undefined }} role="img" aria-label={usesLabel(uses)}>
                <path d={hexPath(w, HEX_H, 1)} fill="#0b1120" stroke={state === 'selected' ? YELLOW : lit && !off ? WHITE : '#0b1120'} strokeWidth={2} strokeLinejoin="round" />
                <path d={hexPath(w, HEX_H, 5)} fill={off ? '#1f2937' : color} fillOpacity={off ? 1 : 0.28} />
                {Array.from({ length: uses.maxUses }, (_, i) => edge(i, 1, i < uses.usesLeft ? WHITE : SPENT))}
                {uses.recovery && edge(uses.usesLeft, uses.recovery.fraction, BLUE)}
            </svg>
            <div className="absolute inset-0 flex items-center justify-center"><Art size={44} state={state} uses={uses}>{art}</Art></div>
            <div className="absolute right-0 top-1.5"><Cost costOf={costOf} state={state} size={15} /></div>
            {uses.recovery && <span className="absolute bottom-[9px] left-1/2 -translate-x-1/2 rounded-full bg-black px-1 text-[10px] font-bold leading-[13px] text-sky-300">{uses.recovery.secondsLeft}s</span>}
            {badge && <ShortComboBadge label={badge} top={0} />}
        </Shell>
    );
}

// ---- 5. Full Art ----

const FULL_ART_H = 88;

/** Uses as one bar, split into a stretch each. */
function UseBar({ uses, className = '' }: { uses: UsesSample; className?: string }) {
    return (
        <div className={`flex gap-[2px] ${className}`} role="img" aria-label={usesLabel(uses)}>
            {Array.from({ length: uses.maxUses }, (_, i) => {
                const done = i < uses.usesLeft ? 1 : uses.recovery && i === uses.usesLeft ? uses.recovery.fraction : 0;
                return (
                    <span key={i} className="h-full flex-1 overflow-hidden rounded-[1px]" style={{ backgroundColor: SPENT }}>
                        <span className="block h-full" style={{ width: `${done * 100}%`, backgroundColor: done === 1 ? WHITE : BLUE }} />
                    </span>
                );
            })}
        </div>
    );
}

/** The art fills the card, with the name laid over its foot and the uses along the bottom edge. */
function FullArtFace({ art, name, color, uses, costOf, state, lit, hotkey, badge, w }: CardFaceProps) {
    const off = isOff(state);
    return (
        <Shell w={w} h={FULL_ART_H} state={state} lit={lit} hotkey={hotkey}>
            <div className={`absolute inset-0 flex justify-center overflow-hidden rounded-md border-2 ${borderClass({ state }, !!lit)}`} style={{ background: off ? '#1f2937' : `radial-gradient(circle at 50% 36%, ${color}88, #0f172a 82%)` }}>
                <div className={name === undefined ? 'mt-2.5' : 'mt-0.5'}><Art size={w - 10} state={state} uses={uses}>{art}</Art></div>
                {name !== undefined && (
                    <div className={`absolute inset-x-0 bottom-0 flex h-[46px] items-end justify-center px-0.5 pb-[9px] text-center text-[11px] font-semibold leading-[12px] ${off ? 'text-gray-500' : 'text-white'}`} style={{ background: 'linear-gradient(transparent, #0b1120e6 45%)', textShadow: '0 1px 2px #000' }}>
                        <span className="line-clamp-2">{name}</span>
                    </div>
                )}
                <UseBar uses={uses} className={`absolute inset-x-0.5 bottom-0.5 h-[5px] ${off ? 'opacity-50' : ''}`} />
            </div>
            <div className="absolute right-1 top-1"><Cost costOf={costOf} state={state} /></div>
            {uses.recovery && <span className="absolute left-1 top-3"><RecoveringPip recovery={uses.recovery} size={17} /></span>}
            {badge && <ComboBadge label={badge} style={{ bottom: 32 }} />}
        </Shell>
    );
}

// ---- 6. Side Rail ----

const RAIL = { h: 60, w: 20 } as const;

/** Art on the left, and a rail down the right side with the cost over the uses. */
function RailFace({ art, color, uses, costOf, state, lit, hotkey, badge, w }: CardFaceProps) {
    const off = isOff(state);
    const costs = costPoints(costOf);
    const costH = costs.length > 0 ? 14 + (costs.length - 1) * 8 + 3 : 0;
    const pip = Math.min(10, Math.floor((RAIL.h - 8 - costH - (uses.recovery ? 6 : 0)) / uses.maxUses) - 1);
    return (
        <Shell w={w} h={RAIL.h} state={state} lit={lit} hotkey={hotkey}>
            <div className={`absolute inset-0 flex overflow-hidden rounded-md border-2 ${lit && !off ? 'bg-[#283a56]' : 'bg-surface-light'} ${borderClass({ state }, !!lit)}`}>
                <div className="flex min-w-0 flex-1 items-center justify-center" style={{ background: off ? undefined : `radial-gradient(circle, ${color}55, transparent 75%)` }}>
                    <Art size={44} state={state} uses={uses}>{art}</Art>
                </div>
                <div className={`flex h-full shrink-0 flex-col items-center justify-center gap-[3px] border-l border-white/20 bg-black/45 ${off ? 'opacity-80' : ''}`} style={{ width: RAIL.w }}>
                    {costs.length > 0 && (
                        <span className="flex flex-col items-center">
                            {costs.map((id, i) => <span key={i} style={{ marginTop: i === 0 ? 0 : -6, zIndex: costs.length - i }}><MissingRing resourceId={id} size={14} missing={off} /></span>)}
                        </span>
                    )}
                    <span className="flex flex-col items-center gap-px" role="img" aria-label={usesLabel(uses)}>
                        {/* Filled from the bottom up, like a gauge. */}
                        {Array.from({ length: uses.maxUses }, (_, i) => uses.maxUses - 1 - i).map((i) => <UsePip key={i} sample={uses} index={i} size={pip} />)}
                    </span>
                </div>
            </div>
            {badge && <ShortComboBadge label={badge} shift={-RAIL.w / 2} />}
        </Shell>
    );
}

// ---- 7. Fill Gauge ----

const GAUGE_H = 70;

/** The card itself is the gauge: colour fills it from the bottom, one level per use. */
function GaugeFace({ art, color, uses, costOf, state, lit, hotkey, badge, w }: CardFaceProps) {
    const off = isOff(state);
    const level = (n: number) => `${(100 * n) / uses.maxUses}%`;
    return (
        <Shell w={w} h={GAUGE_H} state={state} lit={lit} hotkey={hotkey}>
            <div className={`absolute inset-0 overflow-hidden rounded-md border-2 bg-[#0f172a] ${borderClass({ state }, !!lit)}`} role="img" aria-label={usesLabel(uses)}>
                {uses.recovery && <span className="absolute inset-x-0 bg-sky-400/45" style={{ bottom: level(uses.usesLeft), height: level(uses.recovery.fraction) }} />}
                <span className="absolute inset-x-0 bottom-0" style={{ height: level(uses.usesLeft), background: off ? '#334155' : `linear-gradient(${color}aa, ${color}55)` }} />
                {Array.from({ length: uses.maxUses - 1 }, (_, i) => <span key={i} className="absolute inset-x-0 h-[2px] bg-[#0b1120]" style={{ bottom: `calc(${level(i + 1)} - 1px)` }} />)}
            </div>
            <div className="absolute inset-0 flex items-center justify-center" style={{ filter: 'drop-shadow(0 0 2px #000) drop-shadow(0 0 2px #000)' }}><Art size={42} state={state} uses={uses}>{art}</Art></div>
            <div className="absolute right-1 top-1"><Cost costOf={costOf} state={state} size={15} /></div>
            <span className={`absolute bottom-1 right-1.5 text-[13px] font-bold leading-none ${off ? 'text-gray-400' : 'text-white'}`} style={{ textShadow: '0 0 3px #000, 0 0 3px #000, 0 0 3px #000' }}>{uses.usesLeft}</span>
            {uses.recovery && <span className="absolute bottom-1 left-1.5 text-[10px] font-bold leading-none text-sky-200" style={{ textShadow: '0 0 3px #000, 0 0 3px #000' }}>{uses.recovery.secondsLeft}s</span>}
            {badge && <ShortComboBadge label={badge} />}
        </Shell>
    );
}

// ---- 8. Name Rows ----

const NAME_ROW_H = 44;

/** Art and name side by side, with the hand in two rows. */
function NameRowFace({ art, name, color, uses, costOf, state, lit, hotkey, badge, w }: CardFaceProps) {
    const off = isOff(state);
    return (
        <Shell w={w} h={NAME_ROW_H} state={state} lit={lit} hotkey={hotkey}>
            <div className={`absolute inset-0 flex items-center gap-1.5 overflow-hidden rounded-md border-2 pl-1 pr-1 ${lit && !off ? 'bg-[#283a56]' : 'bg-surface-light'} ${borderClass({ state }, !!lit)}`} style={{ backgroundImage: off ? undefined : `radial-gradient(circle at 18px 50%, ${color}66, transparent 46px)` }}>
                <Art size={34} state={state} uses={uses}>{art}</Art>
                {name !== undefined && <span className={`line-clamp-2 min-w-0 text-[12px] font-semibold leading-[14px] ${off ? 'text-gray-500' : 'text-gray-100'} ${costPoints(costOf).length > 0 ? 'pr-2.5' : ''}`}>{name}</span>}
            </div>
            <div className="absolute -right-1 -top-1"><Cost costOf={costOf} state={state} size={15} /></div>
            <div className={`absolute bottom-0 left-1/2 -translate-x-1/2 translate-y-1/2 ${off ? 'opacity-50' : ''}`}><UsePips sample={uses} size={10} /></div>
            {badge && <ComboBadge label={badge} style={{ top: -7 }} />}
        </Shell>
    );
}

// ---- Registry ----

export const CARD_STYLES: readonly CardStyleDef[] = [
    { id: 'named', name: 'Named Card', look: 'The compact card so far: art, name, and uses on the bottom edge', risk: 'The biggest, and the names are small and often wrap.', w: 76, h: NAMED_H, tightW: 68, hang: 6, Face: NamedFace },
    { id: 'noname', name: 'No Name', look: 'The same card without its name', risk: 'New players have to hover to learn a name.', w: 64, h: NO_NAME_H, tightW: 64, hang: 6, Face: NoNameFace },
    { id: 'token', name: 'Round Token', look: 'A small circle in the tree\'s colour, with uses and cost around it', risk: 'Weapons and items are round too, so the two are easier to mix up.', w: 76, h: TOKEN.h, tightW: 70, hang: 0, Face: TokenFace },
    { id: 'hex', name: 'Hex Rune', look: 'A rune whose edge is its uses, one stretch each', risk: 'Counting four or more stretches takes a moment longer than pips.', w: 66, h: HEX_H, tightW: 66, hang: 0, Face: HexFace },
    { id: 'fullart', name: 'Full Art', look: 'Art fills the card, the name lies over it, and a bar shows the uses', risk: 'The name covers the foot of the art.', w: 70, h: FULL_ART_H, tightW: 66, hang: 0, Face: FullArtFace },
    { id: 'rail', name: 'Side Rail', look: 'Art on the left, cost and uses stacked down the right side', risk: 'The rail gets crowded with a cost of two and four uses.', w: 74, h: RAIL.h, tightW: 68, hang: 0, Face: RailFace },
    { id: 'gauge', name: 'Fill Gauge', look: 'The card fills with the tree\'s colour, one level per use', risk: 'Art is harder to see over a bright fill, and spent cards look dark, much like ones you cannot afford.', w: 64, h: GAUGE_H, tightW: 64, hang: 0, Face: GaugeFace },
    { id: 'rows', name: 'Name Rows', look: 'Art and name side by side, with the hand in two rows', risk: 'Two rows are taller, and slower to scan than one line.', w: 124, h: NAME_ROW_H, tightW: 116, hang: 6, cols: 3, Face: NameRowFace },
];

export function getCardStyle(id: string): CardStyleDef {
    return CARD_STYLES.find((c) => c.id === id) ?? CARD_STYLES[0]!;
}

/** An ability in one of the styles, with the game's own tooltip on hover. */
export function StyledCard({ style, sample, w = style.w, hotkey, badge }: { style: CardStyleDef; sample: CardSample; w?: number; hotkey?: string; badge?: string }) {
    const ref = useRef<HTMLDivElement | null>(null);
    const [hovered, setHovered] = useState(false);
    const ability = abilityOf(sample.abilityId);
    return (
        <div ref={ref} onPointerEnter={() => setHovered(true)} onPointerLeave={() => setHovered(false)}>
            <style.Face
                art={<AbilityIconBox html={ability.image} className="h-full w-full" />}
                name={ability.name}
                color={getAbilityTheme(sample.abilityId).primary}
                uses={sample}
                costOf={sample.abilityId}
                state={sample.state}
                lit={hovered}
                hotkey={hotkey}
                badge={badge}
                w={w}
            />
            <CardTooltip abilityId={sample.abilityId} anchorRef={ref} open={hovered} />
        </div>
    );
}
