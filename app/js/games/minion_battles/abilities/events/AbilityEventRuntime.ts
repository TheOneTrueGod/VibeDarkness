import { attackInjuryOptions } from '../../game/units/injury';
import { tryCcInterruptAbilities } from '../../crowdControl/ccInterrupt';
import { applyBleedStack } from '../../buffs/bleedRuntime';
import { applyMark } from '../../buffs/MarkBuff';
import { getCastElapsed } from '../../game/time/actorClock';
import { grantRecoveryChargeToRandomAbility, applyChargeSurgeToUnit, restoreAbilityUses } from '../abilityUses';
import { getAbility } from '../AbilityRegistry';
import { AbilityEventType } from '../Ability';
import type { AbilityStatic, AttackBlockedInfo } from '../Ability';
import { applyDirectionalKnockback, clockwiseAroundCasterDirection, tryApplyKnockbackByTier } from '../../crowdControl/knockbackKeywords';
import { tryApplyHardCcStun } from '../../crowdControl/tryApplyHardCcStun';
import type { GameEngine } from '../../game/GameEngine';
import type { ActiveAbility, ResolvedTarget } from '../../game/types';
import type { Unit } from '../../game/units/Unit';
import { isBetterHitPick } from '../../game/units/hitPriority';
import { Projectile } from '../../game/projectiles/Projectile';
import { areEnemies } from '../../game/teams';
import { Effect } from '../../game/effects/Effect';
import { createAbsorbBurst, resolveAbsorbBurstStyle } from '../../game/effects/absorbBurst';
import { spawnSpellCircleFlash } from '../../game/spellCircles/spellCircles';
import { tileCentre } from '../tileAreaHelpers';
import { getModifiedAbilityDamage } from '../damageModifiers';
import type { AbilityCondition } from './AbilityCondition';
import { createAbilityEventDispatchState, dispatchAbilityEventRules, type AbilityEventDispatchState } from './AbilityEventDispatcher';
import type { AbilityEffect } from './AbilityEffect';
import {
    explodeAtPointWithPriorityFill,
    extractCommittedUnitIds,
} from '../priorityFillHits';
import type { HitboxEngineContext } from '../../hitboxes/Hitbox';
import type { EngineContext } from '../../game/EngineContext';
import type { AbilityEngineContext } from '../AbilityEngineContext';
import type { TerrainLayerManager } from '../../game/TerrainLayerManager';
import { TERRAIN_CLEARS, clearTerrainEffects } from '../../game/terrainEffects/terrainClearing';
import { applyNudgeToUnit, clampNudgeVectorToTerrain } from '../../game/units/unitNudge';
import type { TerrainManager } from '../../terrain/TerrainManager';
import { applyProjectileHitStop, applyUnitHitPause, resolveHitImpactSeconds } from '../../buffs/hitPause';

type CustomConditionHandler = (
    params: Record<string, unknown> | undefined,
    context: AbilityEventRuntimeContext,
) => boolean;
type CustomEffectHandler = (params: Record<string, unknown> | undefined, context: AbilityEventRuntimeContext) => void;

export interface AbilityEventRuntimeContext {
    engine: GameEngineLike;
    caster: Unit;
    ability: AbilityStatic;
    activeAbility?: ActiveAbility;
    targets: ResolvedTarget[];
    eventType: AbilityEventType;
    currentTime: number;
    prevTime: number;
    hitResult?: 'hit' | 'blocked';
    primaryTarget?: Unit;
    attackInfo?: AttackBlockedInfo;
    /** Populated for ON_PROJECTILE_EXPIRED: the projectile that just expired. */
    projectile?: Projectile;
    /** Populated for ON_PROJECTILE_EXPIRED: the unit struck, if the projectile hit one. */
    hitUnit?: Unit;
    /** Populated for ON_ROCK_BROKEN: the rock tile that just broke. */
    tile?: { col: number; row: number };
    /**
     * Times this event type has fired in the trigger scope, this firing included. Set by
     * `triggerAbilityEvent`; read by the `everyNthEvent` condition.
     */
    eventCount?: number;
    /**
     * Trigger-count scope for events that outlive the cast (e.g. a `ShieldBuff`'s block rules).
     * Omit to count against `activeAbility`'s cast payload.
     */
    dispatchState?: AbilityEventDispatchState;
    customConditionHandlers?: Record<string, CustomConditionHandler>;
    customEffectHandlers?: Record<string, CustomEffectHandler>;
}

