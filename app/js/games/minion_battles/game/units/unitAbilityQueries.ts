import type { Unit } from './Unit';
import { getCastElapsed, localNow } from '../time/actorClock';
import type { EngineContext } from '../EngineContext';
import type { TerrainLayerManager } from '../TerrainLayerManager';
import type { TerrainManager } from '../../terrain/TerrainManager';
import { getAbility } from '../../abilities/AbilityRegistry';
import { AbilityState, comboCostContextOfCast, getAbilityResourceCosts, type AbilityStatic } from '../../abilities/Ability';
import { getWindupMovementMultiplier } from '../../abilities/windupMovement';
import { canUseAbilityNow, unitAbilityHasTag } from '../../abilities/abilityUses';
import type { ActiveAbility } from '../types';
import { getLivingPetsOfUnit } from './petHelpers';
import { isRootedWhileCastingCharacter } from './unit_defs/unitDef';
import {
    AbilityPhase,
    getCoveringAbilityPhaseAtElapsed,
    getTotalAbilityDurationForCast,
    normalizeAbilityTimingsToIntervals,
    resolveAbilityTimingEntries,
    getDoNotRefundCutoffElapsed,
    firstFiringConditionalCancel,
    type ConditionalCancelDef,
} from '../../abilities/abilityTimings';

/**
 * Get the unit's effective speed accounting for movement penalties
 * from all active abilities. Takes the lowest penalty multiplier.
 */
export function getUnitEffectiveSpeed(unit: Unit, gameTime: number): number {
    let lowestPenalty = 1;
    const rooted = isRootedWhileCastingCharacter(unit.characterId);

    for (const active of unit.activeAbilities) {
        const ability = getAbility(active.abilityId);
        if (!ability) continue;

        const currentTime = localNow(unit, gameTime) - active.startTime;
        if (rooted) {
            // `UnitDefEntry.rootedWhileCasting`: no walking until the cast reaches its cooldown.
            const phase = getCoveringAbilityPhaseAtElapsed(
                Math.max(0, currentTime),
                normalizeAbilityTimingsToIntervals(resolveAbilityTimingEntries(ability, unit)),
            );
            if (phase === AbilityPhase.Windup || phase === AbilityPhase.Active) return 0;
        }
        // The windup preset (`windupMovement`); custom MOVEMENT_PENALTY states below still apply, lowest wins.
        lowestPenalty = Math.min(lowestPenalty, getWindupMovementMultiplier(ability, currentTime, unit));
        const states =
            ability.getAbilityStatesForActive?.(currentTime, active) ??
            ability.getAbilityStates(currentTime);

        for (const entry of states) {
            if (entry.state === AbilityState.MOVEMENT_PENALTY) {
                lowestPenalty = Math.min(lowestPenalty, entry.data.amount);
            }
        }
    }

    return unit.speed * lowestPenalty;
}

/**
 * Whether the unit currently has invincibility frames from any active ability: inside a timing interval
 * tagged `'iframe'` (the Dodge keyword), or an `AbilityState.IFRAMES` entry from `getAbilityStates`.
 * When true, projectiles should not deal damage to this unit.
 */
export function unitHasIFrames(unit: Unit, gameTime: number): boolean {
    if (isAirborneWithIFrames(unit)) return true;
    for (const active of unit.activeAbilities) {
        const ability = getAbility(active.abilityId);
        if (!ability) continue;

        const currentTime = localNow(unit, gameTime) - active.startTime;
        const intervals = normalizeAbilityTimingsToIntervals(ability.abilityTimings);
        if (intervals.some((it) => it.start <= currentTime && currentTime < it.end && it.tags?.includes('iframe'))) {
            return true;
        }
        const states =
            ability.getAbilityStatesForActive?.(currentTime, active) ??
            ability.getAbilityStates(currentTime);

        for (const entry of states) {
            if (entry.state === AbilityState.IFRAMES) return true;
        }
    }
    return false;
}

/** True while a knockback flagged `iFramesWhileAirborne` is still in its air phase (the unit has not landed). */
export function isAirborneWithIFrames(unit: Unit): boolean {
    const k = unit.knockback;
    return !!k?.iFramesWhileAirborne && k.knockbackElapsed < k.knockbackAirTime;
}

/** True while the unit is executing a timing interval tagged 'juggernaut' (immune to CC interruption). */
export function isUnitInJuggernautWindow(unit: Unit, gameTime: number): boolean {
    for (const active of unit.activeAbilities) {
        const ability = getAbility(active.abilityId);
        if (!ability) continue;
        const elapsed = localNow(unit, gameTime) - active.startTime;
        const intervals = normalizeAbilityTimingsToIntervals(ability.abilityTimings);
        if (intervals.some((it) => it.start <= elapsed && elapsed < it.end && it.tags?.includes('juggernaut'))) {
            return true;
        }
    }
    return false;
}

/**
 * True while terrain hazards ignore the unit: no drowning on entering Water, no wall ejection (or its
 * bounce damage) while inside rock, so neither interrupts the cast. Granted by a juggernaut window.
 * Once it ends the normal rules apply again to wherever the unit then stands.
 */
export function isUnitImmuneToTerrainHazards(unit: Unit, gameTime: number): boolean {
    return unit.isInJuggernautWindow(gameTime);
}

/**
 * Returns the effective lunge distance for an ability, applying terrain speed multipliers.
 * The same two terrain layers used for movement speed are applied here.
 * Designed to be extended later with per-weapon-class research bonuses.
 */
