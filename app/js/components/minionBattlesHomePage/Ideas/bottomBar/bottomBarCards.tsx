/** The ability renderings the bottom bar proposals use: today's card, the compact card, the info tile and the tray card. */
import React, { useRef, useState } from 'react';
import AbilitySlot from '../../../../games/minion_battles/ui/components/AbilitySlot';
import AbilityTooltip from '../../../../games/minion_battles/ui/components/AbilityTooltip';
import AbilityReachRow from '../../../../games/minion_battles/ui/components/AbilityReachRow';
import { AbilityIconBox } from '../../../../games/minion_battles/ui/components/AbilityIconBox';
import { ResourceIcon } from '../../../../games/minion_battles/ui/components/resources/ResourceIcon';
import { getAbility } from '../../../../games/minion_battles/abilities/AbilityRegistry';
import { getAbilityResourceCosts, type AbilityStatic } from '../../../../games/minion_battles/abilities/Ability';
import { getAbilityTooltipLines } from '../../../../games/minion_battles/abilities/abilityTooltipLines';
import { parseTooltipLine } from '../../../../games/minion_battles/abilities/tooltipLineSegments';
import { getAbilityReach } from '../../../../games/minion_battles/abilities/abilityReach';
import { getAbilityUseConfig } from '../../../../games/minion_battles/abilities/abilityUses';
import {
    formatSimplifiedTimelineSeconds,
    SIMPLIFIED_TIMELINE_SECTION_ORDER,
    simplifiedAbilityTimelineFor,
} from '../../../../games/minion_battles/abilities/simplifiedAbilityTimeline';
import { getAbilityTheme } from '../../../../games/minion_battles/themes/abilityTheme';
import { COMPACT, TILE, TRAY, type CardSample, type SampleRecovery } from './bottomBarModel';

export function abilityOf(id: string): AbilityStatic {
    const ability = getAbility(id);
    if (!ability) throw new Error(`Unknown ability ${id}`);
    return ability;
}

/** Hovering a card opens the game's real tooltip, so a small card still leads to everything it does today. */
export function CardTooltip({ abilityId, anchorRef, open }: { abilityId: string; anchorRef: React.RefObject<HTMLElement | null>; open: boolean }) {
    const ability = abilityOf(abilityId);
    return (
        <AbilityTooltip
            anchorRef={anchorRef}
            open={open}
            title={ability.name}
            lines={getAbilityTooltipLines(ability)}
            timeline={simplifiedAbilityTimelineFor(ability)}
            reach={getAbilityReach(ability)}
        />
    );
}

/** A card's rules text on one flowing line, amber numbers as in the tooltip. */
export function RulesText({ abilityId, className = '' }: { abilityId: string; className?: string }) {
    const lines = getAbilityTooltipLines(abilityOf(abilityId)).filter((l) => l !== '');
    return (
        <span className={className}>
            {lines.map((line, i) => (
                <React.Fragment key={i}>
                    {i > 0 && ' · '}
                    {parseTooltipLine(line).map((seg, j) => (
                        <span key={j} className={seg.dynamic ? 'text-amber-300' : undefined} style={seg.color ? { color: seg.color } : undefined}>
                            {seg.text}
                        </span>
                    ))}
                </React.Fragment>
            ))}
        </span>
    );
}

/** Resource discs, overlapped. An unaffordable cost gets a red ring: it is the reason the card is grey. */
export function CostDiscs({ abilityId, size = 16, missing = false }: { abilityId: string; size?: number; missing?: boolean }) {
    return (
        <div className="flex">
            {getAbilityResourceCosts(abilityOf(abilityId)).flatMap((cost) =>
                Array.from({ length: cost.amount }, (_, i) => (
                    <ResourceIcon
                        key={`${cost.resourceId}-${i}`}
                        resourceId={cost.resourceId}
                        size={size}
                        style={{
                            marginLeft: i === 0 ? 0 : -size * 0.35,
                            zIndex: 4 - i,
                            ...(missing ? { borderColor: '#f87171', boxShadow: '0 0 0 1px #f87171' } : {}),
                        }}
                    />
                )),
            )}
        </div>
    );
}

/** Clock sweep with the seconds left: the use that is coming back. */
export function RecoveringPip({ recovery, size }: { recovery: SampleRecovery; size: number }) {
    return (
        <span
            className="flex shrink-0 items-center justify-center rounded-full border border-white text-[10px] font-bold leading-none text-white"
            style={{
                width: size,
                height: size,
                background: `conic-gradient(#0284c7 ${recovery.fraction * 360}deg, #000 0deg)`,
                textShadow: '0 0 2px #000, 0 0 3px #000',
            }}
        >
            {recovery.secondsLeft}
        </span>
    );
}

