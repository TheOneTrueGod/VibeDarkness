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

type WindupMovementDef = Pick<AbilityStatic, 'prefireTime' | 'windupMovement' | 'windupMovementUntil'>;

/** The ability's preset, falling back to the default. */
export function resolveWindupMovement(ability: WindupMovementDef): WindupMovementPreset {
    return ability.windupMovement ?? DEFAULT_WINDUP_MOVEMENT;
}

/** End of the windup window in cast seconds: `windupMovementUntil`, else `prefireTime`, else 0. */
export function getWindupMovementWindowEnd(ability: WindupMovementDef): number {
    return ability.windupMovementUntil ?? ability.prefireTime ?? 0;
}

/** Speed multiplier from the preset at this cast elapsed time; 1 outside [0, windowEnd). */
export function getWindupMovementMultiplier(ability: WindupMovementDef, castElapsed: number): number {
    if (castElapsed < 0 || castElapsed >= getWindupMovementWindowEnd(ability)) return 1;
    return WINDUP_MOVEMENT_MULTIPLIERS[resolveWindupMovement(ability)];
}

/** True when the preset is swift and the window is longer than 0. */
export function isSwiftAbility(ability: WindupMovementDef): boolean {
    return resolveWindupMovement(ability) === 'swift' && getWindupMovementWindowEnd(ability) > 0;
}

/** Tooltip line the Swift keyword card hangs off (see the glossary term in `keywordRegistry.ts`). */
export const SWIFT_KEYWORD_TOOLTIP_LINE = '{Swift}';
