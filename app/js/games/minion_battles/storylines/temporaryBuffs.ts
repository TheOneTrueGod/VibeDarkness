/**
 * Temporary buffs: stat bonuses a story choice grants to the Quest Character. They live on the quest run
 * (`questCharacter.temporaryBuffs`), apply to every later battle of that quest, and go away with the run.
 *
 * Any `StoryChoiceOptionRow` can grant them through `temporaryBuff`, whatever its `action` is, and any
 * passive stat (`PassiveStatKey`) can be buffed. The server stamps each player's buffs into the lobby
 * state as `playerTemporaryBuffsByPlayer` (`backend/LobbyManager.php`).
 */

import { PASSIVE_STAT_LABELS } from '../../../researchTrees/passiveStatLabels';
import type { PassiveBonusMap, PassiveStatKey } from '../../../researchTrees/types';
import type { StoryChoiceOptionRow } from './storyTypes';

/** What picking a choice grants. */
export interface TemporaryBuffGrant {
    /** Buff for the player who picked the option. */
    self?: PassiveBonusMap;
    /** Buff for every other player in the quest (stacks with their own pick). */
    others?: PassiveBonusMap;
}

/** One buff held by a Quest Character. */
export interface TemporaryBuff {
    /** `choiceId:optionId` that granted it. */
    sourceId: string;
    passiveBonus: PassiveBonusMap;
}

export const TEMPORARY_REWARDS_HEADER = 'Temporary Rewards';
export const TEMPORARY_REWARDS_DURATION = 'Lasts until the end of this quest.';

/** "+10 Max Health, +1 Attack" */
export function formatTemporaryBonus(bonus: PassiveBonusMap): string {
    return Object.entries(bonus)
        .map(([key, entry]) => {
            const label = PASSIVE_STAT_LABELS[key as PassiveStatKey];
            const parts: string[] = [];
            if (entry?.add) parts.push(`${entry.add > 0 ? '+' : ''}${entry.add} ${label}`);
            if (entry?.mult != null && entry.mult !== 1) parts.push(`×${entry.mult} ${label}`);
            return parts.join(', ');
        })
        .filter((text) => text !== '')
        .join(', ');
}

/** Tooltip lines under the {@link TEMPORARY_REWARDS_HEADER} header. */
export function describeTemporaryBuffGrant(grant: TemporaryBuffGrant): string[] {
    const lines: string[] = [];
    if (grant.self) lines.push(`You: ${formatTemporaryBonus(grant.self)}`);
    if (grant.others) lines.push(`Each other player: ${formatTemporaryBonus(grant.others)}`);
    return lines;
}

export function temporaryBuffSourceId(choiceId: string, optionId: string): string {
    return `${choiceId}:${optionId}`;
}

export function choiceOptionsBuffOthers(options: readonly StoryChoiceOptionRow[]): boolean {
    return options.some((o) => o.temporaryBuff?.others != null);
}

/** Buffs the *other* players' picks for this choice hand to `myPlayerId`. */
export function temporaryBuffsFromParty(
    myPlayerId: string,
    choiceId: string,
    options: readonly StoryChoiceOptionRow[],
    eligiblePlayerIds: readonly string[],
    playerStoryChoices: Record<string, Record<string, string>> | undefined,
): TemporaryBuff[] {
    const buffs: TemporaryBuff[] = [];
    for (const playerId of eligiblePlayerIds) {
        if (playerId === myPlayerId) continue;
        const optionId = playerStoryChoices?.[playerId]?.[choiceId];
        const others = options.find((o) => o.id === optionId)?.temporaryBuff?.others;
        if (optionId && others) {
            buffs.push({ sourceId: temporaryBuffSourceId(choiceId, optionId), passiveBonus: others });
        }
    }
    return buffs;
}