export type UsesSample = Pick<CardSample, 'usesLeft' | 'maxUses' | 'recovery'>;

/** One use: a white diamond left, a black diamond spent, or a clock for the one coming back. */
export function UsePip({ sample, index, size = 11 }: { sample: UsesSample; index: number; size?: number }) {
    if (sample.recovery && index === sample.usesLeft) return <RecoveringPip recovery={sample.recovery} size={size + 6} />;
    return (
        <svg width={size} height={size} viewBox="0 0 16 16" className="block shrink-0" aria-hidden>
            <polygon points="8,1 15,8 8,15 1,8" fill={index < sample.usesLeft ? '#fff' : '#000'} stroke="#fff" strokeWidth={1.6} />
        </svg>
    );
}

/** Use pips in a row. */
export function UsePips({ sample, size = 11 }: { sample: UsesSample; size?: number }) {
    return (
        <div className="flex items-center gap-[3px]" role="img" aria-label={`${sample.usesLeft} of ${sample.maxUses} uses`}>
            {Array.from({ length: sample.maxUses }, (_, i) => <UsePip key={i} sample={sample} index={i} size={size} />)}
        </div>
    );
}

interface CardProps {
    sample: CardSample;
    /** Pin the hover look, for the close-ups. */
    forceHover?: boolean;
    /** Real time key badge. */
    hotkey?: string;
    /** Extra marker over the foot of the art (Combo, Finisher). */
    badge?: string;
    /** Called with the ability while the pointer is on the card. When given, no tooltip opens. */
    onInspect?: (abilityId: string | null) => void;
    /** Card width, for a layout that needs them narrower. */
    width?: number;
}

export function borderClass(sample: Pick<CardSample, 'state'>, hovered: boolean): string {
    if (sample.state === 'selected') return 'border-yellow-400 shadow-lg shadow-yellow-400/25';
    if (sample.state === 'unaffordable') return 'border-white/25';
    return hovered ? 'border-white' : 'border-white/70';
}

function useCardHover(sample: CardSample, onInspect?: (id: string | null) => void) {
    const [hovered, setHovered] = useState(false);
    return {
        hovered,
        handlers: {
            onPointerEnter: () => {
                setHovered(true);
                onInspect?.(sample.abilityId);
            },
            onPointerLeave: () => {
                setHovered(false);
                onInspect?.(null);
            },
        },
    };
}

/** Colour of the tree the card belongs to, behind its art. */
function artGlow(abilityId: string, strength = '55'): string {
    return `radial-gradient(circle at 50% 45%, ${getAbilityTheme(abilityId).primary}${strength}, transparent 72%)`;
}

export function KeyBadge({ label }: { label: string }) {
    return (
        <kbd className="absolute -left-1.5 -top-1.5 z-20 min-w-[16px] rounded border border-gray-300 bg-black px-0.5 text-center font-sans text-[10px] font-bold leading-[14px] text-white">
            {label}
        </kbd>
    );
}

/** Today's 108 x 150 card: the real `AbilitySlot`. */
export function TodayCard({ sample }: { sample: CardSample }) {
    const [hovered, setHovered] = useState(false);
    const ability = abilityOf(sample.abilityId);
    return (
        <AbilitySlot
            ability={ability}
            runtime={{
                currentUses: sample.usesLeft,
                maxUses: sample.maxUses,
                recoveryElapsed: sample.recovery ? sample.recovery.fraction * (getAbilityUseConfig(sample.abilityId).recoverySeconds ?? 0) : 0,
                recoveryChargesByType: {},
                active: true,
                replacedAbilityId: null,
            }}
            isSelected={sample.state === 'selected'}
            disabledReason={sample.state === 'unaffordable' ? { reason_id: 'cannot_afford' } : null}
            onSelect={() => {}}
            isHovered={hovered}
            onHoverChange={setHovered}
            isMobile={false}
            showMobileDescription={false}
            onMobileDescriptionToggle={() => {}}
            onMobileDescriptionDismiss={() => {}}
        />
    );
}

/** Combo or Finisher, over the art. */
export function ComboBadge({ label, style }: { label: string; style: React.CSSProperties }) {
    return (
        <span className="absolute left-1/2 z-10 -translate-x-1/2 whitespace-nowrap rounded-full border border-yellow-200 bg-yellow-500 px-1.5 text-[9px] font-bold leading-[13px] text-black" style={style}>
            {label}
        </span>
    );
}

const NAME_H = 30;

