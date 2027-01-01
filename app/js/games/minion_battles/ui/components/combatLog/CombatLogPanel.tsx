/**
 * CombatLogPanel - the battle's combat log: one compact row per hit or alert ("[unit] was alerted") (identical hits in the same quarter round
 * grouped as "x3", quarter-round dividers between; see `combatLogGroups.ts`), "[attacker] did 12 damage to [target]
 * with [source]", newest at the bottom, auto-scrolling while the reader is at the bottom.
 *
 * Fills its parent (the battle's right column, under the objectives): flat, hairline separators only.
 * Rows and tooltips never show unit, character or ability names: icons have empty alt text and tooltips speak in allegiance ("An ally") and
 * source kind ("an ability", "bleeding"). Entries come from a {@link CombatLogStore} via {@link useCombatLog};
 * {@link CombatLogView} draws a given list (Storybook, tests).
 */

import React, { useLayoutEffect, useMemo, useRef, useState } from 'react';
import { AlertTriangle, CircleDashed, Droplets, Mountain, Sparkles, Wind } from 'lucide-react';
import type { GameEngine } from '../../../game/GameEngine';
import type { DamageSource } from '../../../game/EventBus';
import type { CombatLogEntry, CombatLogUnitSnapshot } from '../../../game/combatLog/CombatLogStore';
import { getAbility } from '../../../abilities/AbilityRegistry';
import { AnchoredPortalTooltip } from '../AnchoredPortalTooltip';
import { AbilityIconBox } from '../AbilityIconBox';
import { UnitPortraitIcon } from '../UnitPortraitIcon';
import { useCombatLog } from './useCombatLog';
import { buildCombatLogItems, type CombatLogRowItem } from './combatLogGroups';
import {
    COMBAT_LOG_ALLEGIANCE_BORDER,
    COMBAT_LOG_ALLEGIANCE_COLOR,
    combatLogTooltipLines,
} from './combatLogText';

/**
 * Smallest height the log is given in the battle's right column: its 24px title row plus about four
 * 25px rows. It wins over the objectives above it, which shrink and scroll once the column runs short.
 */
export const COMBAT_LOG_MIN_HEIGHT_PX = 132;

/** Within this many px of the bottom counts as "reading the newest", so new rows scroll into view. */
const STICK_TO_BOTTOM_PX = 16;

