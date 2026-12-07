import type { AbilityModifier } from '../../../../researchTrees/types';
import {
    AbilityPhase,
    isAbilityTimingInterval,
    type AbilityTimingEntry,
    type AbilityTimingInterval,
    type ConditionalCancelDef,
} from '../abilityTimings';
import { withComboCancelAtPhaseStart } from './comboCancelTimings';
import { buildComboCancelDef } from './comboCancelDef';
import {
    comboAppearances,
    comboWindowOpen,
    getComboGrant,
    mergeComboGrants,
    type ComboGrant,
    type InnateComboSource,
} from './comboGrant';
import { comboClassFilterTag, type ComboClassSource } from './comboClasses';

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

/** The ability fields the card's own combo window reads. */
export type CardComboSource = InnateComboSource & ComboClassSource;

/** One cached cancel def per card combo shape (pure; safe to share across casts and engines). */
const CARD_COMBO_CANCEL_DEFS = new Map<string, ConditionalCancelDef>();

/**
 * The Combo cancel def for a card with its own combo fields: like `buildComboCancelDef`, but the per-ability
 * limit is the innate grant merged with the caster's research grant (unlimited wins, else the larger), and
 * `combosInto` narrows the follow-ups to those combo classes (`comboClassFilterTag`). The same-ability
 * auto-start is kept only when the card may follow itself.
 */
function cardComboCancelDef(ability: CardComboSource): ConditionalCancelDef {
    const innateCombo = ability.innateCombo ?? 0;
    const combosInto = ability.combosInto;
    const key = `${innateCombo}|${ability.comboClass ?? ''}|${combosInto ? combosInto.join(',') : '*'}`;
    const cached = CARD_COMBO_CANCEL_DEFS.get(key);
    if (cached) return cached;
    const innate: ComboGrant | null = innateCombo > 0 ? { max: innateCombo + 1 } : null;
    const followsItself = !combosInto || (ability.comboClass !== undefined && combosInto.includes(ability.comboClass));
    const def: ConditionalCancelDef = {
        ...(followsItself ? { followUpDefault: 'same_ability' as const } : {}),
        ...(combosInto ? { abilityTagFilter: [comboClassFilterTag(combosInto)] } : {}),
        condition: ({ caster, abilityId }) => {
            const active = caster.activeAbilities.find((a) => a.abilityId === abilityId);
            const grant = mergeComboGrants(innate, getComboGrant(caster.abilityModifiers[abilityId]));
            return grant !== null && comboWindowOpen(grant, comboAppearances(active));
        },
    };
    CARD_COMBO_CANCEL_DEFS.set(key, def);
    return def;
}

/** True when the card's own combo fields change its combo window (so it needs `cardComboCancelDef`). */
function hasCardComboFields(ability: CardComboSource | null | undefined): ability is CardComboSource {
    return (ability?.innateCombo ?? 0) > 0 || ability?.combosInto !== undefined;
}

/** Swaps the combo cancel def that `withComboCancelAtPhaseStart` just placed for the card-aware one. */
function withCardComboCancelDef(
    before: readonly AbilityTimingInterval[],
    after: AbilityTimingInterval[],
    ability: CardComboSource,
): AbilityTimingInterval[] {
    const def = cardComboCancelDef(ability);
    return after.map((t) => {
        if (!t.conditionalCancel) return t;
        const prior = before.find((b) => b.id === t.id);
        if (prior?.conditionalCancel === t.conditionalCancel) return t;
        return { ...t, conditionalCancel: def };
    });
}

/** The research-only Combo window's def (pure; shared by every cast). */
const GENERIC_COMBO_CANCEL_DEF = buildComboCancelDef();

/** Merged defs per existing cancel, then per combo def, so a cast sees the same object every tick. */
const MERGED_CANCEL_DEFS = new WeakMap<ConditionalCancelDef, Map<ConditionalCancelDef, ConditionalCancelDef>>();
/** Every def `comboFirst` built, so a second application sees its window already there. */
const COMBO_FIRST_DEFS = new WeakSet<ConditionalCancelDef>();

