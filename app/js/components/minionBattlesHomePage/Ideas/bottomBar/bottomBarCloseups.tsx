/** Close-ups and the comparison table for the bottom bar proposals, drawn at real size in the plan column. */
import React from 'react';
import { CompactCard, InfoTile, TodayCard, TrayCard } from './bottomBarCards';
import { ConsumableSlot, GearSlot, HalfCard } from './bottomBarGear';
import { BOTTOM_BAR_LAYOUTS } from './bottomBarLayouts';
import { COMPACT, CONSUMABLES, GEAR, HAND, HALF, MACE, SLOT_REVEALS, TILE, TORCH, TRAY, type CardSample } from './bottomBarModel';

/** Width of the plan column, so a close-up is drawn 1:1. */
export const CLOSEUP_W = 824;

export function Sheet({ children, className = '' }: { children: React.ReactNode; className?: string }) {
    return (
        <div className={`h-full bg-[#16213e] text-left font-sans text-base text-gray-200 ${className}`} style={{ width: CLOSEUP_W }}>
            {children}
        </div>
    );
}

export function Labelled({ label, detail, children }: { label: string; detail?: string; children: React.ReactNode }) {
    return (
        <div className="flex flex-col items-center gap-3">
            {children}
            <div className="text-center text-[11px] leading-[14px] text-gray-400">
                <div className="font-semibold text-gray-200">{label}</div>
                {detail}
            </div>
        </div>
    );
}

const GATHER = HAND[2]!;
const READY: CardSample = { ...GATHER, usesLeft: GATHER.maxUses, recovery: undefined };
const LIGHT_BLAST_READY: CardSample = { ...HAND[1]!, state: undefined };

export const CARD_SIZES_H = 292;

/** One ability, in today's card and each proposed one. */
export function CardSizes() {
    const share = Math.round((100 * COMPACT.w * COMPACT.h) / (108 * 150));
    return (
        <Sheet className="flex items-end justify-around px-3 pb-4">
            <Labelled label="Today" detail="108 x 150">
                <TodayCard sample={LIGHT_BLAST_READY} />
            </Labelled>
            <Labelled label="Compact card" detail={`${COMPACT.w} x ${COMPACT.h}, ${share}% of the area`}>
                <CompactCard sample={LIGHT_BLAST_READY} />
            </Labelled>
            <Labelled label="Info tile" detail={`${TILE.w} x ${TILE.h}`}>
                <InfoTile sample={LIGHT_BLAST_READY} />
            </Labelled>
            <Labelled label="Tray card, raised" detail={`${TRAY.w} x ${TRAY.full}, ${TRAY.rest} px at rest`}>
                <div className="relative flex items-end" style={{ height: TRAY.full + 8 }}>
                    <TrayCard sample={LIGHT_BLAST_READY} raised />
                </div>
            </Labelled>
        </Sheet>
    );
}

export const COMPACT_STATES_H = 168;

/** Every state the compact card has to carry. */
export function CompactStates() {
    const cases: { label: string; detail: string; node: React.ReactNode }[] = [
        { label: 'Ready', detail: 'uses below', node: <CompactCard sample={READY} /> },
        { label: 'Hovered', detail: 'opens tooltip', node: <CompactCard sample={READY} forceHover /> },
        { label: 'Selected', detail: 'lifts, yellow', node: <CompactCard sample={HAND[1]!} /> },
        { label: 'Recovering', detail: 'clock on the pip', node: <CompactCard sample={GATHER} /> },
        { label: "Can't afford", detail: 'missing cost in red', node: <CompactCard sample={HAND[4]!} /> },
        { label: 'Combo pause', detail: 'badge on the art', node: <CompactCard sample={READY} badge="COMBO 0/1" /> },
        { label: 'Real time', detail: 'key badge', node: <CompactCard sample={READY} hotkey="2" /> },
    ];
    return (
        <Sheet className="flex items-center justify-around px-3">
            {cases.map((c) => <Labelled key={c.label} label={c.label} detail={c.detail}>{c.node}</Labelled>)}
        </Sheet>
    );
}

