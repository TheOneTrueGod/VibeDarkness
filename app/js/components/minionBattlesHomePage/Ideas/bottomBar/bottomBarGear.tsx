/** Equipped items drawn as gear, not cards: round slots with a ring of uses, and square pouches for consumables. */
import React, { useRef, useState } from 'react';
import { AbilityIconBox } from '../../../../games/minion_battles/ui/components/AbilityIconBox';
import { CardTooltip, CompactFace, KeyBadge } from './bottomBarCards';
import { COMPACT, GEAR, HALF, gearFor, type CardSample, type GearSample, type SlotReveal } from './bottomBarModel';

export function GearIcon({ gear, className }: { gear: GearSample; className: string }) {
    if (gear.iconUrl) return <img src={gear.iconUrl} alt="" className={`object-contain ${className}`} draggable={false} />;
    return <AbilityIconBox html={gear.iconSvg ?? ''} className={className} />;
}

/** Degrees left open between two uses on the ring. */
const RING_GAP_DEG = 16;
const RING_FULL = '#f8fafc';
const RING_SPENT = '#334155';
const RING_RECOVERING = '#38bdf8';

export function arc(r: number, c: number, fromDeg: number, toDeg: number): string {
    const at = (deg: number) => {
        const rad = ((deg - 90) * Math.PI) / 180;
        return `${(c + r * Math.cos(rad)).toFixed(2)},${(c + r * Math.sin(rad)).toFixed(2)}`;
    };
    // A whole turn needs two halves: an arc with equal ends draws nothing.
    if (toDeg - fromDeg >= 359.9) return `M${at(fromDeg)} A${r},${r} 0 1 1 ${at(fromDeg + 180)} A${r},${r} 0 1 1 ${at(fromDeg + 359.9)}`;
    return `M${at(fromDeg)} A${r},${r} 0 ${toDeg - fromDeg > 180 ? 1 : 0} 1 ${at(toDeg)}`;
}

/** One arc per use: white ready, dark spent, and the one coming back filling in blue. */
function UseRing({ gear, size }: { gear: GearSample; size: number }) {
    const c = size / 2;
    const r = c - 3;
    const step = 360 / gear.maxUses;
    const gap = gear.maxUses > 1 ? RING_GAP_DEG : 0;
    return (
        <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} className="absolute inset-0" role="img" aria-label={`${gear.usesLeft} of ${gear.maxUses} uses`}>
            {Array.from({ length: gear.maxUses }, (_, i) => {
                const from = i * step + gap / 2;
                const to = (i + 1) * step - gap / 2;
                const recovering = gear.recovery != null && i === gear.usesLeft;
                return (
                    <React.Fragment key={i}>
                        <path d={arc(r, c, from, to)} fill="none" stroke={i < gear.usesLeft ? RING_FULL : RING_SPENT} strokeWidth={4} strokeLinecap="round" />
                        {recovering && (
                            <path d={arc(r, c, from, from + (to - from) * gear.recovery!.fraction)} fill="none" stroke={RING_RECOVERING} strokeWidth={4} strokeLinecap="round" />
                        )}
                    </React.Fragment>
                );
            })}
        </svg>
    );
}

interface GearSlotProps {
    gear: GearSample;
    size: number;
    /** Name under the slot. */
    label?: boolean;
    hotkey?: string;
    selected?: boolean;
    onInspect?: (abilityId: string | null) => void;
}

/** A worn item (weapon or utility): a round slot, as on the Prepare screen, ringed by its uses. */
export function GearSlot({ gear, size, label = false, hotkey, selected = false, onInspect }: GearSlotProps) {
    const ref = useRef<HTMLDivElement | null>(null);
    const [hovered, setHovered] = useState(false);
    const spent = gear.usesLeft === 0;
    return (
        <div className="flex shrink-0 flex-col items-center gap-1" title={gear.abilityId ? undefined : `${gear.name} (example item)`}>
            <div
                ref={ref}
                className={`relative flex cursor-pointer items-center justify-center rounded-full transition-transform duration-150 ${hovered ? '-translate-y-0.5' : ''}`}
                style={{
                    width: size,
                    height: size,
                    background: 'radial-gradient(circle at 50% 40%, #33466b, #131c33 75%)',
                    boxShadow: selected ? '0 0 0 2px #facc15, 0 0 14px #facc1588' : hovered ? '0 0 0 2px #ffffff66' : undefined,
                }}
                onPointerEnter={() => {
                    setHovered(true);
                    if (gear.abilityId) onInspect?.(gear.abilityId);
                }}
                onPointerLeave={() => {
                    setHovered(false);
                    onInspect?.(null);
                }}
            >
                <UseRing gear={gear} size={size} />
                <div className={spent ? 'opacity-40 grayscale' : ''} style={{ width: size * 0.6, height: size * 0.6 }}>
                    <GearIcon gear={gear} className="h-full w-full" />
                </div>
                {hotkey && <KeyBadge label={hotkey} />}
            </div>
            {label && <span className="whitespace-nowrap text-[11px] font-medium leading-none text-gray-200">{gear.name}</span>}
            {gear.abilityId && !onInspect && <CardTooltip abilityId={gear.abilityId} anchorRef={ref} open={hovered} />}
        </div>
    );
}

