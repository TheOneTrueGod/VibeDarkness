/** The pieces the island layouts share: the turn control without its side lines, the hand, and items that fill a fixed space. */
import React, { useContext, useRef, useState } from 'react';
import { Clock, Settings } from 'lucide-react';
import TurnIndicator from '../../../../../games/minion_battles/ui/components/TurnIndicator';
import { AbilityIconBox } from '../../../../../games/minion_battles/ui/components/AbilityIconBox';
import { abilityOf, CardTooltip, UsePips } from '../bottomBarCards';
import { ConsumableSlot, GearIcon, GearSlot } from '../bottomBarGear';
import { StyledCard, type CardStyleDef } from './abilityCardStyles';
import { CoreContext } from './coreSkins';
import { FitBoxes, type Box } from './fitBoxes';
import { HAND, type GearSample } from '../bottomBarModel';
import type { TurnTone } from './islandModel';

// ---- Turn control ----

const ROUND = { roundNumber: 1, progress: 0.12 };
const SIDES = {
    passAction: { onPass: () => {}, disabled: false, title: 'Pass: wait (Space)' },
    endComboAction: { onEndCombo: () => {}, disabled: true, title: '' },
};
export const PLAQUE_W = 416;
export const TURN_ROW_H = 32;
/** The narrowest the strip's controls fit in. */
export const STRIP_MIN_W = 300;

/** The real turn plaque with the lines on each side of it hidden. They leave more space on the left, so the margins differ. */
export function TurnPlaque({ tone }: { tone: TurnTone }) {
    return (
        <div className="shrink-0 [&_.h-1]:hidden" style={{ width: PLAQUE_W + 32, margin: '0 -20px 0 -36px' }}>
            <TurnIndicator state={tone === 'yours' ? 'your_turn' : 'playing'} sideControls={{ ...SIDES, roundInfo: { ...ROUND, isPaused: tone === 'yours' } }} />
        </div>
    );
}

const PILL = 'flex h-6 items-center justify-center rounded-full border text-xs font-bold tracking-wide';

function RoundPill({ className = 'w-16' }: { className?: string }) {
    return (
        <span className={`${PILL} relative overflow-hidden border-emerald-500/60 bg-dark-800 text-emerald-100 ${className}`} title="Round 1">
            <span className="absolute inset-y-0 left-0 bg-yellow-600/40" style={{ width: `${ROUND.progress * 100}%` }} />
            <span className="relative flex items-center gap-1">{ROUND.roundNumber}<Clock className="h-3 w-3" strokeWidth={2.5} aria-hidden /></span>
        </span>
    );
}

function PassPill({ tone, className = 'w-16' }: { tone: TurnTone; className?: string }) {
    if (tone === 'waiting') return <span className={`h-6 ${className}`} />;
    return <button type="button" className={`${PILL} border-emerald-500/80 bg-emerald-900/60 uppercase text-emerald-200 hover:bg-emerald-800/80 ${className}`}>Pass</button>;
}

function Gear() {
    return <span className={`${PILL} w-6 border-emerald-500/80 bg-emerald-900/60 text-emerald-200`} title="Options"><Settings className="h-3.5 w-3.5" strokeWidth={2.5} aria-hidden /></span>;
}

function TurnText({ tone, className = 'text-sm' }: { tone: TurnTone; className?: string }) {
    return <span className={`font-bold uppercase leading-4 tracking-wide text-emerald-300 ${className}`} style={{ opacity: tone === 'yours' ? 1 : 0 }}>Your Turn</span>;
}

/** The same controls as a plain header row, with a line under it in the turn's colour. */
export function TurnStrip({ tone }: { tone: TurnTone }) {
    return (
        <div className={`relative flex h-8 w-full items-center justify-between border-b-2 pb-1 ${tone === 'yours' ? 'border-emerald-500/80' : 'border-border-custom'}`}>
            <RoundPill />
            <TurnText tone={tone} className="absolute inset-x-0 text-center text-sm" />
            <span className="flex items-center gap-2"><PassPill tone={tone} /><Gear /></span>
        </div>
    );
}

