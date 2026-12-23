/**
 * defineConjure — archetype factory for abilities that conjure a held weapon.
 *
 * Timing: one Active window of `duration` seconds. When it starts, pictures of the new weapon orbit
 * the caster (other held weapons stay). The caster walks at
 * `moveMult` speed during the window. When it ends, the weapon (`weaponId`, a registered
 * `ConjuredWeaponDef`) is equipped: this card's slot becomes the held strike, whose mode
 * toggle casts the release ability. Equipped weapon abilities stay.
 *
 * The orbit pictures use the weapon's `tokenKind` art. `orbit` tunes the orbit shape; omitted
 * fields use the orbit effect's defaults.
 */

import { AbilityState, type AbilityRecoveryRule, type AbilityStateEntry, type AbilityStatic } from '../Ability';
import { AbilityPhase, type AbilityTimingInterval } from '../abilityTimings';
import { defineAbility } from '../defineAbility';
import type { WindupMovementPreset } from '../windupMovement';
import { getConjuredWeaponDef } from '../../game/conjuredWeapons/registry';
import { equipConjuredWeaponAtEnd, startConjureCast, type ConjureOrbitShape } from './conjureCast';
import { CastBehaviours } from '../CastBehaviours';
import { pullDroppedWeapons, type DroppedWeaponPullSpec } from '../../game/fieldObjects/pull';

/** Pull the caster's dropped weapons part way through the conjure window. */
export interface ConjureTokenPull {
    /** Share of the window (0–1) at which the pull happens. */
    at: number;
    pull: DroppedWeaponPullSpec;
}

export interface ConjureConfig {
    id: string;
    name: string;
    image: string;
    tags?: AbilityStatic['tags'];
    /** Registered `ConjuredWeaponDef` id equipped when the window ends. */
    weaponId: string;
    resourceCost?: AbilityStatic['resourceCost'];
    /** Multiple costs (e.g. Charge and Heat). Takes precedence over `resourceCost`. */
    resourceCosts?: AbilityStatic['resourceCosts'];
    /** Default 1. */
    rechargeTurns?: number;
    maxUses?: number;
    recoverySeconds?: number | null;
    recoveries?: readonly AbilityRecoveryRule[];
    /** Seconds of the conjure window. */
    duration: number;
    /** Movement speed multiplier during the window. */
    moveMult: number;
    /** How fast the caster walks during the windup; see `windupMovement.ts`. Omitted = the archetype's default. */
    windupMovement?: WindupMovementPreset;
    /** End of the windup movement window in cast seconds. Omitted = `prefireTime`. */
    windupMovementUntil?: number;
    orbit?: ConjureOrbitShape;
    /** Omitted = no pull. A cast cut before `at` pulls nothing. */
    tokenPull?: ConjureTokenPull;
    getTooltipText: (gameState?: unknown) => string[];
    /** Card flavour line; see `AbilityStatic.flavorText`. */
    flavorText?: string;
}

/** A pull at the very end still gets a window to fire in. */
const TOKEN_PULL_MIN_WINDOW = 0.01;

export function defineConjure(config: ConjureConfig): AbilityStatic {
    const { duration, moveMult } = config;
    const abilityTimings: AbilityTimingInterval[] = [
        {
            id: 'conjure',
            start: 0,
            end: duration,
            abilityPhase: AbilityPhase.Active,
            behaviour: equipConjuredWeaponAtEnd(config.weaponId),
        },
    ];
    const tokenPull = config.tokenPull;
    if (tokenPull) {
        const pullAt = Math.min(Math.max(tokenPull.at, 0), 1) * duration;
        abilityTimings.push({
            id: 'tokenPull',
            start: Math.min(pullAt, duration - TOKEN_PULL_MIN_WINDOW),
            end: duration,
            abilityPhase: AbilityPhase.Active,
            behaviour: CastBehaviours.Instant((ctx) => {
                pullDroppedWeapons(ctx.engine, ctx.caster, tokenPull.pull);
            }),
        });
    }

    return defineAbility({
        id: config.id,
        tags: config.tags ?? [],
        name: config.name,
        image: config.image,
        resourceCost: config.resourceCost ?? null,
        resourceCosts: config.resourceCosts ?? [],
        rechargeTurns: config.rechargeTurns ?? 1,
        maxUses: config.maxUses,
        recoverySeconds: config.recoverySeconds,
        recoveries: config.recoveries,
        prefireTime: duration,
        ...(config.windupMovement !== undefined ? { windupMovement: config.windupMovement } : {}),
        ...(config.windupMovementUntil !== undefined ? { windupMovementUntil: config.windupMovementUntil } : {}),
        targets: [],
        getRange: () => ({ minRange: 0, maxRange: 0 }),
        abilityTimings,
        getAbilityStates(currentTime: number): AbilityStateEntry[] {
            if (currentTime < duration) {
                return [{ state: AbilityState.MOVEMENT_PENALTY, data: { amount: moveMult } }];
            }
            return [];
        },
        getTooltipText: config.getTooltipText,
        flavorText: config.flavorText,
        beginActiveCast(engine, caster): void {
            const weapon = getConjuredWeaponDef(config.weaponId);
            if (!weapon) throw new Error(`defineConjure: "${config.id}" names unregistered weapon "${config.weaponId}"`);
            startConjureCast(engine, caster, weapon.tokenKind, { duration, abilityId: config.id, ...config.orbit });
        },
    });
}
