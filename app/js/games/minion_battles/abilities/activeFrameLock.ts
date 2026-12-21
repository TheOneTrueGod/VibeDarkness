/**
 * Active Frame Time Lock: where in a cast the lock opens and when the caster's own movement ends
 * (browser plan 0017, Step 4 of `docs/plans/active-frame-time-lock.md`).
 *
 * Pure: reads the ability's resolved timings and its lock spec, never mutates the engine. The lock
 * controller (`game/activeFrameLock/`) and the Storybook audit call it; nothing else should need to.
 *
 * Spec precedence: a matching tuning row (`balance/activeFrameLockTuning.ts`), then
 * `AbilityStatic.activeFrameLock`, then the `default` preset. `false` or a preset with `lock: false`
 * means the cast never locks.
 *
 * Derivation from the resolved intervals:
 * - `lastPickEnd`: the latest end of a `select` interval (0 when none). The lock never opens before the
 *   player's last pick, so mid-cast pick pauses happen in normal time.
 * - Strike intervals: `Active` intervals that are not selects and end after `lastPickEnd`. None = no lock.
 * - `openAt` = max(`lastPickEnd`, earliest strike start); `casterUntil` = latest strike end.
 * - `openAtIntervalId` / `casterUntilIntervalId` replace them with that interval's start / end
 *   (an unknown id is ignored).
 * A window that would close before it opens (`openAt >= casterUntil`) is no window: null.
 */
import {
    AbilityPhase,
    isAbilityTimingInterval,
    normalizeAbilityTimingsToIntervals,
    resolveAbilityTimingEntries,
    type AbilityTimingEntry,
    type AbilityTimingInterval,
    type AbilityTimingsResolvable,
} from './abilityTimings';
import {
    ACTIVE_FRAME_LOCK_PRESETS,
    type ActiveFrameLockPresetId,
    type ActiveFrameLockSpec,
    type ActiveFrameLockWindow,
} from './activeFrameLockTypes';
import { getActiveFrameLockOverride } from '../balance/activeFrameLockTuning';

/** The ability fields the resolver reads (`AbilityStatic` satisfies it). */
export type ActiveFrameLockAbility = AbilityTimingsResolvable & {
    readonly id: string;
    readonly tags?: readonly string[];
    readonly activeFrameLock?: ActiveFrameLockSpec | false;
};

/** Where the resolved spec came from (the audit shows it). */
export type ActiveFrameLockSpecSource = 'default' | 'ability' | 'tuning';

/** Tiny tolerance so an interval ending exactly at the last pick is not a strike. */
const EPS = 1e-6;

/** The tags tuning rows match against: the ability's own `tags`. */
export function getActiveFrameLockTags(ability: Pick<ActiveFrameLockAbility, 'tags'>): readonly string[] {
    return ability.tags ?? [];
}

/**
 * The lock spec for `ability` after precedence (tuning row, then the ability's own field, then `default`),
 * with where it came from. `spec: false` = never locks.
 */
export function resolveActiveFrameLockSpec(
    ability: Pick<ActiveFrameLockAbility, 'id' | 'tags' | 'activeFrameLock'>,
): { spec: ActiveFrameLockSpec | false; source: ActiveFrameLockSpecSource } {
    const tuned = getActiveFrameLockOverride(ability.id, getActiveFrameLockTags(ability));
    if (tuned !== undefined) return { spec: tuned, source: 'tuning' };
    if (ability.activeFrameLock !== undefined) return { spec: ability.activeFrameLock, source: 'ability' };
    return { spec: {}, source: 'default' };
}

/**
 * Finds interval `id` as authored. Explicit intervals are looked up in the raw entries first, because the
 * coop tail split may rename or cut the normalized copy (`_head`, `_tailA`, `_cc_…`); legacy rows only
 * have their `legacy_<i>` ids after normalization.
 */
function findIntervalById(
    id: string,
    entries: readonly AbilityTimingEntry[],
    intervals: readonly AbilityTimingInterval[],
): { start: number; end: number } | null {
    for (const e of entries) {
        if (isAbilityTimingInterval(e) && e.id === id) return { start: e.start, end: e.end };
    }
    const normalized = intervals.find((it) => it.id === id);
    return normalized ? { start: normalized.start, end: normalized.end } : null;
}

/**
 * The cast-seconds window (caster local time) in which `caster`'s cast of `ability` holds the Active
 * Frame Time Lock, or null when this cast never locks. `caster` / `engine` are passed through to
 * `getAbilityTimings` and the Combo grant, as `OrderPauseController` does.
 */
export function resolveActiveFrameLockWindow(
    ability: ActiveFrameLockAbility,
    caster: unknown,
    engine: unknown,
): ActiveFrameLockWindow | null {
    const { spec } = resolveActiveFrameLockSpec(ability);
    if (spec === false) return null;
    const presetId: ActiveFrameLockPresetId = spec.preset ?? 'default';
    const preset = ACTIVE_FRAME_LOCK_PRESETS[presetId];
    if (!preset.lock) return null;

    const entries = resolveAbilityTimingEntries(ability, caster, engine);
    if (entries.length === 0) return null;
    const intervals = normalizeAbilityTimingsToIntervals(entries);

    let lastPickEnd = 0;
    for (const it of intervals) {
        if (it.targetDef?.kind === 'select') lastPickEnd = Math.max(lastPickEnd, it.end);
    }

    let earliestStrikeStart = Infinity;
    let latestStrikeEnd = -Infinity;
    for (const it of intervals) {
        if (it.abilityPhase !== AbilityPhase.Active) continue;
        if (it.targetDef?.kind === 'select') continue;
        if (!(it.end > lastPickEnd + EPS)) continue;
        earliestStrikeStart = Math.min(earliestStrikeStart, it.start);
        latestStrikeEnd = Math.max(latestStrikeEnd, it.end);
    }
    if (latestStrikeEnd === -Infinity) return null;

    let openAt = Math.max(lastPickEnd, earliestStrikeStart);
    let casterUntil = latestStrikeEnd;

    if (spec.openAtIntervalId !== undefined) {
        const it = findIntervalById(spec.openAtIntervalId, entries, intervals);
        if (it) openAt = it.start;
    }
    if (spec.casterUntilIntervalId !== undefined) {
        const it = findIntervalById(spec.casterUntilIntervalId, entries, intervals);
        if (it) casterUntil = it.end;
    }

    if (!(openAt < casterUntil)) return null;
    return { openAt, casterUntil, waitForChildren: preset.waitForChildren };
}