/** The same controls stacked at the end of the hand, so the bar needs no header. */
export function TurnColumn({ tone }: { tone: TurnTone }) {
    return (
        <div className={`flex w-[92px] shrink-0 flex-col self-stretch items-center justify-between border-l-2 pl-3 ${tone === 'yours' ? 'border-emerald-500/80' : 'border-border-custom'}`}>
            <TurnText tone={tone} className="whitespace-nowrap text-[11px]" />
            <PassPill tone={tone} className="w-full" />
            <span className="flex w-full items-center justify-between"><RoundPill className="w-[42px]" /><Gear /></span>
        </div>
    );
}

// ---- Abilities and items ----

/** Anything you can use calls this, so the preview's combat log can answer. */
export type OnUse = () => void;

const HAND_GAP = 8;
const TIGHT_GAP = 6;
const HAND_ROW_GAP = 12;

/** Room the hand takes in a card style. `tight` is for the layouts that are short of width. */
export function handBox(card: CardStyleDef, tight = false): Box & { cols: number; cardW: number; gap: number } {
    const cols = card.cols ?? HAND.length;
    const rows = Math.ceil(HAND.length / cols);
    const cardW = tight ? card.tightW : card.w;
    const gap = tight ? TIGHT_GAP : HAND_GAP;
    return { cols, cardW, gap, w: cols * cardW + (cols - 1) * gap, h: rows * card.h + (rows - 1) * HAND_ROW_GAP + card.hang };
}

export function Hand({ card, onUse, tight }: { card: CardStyleDef; onUse?: OnUse; tight?: boolean }) {
    const { hand } = useContext(CoreContext);
    const { cols, cardW, gap, w, h } = handBox(card, tight);
    return (
        <div className="grid shrink-0 content-start" style={{ gridTemplateColumns: `repeat(${cols}, ${cardW}px)`, columnGap: gap, rowGap: HAND_ROW_GAP, width: w, height: h }}>
            {hand.map((s) => (
                <div key={s.abilityId} onClick={s.state === 'unaffordable' ? undefined : onUse}>
                    <StyledCard style={card} sample={s} w={cardW} />
                </div>
            ))}
        </div>
    );
}

interface ItemsProps {
    gear: readonly GearSample[];
    /** The space to fill. Items shrink to fit it. */
    space: Box;
    onUse?: OnUse;
}

const LABEL_H = 15;

export const SLOT_PX = 64;

/** Round slots for weapons and utility items. A slot on its own has room for its name below. */
export function FitSlots({ gear, space, onUse, max = SLOT_PX, label = true }: ItemsProps & { max?: number; label?: boolean }) {
    if (label && gear.length === 1) {
        const size = Math.floor(Math.min(max, space.w, space.h - LABEL_H));
        return <div onClick={onUse}><GearSlot gear={gear[0]!} size={size} label /></div>;
    }
    return (
        <FitBoxes items={gear} item={{ w: max, h: max }} space={space}>
            {(g, scale) => <div onClick={onUse}><GearSlot gear={g} size={Math.floor(max * scale)} /></div>}
        </FitBoxes>
    );
}

export const POUCH_PX = 42;

/** Square pouches for consumables. */
export function FitPouches({ gear, space, onUse }: ItemsProps) {
    return (
        <FitBoxes items={gear} item={{ w: POUCH_PX, h: POUCH_PX }} space={space} gap={8}>
            {(g, scale) => <div onClick={g.usesLeft > 0 ? onUse : undefined}><ConsumableSlot gear={g} size={Math.floor(POUCH_PX * scale)} /></div>}
        </FitBoxes>
    );
}

