/**
 * Wording and colours for combat log rows. Deliberately anonymous: allegiance ("An ally", "You") and source
 * kind ("an ability", "bleeding"), never unit, character or ability names.
 */

import type { DamageSource } from '../../../game/EventBus';
import type { CombatLogAllegiance, CombatLogEntry } from '../../../game/combatLog/CombatLogStore';

const SUBJECT: Record<CombatLogAllegiance, string> = {
    self: 'You',
    ally: 'An ally',
    enemy: 'An enemy',
    neutral: 'A neutral creature',
};

const OBJECT: Record<CombatLogAllegiance, string> = {
    self: 'you',
    ally: 'an ally',
    enemy: 'an enemy',
    neutral: 'a neutral creature',
};

/** Literal border classes per allegiance (Tailwind cannot see built-up strings). */
export const COMBAT_LOG_ALLEGIANCE_BORDER: Record<CombatLogAllegiance, string> = {
    self: 'border-yellow-400',
    ally: 'border-sky-500',
    enemy: 'border-red-500',
    neutral: 'border-gray-500',
};

/** Fallback tile colour per allegiance when a unit has no portrait or sprite. */
export const COMBAT_LOG_ALLEGIANCE_COLOR: Record<CombatLogAllegiance, string> = {
    self: '#facc15',
    ally: '#0ea5e9',
    enemy: '#ef4444',
    neutral: '#9ca3af',
};

/** "You", "An ally"... or "The environment" for a hit with no source unit. */
export function combatLogSubject(allegiance: CombatLogAllegiance | null): string {
    return allegiance ? SUBJECT[allegiance] : 'The environment';
}

/** "you", "an ally"... ("something" when the target is unknown). */
export function combatLogObject(allegiance: CombatLogAllegiance | null): string {
    return allegiance ? OBJECT[allegiance] : 'something';
}

/** Buff-type fragments with a friendlier word than "a status effect". Matched as substrings of `buffType`. */
const BUFF_PHRASES: readonly (readonly [fragment: string, phrase: string])[] = [
    ['bleed', 'bleeding'],
    ['burn', 'burning'],
    ['poison', 'poison'],
    ['corrupt', 'corruption'],
    ['dark', 'the darkness'],
];

/** "an ability", "bleeding", "terrain"... for a tooltip; null when the engine did not say. */
export function combatLogSourcePhrase(source: DamageSource | null): string | null {
    if (!source) return null;
    switch (source.kind) {
        case 'ability':
            return 'an ability';
        case 'buff': {
            const type = source.buffType?.toLowerCase() ?? '';
            const match = BUFF_PHRASES.find(([fragment]) => type.includes(fragment));
            return match ? match[1] : 'a status effect';
        }
        case 'terrain':
            return 'terrain';
        case 'hazard':
            return 'a hazard';
        default:
            return 'something else';
    }
}

/** Group totals for a row standing for several identical hits (see `combatLogGroups.ts`). */
export interface CombatLogTooltipGroup {
    count: number;
    totalAmount: number;
    totalIncomingDamage: number;
    totalShieldAbsorbed: number;
    totalArmourRemoved: number;
}

/**
 * Tooltip lines for one row: the sentence, then the damage breakdown when anything was absorbed. With a `group`
 * of 2+ hits the sentence gains "N times, T damage total" and the breakdown shows totals.
 */
export function combatLogTooltipLines(entry: CombatLogEntry, group?: CombatLogTooltipGroup): string[] {
    if (entry.kind === 'alert') {
        const who = combatLogSubject(entry.target?.allegiance ?? null);
        return [group && group.count > 1 ? `${who} was alerted, ${group.count} times.` : `${who} was alerted.`];
    }
    const subject = combatLogSubject(entry.attacker?.allegiance ?? null);
    const object = combatLogObject(entry.target?.allegiance ?? null);
    const via = combatLogSourcePhrase(entry.source);
    const repeated = group && group.count > 1 ? group : null;
    const [did, unitOfLoss] = entry.kind === 'lifeLoss' ? [`took ${entry.amount} life from`, 'life'] : [`did ${entry.amount} damage to`, 'damage'];
    const sentence = `${subject} ${did} ${object}${via ? ` with ${via}` : ''}`;
    const lines = [
        repeated ? `${sentence}, ${repeated.count} times, ${repeated.totalAmount} ${unitOfLoss} total.` : `${sentence}.`,
    ];
    const amount = repeated ? repeated.totalAmount : entry.amount;
    const incoming = repeated ? repeated.totalIncomingDamage : entry.incomingDamage;
    const shield = repeated ? repeated.totalShieldAbsorbed : entry.shieldAbsorbed;
    const armour = repeated ? repeated.totalArmourRemoved : entry.armourRemoved;
    if (shield > 0 || armour > 0 || incoming !== amount) {
        const total = repeated ? ' (total)' : '';
        lines.push(`Incoming${total}: ${incoming}`);
        if (shield > 0) lines.push(`Shield absorbed${total}: ${shield}`);
        if (armour > 0) lines.push(`Armour absorbed${total}: ${armour}`);
    }
    return lines;
}
