/**
 * The one table of character values shown as pills in research and reward text (Health, Attack, ...).
 * Distinct from campaign resources (`campaignResources.ts`): these live on the battle unit.
 * Adding one is an edit here (plus its icon in `components/StatPill.tsx`).
 */

import { ATTACK_DAMAGE_MULT_PER_POINT, PassiveStatKey, type PassiveBonuses } from './researchTrees/types';

/**
 * `resource`: a pool the unit spends or loses (Health). `stat`: a number that scales what the unit does
 * (Attack). Both draw as a pill today; the kind lets later UI treat them differently.
 */
export type CharacterValueKind = 'resource' | 'stat';

export const CHARACTER_STAT_DEFS = [
    {
        key: 'health',
        label: 'Max Health',
        color: '#22c55e',
        kind: 'resource',
        reminder: null,
        // Max Health is `(base + adds) * mult`, so a +N pill is worth N * mult to this character.
        scaledByPassive: PassiveStatKey.MaxHealth,
    },
    {
        key: 'attack',
        label: 'Attack',
        color: '#3b82f6',
        kind: 'stat',
        // Spelled with tokens so the reminder card draws the pill: "[sword +1] = +10% damage".
        reminder: `{stat:attack:+1} = {+${Math.round(ATTACK_DAMAGE_MULT_PER_POINT * 100)}%} damage`,
        scaledByPassive: null,
    },
] as const satisfies readonly {
    key: string;
    label: string;
    color: string;
    kind: CharacterValueKind;
    /**
     * What one point does, shown on a reminder card beside any tooltip whose text has this stat's pill
     * (like keyword cards beside ability tooltips). Description-token syntax; null when the pill says it all.
     */
    reminder: string | null;
    /**
     * The passive whose `mult` scales this stat's flat bonuses (the stat is `(base + adds) * mult`), so a
     * flat pill shows what it is worth to this character ({@link scaleStatPillsInText}). Null when no mult
     * scales the stat's adds.
     */
    scaledByPassive: PassiveStatKey | null;
}[];

export type CharacterStatKey = (typeof CHARACTER_STAT_DEFS)[number]['key'];

export type CharacterStatDef = (typeof CHARACTER_STAT_DEFS)[number];

export function characterStatDef(key: CharacterStatKey): CharacterStatDef {
    return CHARACTER_STAT_DEFS.find((def) => def.key === key)!;
}

export function isCharacterStatKey(key: string): key is CharacterStatKey {
    return CHARACTER_STAT_DEFS.some((def) => def.key === key);
}

/** Description token that research text renders as a stat pill: `{stat:<key>:<amount>}`. */
const STAT_TOKEN_PREFIX = 'stat:';

/** `{stat:health:+20}` for a node `description`; the card draws it as a pill (plain text: "+20 Max Health"). */
export function statPillToken(key: CharacterStatKey, amount: string | number): string {
    return `{${STAT_TOKEN_PREFIX}${key}:${amount}}`;
}

/** Parses the inside of a `{...}` description token as a stat pill, or null when it is a plain highlight. */
export function parseStatPillToken(inner: string): { key: CharacterStatKey; amount: string } | null {
    if (!inner.startsWith(STAT_TOKEN_PREFIX)) return null;
    const rest = inner.slice(STAT_TOKEN_PREFIX.length);
    const sep = rest.indexOf(':');
    if (sep < 0) return null;
    const key = rest.slice(0, sep);
    if (!isCharacterStatKey(key)) return null;
    return { key, amount: rest.slice(sep + 1) };
}

/** Reminder cards for the stats whose pills appear in `text`, in first-use order (stats without a reminder are skipped). */
export function statRemindersInText(text: string): { key: CharacterStatKey; title: string; reminder: string }[] {
    const seen = new Set<CharacterStatKey>();
    const out: { key: CharacterStatKey; title: string; reminder: string }[] = [];
    for (const match of text.matchAll(/\{([^}]*)\}/g)) {
        const pill = parseStatPillToken(match[1]);
        if (!pill || seen.has(pill.key)) continue;
        seen.add(pill.key);
        const def = characterStatDef(pill.key);
        if (def.reminder) out.push({ key: pill.key, title: def.label, reminder: def.reminder });
    }
    return out;
}

const FLAT_STAT_PILL_RE = /\{stat:([a-z]+):([+-]?)(\d+(?:\.\d+)?)\}/g;

/**
 * Flat stat pills in `text` rewritten to what they are worth to a character with these passives: a stat
 * whose adds a mult scales ({@link CharacterStatDef.scaledByPassive}) shows its amount times that mult,
 * rounded (with Light Core's +40% Max Health, Healthy's `+20` reads `+28`). Percent pills and unscaled
 * stats are left as written.
 */
export function scaleStatPillsInText(text: string, passives: PassiveBonuses | undefined): string {
    if (!passives) return text;
    return text.replace(FLAT_STAT_PILL_RE, (token, key: string, sign: string, amount: string) => {
        if (!isCharacterStatKey(key)) return token;
        const passiveKey = characterStatDef(key).scaledByPassive;
        const mult = passiveKey ? passives[passiveKey]?.mult ?? 1 : 1;
        if (mult === 1) return token;
        return statPillToken(key, `${sign}${Math.round(Number(amount) * mult)}`);
    });
}

/** Plain-text form of a stat pill (titles, tooltips, logs). */
export function formatStatPillText(key: CharacterStatKey, amount: string): string {
    return `${amount} ${characterStatDef(key).label}`;
}