export function getUnitLungeDistance(unit: Unit, engine: unknown, baseLungeDistance: number): number {
    let modifier = 1;
    const terrainLayers = (engine as { terrainLayers?: TerrainLayerManager }).terrainLayers;
    if (terrainLayers) modifier *= terrainLayers.getGroundMovementMultiplier(unit.x, unit.y);
    const terrainManager = (engine as { terrainManager?: TerrainManager }).terrainManager ?? null;
    if (terrainManager) modifier *= terrainManager.getSpeedMultiplier(unit.x, unit.y);
    return Math.floor(baseLungeDistance * modifier);
}

/**
 * Returns true if the unit has an active Entombed-tagged ability that is NOT yet in a Cooldown/CoopCooldown phase.
 * Used by tickWallUnstick to suppress the generic wall slingshot while abilities manage their own wall exit.
 */
export function isEntombedProtectionActive(unit: Unit, engine: EngineContext): boolean {
    for (const active of unit.activeAbilities) {
        if (!unitAbilityHasTag(unit, active.abilityId, 'Entombed')) continue;
        const ability = getAbility(active.abilityId);
        if (!ability) continue;
        const entries = resolveAbilityTimingEntries(ability, unit, engine);
        const intervals = normalizeAbilityTimingsToIntervals(entries);
        const elapsed = getCastElapsed(unit, active, engine);
        const totalDuration = getTotalAbilityDurationForCast(ability, unit, engine);
        if (elapsed >= totalDuration) continue;
        const phase = getCoveringAbilityPhaseAtElapsed(elapsed, intervals);
        // Cooldown / coop-cooldown and uncovered elapsed (gaps or post-interval) allow generic wall eject.
        if (
            phase === null
            || phase === AbilityPhase.Cooldown
            || phase === AbilityPhase.CoopCooldown
        ) {
            continue;
        }
        return true;
    }
    return false;
}

/**
 * Whether `unit` has any ability it could choose at a conditional-cancel (Combo / Entombed) pause of
 * `paused`: carries every tag in `tagFilter` (any ability when empty), has a use left, is affordable once
 * the paused cast's cost is refunded (as OrderManager does before the follow-up casts), and has a living
 * pet when it is pet-sourced. When false the pause has no real choice and the cast just continues (Pass).
 */
export function hasConditionalCancelFollowUp(
    unit: Unit,
    paused: ActiveAbility,
    tagFilter: readonly string[] | undefined,
    engine: EngineContext,
): boolean {
    const refund = new Map<string, number>();
    const pausedAbility = getAbility(paused.abilityId);
    if (pausedAbility) {
        const elapsed = Math.max(0, getCastElapsed(unit, paused, engine));
        if (elapsed < getDoNotRefundCutoffElapsed(pausedAbility, unit)) {
            for (const cost of getAbilityResourceCosts(pausedAbility, unit, comboCostContextOfCast(paused))) {
                refund.set(cost.resourceId, (refund.get(cost.resourceId) ?? 0) + cost.amount);
            }
        }
    }
    // Priced as the follow-up it would be (the pause flag is not set yet while this decides it).
    const followUpPlace = { comboCount: (paused.comboCount ?? 1) + 1, previousAbilityId: paused.abilityId };
    const canAffordAfterRefund = (ability: AbilityStatic): boolean => {
        for (const cost of getAbilityResourceCosts(ability, unit, followUpPlace)) {
            const resource = unit.getResource(cost.resourceId);
            if (!resource) return false;
            const available = Math.min(resource.max, resource.current + (refund.get(cost.resourceId) ?? 0));
            if (cost.allowPartialIfPositive ? available <= 0 : available < cost.amount) return false;
        }
        if (ability.hpCost != null && (ability.hpCostGate ?? 'requireSurplus') === 'requireSurplus') {
            if (unit.hp <= ability.hpCost) return false;
        }
        return true;
    };

    const candidateIds = new Set<string>();
    for (const abilityId of unit.abilities) {
        candidateIds.add(abilityId);
        const modeIds = getAbility(abilityId)?.abilityModes?.modeAbilityIds;
        for (const modeId of Object.values(modeIds ?? {})) candidateIds.add(modeId);
    }
    for (const abilityId of candidateIds) {
        const ability = getAbility(abilityId);
        if (!ability) continue;
        if (tagFilter?.some((tag) => !unitAbilityHasTag(unit, abilityId, tag))) continue;
        if (!canUseAbilityNow(unit, ability)) continue;
        if (!canAffordAfterRefund(ability)) continue;
        if (ability.abilitySource?.type === 'pet' && getLivingPetsOfUnit(unit, engine.units).length === 0) continue;
        return true;
    }
    return false;
}

/**
 * The one rule for whether a conditional cancel (Combo / Entombed) pauses `active` as the window carrying
 * `cc` closes: the first def in the `orElse` chain whose condition holds and that has an eligible follow-up
 * (`hasConditionalCancelFollowUp`). `conditionMet` reports whether any condition held, even with nothing to
 * follow (then the cast just continues, as on Pass). The ability tick takes the pause from it, and the ITS
 * final-move lookahead (`finalMovePause.ts`) reads the same answer, so the two never both pause one frame.
 */
export function resolveFiringConditionalCancel(
    cc: ConditionalCancelDef,
    unit: Unit,
    active: ActiveAbility,
    engine: EngineContext,
): { def: ConditionalCancelDef | null; conditionMet: boolean } {
    return firstFiringConditionalCancel(
        cc,
        { caster: unit, engine, targets: active.targets, abilityId: active.abilityId },
        (def) => hasConditionalCancelFollowUp(unit, active, def.abilityTagFilter, engine),
    );
}
