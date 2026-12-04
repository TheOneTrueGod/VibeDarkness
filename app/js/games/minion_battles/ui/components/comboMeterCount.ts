/**
 * Combo meter: plain helpers for the scoreboard-style "COMBO: 012" badge shown just above the
 * "Your Turn" plaque (see ComboMeter). Plain TS so it can be unit tested without React.
 */

import type { GameEngine } from '../../game/GameEngine';
import { parseComboClassFilterTag } from '../../abilities/comboCancel/comboClasses';

const COMBO_TAG = 'Combo';
const COMBO_METER_DIGITS = 3;
const COMBO_METER_MAX = 10 ** COMBO_METER_DIGITS - 1;

/** True for a conditional-cancel tag filter that is a Combo window (follow-ups must have the Combo tag). */
export function isComboWindowTagFilter(tagFilter: readonly string[] | undefined): boolean {
    return tagFilter?.includes(COMBO_TAG) ?? false;
}

/** The pause fields of a cast that `isComboWindowCast` reads (`ActiveAbility`). */
export interface ComboWindowPauseFields {
    conditionalCancelTagFilter?: readonly string[];
    conditionalCancelFollowUp?: 'same_ability';
}

/**
 * True when a cast's conditional-cancel window is a Combo window: a `Combo` tag filter, a combo class filter
 * ("Combos into B or C"), or a Combo grant's window (it auto-starts the same ability as the default follow-up).
 * Other conditional cancels (e.g. Entombed) are not combos.
 */
export function isComboWindowCast(cast: ComboWindowPauseFields | null | undefined): boolean {
    if (!cast) return false;
    if (cast.conditionalCancelFollowUp === 'same_ability') return true;
    const filter = cast.conditionalCancelTagFilter;
    if (isComboWindowTagFilter(filter)) return true;
    return filter?.some((tag) => parseComboClassFilterTag(tag) !== null) ?? false;
}

/**
 * Chain depth of the local player's combo in progress, or null when there is none.
 * A combo is in progress while a cast is parked at its Combo window, or is a follow-up
 * (`comboCount` ≥ 2). Reads the highest `comboCount` (a first cast has none, i.e. 1).
 */
export function getComboMeterCount(engine: Pick<GameEngine, 'getLocalPlayerUnit'> | null): number | null {
    const unit = engine?.getLocalPlayerUnit();
    if (!unit) return null;
    let count: number | null = null;
    for (const active of unit.activeAbilities) {
        const depth = active.comboCount ?? 1;
        const atComboWindow =
            active.conditionalCancelPaused === true && isComboWindowCast(active);
        if (depth < 2 && !atComboWindow) continue;
        count = Math.max(count ?? 0, depth);
    }
    return count;
}

/** Zero-padded scoreboard digits, e.g. 12 → "012" (capped at 999). */
export function formatComboMeterCount(count: number): string {
    return String(Math.min(COMBO_METER_MAX, Math.max(0, count))).padStart(COMBO_METER_DIGITS, '0');
}