/** `combo` first, falling back to the interval's own cancel (`ConditionalCancelDef.orElse`). */
function comboFirst(combo: ConditionalCancelDef, existing: ConditionalCancelDef): ConditionalCancelDef {
    let byCombo = MERGED_CANCEL_DEFS.get(existing);
    if (!byCombo) {
        byCombo = new Map();
        MERGED_CANCEL_DEFS.set(existing, byCombo);
    }
    let merged = byCombo.get(combo);
    if (!merged) {
        merged = { ...combo, orElse: existing };
        byCombo.set(combo, merged);
        COMBO_FIRST_DEFS.add(merged);
    }
    return merged;
}

/**
 * When the card already decides something where its last Cooldown starts (an interval ending there with its
 * own `conditionalCancel`, e.g. Collapse's "Combos to melee" as the pulled enemies arrive), the Combo window
 * shares that decision point: the Combo cancel goes first and the card's cancel becomes its `orElse`. No
 * linger is added, so there is one pause, not two back to back. Null when there is no such interval.
 */
function withComboOnExistingDecision(
    intervals: readonly AbilityTimingInterval[],
    combo: ConditionalCancelDef,
): AbilityTimingInterval[] | null {
    let cooldownIdx = -1;
    for (let i = intervals.length - 1; i >= 0; i--) {
        if (intervals[i]!.abilityPhase === AbilityPhase.Cooldown) {
            cooldownIdx = i;
            break;
        }
    }
    if (cooldownIdx < 0) return null;
    const cooldownStart = intervals[cooldownIdx]!.start;
    const decisionIdx = intervals.findIndex(
        (t, i) => i < cooldownIdx && t.end === cooldownStart && t.abilityPhase !== AbilityPhase.Cooldown && t.conditionalCancel,
    );
    if (decisionIdx < 0) return null;
    return intervals.map((t, i) =>
        i === decisionIdx ? { ...t, conditionalCancel: comboFirst(combo, t.conditionalCancel!) } : t,
    );
}

/**
 * Applies an ability's Combo grant to its resolved timings: opens a conditional cancel window at the start
 * of the final Cooldown (sharing a decision the card already makes there; `withComboOnExistingDecision`). The grant is the caster's research Combo merged with the Combo built into the card
 * (`ability.innateCombo`; see `abilityComboGrant`); the card's `combosInto` narrows who may follow.
 * Hot path (called every tick): returns `entries` itself, without allocating, when there is no grant, no
 * Cooldown interval, or a combo window already exists.
 */
export function applyComboGrantToTimings(
    entries: AbilityTimingEntry[],
    caster: unknown,
    abilityId: string,
    ability?: CardComboSource | null,
): AbilityTimingEntry[] {
    const cardCombo = hasCardComboFields(ability);
    if ((ability?.innateCombo ?? 0) <= 0) {
        const modifiers = (caster as { abilityModifiers?: Record<string, AbilityModifier> } | null | undefined)
            ?.abilityModifiers;
        if (!modifiers || typeof modifiers !== 'object') return entries;
        if (getComboGrant(modifiers[abilityId]) === null) return entries;
    }

    let hasCooldown = false;
    for (const e of entries) {
        if (isAbilityTimingInterval(e) && e.id.includes(COMBO_LINGER_ID_FRAGMENT)) return entries;
        if (isAbilityTimingInterval(e) && e.conditionalCancel && COMBO_FIRST_DEFS.has(e.conditionalCancel)) return entries;
        if (e.abilityPhase === AbilityPhase.Cooldown) hasCooldown = true;
    }
    if (!hasCooldown) return entries;

    const intervals = toIntervals(entries);
    const onDecision = withComboOnExistingDecision(
        intervals,
        cardCombo ? cardComboCancelDef(ability) : GENERIC_COMBO_CANCEL_DEF,
    );
    if (onDecision) return onDecision;
    const withCombo = withComboCancelAtPhaseStart(intervals, AbilityPhase.Cooldown, { which: 'last' });
    return cardCombo ? withCardComboCancelDef(intervals, withCombo, ability) : withCombo;
}