/** The compact card's look on its own, so an item without an ability can be drawn as one too. */
export function CompactFace({
    art,
    name,
    glow,
    uses,
    cost,
    state,
    lit = false,
    hotkey,
    badge,
    width = COMPACT.w,
    height = COMPACT.h,
}: {
    art: React.ReactNode;
    /** Left out, the art takes the name's room. */
    name?: string;
    glow?: string;
    uses: UsesSample;
    cost?: React.ReactNode;
    state?: CardSample['state'];
    lit?: boolean;
    hotkey?: string;
    badge?: string;
    width?: number;
    height?: number;
}) {
    const off = state === 'unaffordable';
    const lift = state === 'selected' ? -6 : lit && !off ? -3 : 0;
    return (
        <div
            className={`relative shrink-0 transition-transform duration-150 ${off ? 'cursor-not-allowed' : 'cursor-pointer'}`}
            style={{ width, height, transform: `translateY(${lift}px)` }}
        >
            <div className={`absolute inset-0 flex flex-col items-center overflow-hidden rounded-md border-2 ${lit && !off ? 'bg-[#283a56]' : 'bg-surface-light'} ${borderClass({ state }, lit)}`}>
                <div className="flex w-full flex-1 items-center justify-center" style={{ background: off ? undefined : glow }}>
                    <div className={off ? 'opacity-40 grayscale' : ''} style={{ width: COMPACT.icon, height: COMPACT.icon }}>
                        {art}
                    </div>
                </div>
                {name !== undefined && (
                    <div className={`flex w-full shrink-0 items-center justify-center px-0.5 pb-1 text-center text-[11px] font-semibold leading-[13px] ${off ? 'text-gray-500' : 'text-gray-100'}`} style={{ height: NAME_H }}>
                        <span className="line-clamp-2">{name}</span>
                    </div>
                )}
            </div>
            <div className="absolute right-1 top-1 z-10">{cost}</div>
            {hotkey && <KeyBadge label={hotkey} />}
            {badge && <ComboBadge label={badge} style={{ bottom: NAME_H - 1 }} />}
            <div className={`absolute bottom-0 left-1/2 z-10 -translate-x-1/2 translate-y-1/2 ${off ? 'opacity-50' : ''}`}>
                <UsePips sample={uses} />
            </div>
        </div>
    );
}

/** The smaller ability card: art, cost, name and uses in 41% of today's area. */
export function CompactCard({ sample, forceHover = false, hotkey, badge, onInspect, width }: CardProps) {
    const ref = useRef<HTMLDivElement | null>(null);
    const { hovered, handlers } = useCardHover(sample, onInspect);
    const ability = abilityOf(sample.abilityId);
    return (
        <div ref={ref} {...handlers}>
            <CompactFace
                art={<AbilityIconBox html={ability.image} className="h-full w-full" />}
                name={ability.name}
                glow={artGlow(sample.abilityId)}
                uses={sample}
                cost={<CostDiscs abilityId={sample.abilityId} missing={sample.state === 'unaffordable'} />}
                state={sample.state}
                lit={hovered || forceHover}
                hotkey={hotkey}
                badge={badge}
                width={width}
            />
            {!onInspect && <CardTooltip abilityId={sample.abilityId} anchorRef={ref} open={hovered} />}
        </div>
    );
}

const PHASE_COLOR = { windup: '#eab308', active: '#ef4444', cooldown: '#6b7280' } as const;

/** Windup, active and cooldown as one thin bar, with the whole cast's length. */
export function TimingBar({ abilityId }: { abilityId: string }) {
    const timeline = simplifiedAbilityTimelineFor(abilityOf(abilityId));
    const total = SIMPLIFIED_TIMELINE_SECTION_ORDER.reduce((sum, id) => sum + timeline[id], 0);
    return (
        <div className="flex items-center gap-1.5 text-[10px] tabular-nums leading-none text-gray-300">
            <div className="flex h-1 flex-1 gap-px overflow-hidden rounded-full">
                {SIMPLIFIED_TIMELINE_SECTION_ORDER.filter((id) => timeline[id] > 0.001).map((id) => (
                    <span key={id} style={{ flex: `${timeline[id]} 1 0`, backgroundColor: PHASE_COLOR[id] }} />
                ))}
            </div>
            {formatSimplifiedTimelineSeconds(total)}
        </div>
    );
}