interface GameEngineLike {
    gameTime: number;
    roundNumber: number;
    /** Base pace, for tick-counted pauses (absent on test stubs: normal speed). */
    timeManager?: AbilityEngineContext['timeManager'];
    getUnit(id: string): Unit | undefined;
    generateRandomInteger(min: number, max: number): number;
    getPlayerResearchNodes?(playerId: string, treeId: string): string[];
    interruptUnitAndRefundAbilities?(unit: Unit): void;
    eventBus: GameEngine['eventBus'];
    /** All units in the battle (used by grantChargeToNearbyAllies and triggerAoEExplosion). */
    units?: Unit[];
    /** Returns alive allies of `caster`, excluding the caster itself. */
    getAllies?(caster: Unit): Unit[];
    addEffect?(effect: Effect): void;
    /** Required by the 'clearTerrainEffects' effect. */
    terrainLayers?: TerrainLayerManager;
    /** Used by the 'nudgePrimaryTarget' effect to clamp the push against terrain. */
    terrainManager?: TerrainManager | null;
    /** Required by the 'launchProjectileAtNearestEnemy' effect. */
    addProjectile?(projectile: Projectile): void;
}

interface CastPayloadWithAbilityEvents {
    __abilityEventDispatchState?: AbilityEventDispatchState;
    __abilityEventFlags?: Record<string, boolean>;
}

export function triggerAbilityEvent(context: AbilityEventRuntimeContext): string[] {
    const rules = context.ability.abilityEvents?.[context.eventType] ?? [];
    if (rules.length === 0) return [];
    const state = getDispatchState(context);
    state.eventCounts ??= {};
    const eventCount = (state.eventCounts[context.eventType] ?? 0) + 1;
    state.eventCounts[context.eventType] = eventCount;
    // Merge ability-level custom handlers with call-site handlers; call-site wins on collision.
    const mergedContext: AbilityEventRuntimeContext = {
        ...context,
        eventCount,
        ...(context.ability.customEffectHandlers
            ? {
                  customEffectHandlers: {
                      ...(context.ability.customEffectHandlers as Record<string, CustomEffectHandler>),
                      ...context.customEffectHandlers,
                  },
              }
            : {}),
    };
    // Research `triggerCapFlat` on the ability lets each capped rule fire that many more times.
    const extraTriggers = context.caster.abilityModifiers?.[context.ability.id]?.triggerCapFlat ?? 0;
    const result = dispatchAbilityEventRules(rules, state, mergedContext, {
        evaluateCondition: evaluateCondition,
        applyEffect: applyEffect,
    }, extraTriggers);
    return result.matchedRuleIds;
}

export function triggerAbilityEventFromAttack(params: {
    engine: GameEngineLike;
    attackingAbilityId: string;
    sourceUnitId?: string;
    eventType: AbilityEventType;
    primaryTarget?: Unit;
    attackInfo?: AttackBlockedInfo;
    hitResult: 'hit' | 'blocked';
}): string[] {
    const { engine, attackingAbilityId, sourceUnitId, eventType, primaryTarget, attackInfo, hitResult } = params;
    if (!sourceUnitId) return [];
    const caster = engine.getUnit(sourceUnitId);
    if (!caster) return [];
    const ability = getAbility(attackingAbilityId);
    if (!ability) return [];
    const activeAbility = findMostRecentActiveAbility(caster, attackingAbilityId);
    if (eventType === AbilityEventType.ON_ATTACK_HIT && hitResult === 'hit' && primaryTarget) {
        engine.eventBus.emit('attack_hit', {
            sourceUnitId,
            targetUnitId: primaryTarget.id,
            abilityId: attackingAbilityId,
        });
    }
    return triggerAbilityEvent({
        engine,
        caster,
        ability,
        activeAbility,
        targets: activeAbility?.targets ?? [],
        eventType,
        currentTime: activeAbility ? Math.max(0, getCastElapsed(caster, activeAbility, engine)) : 0,
        prevTime: activeAbility ? Math.max(0, getCastElapsed(caster, activeAbility, engine)) : 0,
        primaryTarget,
        attackInfo,
        hitResult,
    });
}

