import type {
    AbilityStatic,
    AttackBlockedInfo,
} from '../../abilities/Ability';
import { getAbilityModifier, resolveTooltipContext } from '../../abilities/abilityModifierHelpers';
import {
    formatTooltipLegacyLines,
    type TooltipTokenBindings,
} from '../../abilities/tooltipTokens';
import type { TargetDef } from '../../abilities/targeting';
import type { Projectile } from '../../game/projectiles/Projectile';
import type { Unit } from '../../game/units/Unit';
import { Effect } from '../../game/effects/Effect';
import { deactivateProjectileOnBlock } from '../../abilities/effectHelpers';
import { CastBehaviours } from '../../abilities/CastBehaviours';
import { getAbility } from '../../abilities/AbilityRegistry';
import { getModifiedAbilityDamage } from '../../abilities/damageModifiers';
import { applyProjectileHitStop, applyUnitHitPause, resolveHitImpactSeconds } from '../../buffs/hitPause';
import { tryApplyHardCcStun } from '../../crowdControl/tryApplyHardCcStun';
import { nudgeUnitAwayFrom } from '../../game/units/unitNudge';
import { type CardDef } from '../types';
import {
    beginThrowCastPayload,
    buildMoreRockTimings,
    buildThrowBaseTimings,
    getCrystalRocksResearch,
    hasMorePowerResearch,
    hasMoreRockResearch,
    ONE_PIXEL_TARGET,
    THROW_PROJECTILE_SPEED,
    THROW_RANGE,
    ROCK_THROW_PROFILE,
    ROCK_THROW_RECOVERY_SECONDS,
    throwMovementPenaltyStates,
    throwMovementPenaltyStatesForActive,
    TWO_PIXEL_TARGETS,
} from '../throwSharedTimings';
import { buildTagDescriptionLines } from '../../abilities/abilityTagCatalog';
import type { AbilityEngineContext } from '../../abilities/AbilityEngineContext';
import { spawnBrightLight, type EngineWithLight } from '../../abilities/brightKeyword';
import { circleAoEHitbox } from '../../hitboxes';
import type { HitboxEngineContext } from '../../hitboxes/Hitbox';
import {
    explodeAtPointWithPriorityFill,
    extractCommittedUnitIds,
} from '../../abilities/priorityFillHits';
import type { ResolvedTarget } from '../../game/types';

const THROW_CHARGED_ROCK_IMAGE = `<svg width="40" height="40" xmlns="http://www.w3.org/2000/svg">
  <path d="M20 4 L32 12 L36 24 L28 36 L12 34 L4 20 Z" fill="#6b6b6b" stroke="#5a5a5a" stroke-width="1"/>
  <path d="M12 14 L20 10 L28 16 L30 26 L22 32 L12 28 Z" fill="#7a7a7a"/>
  <path d="M16 20 L24 16 L26 24 L18 28 Z" fill="#525252"/>
  <path d="M9 11 L14 9 L12 15 L17 13 L15 19" fill="none" stroke="#8ef9ff" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>
  <path d="M22 8 L27 6 L24 12 L30 10 L26 18" fill="none" stroke="#8ef9ff" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>
  <path d="M10 27 L15 25 L13 31 L18 29 L15 35" fill="none" stroke="#8ef9ff" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>
</svg>`;

const CARD_ID = 'throw_charged_rock';
const MAX_USES = 3;
export const THROW_CHARGED_ROCK_EXPLOSION_RADIUS = 50;
const BASE_EXPLOSION_RADIUS = THROW_CHARGED_ROCK_EXPLOSION_RADIUS;
export const THROW_CHARGED_ROCK_BASE_EXPLOSION_DAMAGE = 5;
const BASE_EXPLOSION_DAMAGE = THROW_CHARGED_ROCK_BASE_EXPLOSION_DAMAGE;
export const THROW_CHARGED_ROCK_MAX_TARGETS = 4;
const BASE_MAX_TARGETS = THROW_CHARGED_ROCK_MAX_TARGETS;
export const THROW_CHARGED_ROCK_DIRECT_HIT_DAMAGE = 5;
const DIRECT_HIT_DAMAGE = THROW_CHARGED_ROCK_DIRECT_HIT_DAMAGE;