/** Below this scale a card's name is too small to read, so it is left out. */
const MIN_NAME_SCALE = 0.85;
const ITEM_COLOR = { weapon: '#cbd5e1', utility: '#f59e0b', consumable: '#f59e0b' } as const;

/** The box an item takes when it is drawn as an ability card. */
export const itemCardBox = (card: CardStyleDef): Box => ({ w: card.tightW, h: card.h + card.hang });

/** Items drawn in the same style as the abilities, shrunk as a whole to fit. */
export function FitItemCards({ gear, space, onUse, card }: ItemsProps & { card: CardStyleDef }) {
    return (
        <FitBoxes items={gear} item={itemCardBox(card)} space={space}>
            {(g, scale) => <ItemCard gear={g} card={card} scale={scale} onUse={onUse} />}
        </FitBoxes>
    );
}

function ItemCard({ gear, card, scale, onUse }: { gear: GearSample; card: CardStyleDef; scale: number; onUse?: OnUse }) {
    const ref = useRef<HTMLDivElement | null>(null);
    const [hovered, setHovered] = useState(false);
    return (
        <div
            ref={ref}
            onClick={onUse}
            onPointerEnter={() => setHovered(true)}
            onPointerLeave={() => setHovered(false)}
            title={gear.abilityId ? undefined : `${gear.name} (example item)`}
            style={{ width: card.tightW * scale, height: (card.h + card.hang) * scale }}
        >
            <div className="origin-top-left" style={{ width: card.tightW, transform: `scale(${scale})` }}>
                <card.Face
                    art={gear.abilityId ? <AbilityIconBox html={abilityOf(gear.abilityId).image} className="h-full w-full" /> : <GearIcon gear={gear} className="h-full w-full" />}
                    name={scale >= MIN_NAME_SCALE ? gear.name : undefined}
                    color={ITEM_COLOR[gear.kind]}
                    uses={gear}
                    lit={hovered}
                    w={card.tightW}
                />
            </div>
            {gear.abilityId && <CardTooltip abilityId={gear.abilityId} anchorRef={ref} open={hovered} />}
        </div>
    );
}

const ROW_GAP = 6;
const ROW_MAX_H = 34;
const ROW_MIN_H = 24;

/** Items as short rows, one under the other: art, name and uses. */
export function FitRows({ gear, space, onUse }: ItemsProps) {
    const h = Math.max(ROW_MIN_H, Math.min(ROW_MAX_H, Math.floor((space.h - ROW_GAP * (gear.length - 1)) / gear.length)));
    return (
        <div className="flex flex-col" style={{ gap: ROW_GAP }}>
            {gear.map((g) => <ItemRow key={g.id} gear={g} w={space.w} h={h} onUse={onUse} />)}
        </div>
    );
}

function ItemRow({ gear, w, h, onUse }: { gear: GearSample; w: number; h: number; onUse?: OnUse }) {
    const ref = useRef<HTMLDivElement | null>(null);
    const [hovered, setHovered] = useState(false);
    return (
        <div
            ref={ref}
            onClick={onUse}
            onPointerEnter={() => setHovered(true)}
            onPointerLeave={() => setHovered(false)}
            title={gear.abilityId ? undefined : `${gear.name} (example item)`}
            className={`flex cursor-pointer items-center gap-1.5 rounded border px-1 ${hovered ? 'border-white bg-[#283a56]' : 'border-white/40 bg-surface-light'}`}
            style={{ width: w, height: h }}
        >
            <span className="shrink-0" style={{ width: h - 8, height: h - 8 }}><GearIcon gear={gear} className="h-full w-full" /></span>
            <span className="flex min-w-0 flex-col gap-px">
                <span className="truncate text-[11px] font-semibold leading-[12px] text-gray-100">{gear.name}</span>
                <span className="flex h-[10px] items-center"><UsePips sample={gear} size={7} /></span>
            </span>
            {gear.abilityId && <CardTooltip abilityId={gear.abilityId} anchorRef={ref} open={hovered} />}
        </div>
    );
}