/** A wide tile that says what the ability does: name, rules text and timing without hovering. */
export function InfoTile({ sample, art, forceHover = false }: CardProps & { /** Replaces the square art (a weapon's ring). */ art?: React.ReactNode }) {
    const ref = useRef<HTMLDivElement | null>(null);
    const { hovered, handlers } = useCardHover(sample);
    const off = sample.state === 'unaffordable';
    const lit = hovered || forceHover;
    return (
        <div
            ref={ref}
            {...handlers}
            className={`relative flex shrink-0 gap-2 rounded-md border-2 p-1 ${off ? 'cursor-not-allowed' : 'cursor-pointer'} ${lit && !off ? 'bg-[#283a56]' : 'bg-surface-light'} ${borderClass(sample, lit)}`}
            style={{ width: TILE.w, height: TILE.h }}
        >
            <div className="relative flex w-[56px] shrink-0 items-start justify-center rounded" style={{ background: off || art ? undefined : artGlow(sample.abilityId) }}>
                {art ?? (
                    <>
                        <div className={`h-[42px] w-[42px] ${off ? 'opacity-40 grayscale' : ''}`}>
                            <AbilityIconBox html={abilityOf(sample.abilityId).image} className="h-full w-full" />
                        </div>
                        <div className={`absolute bottom-0 left-1/2 -translate-x-1/2 ${off ? 'opacity-50' : ''}`}>
                            <UsePips sample={sample} size={9} />
                        </div>
                    </>
                )}
            </div>
            <div className={`flex min-w-0 flex-1 flex-col justify-between ${off ? 'opacity-55' : ''}`}>
                <div className="truncate pr-9 text-[13px] font-semibold leading-[15px] text-white">{abilityOf(sample.abilityId).name}</div>
                <div className="line-clamp-2 text-[11px] leading-[13px] text-gray-300">
                    <RulesText abilityId={sample.abilityId} />
                </div>
                <TimingBar abilityId={sample.abilityId} />
            </div>
            <div className="absolute right-1 top-1">
                <CostDiscs abilityId={sample.abilityId} missing={off} />
            </div>
            <CardTooltip abilityId={sample.abilityId} anchorRef={ref} open={hovered} />
        </div>
    );
}

/**
 * A full-detail card that stands behind the turn line: only its art and name show, and the hovered one rises to
 * show the rest. `raised` pins one up for a still picture.
 */
export function TrayCard({ sample, raised = false, onHover }: { sample: CardSample; raised?: boolean; onHover?: (on: boolean) => void }) {
    const off = sample.state === 'unaffordable';
    const ability = abilityOf(sample.abilityId);
    const up = raised ? TRAY.full + 6 : TRAY.rest + (sample.state === 'selected' ? 6 : 0);
    return (
        <div
            className="relative shrink-0"
            style={{ width: TRAY.w, height: TRAY.rest, zIndex: raised ? 5 : 1 }}
            onPointerEnter={() => onHover?.(true)}
            onPointerLeave={() => onHover?.(false)}
        >
            <div
                className={`absolute inset-x-0 rounded-md border-2 bg-surface-light transition-[bottom] duration-150 ${off ? 'cursor-not-allowed' : 'cursor-pointer'} ${borderClass(sample, raised)}`}
                style={{ height: TRAY.full, bottom: up - TRAY.full }}
            >
                <div className="flex h-[44px] items-center justify-center rounded-t" style={{ background: off ? undefined : artGlow(sample.abilityId) }}>
                    <div className={`mt-1 h-[38px] w-[38px] ${off ? 'opacity-40 grayscale' : ''}`}>
                        <AbilityIconBox html={ability.image} className="h-full w-full" />
                    </div>
                </div>
                <div className={`truncate px-1 pt-0.5 text-center text-[12px] font-semibold leading-[15px] ${off ? 'text-gray-500' : 'text-gray-100'}`}>{ability.name}</div>
                <div className="flex h-[118px] flex-col justify-between px-1.5 pb-1.5 pt-1">
                    <RulesText abilityId={sample.abilityId} className="line-clamp-5 text-center text-[11px] leading-[13px] text-gray-300" />
                    <div className="flex flex-col gap-2">
                        <TimingBar abilityId={sample.abilityId} />
                        <AbilityReachRow reach={getAbilityReach(ability)} className="!text-[10px] leading-none [&>span]:!gap-0.5 [&_svg]:!h-2.5 [&_svg]:!w-2.5" />
                    </div>
                </div>
                <div className="absolute right-1 top-1">
                    <CostDiscs abilityId={sample.abilityId} missing={off} />
                </div>
                <div className={`absolute left-1/2 top-0 -translate-x-1/2 -translate-y-1/2 ${off ? 'opacity-50' : ''}`}>
                    <UsePips sample={sample} />
                </div>
            </div>
        </div>
    );
}