export const GEAR_STATES_H = 140;

/** Item slots: round and ringed for what recovers, square and counted for what runs out. */
export function GearStates() {
    const spent = { ...MACE, usesLeft: 0, recovery: { fraction: 0.3, secondsLeft: 2 } };
    const full = { ...MACE, usesLeft: MACE.maxUses, recovery: undefined };
    const box = (node: React.ReactNode) => <div className="flex h-[66px] items-center">{node}</div>;
    return (
        <Sheet className="flex items-center justify-around px-3">
            <Labelled label="Weapon" detail="one arc per use">{box(<GearSlot gear={full} size={GEAR.weapon} />)}</Labelled>
            <Labelled label="Recovering" detail="arc fills blue">{box(<GearSlot gear={MACE} size={GEAR.weapon} />)}</Labelled>
            <Labelled label="Out of uses" detail="art greys">{box(<GearSlot gear={spent} size={GEAR.weapon} />)}</Labelled>
            <Labelled label="Selected" detail="yellow ring">{box(<GearSlot gear={full} size={GEAR.weapon} selected />)}</Labelled>
            <Labelled label="Utility" detail="smaller">{box(<GearSlot gear={TORCH} size={GEAR.utility} />)}</Labelled>
            <Labelled label="Consumable" detail="square, count">{box(<ConsumableSlot gear={CONSUMABLES[0]!} />)}</Labelled>
            <Labelled label="Used up" detail="dashed">{box(<ConsumableSlot gear={CONSUMABLES[3]!} />)}</Labelled>
            <Labelled label="Half card" detail={`${HALF.w} x ${HALF.h}`}>{box(<HalfCard gear={CONSUMABLES[0]!} />)}</Labelled>
        </Sheet>
    );
}

export const COMPARE_H = 384;

/** Window widths a player is likely to have; the ones a layout does not fit are marked. */
const COMMON_WINDOW_PX = 1440;
const TODAY_BAND_PX = BOTTOM_BAR_LAYOUTS[0]!.bandPx;

/** Size and fit of every layout, worked out from the same measurements the mock-ups are drawn with. */
export function CompareTable() {
    const columns = 'grid grid-cols-[190px_190px_repeat(3,1fr)] items-center gap-x-3 px-4';
    return (
        <Sheet className="flex flex-col py-3 text-[13px]">
            <div className={`${columns} pb-2 text-[11px] leading-[14px] text-gray-400`}>
                <span>Layout</span>
                <span>Height of the bar</span>
                {SLOT_REVEALS.map((r) => <span key={r.value} className="text-right">{r.label}</span>)}
            </div>
            {BOTTOM_BAR_LAYOUTS.map((l) => (
                <div key={l.id} className={`${columns} border-t border-border-custom py-1.5 tabular-nums`}>
                    <span className={l.number === 0 ? 'text-gray-400' : 'font-semibold text-gray-100'}>{l.number === 0 ? l.name : `${l.number}. ${l.name}`}</span>
                    <span className="flex items-center gap-2">
                        <span className="h-2.5 w-[86px] overflow-hidden rounded-sm bg-[#0f1729]">
                            <span className={`block h-full ${l.number === 0 ? 'bg-gray-500' : 'bg-primary'}`} style={{ width: `${(100 * l.bandPx) / TODAY_BAND_PX}%` }} />
                        </span>
                        {l.bandPx > 0 ? `${l.bandPx} px` : 'floats'}
                    </span>
                    {SLOT_REVEALS.map((r) => {
                        const px = l.minWindowPx(r.value);
                        return <span key={r.value} className={`text-right ${px > COMMON_WINDOW_PX ? 'text-red-300' : 'text-gray-200'}`}>{px} px</span>;
                    })}
                </div>
            ))}
        </Sheet>
    );
}
