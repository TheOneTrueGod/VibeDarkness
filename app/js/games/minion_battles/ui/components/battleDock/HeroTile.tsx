/**
 * The hero in one circle: health is the lower half of the ring with its number at the foot, buffs sit along the
 * upper half, and movement points are at the top centre.
 */
import { useRef, useState } from 'react';
import { Clock, Footprints, Heart, Shield } from 'lucide-react';
import type { Unit } from '../../../game/units/Unit';
import { SHIELD_RESOURCE_COLOR } from '../../../resources/resourceDisplayDefs';
import { describeHungerPenalty } from '../../../character_defs/hungerHealth';
import { HUNGER_ORANGE } from '../../../../../components/ResourcePill';
import { TestIds } from '../../../../../testing/testIds';
import { AnchoredPortalTooltip } from '../AnchoredPortalTooltip';
import { unitBuffHudIcons } from '../buffs/BuffIconRow';
import { formatBuffDuration, type BuffHudIconModel } from '../buffs/buffHud';
import { healthColor } from '../resources/HealthSegmentBar';
import { useUnitVitals } from '../resources/unitVitals';
import { HeroRing, type RingLayer } from './HeroRing';
import {
    BUFF_PX,
    FOOT_PX,
    MOVE_PILL_H_PX,
    OVERHANG_BOTTOM,
    OVERHANG_TOP,
    RING_W,
    buffOverflow,
    buffSeats,
    healthShares,
    heroTileHeight,
    moveWidth,
} from './heroTileGeometry';

/** A buff's ring is full at this many seconds left or more. */
const RING_BUFF_FULL_SECONDS = 10;
const GLYPHS = { clock: Clock, shield: Shield } as const;

/** One buff on the ring: its time is the ring's sweep, and the seconds are in the tooltip. */
function RingBuff({ buff, x, y }: { buff: BuffHudIconModel; x: number; y: number }) {
    const ref = useRef<HTMLDivElement>(null);
    const [hovered, setHovered] = useState(false);
    const Glyph = GLYPHS[buff.icon];
    const color = buff.polarity === 'debuff' ? '#ef4444' : '#22c55e';
    const left = Math.min(1, buff.remainingSeconds / RING_BUFF_FULL_SECONDS);
    const duration = formatBuffDuration(buff.remainingSeconds);
    const glyphClass = buff.foreground === 'dark' ? 'text-black' : 'text-white';
    return (
        <div
            ref={ref}
            data-testid={TestIds.buffIcon}
            data-buff-key={buff.key}
            data-polarity={buff.polarity}
            role="img"
            aria-label={`${buff.label}, ${duration}. ${buff.description}`}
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
        >
            <span
                className="flex h-[15px] w-[15px] items-center justify-center rounded-full"
                style={{ backgroundColor: buff.backgroundColor }}
            >
                {buff.count !== undefined ? (
                    <span className={`text-[10px] font-bold leading-none ${glyphClass}`}>{buff.count}</span>
                ) : (
                    <Glyph size={10} strokeWidth={3} className={glyphClass} aria-hidden />
                )}
            </span>
            <AnchoredPortalTooltip anchorRef={ref} open={hovered} placement="top" className="max-w-[220px] px-2 py-1 text-[11px] leading-tight">
                <div className="font-semibold text-gray-100">{buff.label}</div>
                <div className="text-gray-300">{buff.description}</div>
                <div className="tabular-nums text-gray-400">{duration} left</div>
            </AnchoredPortalTooltip>
        </div>
    );
}