const MORE_ROCK_EXPLOSION_RADIUS_MULT = 0.75;
export const THROW_CHARGED_ROCK_MORE_ROCK_EXPLOSION_DAMAGE = 3;
const MORE_ROCK_EXPLOSION_DAMAGE = THROW_CHARGED_ROCK_MORE_ROCK_EXPLOSION_DAMAGE;
const MORE_ROCK_HIT_COUNT = 2;

export const THROW_CHARGED_ROCK_MORE_POWER_EXPLOSION_DAMAGE = 8;
const MORE_POWER_EXPLOSION_DAMAGE = THROW_CHARGED_ROCK_MORE_POWER_EXPLOSION_DAMAGE;
const MORE_POWER_MAX_TARGETS = 6;

/** Seconds the explosion stuns its primary target (the unit the rock hit, else the first unit picked). */
export const THROW_CHARGED_ROCK_STUN_SECONDS = 1;
/** Px the explosion nudges every other unit it hits, away from the blast (non-interrupting). */
export const THROW_CHARGED_ROCK_NUDGE_PX = 48;
const NUDGE_SECONDS = 0.25;
const PREVIEW_TEAL = 0x2dd4bf;
const BRIGHT_MAGNITUDE = 2;

const ENTOMBED_OPTS = {
    cancelIntervalId: 'active',
    cooldownIntervalId: 'cooldown',
    lingerIdPrefix: 'active',
} as const;

const ENTOMBED_MORE_ROCK_OPTS = {
    cancelIntervalId: 'active_2',
    cooldownIntervalId: 'cooldown',
    lingerIdPrefix: 'active_2',
} as const;

function getExplosionRadiusForResearch(research: Set<string>): number {
    return hasMoreRockResearch(research) ? BASE_EXPLOSION_RADIUS * MORE_ROCK_EXPLOSION_RADIUS_MULT : BASE_EXPLOSION_RADIUS;
}

function resolveDirectHitDamage(ctx: import('../../abilities/castBehaviourTypes').CastBehaviourSetupContext): number {
    const mod = ctx.caster.abilityModifiers[CARD_ID] ?? {};
    return DIRECT_HIT_DAMAGE + (mod.damageFlat ?? 0);
}

function chargedRockLaunchBehaviour() {
    return CastBehaviours.ProjectileLaunch()
        .withSpeed(THROW_PROJECTILE_SPEED)
        .withMaxRange(THROW_RANGE)
        .withProjectileType('charged_rock')
        .withResolveDamage(resolveDirectHitDamage);
}

function chargedRockSelectOpts(explosionRadius: number, maxTargets: number) {
    return {
        selectHitbox: circleAoEHitbox({
            castRange: THROW_RANGE,
            aoeRadius: explosionRadius,
            numTargets: maxTargets,
            previewStyle: {
                color: PREVIEW_TEAL,
                lineWidth: 2,
                lineAlpha: 0.7,
                fillAlpha: 0.15,
                strokeAlpha: 0.5,
                showCrosshair: true,
            },
        }),
        selectFilter: 'enemy' as const,
        lockOnMode: 'strictHitbox' as const,
    };
}

function buildChargedRockTimings(research: Set<string>) {
    const explosionRadius = getExplosionRadiusForResearch(research);
    const maxTargets = hasMorePowerResearch(research) ? MORE_POWER_MAX_TARGETS : BASE_MAX_TARGETS;
    const selectOpts = chargedRockSelectOpts(explosionRadius, maxTargets);
    if (hasMoreRockResearch(research)) {
        return buildMoreRockTimings({
            launchBehaviour: chargedRockLaunchBehaviour(),
            entombed: ENTOMBED_MORE_ROCK_OPTS,
            ...selectOpts,
        });
    }
    return buildThrowBaseTimings({
        profile: ROCK_THROW_PROFILE,
        launchBehaviour: chargedRockLaunchBehaviour(),
        entombed: ENTOMBED_OPTS,
        ...selectOpts,
    });
}

const THROW_CHARGED_ROCK_BASE_TIMINGS = buildChargedRockTimings(new Set());

