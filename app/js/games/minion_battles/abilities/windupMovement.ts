/**
 * Windup movement presets: how fast the caster may walk while an ability is winding up.
 *
 * A def property (`AbilityStatic.windupMovement`, `windupMovementUntil`) read in one place,
 * `getUnitEffectiveSpeed`, so abilities do not hand-roll movement penalty numbers.
 * `swift` is the only preset players see (the `{Swift}` keyword on the card).
 *
 * Keep this file import-light (type imports only): tooltips load it.
 */

import type { AbilityStatic } from './Ability';

export type WindupMovementPreset = 'stopped' | 'heavy' | 'medium' | 'light' | 'swift';

/** Share of normal speed the caster keeps during the windup, per preset. */
export const WINDUP_MOVEMENT_MULTIPLIERS: Readonly<Record<WindupMovementPreset, number>> = {
    stopped: 0,
    heavy: 0.25,
    medium: 0.5,
    light: 0.75,
    swift: 1,
};

/** Preset used when an ability does not set `windupMovement`. */
export const DEFAULT_WINDUP_MOVEMENT: WindupMovementPreset = 'medium';

/** One stretch of a cast where the caster walks at a preset. `until` is exclusive. */
export interface WindupMovementSpan {
    preset: WindupMovementPreset;
    from: number;
    until: number;
}

type WindupMovementDef = Pick<
    AbilityStatic,
    'prefireTime' | 'windupMovement' | 'windupMovementFrom' | 'windupMovementUntil' | 'movementSpans'
>;

/** The ability's preset, falling back to the default. */
export function resolveWindupMovement(ability: WindupMovementDef): WindupMovementPreset {
    return ability.windupMovement ?? DEFAULT_WINDUP_MOVEMENT;
}

/** End of the primary windup window in cast seconds: `windupMovementUntil`, else `prefireTime`, else 0. */
export function getWindupMovementWindowEnd(ability: WindupMovementDef): number {
    return ability.windupMovementUntil ?? ability.prefireTime ?? 0;
}

/**
 * The primary window `[windupMovementFrom ?? 0, window end)` plus any `movementSpans`.
 * A zero-length primary window is omitted, so an ability with no windup adds nothing.
 */
export function windupMovementSpans(ability: WindupMovementDef): WindupMovementSpan[] {
    const from = ability.windupMovementFrom ?? 0;
    const until = getWindupMovementWindowEnd(ability);
    const spans: WindupMovementSpan[] = [];
    if (until > from) spans.push({ preset: resolveWindupMovement(ability), from, until });
    if (ability.movementSpans) spans.push(...ability.movementSpans);
    return spans;
}

/** Speed multiplier at this cast elapsed time: the slowest covering span, or 1 when none covers it. */
export function getWindupMovementMultiplier(ability: WindupMovementDef, castElapsed: number): number {
    if (castElapsed < 0) return 1;
    let lowest = 1;
    for (const span of windupMovementSpans(ability)) {
        if (castElapsed >= span.from && castElapsed < span.until) {
            lowest = Math.min(lowest, WINDUP_MOVEMENT_MULTIPLIERS[span.preset]);
        }
    }
    return lowest;
}

/** True when any movement span is swift and longer than 0. */
export function isSwiftAbility(ability: WindupMovementDef): boolean {
    return windupMovementSpans(ability).some((span) => span.preset === 'swift' && span.until > span.from);
}

/** True when this moment sits inside a swift movement span. */
export function isSwiftMovementAt(ability: WindupMovementDef, castElapsed: number): boolean {
    return windupMovementSpans(ability).some(
        (span) => span.preset === 'swift' && castElapsed >= span.from && castElapsed < span.until,
    );
}

/** Tooltip line the Swift keyword card hangs off (see the glossary term in `keywordRegistry.ts`). */
export const SWIFT_KEYWORD_TOOLTIP_LINE = '{Swift}';