export function triggerAbilityEventFromProjectileExpiry(params: {
    engine: unknown;
    projectile: Projectile;
    hitUnitId?: string;
}): void {
    const eng = params.engine as GameEngineLike;
    const { projectile, hitUnitId } = params;
    const caster = eng.getUnit?.(projectile.sourceUnitId);
    if (!caster) return;
    const ability = getAbility(projectile.sourceAbilityId);
    if (!ability) return;
    const activeAbility = findMostRecentActiveAbility(caster, projectile.sourceAbilityId);
    const hitUnit = hitUnitId ? eng.getUnit?.(hitUnitId) : undefined;
    triggerAbilityEvent({
        engine: eng,
        caster,
        ability,
        activeAbility,
        targets: activeAbility?.targets ?? [],
        eventType: AbilityEventType.ON_PROJECTILE_EXPIRED,
        currentTime: activeAbility ? Math.max(0, getCastElapsed(caster, activeAbility, eng)) : 0,
        prevTime: activeAbility ? Math.max(0, getCastElapsed(caster, activeAbility, eng)) : 0,
        projectile,
        hitUnit,
    });
}

/**
 * Fires ON_ROCK_BROKEN on `abilityId`'s most recent cast by `caster`, once per tile in `tiles`, in
 * order. Terrain strikes made by a cast call this (see `strikeTerrainForCast`).
 */
export function triggerAbilityEventFromRockBroken(params: {
    engine: unknown;
    caster: Unit;
    abilityId: string;
    tiles: readonly { col: number; row: number }[];
}): void {
    const eng = params.engine as GameEngineLike;
    const { caster, abilityId, tiles } = params;
    if (tiles.length === 0) return;
    const ability = getAbility(abilityId);
    if (!ability?.abilityEvents?.[AbilityEventType.ON_ROCK_BROKEN]?.length) return;
    const activeAbility = findMostRecentActiveAbility(caster, abilityId);
    const elapsed = activeAbility ? Math.max(0, getCastElapsed(caster, activeAbility, eng)) : 0;
    // Without a live cast, the tiles of this one strike still share a scope, so `everyNthEvent` counts them.
    const dispatchState = activeAbility ? undefined : createAbilityEventDispatchState();
    for (const tile of tiles) {
        triggerAbilityEvent({
            engine: eng,
            caster,
            ability,
            activeAbility,
            targets: activeAbility?.targets ?? [],
            eventType: AbilityEventType.ON_ROCK_BROKEN,
            currentTime: elapsed,
            prevTime: elapsed,
            tile: { col: tile.col, row: tile.row },
            dispatchState,
        });
    }
}

function findMostRecentActiveAbility(caster: Unit, abilityId: string): ActiveAbility | undefined {
    const matching = caster.activeAbilities.filter((a) => a.abilityId === abilityId);
    if (matching.length === 0) return undefined;
    matching.sort((a, b) => b.startTime - a.startTime);
    return matching[0];
}

function getDispatchState(context: AbilityEventRuntimeContext): AbilityEventDispatchState {
    return context.dispatchState ?? getOrCreateDispatchState(context.activeAbility);
}