export const ThrowChargedRock: AbilityStatic = {
    id: CARD_ID,
    name: 'Throw Charged Rock',
    bright: BRIGHT_MAGNITUDE,
    image: THROW_CHARGED_ROCK_IMAGE,
    tags: ['RockThrow'],
    resourceCost: null,
    rechargeTurns: 1,
    maxUses: MAX_USES,
    recoverySeconds: ROCK_THROW_RECOVERY_SECONDS,
    prefireTime: ROCK_THROW_PROFILE.prefireTime,
    windupMovement: 'light',
    abilityTimings: THROW_CHARGED_ROCK_BASE_TIMINGS,
    getAbilityTimings(caster, gameState) {
        const research = getCrystalRocksResearch(gameState as AbilityEngineContext | undefined, caster);
        return buildChargedRockTimings(research);
    },
    targets: TWO_PIXEL_TARGETS,
    /**
     * Same strip tech as the Ice / Blood cards: the lower tier (Basic) is always the left segment, and the
     * slot falls back to Basic when Charged can't be cast (no uses left).
     */
    abilityModes: {
        modes: ['basic', 'charged'],
        defaultMode: 'charged',
        toggleStyle: 'cycle',
        fallbackMode: 'basic',
        modeAbilityIds: { basic: 'throw_rock' },
        modeLabels: { charged: 'Charged', basic: 'Basic' },
        modeDescriptions: {
            charged: 'Throw an explosive charged rock',
            basic: 'Throw a plain rock',
        },
    },
    /** Quest Prep: the attached Throw Rock does not occupy a slot. */
    attachedAbilityIds: ['throw_rock'],
    getTargets(caster?: Unit, gameState?: unknown): TargetDef[] {
        const research = getCrystalRocksResearch(gameState as AbilityEngineContext | undefined, caster);
        return hasMoreRockResearch(research) ? TWO_PIXEL_TARGETS : ONE_PIXEL_TARGET;
    },
    aiSettings: { minRange: 0, maxRange: THROW_RANGE },

    getTooltipText(gameState?: unknown): string[] {
        const eng = gameState as AbilityEngineContext | undefined;
        const research = getCrystalRocksResearch(eng);
        const hasMoreRock = hasMoreRockResearch(research);
        const hasMorePower = hasMorePowerResearch(research);
        let explosionDamage = hasMoreRock ? MORE_ROCK_EXPLOSION_DAMAGE : BASE_EXPLOSION_DAMAGE;
        let maxTargets = BASE_MAX_TARGETS;

        if (hasMorePower) {
            explosionDamage = MORE_POWER_EXPLOSION_DAMAGE;
            maxTargets = MORE_POWER_MAX_TARGETS;
        }

        const mod = getAbilityModifier(gameState, undefined, CARD_ID);
        const directHitBase = DIRECT_HIT_DAMAGE + (mod.damageFlat ?? 0);
        explosionDamage += mod.explosionDamageFlat ?? 0;

        const firstLine = (hasMorePower || !hasMoreRock)
            ? 'Throw a rock dealing {{DAMAGE}} damage.'
            : 'Throws {{HIT_COUNT}} rocks dealing {{DAMAGE}} damage.';

        const bindings: TooltipTokenBindings = {
            DAMAGE: { kind: 'damage', base: directHitBase },
            DAMAGE_EXPLOSION: { kind: 'damage', base: explosionDamage },
            MAX_TARGETS: { kind: 'plain', value: maxTargets },
            HIT_COUNT: { kind: 'plain', value: MORE_ROCK_HIT_COUNT },
        };

        const lines = formatTooltipLegacyLines(
            [
                firstLine,
                'Explodes, dealing {{DAMAGE_EXPLOSION}} to up to {{MAX_TARGETS}} enemies and nudging them away',
                `{Stun ${THROW_CHARGED_ROCK_STUN_SECONDS}}: the target`,
                '{Bright 2}',
            ],
            bindings,
            resolveTooltipContext(gameState, { ability: { id: CARD_ID } }),
        );

        const tagLines: string[] = [];
        if (mod.addTags?.length) {
            tagLines.push(...buildTagDescriptionLines(mod.addTags));
        }
        return [...lines, ...tagLines];
    },

    beginActiveCast(engine, caster, _targets, active) {
        const research = getCrystalRocksResearch(engine as AbilityEngineContext, caster);
        active.castPayload = beginThrowCastPayload(hasMoreRockResearch(research), ROCK_THROW_PROFILE);
    },

    getAbilityStatesForActive(currentTime, active) {
        return throwMovementPenaltyStatesForActive(currentTime, active, ROCK_THROW_PROFILE);
    },

    getAbilityStates(currentTime) {
        return throwMovementPenaltyStates(currentTime, ROCK_THROW_PROFILE);
    },

    onAttackBlocked(_engine, _defender, attackInfo: AttackBlockedInfo): void {
        deactivateProjectileOnBlock(attackInfo);
    },

    onProjectileExpired(engine, caster, projectile, hitUnitId?: string): void {
        const eng = engine as AbilityEngineContext;
        const proj = projectile as Projectile;
        const sourceUnit = eng.getUnit(caster.id);
        if (!sourceUnit) return;

        const research = getCrystalRocksResearch(eng, sourceUnit);
        const hasMoreRock = hasMoreRockResearch(research);
        const hasMorePower = hasMorePowerResearch(research);

        const explosionRadius = getExplosionRadiusForResearch(research);
        let explosionDamage = hasMoreRock ? MORE_ROCK_EXPLOSION_DAMAGE : BASE_EXPLOSION_DAMAGE;
        let maxTargets = BASE_MAX_TARGETS;
        if (hasMorePower) {
            explosionDamage = MORE_POWER_EXPLOSION_DAMAGE;
            maxTargets = MORE_POWER_MAX_TARGETS;
        }
        const mod = sourceUnit.abilityModifiers[CARD_ID] ?? {};
        explosionDamage += mod.explosionDamageFlat ?? 0;

        eng.addEffect(
            new Effect({
                x: proj.x,
                y: proj.y,
                duration: 0.25,
                effectType: 'Explosion',
                effectRadius: explosionRadius,
                effectProperties: { color: 0x27d3c8, direction: 'contract' },
            }),
        );

        spawnBrightLight(eng as EngineWithLight, proj.x, proj.y, BRIGHT_MAGNITUDE, {
            color: PREVIEW_TEAL,
            lightType: 'FireLight',
        }, {
            unitId: sourceUnit.id,
            abilityId: CARD_ID,
            teamId: sourceUnit.teamId,
        });

        const matching = sourceUnit.activeAbilities.filter((a) => a.abilityId === CARD_ID);
        matching.sort((a, b) => b.startTime - a.startTime);
        const activeTargets: ResolvedTarget[] = matching[0]?.targets ?? [];
        const committedIds = extractCommittedUnitIds(activeTargets);
        const units = explodeAtPointWithPriorityFill({
            engine: eng as unknown as HitboxEngineContext,
            caster: sourceUnit,
            center: { x: proj.x, y: proj.y },
            radius: explosionRadius,
            committedIds,
            numTargets: maxTargets,
        });
        // Primary target: the unit the rock struck, else the first picked unit caught in the blast.
        const caughtIds = new Set(units.map((u) => u.id));
        const primaryId = hitUnitId && caughtIds.has(hitUnitId)
            ? hitUnitId
            : [...committedIds].find((id) => caughtIds.has(id));

        // The rock is the striking body, so hitstop freezes the projectile. `eng.gameTime` is world time.
        const impact = resolveHitImpactSeconds(getAbility(CARD_ID));
        const roundNumber = eng.roundNumber ?? 1;
        for (const unit of units) {
            const modifiedDamage = getModifiedAbilityDamage(sourceUnit, explosionDamage);
            // Flat explosion damage; return value unused, so no need for the shield/armour breakdown.
            unit.takeDamage(modifiedDamage, sourceUnit.id, eng.eventBus, { source: { kind: 'ability', abilityId: CARD_ID } });
            applyUnitHitPause(unit, { seconds: impact.hitstunSeconds, kind: 'hit_stun' }, eng.gameTime, roundNumber);
            applyProjectileHitStop(proj, impact.hitstopSeconds, eng.gameTime, eng.timeManager?.basePace);
            if (unit.id === primaryId) {
                tryApplyHardCcStun(unit, THROW_CHARGED_ROCK_STUN_SECONDS, eng);
            } else {
                nudgeUnitAwayFrom(unit, proj, THROW_CHARGED_ROCK_NUDGE_PX, NUDGE_SECONDS, eng, sourceUnit);
            }
        }
    },

};

export const ThrowChargedRockCard: CardDef = {
    abilityId: 'throw_charged_rock',
};
