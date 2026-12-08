/**
 * CombatLogPanel - the battle's combat log: one compact row per hit, "[attacker] did 12 damage to [target]
 * with [source]", newest at the bottom, auto-scrolling while the reader is at the bottom.
 *
 * Fills its parent (sized for the 320x238 bottom-right battle slot). Rows and tooltips never show unit,
 * character or ability names: icons have empty alt text and tooltips speak in allegiance ("An ally") and
 * source kind ("an ability", "bleeding"). Entries come from a {@link CombatLogStore} via {@link useCombatLog};
 * {@link CombatLogView} draws a given list (Storybook, tests).
 */

import React, { useLayoutEffect, useRef, useState } from 'react';
import { AlertTriangle, CircleDashed, Droplets, Mountain, Sparkles, Wind } from 'lucide-react';
import type { GameEngine } from '../../../game/GameEngine';
import type { DamageSource } from '../../../game/EventBus';
import type { CombatLogEntry, CombatLogUnitSnapshot } from '../../../game/combatLog/CombatLogStore';
import { getAbility } from '../../../abilities/AbilityRegistry';
import { AnchoredPortalTooltip } from '../AnchoredPortalTooltip';
import { AbilityIconBox } from '../AbilityIconBox';
import { UnitPortraitIcon } from '../UnitPortraitIcon';
import { useCombatLog } from './useCombatLog';
import {
    COMBAT_LOG_ALLEGIANCE_BORDER,
    COMBAT_LOG_ALLEGIANCE_COLOR,
    combatLogTooltipLines,
} from './combatLogText';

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

function CombatLogRow({ entry }: { entry: CombatLogEntry }) {
    const rowRef = useRef<HTMLLIElement | null>(null);
    const [hover, setHover] = useState(false);
    const hurtsUs = entry.target?.allegiance === 'self' || entry.target?.allegiance === 'ally';
    return (
        <li
            ref={rowRef}
            className="flex items-center gap-1 rounded px-1 py-0.5 text-[11px] leading-tight text-gray-300 hover:bg-dark-700/60"
            onPointerEnter={() => setHover(true)}
            onPointerLeave={() => setHover(false)}
            data-combat-log-entry={entry.id}
        >
            <UnitIcon unit={entry.attacker} />
            <span>did</span>
            <span className={`font-mono font-bold ${hurtsUs ? 'text-red-400' : 'text-amber-200'}`}>{entry.amount}</span>
            <span>damage to</span>
            <UnitIcon unit={entry.target} />
            {entry.source ? (
                <>
                    <span>with</span>
                    <SourceIcon source={entry.source} />
                </>
            ) : null}
            <AnchoredPortalTooltip anchorRef={rowRef} open={hover} placement="left" className="max-w-[16rem] px-2 py-1.5">
                <div className="flex flex-col gap-0.5 text-[11px]">
                    {combatLogTooltipLines(entry).map((line, i) => (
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
}

/** The log for a given list of entries. */
export function CombatLogView({ entries, className = '' }: CombatLogViewProps) {
    const scrollRef = useRef<HTMLDivElement | null>(null);
    const atBottomRef = useRef(true);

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
            className={`flex h-full w-full min-h-0 flex-col overflow-hidden rounded-md border border-border-custom bg-dark-900/90 ${className}`}
            aria-label="Combat Log"
        >
            <header className="shrink-0 border-b border-dark-700 px-2 py-1 text-[10px] font-semibold uppercase tracking-wide text-gray-400">
                Combat Log
            </header>
            <div ref={scrollRef} onScroll={onScroll} className="min-h-0 flex-1 overflow-y-auto px-1 py-1">
                {entries.length === 0 ? (
                    <p className="px-1 py-0.5 text-[11px] italic text-gray-500">No damage yet.</p>
                ) : (
                    <ul className="flex flex-col gap-px">
                        {entries.map((entry) => (
                            <CombatLogRow key={entry.id} entry={entry} />
                        ))}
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
