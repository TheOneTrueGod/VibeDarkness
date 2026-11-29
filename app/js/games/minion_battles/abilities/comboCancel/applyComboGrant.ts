import type { AbilityModifier } from '../../../../researchTrees/types';
import {
    AbilityPhase,
    isAbilityTimingInterval,
    type AbilityTimingEntry,
    type AbilityTimingInterval,
    type ConditionalCancelDef,
} from '../abilityTimings';
import { buildComboCancelDef } from './comboCancelDef';
import { withComboCancelAtPhaseStart } from './comboCancelTimings';
import { comboWindowOpen, getComboGrant, mergeComboGrants, type ComboGrant, type InnateComboSource } from './comboGrant';

const COMBO_LINGER_ID_FRAGMENT = '_combo_cancel_linger';

/** Legacy rows to intervals WITHOUT the coop tail split (consumers normalize and split after this). */
function toIntervals(entries: AbilityTimingEntry[]): AbilityTimingInterval[] {
    let cursor = 0;
    return entries.map((e, i) => {
        if (isAbilityTimingInterval(e)) {
            cursor = Math.max(cursor, e.end);
            return e;
        }
        const interval: AbilityTimingInterval = {
            id: `legacy_${i}`,
            start: cursor,
            end: cursor + e.duration,
            abilityPhase: e.abilityPhase,
        };
        cursor += e.duration;
        return interval;
    });
}

/** One cached cancel def per innate Combo size (pure; safe to share across casts and engines). */
const INNATE_COMBO_CANCEL_DEFS = new Map<number, ConditionalCancelDef>();

/**
 * The Combo cancel def for an ability with `innateCombo: innateCombo`: like `buildComboCancelDef`, but the
 * chain cap is the innate grant merged with the caster's research grant (unlimited wins, else the larger).
 */
function innateComboCancelDef(innateCombo: number): ConditionalCancelDef {
    const cached = INNATE_COMBO_CANCEL_DEFS.get(innateCombo);
    if (cached) return cached;
    const innate: ComboGrant = { max: innateCombo + 1 };
    const def: ConditionalCancelDef = {
        ...buildComboCancelDef(),
        condition: ({ caster, abilityId }) => {
            const active = caster.activeAbilities.find((a) => a.abilityId === abilityId);
            const grant = mergeComboGrants(innate, getComboGrant(caster.abilityModifiers[abilityId]));
            return grant !== null && comboWindowOpen(grant, active?.comboCount ?? 1);
        },
    };
    INNATE_COMBO_CANCEL_DEFS.set(innateCombo, def);
    return def;
}

/** Swaps the combo cancel def that `withComboCancelAtPhaseStart` just placed for the innate-aware one. */
function withInnateComboCancelDef(
    before: readonly AbilityTimingInterval[],
    after: AbilityTimingInterval[],
    innateCombo: number,
): AbilityTimingInterval[] {
    const def = innateComboCancelDef(innateCombo);
    return after.map((t) => {
        if (!t.conditionalCancel) return t;
        const prior = before.find((b) => b.id === t.id);
        if (prior?.conditionalCancel === t.conditionalCancel) return t;
        return { ...t, conditionalCancel: def };
    });
}

/**
 * Applies an ability's Combo grant to its resolved timings: opens a conditional cancel window at the start
 * of the final Cooldown. The grant is the caster's research Combo merged with the Combo built into the card
 * (`ability.innateCombo`; see `abilityComboGrant`).
 * Hot path (called every tick): returns `entries` itself, without allocating, when there is no grant, no
 * Cooldown interval, or a combo window already exists.
 */
export function applyComboGrantToTimings(
    entries: AbilityTimingEntry[],
    caster: unknown,
    abilityId: string,
    ability?: InnateComboSource | null,
): AbilityTimingEntry[] {
    const innateCombo = ability?.innateCombo ?? 0;
    if (innateCombo <= 0) {
        const modifiers = (caster as { abilityModifiers?: Record<string, AbilityModifier> } | null | undefined)
            ?.abilityModifiers;
        if (!modifiers || typeof modifiers !== 'object') return entries;
        if (getComboGrant(modifiers[abilityId]) === null) return entries;
    }

    let hasCooldown = false;
    for (const e of entries) {
        if (isAbilityTimingInterval(e) && e.id.includes(COMBO_LINGER_ID_FRAGMENT)) return entries;
        if (e.abilityPhase === AbilityPhase.Cooldown) hasCooldown = true;
    }
    if (!hasCooldown) return entries;

    const intervals = toIntervals(entries);
    const withCombo = withComboCancelAtPhaseStart(intervals, AbilityPhase.Cooldown, { which: 'last' });
    return innateCombo > 0 ? withInnateComboCancelDef(intervals, withCombo, innateCombo) : withCombo;
}