function getOrCreateDispatchState(activeAbility?: ActiveAbility): AbilityEventDispatchState {
    if (!activeAbility) return createAbilityEventDispatchState();
    const payload = (activeAbility.castPayload ?? {}) as CastPayloadWithAbilityEvents;
    if (!payload.__abilityEventDispatchState) {
        payload.__abilityEventDispatchState = createAbilityEventDispatchState();
        activeAbility.castPayload = payload;
    }
    return payload.__abilityEventDispatchState;
}

function getOrCreateAbilityFlags(activeAbility?: ActiveAbility): Record<string, boolean> | null {
    if (!activeAbility) return null;
    const payload = (activeAbility.castPayload ?? {}) as CastPayloadWithAbilityEvents;
    payload.__abilityEventFlags ??= {};
    activeAbility.castPayload = payload;
    return payload.__abilityEventFlags;
}

function evaluateCondition(condition: AbilityCondition, context: AbilityEventRuntimeContext): boolean {
    switch (condition.type) {
        case 'always':
            return true;
        case 'elapsedTimeAtLeast':
            return context.currentTime >= condition.seconds;
        case 'elapsedTimeAtMost':
            return context.currentTime <= condition.seconds;
        case 'targetCountAtLeast':
            return context.targets.length >= condition.count;
        case 'casterHealthAtMostPercent':
            if (context.caster.maxHp <= 0) return false;
            return (context.caster.hp / context.caster.maxHp) * 100 <= condition.percent;
        case 'eventTypeIs':
            return context.eventType === condition.eventType;
        case 'hitResultIs':
            return context.hitResult === condition.result;
        case 'casterHasResearchNode': {
            const ownerId = context.caster.ownerId;
            if (!ownerId || !context.engine.getPlayerResearchNodes) return false;
            const researched = context.engine.getPlayerResearchNodes(ownerId, condition.treeId);
            return researched.includes(condition.nodeId);
        }
        case 'primaryTargetHasBuff':
            return context.primaryTarget?.hasBuff(condition.buffType) ?? false;
        case 'selfRuleHasTriggeredAtLeast': {
            const dispatchState = getDispatchState(context);
            return (dispatchState.ruleTriggerCounts[condition.ruleId] ?? 0) >= condition.count;
        }
        case 'maxTriggers':
            // Enforced by the dispatcher's trigger cap (see `getMaxTriggers`).
            return true;
        case 'everyNthEvent':
            return condition.n > 0 && (context.eventCount ?? 0) > 0 && (context.eventCount ?? 0) % condition.n === 0;
        case 'custom':
            return context.customConditionHandlers?.[condition.conditionId]?.(condition.params, context) ?? false;
        default:
            return false;
    }
}