/** A consumable: a square pouch with a count, because it runs out instead of recovering. */
export function ConsumableSlot({ gear, size = GEAR.consumable }: { gear: GearSample; size?: number }) {
    const empty = gear.usesLeft === 0;
    return (
        <div
            className={`relative flex shrink-0 items-center justify-center rounded-md border-2 ${empty ? 'cursor-not-allowed border-dashed border-gray-600 bg-transparent' : 'cursor-pointer border-amber-200/60 bg-[#2b2a33] hover:border-amber-100'}`}
            style={{ width: size, height: size }}
            title={`${gear.name} (example item)`}
        >
            <div className={empty ? 'opacity-25 grayscale' : ''} style={{ width: size * 0.7, height: size * 0.7 }}>
                <GearIcon gear={gear} className="h-full w-full" />
            </div>
            <span className={`absolute -bottom-1 -right-1 min-w-[15px] rounded-full border px-0.5 text-center text-[10px] font-bold leading-[13px] ${empty ? 'border-gray-600 bg-black text-gray-500' : 'border-amber-200/70 bg-black text-amber-100'}`}>
                {gear.usesLeft}
            </span>
        </div>
    );
}

export function WornRow({ reveal, label, onInspect }: { reveal: SlotReveal; label?: boolean; onInspect?: (id: string | null) => void }) {
    return (
        <div className="flex items-center" style={{ gap: GEAR.gap }}>
            {gearFor(reveal).worn.map((g) => (
                <GearSlot key={g.id} gear={g} size={g.kind === 'weapon' ? GEAR.weapon : GEAR.utility} label={label} onInspect={onInspect} />
            ))}
        </div>
    );
}

/** The four consumables, in a row or two by two. Draws nothing until they are revealed. */
export function ConsumableGroup({ reveal, block = false }: { reveal: SlotReveal; block?: boolean }) {
    const { consumables } = gearFor(reveal);
    if (consumables.length === 0) return null;
    return (
        <div className={block ? 'grid grid-cols-2' : 'flex items-center'} style={{ gap: GEAR.gap }}>
            {consumables.map((g) => (
                <ConsumableSlot key={g.id} gear={g} />
            ))}
        </div>
    );
}

/** An item drawn as a compact ability card, for the layout that keeps everything in one hand. */
export function GearCompactCard({ gear }: { gear: GearSample }) {
    const uses: Pick<CardSample, 'usesLeft' | 'maxUses' | 'recovery'> = gear;
    return (
        <div title={`${gear.name} (example item)`}>
            <CompactFace art={<GearIcon gear={gear} className="h-full w-full" />} name={gear.name} glow="radial-gradient(circle at 50% 45%, #9ca3af44, transparent 72%)" uses={uses} />
        </div>
    );
}

/** A consumable at half a compact card's height; two stack in the space of one card. */
export function HalfCard({ gear }: { gear: GearSample }) {
    const empty = gear.usesLeft === 0;
    return (
        <div
            className={`flex items-center justify-center gap-1.5 rounded-md border-2 ${empty ? 'border-dashed border-gray-600' : 'cursor-pointer border-amber-200/60 bg-[#2b2a33]'}`}
            style={{ width: HALF.w, height: HALF.h }}
            title={`${gear.name} (example item)`}
        >
            <div className={`h-7 w-7 ${empty ? 'opacity-25 grayscale' : ''}`}>
                <GearIcon gear={gear} className="h-full w-full" />
            </div>
            <span className={`text-[13px] font-bold ${empty ? 'text-gray-500' : 'text-amber-100'}`}>{gear.usesLeft}</span>
        </div>
    );
}

export function HalfCardStacks({ reveal }: { reveal: SlotReveal }) {
    const { consumables } = gearFor(reveal);
    if (consumables.length === 0) return null;
    return (
        <div className="grid grid-cols-2" style={{ gap: COMPACT.gap }}>
            {consumables.map((g) => (
                <HalfCard key={g.id} gear={g} />
            ))}
        </div>
    );
}
