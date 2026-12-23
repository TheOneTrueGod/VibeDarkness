/**
 * Ability Tooltip Complexity: how much of the shared ability tooltip (`AbilityTooltip` /
 * `AbilityTooltipCards`) a player sees. Each level is a preset of toggles for separate tooltip parts
 * ({@link AbilityTooltipParts}), so a new level can mix parts freely.
 *
 * - `minimal`: card text only. Damage and other strengths (`{*n}`, a heal) are a word from
 *   `TOOLTIP_MAGNITUDE_WORDS` (Negligible, Tiny, Small, …). Counts, durations, and resources stay
 *   digits. No keyword cards, timeline, or reach row.
 * - `veryLow`: the same words, plus the keyword description cards.
 * - `low`: keyword cards with the real numbers, no timeline or reach row.
 * - `high`: everything, with the real numbers.
 *
 * Saved on the player's account on the server (`preferences.abilityTooltipComplexity`, `AccountPreferences.php`), so
 * it follows them across devices. With nothing saved the account's default applies
 * ({@link defaultAbilityTooltipComplexity}). The app tells the store who is signed in and what they saved with
 * {@link setAbilityTooltipComplexityAccount}, and how to save with {@link setAbilityTooltipComplexitySaver}.
 * An {@link AbilityTooltipComplexityContext} provider overrides the level for everything below it (the
 * Storybook's `complexity` control).
 */

import { createContext, useContext, useSyncExternalStore } from 'react';

export type AbilityTooltipComplexity = 'minimal' | 'veryLow' | 'low' | 'high';

/** The tooltip parts a level turns on or off. */
export interface AbilityTooltipParts {
    /** Keyword reminder cards beside the card (e.g. "Constant Shield", "Recovery"). */
    keywordCards: boolean;
    /** The windup / active / cooldown bar. */
    timeline: boolean;
    /** The range / area / targets / recovery row (`AbilityReachRow`). */
    reach: boolean;
    /** Card text says a word for damage and other strengths (`tooltipMagnitude.ts`). Other numbers stay. */
    verbalNumbers: boolean;
}

export const ABILITY_TOOLTIP_COMPLEXITY_PRESETS: Readonly<Record<AbilityTooltipComplexity, AbilityTooltipParts>> = {
    minimal: { keywordCards: false, timeline: false, reach: false, verbalNumbers: true },
    veryLow: { keywordCards: true, timeline: false, reach: false, verbalNumbers: true },
    low: { keywordCards: true, timeline: false, reach: false, verbalNumbers: false },
    high: { keywordCards: true, timeline: true, reach: true, verbalNumbers: false },
};

/** Levels in menu order, lowest first. */
export const ABILITY_TOOLTIP_COMPLEXITY_OPTIONS: readonly { value: AbilityTooltipComplexity; label: string }[] = [
    { value: 'minimal', label: 'Minimal' },
    { value: 'veryLow', label: 'Very Low' },
    { value: 'low', label: 'Low Complexity' },
    { value: 'high', label: 'High Complexity' },
];

/** Accounts that start on `high` (everyone else starts on `low`). */
const HIGH_COMPLEXITY_DEFAULT_ACCOUNT_IDS: ReadonlySet<number> = new Set([15, 16]);

export const ABILITY_TOOLTIP_COMPLEXITY_PREFERENCE_KEY = 'abilityTooltipComplexity';

export function isAbilityTooltipComplexity(value: unknown): value is AbilityTooltipComplexity {
    return value === 'minimal' || value === 'veryLow' || value === 'low' || value === 'high';
}

/** The level an account sees until it picks one. `null` = signed out. */
export function defaultAbilityTooltipComplexity(accountId: number | null): AbilityTooltipComplexity {
    return accountId != null && HIGH_COMPLEXITY_DEFAULT_ACCOUNT_IDS.has(accountId) ? 'high' : 'low';
}

/** Saves a picked level on the signed-in account. */
export type AbilityTooltipComplexitySaver = (level: AbilityTooltipComplexity) => Promise<unknown>;

let currentAccountId: number | null = null;
let currentLevel: AbilityTooltipComplexity = defaultAbilityTooltipComplexity(null);
let saver: AbilityTooltipComplexitySaver | null = null;
/** Saves still in flight: account data fetched meanwhile may predate them, so it must not undo the pick. */
let pendingSaves = 0;
const listeners = new Set<() => void>();

function notify(): void {
    listeners.forEach((listener) => listener());
}

/** How a pick is saved on the account (the app passes its API call). */
export function setAbilityTooltipComplexitySaver(next: AbilityTooltipComplexitySaver | null): void {
    saver = next;
}

/**
 * Who is signed in and the level saved on their account (`undefined` / invalid = none saved, so their default).
 * Ignored for the same account while a pick is still being saved.
 */
export function setAbilityTooltipComplexityAccount(accountId: number | null, saved?: unknown): void {
    if (accountId === currentAccountId && pendingSaves > 0) return;
    const level = isAbilityTooltipComplexity(saved) ? saved : defaultAbilityTooltipComplexity(accountId);
    if (accountId === currentAccountId && level === currentLevel) return;
    if (accountId !== currentAccountId) pendingSaves = 0;
    currentAccountId = accountId;
    currentLevel = level;
    notify();
}

export function getAbilityTooltipComplexity(): AbilityTooltipComplexity {
    return currentLevel;
}

/** Picks a level: applies it now and saves it on the signed-in account. */
export function setAbilityTooltipComplexity(level: AbilityTooltipComplexity): Promise<void> {
    currentLevel = level;
    notify();
    if (currentAccountId == null || !saver) return Promise.resolve();
    const accountId = currentAccountId;
    pendingSaves++;
    return saver(level)
        .then(() => undefined)
        .catch((err: unknown) => console.warn('[settings] failed to save Ability Tooltip Complexity', err))
        .finally(() => {
            if (accountId === currentAccountId && pendingSaves > 0) pendingSaves--;
        });
}

export function subscribeAbilityTooltipComplexity(onStoreChange: () => void): () => void {
    listeners.add(onStoreChange);
    return () => {
        listeners.delete(onStoreChange);
    };
}

/** Overrides the stored level for every tooltip below it. `null` (the default) uses the stored setting. */
export const AbilityTooltipComplexityContext = createContext<AbilityTooltipComplexity | null>(null);

/** The stored level, ignoring overrides (the settings menu). */
export function useStoredAbilityTooltipComplexity(): AbilityTooltipComplexity {
    return useSyncExternalStore(
        subscribeAbilityTooltipComplexity,
        getAbilityTooltipComplexity,
        getAbilityTooltipComplexity,
    );
}

/** The level a tooltip should draw: the nearest override, else the stored setting. */
export function useAbilityTooltipComplexity(): AbilityTooltipComplexity {
    const override = useContext(AbilityTooltipComplexityContext);
    const stored = useStoredAbilityTooltipComplexity();
    return override ?? stored;
}

/** The tooltip parts to draw at the current level. */
export function useAbilityTooltipParts(): AbilityTooltipParts {
    return ABILITY_TOOLTIP_COMPLEXITY_PRESETS[useAbilityTooltipComplexity()];
}