/** 20px tile for a non-unit icon (environment attacker, generic source). */
function GlyphTile({ children, className }: { children: React.ReactNode; className: string }) {
    return (
        <div
            className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-sm border border-dark-600 bg-dark-800 ${className}`}
            aria-hidden
        >
            {children}
        </div>
    );
}

function UnitIcon({ unit }: { unit: CombatLogUnitSnapshot | null }) {
    if (!unit) {
        return (
            <GlyphTile className="text-gray-400">
                <Wind size={14} />
            </GlyphTile>
        );
    }
    return (
        <UnitPortraitIcon
            unit={unit}
            size="sm"
            alt=""
            fallbackColor={COMBAT_LOG_ALLEGIANCE_COLOR[unit.allegiance]}
            borderClassName={COMBAT_LOG_ALLEGIANCE_BORDER[unit.allegiance]}
        />
    );
}

/** The "with ..." icon: the ability's art, else a generic glyph per source kind. */
function SourceIcon({ source }: { source: DamageSource }) {
    if (source.kind === 'ability') {
        const image = source.abilityId ? getAbility(source.abilityId)?.image : undefined;
        if (image) {
            return (
                <div className="h-5 w-5 shrink-0 rounded-sm border border-dark-600 bg-dark-800 p-px" aria-hidden>
                    <AbilityIconBox html={image} className="h-full w-full" />
                </div>
            );
        }
        return (
            <GlyphTile className="text-amber-300">
                <Sparkles size={13} />
            </GlyphTile>
        );
    }
    switch (source.kind) {
        case 'buff':
            return (
                <GlyphTile className="text-rose-400">
                    <Droplets size={13} />
                </GlyphTile>
            );
        case 'terrain':
            return (
                <GlyphTile className="text-emerald-400">
                    <Mountain size={13} />
                </GlyphTile>
            );
        case 'hazard':
            return (
                <GlyphTile className="text-orange-400">
                    <AlertTriangle size={13} />
                </GlyphTile>
            );
        default:
            return (
                <GlyphTile className="text-gray-400">
                    <CircleDashed size={13} />
                </GlyphTile>
            );
    }
}

/** Thin "-- 1/4 ------" rule opening a quarter-round bucket. */
function CombatLogDivider({ label }: { label: string }) {
    return (
        <li className="flex items-center gap-1 px-1 pt-0.5 text-[10px] leading-none text-gray-400" role="separator" aria-label={`Round ${label}`}>
            <span className="h-px w-2 shrink-0 bg-dark-500" aria-hidden />
            <span className="font-mono">{label}</span>
            <span className="h-px flex-1 bg-dark-500" aria-hidden />
        </li>
    );
}

function CombatLogRow({ item }: { item: CombatLogRowItem }) {
    const { entry, count } = item;
    const rowRef = useRef<HTMLLIElement | null>(null);
    const [hover, setHover] = useState(false);
    if (entry.kind === 'alert') {
        return (
            <li
                ref={rowRef}
                className="flex items-center gap-1 px-1 py-0.5 text-[11px] leading-tight text-gray-300 hover:bg-dark-700/60"
                onPointerEnter={() => setHover(true)}
                onPointerLeave={() => setHover(false)}
                data-combat-log-entry={entry.id}
            >
                <UnitIcon unit={entry.target} />
                <span>was alerted</span>
                <span className="font-bold text-red-400" aria-hidden>!</span>
                {count > 1 ? <span className="ml-auto shrink-0 pl-1 font-mono text-[10px] text-gray-500">x{count}</span> : null}
                <AnchoredPortalTooltip anchorRef={rowRef} open={hover} placement="left" className="max-w-[16rem] px-2 py-1.5">
                    <div className="flex flex-col gap-0.5 text-[11px]">
                        {combatLogTooltipLines(entry, item).map((line, i) => (
                            <span key={i} className="text-gray-100">{line}</span>
                        ))}
                    </div>
                </AnchoredPortalTooltip>
            </li>
        );
    }
    const hurtsUs = entry.target?.allegiance === 'self' || entry.target?.allegiance === 'ally';
    return (
        <li
            ref={rowRef}
            className="flex items-center gap-1 px-1 py-0.5 text-[11px] leading-tight text-gray-300 hover:bg-dark-700/60"
            onPointerEnter={() => setHover(true)}
            onPointerLeave={() => setHover(false)}
            data-combat-log-entry={entry.id}
        >
            <UnitIcon unit={entry.attacker} />
            <span>{entry.kind === 'lifeLoss' ? 'took' : 'did'}</span>
            <span className={`font-mono font-bold ${hurtsUs ? 'text-red-400' : 'text-amber-200'}`}>{entry.amount}</span>
            <span>{entry.kind === 'lifeLoss' ? 'life from' : 'damage to'}</span>
            <UnitIcon unit={entry.target} />
            {entry.source ? (
                <>
                    <span>with</span>
                    <SourceIcon source={entry.source} />
                </>
            ) : null}
            {count > 1 ? <span className="ml-auto shrink-0 pl-1 font-mono text-[10px] text-gray-500">x{count}</span> : null}
            <AnchoredPortalTooltip anchorRef={rowRef} open={hover} placement="left" className="max-w-[16rem] px-2 py-1.5">
                <div className="flex flex-col gap-0.5 text-[11px]">
                    {combatLogTooltipLines(entry, item).map((line, i) => (
                        <span key={i} className={i === 0 ? 'text-gray-100' : 'text-gray-400'}>
                            {line}
                        </span>
                    ))}
                </div>
            </AnchoredPortalTooltip>
        </li>
    );
}

export interface CombatLogViewProps {
    /** Oldest first; the newest is drawn at the bottom. */
    entries: readonly CombatLogEntry[];
    className?: string;
    /** Drop the title row, where a tab already names the log. */
    hideHeader?: boolean;
}

/** The log for a given list of entries. */
export function CombatLogView({ entries, className = '', hideHeader = false }: CombatLogViewProps) {
    const scrollRef = useRef<HTMLDivElement | null>(null);
    const atBottomRef = useRef(true);
    const items = useMemo(() => buildCombatLogItems(entries), [entries]);

    useLayoutEffect(() => {
        const el = scrollRef.current;
        if (el && atBottomRef.current) el.scrollTop = el.scrollHeight;
    }, [entries]);

    const onScroll = () => {
        const el = scrollRef.current;
        if (!el) return;
        atBottomRef.current = el.scrollHeight - el.scrollTop - el.clientHeight <= STICK_TO_BOTTOM_PX;
    };

    return (
        <section
            className={`flex h-full w-full min-h-0 flex-col overflow-hidden bg-surface ${className}`}
            aria-label="Combat Log"
        >
            {!hideHeader && (
                <header className="flex h-6 shrink-0 items-center border-b border-border-custom px-3">
                    <h3 className="text-[10px] font-semibold uppercase tracking-wide text-gray-500">Combat Log</h3>
                </header>
            )}
            <div ref={scrollRef} onScroll={onScroll} className="min-h-0 flex-1 overflow-y-auto px-2 py-1">
                {entries.length === 0 ? (
                    <p className="px-1 py-0.5 text-[11px] italic text-gray-500">No damage yet.</p>
                ) : (
                    <ul className="flex flex-col gap-px">
                        {items.map((item) =>
                            item.type === 'divider' ? (
                                <CombatLogDivider key={`d${item.bucket}`} label={item.label} />
                            ) : (
                                <CombatLogRow key={item.entry.id} item={item} />
                            ),
                        )}
                    </ul>
                )}
            </div>
        </section>
    );
}

export interface CombatLogPanelProps {
    /** The live engine (or null between battles); re-read every 250ms to follow engine swaps. Keep it stable. */
    getEngine: () => GameEngine | null;
    className?: string;
}

/** The live combat log for the battle screen. */
export default function CombatLogPanel({ getEngine, className }: CombatLogPanelProps) {
    const entries = useCombatLog(getEngine);
    return <CombatLogView entries={entries} className={className} />;
}