function applyEffect(effect: AbilityEffect, context: AbilityEventRuntimeContext): void {
    switch (effect.type) {
        case 'recoverCharge': {
            if (effect.amount <= 0) return;
            const recipient = effect.recipient ?? 'randomAbility';
            if (recipient === 'randomAbility') {
                const baseOpts = effect.excludeCurrentAbility ? { excludeAbilityId: context.ability.id } : {};
                const opts = { ...baseOpts, eventBus: context.engine.eventBus };
                for (let i = 0; i < effect.amount; i++) {
                    grantRecoveryChargeToRandomAbility(
                        context.caster,
                        effect.chargeType,
                        (min, max) => context.engine.generateRandomInteger(min, max),
                        opts,
                    );
                }
            } else if (recipient === 'allAbilities') {
                applyChargeSurgeToUnit(context.caster, effect.chargeType, effect.amount, context.engine.eventBus);
            }
            return;
        }
        case 'restoreUses': {
            if (effect.amount <= 0) return;
            for (const abilityId of effect.abilityIds) {
                restoreAbilityUses(context.caster, abilityId, effect.amount);
            }
            return;
        }
        case 'grantResource': {
            // Research `resourceGainFlat` on the granting ability adds to every grant it makes.
            const bonus = context.caster.abilityModifiers?.[context.ability.id]?.resourceGainFlat ?? 0;
            const amount = effect.amount + bonus;
            if (amount <= 0) return;
            const resource = context.caster.getResource(effect.resourceId);
            if (!resource) return;
            resource.add(amount);
            if (effect.spellCircle && context.engine.addEffect) {
                spawnSpellCircleFlash(context.engine, context.caster, effect.spellCircle);
            }
            return;
        }
        case 'grantChargeToNearbyAllies': {
            const allies: Unit[] = context.engine.getAllies?.(context.caster)
                ?? (context.engine.units ?? []).filter(
                    u => u.isAlive() && !areEnemies(u.teamId, context.caster.teamId) && u.id !== context.caster.id,
                );
            const rng = (min: number, max: number) => context.engine.generateRandomInteger(min, max);
            const eventBus = context.engine.eventBus;
            for (const ally of allies) {
                if (Math.hypot(ally.x - context.caster.x, ally.y - context.caster.y) > effect.radius) continue;
                for (let i = 0; i < effect.amount; i++) {
                    grantRecoveryChargeToRandomAbility(ally, effect.chargeType, rng, { eventBus });
                }
            }
            if (effect.includeSelf) {
                for (let i = 0; i < effect.amount; i++) {
                    grantRecoveryChargeToRandomAbility(context.caster, effect.chargeType, rng, { eventBus });
                }
            }
            return;
        }
        case 'setFlag': {
            const flags = getOrCreateAbilityFlags(context.activeAbility);
            if (!flags) return;
            flags[effect.flag] = effect.value;
            return;
        }
        case 'applyKnockbackToPrimaryTarget': {
            const target = context.primaryTarget;
            if (!target) return;
            const source = { unitId: context.caster.id, abilityId: effect.sourceAbilityId };
            if (effect.direction === 'clockwiseAroundCaster') {
                const dir = clockwiseAroundCasterDirection(context.caster, target);
                if (!dir) return;
                applyDirectionalKnockback(target, effect.tier, dir, source, context.engine);
                return;
            }
            tryApplyKnockbackByTier(
                target,
                effect.tier,
                source,
                context.caster.x,
                context.caster.y,
                context.engine,
            );
            return;
        }
        case 'nudgePrimaryTarget': {
            const target = context.primaryTarget;
            if (!target || !target.isAlive()) return;
            const dir = resolveNudgeDirection(context, target, effect.direction);
            const clamped = clampNudgeVectorToTerrain(
                target,
                { x: dir.x * effect.distance, y: dir.y * effect.distance },
                context.engine.terrainManager,
                context.engine.terrainManager?.grid ?? null,
            );
            if (Math.hypot(clamped.x, clamped.y) < 0.01) return;
            applyNudgeToUnit(target, clamped, effect.duration ?? 0.12, context.engine.gameTime);
            return;
        }
        case 'applyKnockbackToAllTargets': {
            for (const t of context.targets) {
                if (t.type !== 'unit' || t.unitId == null) continue;
                const target = context.engine.getUnit(t.unitId);
                if (!target) continue;
                tryApplyKnockbackByTier(
                    target,
                    effect.tier,
                    { unitId: context.caster.id, abilityId: effect.sourceAbilityId },
                    context.caster.x,
                    context.caster.y,
                    context.engine,
                );
            }
            return;
        }
        case 'applyStunnedToPrimaryTarget': {
            const target = context.primaryTarget;
            if (!target) return;
            tryApplyHardCcStun(target, effect.duration, context.engine, { ccCharges: effect.ccCharges ?? 1 });
            return;
        }
        case 'applyMarkToPrimaryTarget': {
            const target = context.primaryTarget;
            if (!target) return;
            applyMark(target, effect.markId, effect.stacks, context.engine.gameTime, context.engine.roundNumber);
            return;
        }
        case 'applyBleedToPrimaryTarget': {
            const target = context.primaryTarget;
            if (!target) return;
            applyBleedStack(target, context.engine.gameTime, context.engine.roundNumber, effect.stacks);
            return;
        }
        case 'interruptPrimaryTargetAbilities':
            // CC armour (e.g. bosses) blocks the interrupt the same way it blocks the stun / knockback.
            if (context.primaryTarget) {
                tryCcInterruptAbilities(context.primaryTarget, context.engine as unknown as EngineContext & { gameTime: number });
            }
            return;
        case 'setAbilityNote':
            context.caster.setAbilityNote({ abilityId: effect.abilityId, abilityNote: effect.note });
            return;
        case 'triggerAoEExplosion': {
            const projectile = context.projectile;
            if (!projectile) return;
            const { effectRadius, damage, maxTargets, knockbackTier, effectDuration = 0.25 } = effect;
            const resolvedEffectType = effect.spriteEffectId ? 'SpriteEffect' : (effect.effectType ?? '');
            const resolvedEffectData = effect.spriteEffectId ? { defId: effect.spriteEffectId } : undefined;
            context.engine.addEffect?.(new Effect({
                x: projectile.x,
                y: projectile.y,
                duration: effectDuration,
                effectType: resolvedEffectType,
                effectRadius,
                effectData: resolvedEffectData,
                effectProperties: effect.effectProperties,
            }));
            const units = context.engine.units ?? [];
            const eng: HitboxEngineContext = {
                units,
                getUnit: (id) => context.engine.getUnit(id),
                gameTime: context.engine.gameTime,
            };
            const committedIds = extractCommittedUnitIds(context.targets);
            const hits = explodeAtPointWithPriorityFill({
                engine: eng,
                caster: context.caster,
                center: { x: projectile.x, y: projectile.y },
                radius: effectRadius,
                committedIds,
                numTargets: maxTargets,
            });
            // The projectile is the striking body, so hitstop freezes it. `gameTime` is world time.
            const impact = resolveHitImpactSeconds(context.ability);
            for (const unit of hits) {
                const modifiedDamage = getModifiedAbilityDamage(context.caster, damage);
                // Flat AoE explosion damage; return value unused, so no need for the shield/armour breakdown.
                unit.takeDamage(
                    modifiedDamage,
                    context.caster.id,
                    context.engine.eventBus,
                    {
                        ...attackInjuryOptions(context.ability),
                        source: { kind: 'ability', abilityId: context.ability.id },
                    },
                );
                applyUnitHitPause(
                    unit,
                    { seconds: impact.hitstunSeconds, kind: 'hit_stun' },
                    context.engine.gameTime,
                    context.engine.roundNumber,
                );
                applyProjectileHitStop(
                    projectile,
                    impact.hitstopSeconds,
                    context.engine.gameTime,
                    context.engine.timeManager?.basePace,
                );
                if (knockbackTier != null) {
                    tryApplyKnockbackByTier(
                        unit,
                        knockbackTier,
                        { unitId: context.caster.id, abilityId: context.ability.id },
                        projectile.x,
                        projectile.y,
                        context.engine,
                    );
                }
            }
            return;
        }
        case 'absorbBurst': {
            if (!context.engine.addEffect) return;
            const source = context.tile
                ? tileCentre(context.tile)
                : (context.primaryTarget ?? context.projectile);
            if (!source) return;
            const tick = Math.round(context.engine.gameTime * 60);
            const seed = Math.imul(Math.round(source.x) + 7919, 73856093)
                ^ Math.imul(Math.round(source.y) + 104729, 19349663)
                ^ Math.imul(tick + 1, 83492791);
            const caster = context.caster;
            for (const fx of createAbsorbBurst({
                x: source.x,
                y: source.y,
                target: { id: caster.id, x: caster.x, y: caster.y },
                style: resolveAbsorbBurstStyle(effect.burst),
                seed,
            })) {
                context.engine.addEffect(fx);
            }
            return;
        }
        case 'clearTerrainEffects': {
            const terrainLayers = context.engine.terrainLayers;
            if (!terrainLayers) return;
            const origin =
                effect.at === 'caster'
                    ? context.caster
                    : (context.primaryTarget ?? context.projectile ?? context.caster);
            const spec = typeof effect.clear === 'string' ? TERRAIN_CLEARS[effect.clear] : effect.clear;
            clearTerrainEffects(
                { terrainLayers, eventBus: context.engine.eventBus },
                { type: 'circle', x: origin.x, y: origin.y, radiusPx: effect.radiusPx },
                spec,
                { unitId: context.caster.id, abilityId: context.ability.id },
            );
            return;
        }
        case 'launchProjectileAtNearestEnemy': {
            if (!context.engine.addProjectile) return;
            const source = context.tile
                ? tileCentre(context.tile)
                : (context.primaryTarget ?? context.caster);
            const target = findNearestEnemy(
                context.engine.units ?? [],
                context.caster,
                source,
                effect.searchRadius ?? effect.maxRange,
            );
            if (!target) return;
            const dist = Math.hypot(target.x - source.x, target.y - source.y);
            if (dist === 0) return;
            const projectile = new Projectile({
                x: source.x,
                y: source.y,
                velocityX: ((target.x - source.x) / dist) * effect.speed,
                velocityY: ((target.y - source.y) / dist) * effect.speed,
                damage: effect.damage,
                sourceTeamId: context.caster.teamId,
                sourceUnitId: context.caster.id,
                sourceAbilityId: effect.sourceAbilityId,
                maxDistance: effect.maxRange,
                projectileType: effect.projectileType,
                spriteConfig: effect.spriteConfig,
            });
            context.engine.addProjectile(projectile);
            return;
        }
        case 'custom':
            context.customEffectHandlers?.[effect.effectId]?.(effect.params, context);
            return;
        default:
            return;
    }
}

