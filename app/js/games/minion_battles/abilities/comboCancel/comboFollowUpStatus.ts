/**
 * Combo follow-up status: what picking an ability at a combo pause plane does to the chain.
 *
 * - `finisher`: the follow-up ends the combo. Its own combo window will not open, because it combos into
 *   nothing (`combosInto: []`), it has no Combo grant, or this pick uses up its per-chain limit.
 * - `link`: the follow-up keeps the chain going. `used` is how many times the ability already appears in
 *   the chain (before this pick) and `allowed` is how many appearances keep the chain going (`{Combo N}` = N;
 *   null when unlimited). Shown on the card as "COMBO used/allowed".
 *
 * Reads the same grant and appearance rules as the combo window itself (`applyComboGrant`), so the badge
 * and the engine agree.
 */

import type { AbilityModifier } from '../../../../researchTrees/types';
import { abilityComboGrant, comboWindowOpen } from './comboGrant';
import type { CardComboSource } from './applyComboGrant';

export type ComboFollowUpStatus =
    | { kind: 'finisher' }
    | { kind: 'link'; used: number; allowed: number | null };

/** The chain a follow-up to `pausedCast` joins: the paused cast's earlier links, then the paused cast. */
export function comboChainAfter(pausedCast: { abilityId: string; comboChainIds?: readonly string[] }): string[] {
    return [...(pausedCast.comboChainIds ?? []), pausedCast.abilityId];
}

/**
 * What picking `abilityId` as the next link of `chainIds` (oldest first) does to the combo.
 * `mod` is the caster's research modifier for the ability (its research Combo grant).
 */
export function comboFollowUpStatus(
    abilityId: string,
    ability: CardComboSource | null | undefined,
    mod: AbilityModifier | undefined,
    chainIds: readonly string[],
): ComboFollowUpStatus {
    if (ability?.combosInto !== undefined && ability.combosInto.length === 0) return { kind: 'finisher' };
    const grant = abilityComboGrant(ability, mod);
    if (grant === null) return { kind: 'finisher' };
    let used = 0;
    for (const id of chainIds) if (id === abilityId) used++;
    // This pick is appearance `used + 1`; its window opens only while that is under the cap.
    if (!comboWindowOpen(grant, used + 1)) return { kind: 'finisher' };
    return { kind: 'link', used, allowed: grant.max === null ? null : grant.max - 1 };
}

/** Badge text: "FINISHER", or "COMBO 0/1" ("∞" when unlimited). */
export function formatComboFollowUpStatus(status: ComboFollowUpStatus): string {
    if (status.kind === 'finisher') return 'FINISHER';
    return `COMBO ${status.used}/${status.allowed === null ? '∞' : status.allowed}`;
}