export function HeroTile({
    unit,
    size,
    gameTime,
    roundNumber,
}: {
    unit: Unit;
    size: number;
    gameTime: number;
    roundNumber: number;
}) {
    const vitals = useUnitVitals(unit);
    const numberRef = useRef<HTMLSpanElement>(null);
    const [hpHovered, setHpHovered] = useState(false);
    if (!vitals) return null;

    const { hp, maxHp, effectiveMaxHp, injury, shieldHp, hungerPenalty, movement, comboCount, portraitPicture } = vitals;
    const maxMoves = movement?.max ?? 0;
    const buffs = unitBuffHudIcons(unit, gameTime, roundNumber);
    const seats = buffSeats(size, maxMoves);
    const { shown, hidden } = buffOverflow(buffs.length, seats.length);
    const overflowSeat = seats[seats.length - 1];
    const shares = healthShares(vitals);
    // Filled from the left: shield over health, injury black at the right end.
    const layers: RingLayer[] = [
        { from: 0, to: 1, color: '#14321f' },
        { from: 0, to: shares.health, color: healthColor(hp, maxHp).hex },
        { from: 0, to: shares.shield, color: SHIELD_RESOURCE_COLOR, widthPx: 3 },
        { from: 1 - shares.injury, to: 1, color: '#000' },
    ];

    return (
        <div
            data-classname="HeroTile"
            className="relative shrink-0"
            style={{ width: size, height: heroTileHeight(size), paddingTop: OVERHANG_TOP }}
        >
            <HeroRing
                size={size}
                picture={portraitPicture}
                name={unit.name}
                layers={layers}
                onRingHover={setHpHovered}
                portraitOverlay={comboCount !== undefined && (
                    <div className="absolute inset-x-0 bottom-0 bg-black/70 pb-1 text-center text-[10px] font-semibold leading-[13px] tabular-nums text-amber-300">
                        Combo {comboCount}
                    </div>
                )}
            >
                {buffs.slice(0, shown).map((buff, i) => (
                    <RingBuff key={buff.key} buff={buff} x={seats[i]!.x} y={seats[i]!.y} />
                ))}
                {hidden > 0 && overflowSeat && (
                    <span
                        className="absolute flex items-center justify-center rounded-full border border-gray-400 bg-black text-[9px] font-bold text-white"
                        style={{ width: BUFF_PX, height: BUFF_PX, left: overflowSeat.x - BUFF_PX / 2, top: overflowSeat.y - BUFF_PX / 2 }}
                        title={buffs.slice(shown).map((b) => b.label).join(', ')}
                    >
                        +{hidden}
                    </span>
                )}
                {movement && (
                    <span
                        className="absolute left-1/2 flex -translate-x-1/2 items-center justify-center gap-px rounded-full border border-emerald-700 bg-black"
                        style={{ top: RING_W / 2 + 1 - MOVE_PILL_H_PX / 2, height: MOVE_PILL_H_PX, width: moveWidth(maxMoves) }}
                        title={`Movement points: ${movement.current} of ${movement.max}`}
                    >
                        {Array.from({ length: movement.max }, (_, i) => (
                            <Footprints key={i} size={FOOT_PX} className={i < movement.current ? 'text-green-400' : 'text-gray-600'} aria-hidden />
                        ))}
                    </span>
                )}
                <span
                    ref={numberRef}
                    className="absolute left-1/2 flex -translate-x-1/2 items-center gap-1 whitespace-nowrap rounded-full border bg-black px-2 text-[11px] font-semibold leading-[15px] tabular-nums text-gray-100"
                    style={{ bottom: -OVERHANG_BOTTOM, borderColor: healthColor(hp, maxHp).hex }}
                    onMouseEnter={() => setHpHovered(true)}
                    onMouseLeave={() => setHpHovered(false)}
                >
                    <Heart size={11} className="text-red-400" aria-hidden />
                    {Math.ceil(hp)}/{effectiveMaxHp}
                    {shieldHp > 0 && <span style={{ color: SHIELD_RESOURCE_COLOR }}>+{Math.ceil(shieldHp)}</span>}
                </span>
                <AnchoredPortalTooltip anchorRef={numberRef} open={hpHovered} placement="top" className="px-2 py-1 text-[11px] leading-tight">
                    <div>Current Health: {Math.ceil(hp)}</div>
                    <div>Max Health: {effectiveMaxHp}</div>
                    <div>Injury: {Math.ceil(injury)}</div>
                    {hungerPenalty > 0 && <div style={{ color: HUNGER_ORANGE }}>{describeHungerPenalty(hungerPenalty)}</div>}
                    {shieldHp > 0 && <div>Shield: {Math.ceil(shieldHp)}</div>}
                </AnchoredPortalTooltip>
            </HeroRing>
        </div>
    );
}
