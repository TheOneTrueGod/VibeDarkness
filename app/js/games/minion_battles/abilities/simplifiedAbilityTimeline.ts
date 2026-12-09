/**
 * The simplified three-part cast timeline shown in ability tooltips: windup, active, cooldown.
 * Built from the full timing intervals, so it follows research and combo overrides like the battle timeline.
 */

import {
    AbilityPhase,
    getTotalAbilityDurationFromIntervals,
    normalizeAbilityTimingsToIntervals,
    resolveAbilityTimingEntries,
    type AbilityTimingInterval,
    type AbilityTimingsResolvable,
} from './abilityTimings';

export type SimplifiedTimelineSectionId = 'windup' | 'active' | 'cooldown';

/** Left-to-right order of the sections. */
export const SIMPLIFIED_TIMELINE_SECTION_ORDER: readonly SimplifiedTimelineSectionId[] = ['windup', 'active', 'cooldown'];

/** Seconds spent in each section; they add up to the whole cast. */
export type SimplifiedAbilityTimeline = Readonly<Record<SimplifiedTimelineSectionId, number>>;

/** An interval that does something to the world or the caster: hits, iframes or a juggernaut stance. */
function isActiveInterval(it: AbilityTimingInterval): boolean {
    return (
        it.abilityPhase === AbilityPhase.Active ||
        it.tags?.includes('iframe') === true ||
        it.tags?.includes('juggernaut') === true
    );
}

/**
 * Splits a cast into windup (before the first active interval), active (first active start to last active end,
 * gaps included) and cooldown (the rest). A cast with no active interval is all windup.
 */
export function simplifyAbilityTimeline(intervals: readonly AbilityTimingInterval[]): SimplifiedAbilityTimeline {
    const total = getTotalAbilityDurationFromIntervals([...intervals]);
    const active = intervals.filter(isActiveInterval);
    if (active.length === 0) return { windup: total, active: 0, cooldown: 0 };
    const activeStart = Math.min(...active.map((it) => it.start));
    const activeEnd = Math.max(...active.map((it) => it.end));
    return {
        windup: Math.max(0, activeStart),
        active: Math.max(0, activeEnd - activeStart),
        cooldown: Math.max(0, total - activeEnd),
    };
}

/** {@link simplifyAbilityTimeline} for an ability def, resolving per-caster timing overrides when given. */
export function simplifiedAbilityTimelineFor(
    ability: AbilityTimingsResolvable,
    caster?: unknown,
    gameState?: unknown,
): SimplifiedAbilityTimeline {
    return simplifyAbilityTimeline(normalizeAbilityTimingsToIntervals(resolveAbilityTimingEntries(ability, caster, gameState)));
}

/** Below this many seconds a duration shows tenths ("0.4s"); from here on, whole seconds ("3s"). */
export const SIMPLIFIED_TIMELINE_WHOLE_SECONDS_FROM = 2;

/** "0.4s" under {@link SIMPLIFIED_TIMELINE_WHOLE_SECONDS_FROM} seconds, "3s" at or above it. */
export function formatSimplifiedTimelineSeconds(seconds: number): string {
    const tenths = Math.round(seconds * 10) / 10;
    // 1.96 rounds up to 2.0, so it shows as the whole second it now is.
    if (tenths >= SIMPLIFIED_TIMELINE_WHOLE_SECONDS_FROM) return `${Math.round(seconds)}s`;
    return `${tenths.toFixed(1)}s`;
}