/** Nearest living, targetable enemy of `caster` within `radius` of `from`; ties keep `units` order. */
function findNearestEnemy(
    units: readonly Unit[],
    caster: Unit,
    from: { x: number; y: number },
    radius: number,
): Unit | undefined {
    let best: Unit | undefined;
    let bestDist = radius;
    for (const unit of units) {
        if (!unit.isAlive() || unit.isUntargetable() || !areEnemies(unit.teamId, caster.teamId)) continue;
        const d = Math.hypot(unit.x - from.x, unit.y - from.y);
        if (d <= radius && isBetterHitPick(unit, d, best, bestDist)) {
            best = unit;
            bestDist = d;
        }
    }
    return best;
}

export function getAbilityEventFlag(active: ActiveAbility | undefined, flag: string): boolean {
    if (!active?.castPayload) return false;
    const payload = active.castPayload as CastPayloadWithAbilityEvents;
    return payload.__abilityEventFlags?.[flag] ?? false;
}

/** Unit vector for a nudge. 'alongProjectile' falls back to away-from-caster without a moving projectile. */
function resolveNudgeDirection(
    context: AbilityEventRuntimeContext,
    target: Unit,
    mode: 'awayFromCaster' | 'towardCaster' | 'alongProjectile',
): { x: number; y: number } {
    if (mode === 'alongProjectile') {
        const projectile = (context.projectile ?? context.attackInfo?.projectile) as
            | { velocityX?: number; velocityY?: number }
            | undefined;
        const vx = projectile?.velocityX ?? 0;
        const vy = projectile?.velocityY ?? 0;
        const speed = Math.hypot(vx, vy);
        if (speed > 1e-6) return { x: vx / speed, y: vy / speed };
    }
    let dx = target.x - context.caster.x;
    let dy = target.y - context.caster.y;
    if (mode === 'towardCaster') {
        dx = -dx;
        dy = -dy;
    }
    const len = Math.hypot(dx, dy);
    if (len < 1e-6) return { x: mode === 'towardCaster' ? -1 : 1, y: 0 };
    return { x: dx / len, y: dy / len };
}
