/**
 * defineLobbedBlast — archetype factory for a lobbed shot that bursts where it lands.
 *
 * Timing: Windup `[0, windupSec)` (the aim is picked and the arc preview fades in); Strike
 * `[windupSec, windupSec + flightSecAtMaxRange)` launches an arcing projectile toward the aim
 * (capped at `range`, so a max-range shot lands as the strike ends); Cooldown for `cooldownSec` after.
 *
 * Landing: when the projectile expires, every unit hostile to its team inside the `footprint` is hit
 * from the landing point with `resolveStrike` (damage; knockback and stun only when the strike sets
 * them), then `landingEffect` spawns and `onLanded` runs. The blast still lands if the caster died
 * mid-flight (`onProjectileExpiredWithoutCaster`): team and attacker id come from the projectile.
 *
 * Previews: the windup arc plus the landing footprint at the range-clamped aim (caster-driven, before
 * launch); after launch the footprint is drawn from the projectile itself, so it stays on screen and
 * matches the real landing even if the caster is interrupted or killed. The footprint is the shared
 * enemy circle telegraph (`drawEnemyCircleHitboxTelegraph`): an inner disc grows from the centre and
 * fills the outer circle at the moment of impact, timed across windup + flight as one countdown.
 *
 * Users: Thorn Burst (0022). Bramble (0008) and Disease Cloud (1103) are candidates to move here.
 */

import type { AbilityAISettings, AbilityRecoveryRule, AbilityStatic, IAbilityPreviewGraphics } from '../Ability';
import { AbilityPhase, type AbilityTimingInterval } from '../abilityTimings';
import { CastBehaviours } from '../CastBehaviours';
import { defineAbility } from '../defineAbility';
import type { WindupMovementPreset } from '../windupMovement';
import { landAreaStrike } from '../areaStrike';
import { tryDamageOrBlock } from '../blockingHelpers';
import { filterCombatHitTargets } from '../combatTargetFilter';
import { clampToMaxRange, drawEnemyCircleHitboxTelegraph } from '../previewHelpers';
import { getPixelTargetPosition } from '../targetHelpers';
import { HitboxSpec, unitOverlapsCircle } from '../../hitboxes';
import type { HitboxEngineContext, HitboxPreviewCaster } from '../../hitboxes';
import { knockbackCtxFromEngine, tryApplyKnockbackByTier } from '../../crowdControl/knockbackKeywords';
import { tryApplyHardCcStun } from '../../crowdControl/tryApplyHardCcStun';
import { Effect } from '../../game/effects/Effect';
import type { EventBus } from '../../game/EventBus';
import { canHit } from '../../game/hitRule';
import type { Projectile } from '../../game/projectiles/Projectile';
import type { TeamId } from '../../game/teams';
import { getCastElapsedAt } from '../../game/time/actorClock';
import type { ActiveAbility } from '../../game/types';
import type { Unit } from '../../game/units/Unit';

/** Where the blast hits around the landing point. A `{ kind: 'tiles' }` variant can join later (Bramble). */
export type LobbedBlastFootprint = { kind: 'circle'; radius: number };

export interface LobbedBlastStrike {
    damage: number;
    /** Knockback tier, away from the landing point. Omitted = no knockback. */
    knockbackTier?: number;
    /** Omitted = no stun. */
    stunSeconds?: number;
}

export interface LobbedBlastConfig {
    id: string;
    name: string;
    image: string;
    /** Lock time; the projectile launches here. */
    windupSec: number;
    /** How fast the caster walks during the windup; see `windupMovement.ts`. Omitted = the archetype's default. */
    windupMovement?: WindupMovementPreset;
    /** End of the windup movement window in cast seconds. Omitted = `prefireTime`. */
    windupMovementUntil?: number;
    /** Flight time of a max-range shot; speed = range / flightSecAtMaxRange. */
    flightSecAtMaxRange: number;
    /** Cooldown after landing (strike end). */
    cooldownSec: number;
    /** Max targeting and projectile range. */
    range: number;
    /** AI min range. Default 0. */
    minRange?: number;
    arcHeight: number;
    projectileType: string;
    footprint: LobbedBlastFootprint;
    /**
     * Strike for this landing (lets callers apply Light Hate etc.). `caster` is null when the caster
     * died mid-flight, and `engine` and `caster` are both null for the base value (`getDamage`).
     */
    resolveStrike: (engine: unknown, caster: Unit | null) => LobbedBlastStrike;
    /** Effect spawned at the landing point, sized to the footprint (`effectRadius`). */
    landingEffect?: { effectType: string; duration: number };
    /** Telegraph colour. Default 0xef4444. */
    telegraphColor?: number;
    durationJitterInSeconds?: number;
    /** Default 1 (see `AbilityStatic.maxUses`). */
    maxUses?: number;
    /** Default 0. */
    rechargeTurns?: number;
    /** See `AbilityStatic.recoverySeconds`; omitted recovers a full set of uses over a round. */
    recoverySeconds?: number | null;
    recoveries?: AbilityRecoveryRule[];
    /** Merged over `{ minRange, maxRange: range, enforceRangeWhenUntargeted: true }`. */
    aiSettings?: Partial<AbilityAISettings>;
    tooltip: string[];
    /** Extra work after the blast (e.g. Bramble's thorns later). Gets the landing point. */
    onLanded?: (engine: unknown, caster: Unit | null, landing: { x: number; y: number }) => void;
}

const DEFAULT_TELEGRAPH_COLOR = 0xef4444;
const ARC_PREVIEW_SEGMENTS = 16;

/** The landing point of a lobbed blast: the projectile's position when it expires (no tile snap for circles). */
export function resolveLobbedBlastLanding(projectile: Projectile): { x: number; y: number } {
    return { x: projectile.x, y: projectile.y };
}

/** Who the blast belongs to: the caster, or the projectile's team and source id when the caster is gone. */
interface BlastSource {
    id: string;
    teamId: TeamId;
}

interface BlastEngine {
    units: Unit[];
    gameTime: number;
    roundNumber?: number;
    eventBus: EventBus;
    getUnit?(id: string): Unit | undefined;
    addEffect?(effect: Effect): void;
}

/** Range-ring targeting: the ground point is the target; landing hits use the footprint, not this hitbox. */
class LobbedBlastRangeHitboxSpec extends HitboxSpec {
    constructor(private readonly range: number, private readonly color: number) {
        super();
    }
    get maxRange(): number { return this.range; }
    renderTargetingPreview(gr: IAbilityPreviewGraphics, caster: HitboxPreviewCaster, _mouseWorld: { x: number; y: number }, _units: Unit[]): Unit[] {
        gr.circle(caster.x, caster.y, this.range);
        gr.stroke({ width: 1, color: this.color, alpha: 0.35 });
        return [];
    }
    resolveTargets(_caster: Unit, _aimPoint: { x: number; y: number }, _units: Unit[]): Unit[] { return []; }
    resolveHits(_engine: HitboxEngineContext, _caster: Unit, _aimX: number, _aimY: number): Unit[] { return []; }
}

export function defineLobbedBlast(config: LobbedBlastConfig): AbilityStatic {
    const color = config.telegraphColor ?? DEFAULT_TELEGRAPH_COLOR;
    const strikeEnd = config.windupSec + config.flightSecAtMaxRange;
    const speed = config.flightSecAtMaxRange > 0 ? config.range / config.flightSecAtMaxRange : 0;
    /** Flight seconds for a shot that travels `distance` px. */
    const flightSecFor = (distance: number): number => (speed > 0 ? distance / speed : 0);
    const hitbox = new LobbedBlastRangeHitboxSpec(config.range, color);

    const abilityTimings: AbilityTimingInterval[] = [
        { id: 'windup', start: 0, end: config.windupSec, abilityPhase: AbilityPhase.Windup },
        {
            id: 'strike',
            start: config.windupSec,
            end: strikeEnd,
            abilityPhase: AbilityPhase.Active,
            doNotRefund: true,
            targetDef: { kind: 'select', label: 'Ground', hitbox, filter: 'any', allowMiss: true },
            behaviour: CastBehaviours.ProjectileLaunch()
                .withSpeed(config.range / config.flightSecAtMaxRange)
                .withMaxRange(config.range)
                .withProjectileType(config.projectileType)
                .withPassThroughEnemies()
                .withArcHeight(config.arcHeight),
        },
        { id: 'cooldown', start: strikeEnd, end: strikeEnd + config.cooldownSec, abilityPhase: AbilityPhase.Cooldown },
    ];

    return defineAbility({
        id: config.id,
        name: config.name,
        image: config.image,
        resourceCost: null,
        rechargeTurns: config.rechargeTurns ?? 0,
        ...(config.maxUses != null ? { maxUses: config.maxUses } : {}),
        ...(config.recoverySeconds !== undefined ? { recoverySeconds: config.recoverySeconds } : {}),
        ...(config.recoveries ? { recoveries: config.recoveries } : {}),
        ...(config.durationJitterInSeconds != null ? { durationJitterInSeconds: config.durationJitterInSeconds } : {}),
        prefireTime: strikeEnd,
        ...(config.windupMovement !== undefined ? { windupMovement: config.windupMovement } : {}),
        ...(config.windupMovementUntil !== undefined ? { windupMovementUntil: config.windupMovementUntil } : {}),
        targets: [],
        abilityTimings,
        aiSettings: {
            minRange: config.minRange ?? 0,
            maxRange: config.range,
            // Ground-target cast (targets: []): without this the AI ignores distance to its target.
            enforceRangeWhenUntargeted: true,
            ...config.aiSettings,
        },

        /** Base damage per hit (before modifiers); read by damage-per-round estimates. */
        getDamage(): number {
            return config.resolveStrike(null, null).damage;
        },
        getTooltipText(): string[] {
            return config.tooltip;
        },

        onProjectileExpired(engine: unknown, caster: Unit, projectile: unknown): void {
            landBlast(config, engine, caster, projectile as Projectile);
        },
        onProjectileExpiredWithoutCaster(engine: unknown, projectile: unknown): void {
            landBlast(config, engine, null, projectile as Projectile);
        },

        // Pre-launch: the arc and the landing footprint, fading in over the windup. Caster-driven:
        // there is no projectile yet, and an interrupted windup never fires.
        renderActivePreview(gr: IAbilityPreviewGraphics, caster: Unit, activeAbility: ActiveAbility, gameTime: number): void {
            const elapsed = getCastElapsedAt(activeAbility, gameTime);
            if (elapsed >= config.windupSec) return;
            const aim = getPixelTargetPosition(activeAbility.targets, 0);
            if (!aim) return;
            // The projectile is capped at `range`, so the landing is the clamped aim.
            const clamped = clampToMaxRange(caster, aim, config.range);
            const landing = { x: clamped.endX, y: clamped.endY };
            const fadeT = config.windupSec > 0 ? elapsed / config.windupSec : 1;
            const impactAt = config.windupSec + flightSecFor(Math.hypot(landing.x - caster.x, landing.y - caster.y));

            drawArc(gr, caster, landing, config.arcHeight);
            gr.stroke({ color, width: 2, alpha: 0.25 + 0.45 * fadeT });
            drawFootprint(gr, config.footprint, landing, color, elapsed, impactAt);
        },

        // Post-launch: the footprint at the projected landing point; the inner disc keeps growing until impact.
        projectileRendersActivePreview: true,
        renderProjectilePreview(gr: IAbilityPreviewGraphics, projectile: unknown): void {
            const proj = projectile as Projectile;
            const speed = Math.hypot(proj.velocityX, proj.velocityY);
            if (speed <= 0 || proj.maxDistance <= 0) return;
            // Straight-line, constant-velocity travel: project forward by the remaining distance.
            const remaining = proj.maxDistance - proj.distanceTraveled;
            const landing = {
                x: proj.x + (proj.velocityX / speed) * remaining,
                y: proj.y + (proj.velocityY / speed) * remaining,
            };
            const elapsed = config.windupSec + flightSecFor(Math.min(proj.distanceTraveled, proj.maxDistance));
            const impactAt = config.windupSec + flightSecFor(proj.maxDistance);
            drawFootprint(gr, config.footprint, landing, color, elapsed, impactAt);
        },
    });
}

/** The one landing path, with or without a living caster. */
function landBlast(config: LobbedBlastConfig, engine: unknown, caster: Unit | null, projectile: Projectile): void {
    const eng = engine as BlastEngine;
    const landing = resolveLobbedBlastLanding(projectile);
    const source: BlastSource = caster
        ? { id: caster.id, teamId: caster.teamId }
        : { id: projectile.sourceUnitId, teamId: projectile.sourceTeamId };
    const strike = config.resolveStrike(engine, caster);

    for (const unit of unitsInFootprint(eng, source, config.footprint, landing)) {
        if (caster) landAreaStrike(engine, caster, config.id, landing, unit, strike);
        else strikeWithoutCaster(eng, source, config.id, landing, unit, strike);
    }

    if (config.landingEffect && eng.addEffect) {
        eng.addEffect(new Effect({
            x: landing.x,
            y: landing.y,
            duration: config.landingEffect.duration,
            effectType: config.landingEffect.effectType,
            effectRadius: footprintRadius(config.footprint),
        }));
    }
    config.onLanded?.(engine, caster, landing);
}

/**
 * Units the blast hits: the same rule as `CircleHitbox.getUnitsInHitbox` (active, alive, targetable,
 * hostile to the source team, not the source, overlapping the circle; combat iFrames filtered), but
 * keyed on team + id so it works without a living caster.
 */
function unitsInFootprint(
    eng: BlastEngine,
    source: BlastSource,
    footprint: LobbedBlastFootprint,
    landing: { x: number; y: number },
): Unit[] {
    const hits = eng.units.filter((unit) =>
        unit.active
        && unit.isAlive()
        && !unit.isUntargetable()
        && unit.id !== source.id
        && canHit(undefined, source.teamId, unit)
        && unitOverlapsCircle(unit, landing.x, landing.y, footprint.radius),
    );
    return filterCombatHitTargets(hits, eng.gameTime);
}

/**
 * `landAreaStrike` for a blast whose caster is gone: the same damage, knockback and stun, attributed
 * to the projectile's source id. (`landAreaStrike` only reads `caster.id`, but it is typed `Unit`.)
 */
function strikeWithoutCaster(
    eng: BlastEngine,
    source: BlastSource,
    abilityId: string,
    origin: { x: number; y: number },
    unit: Unit,
    strike: LobbedBlastStrike,
): void {
    const outcome = tryDamageOrBlock(unit, {
        engine: eng,
        gameTime: eng.gameTime,
        eventBus: eng.eventBus,
        attackerX: origin.x,
        attackerY: origin.y,
        attackerId: source.id,
        abilityId,
        damage: strike.damage,
        attackType: 'melee',
    });
    if (!outcome.hit) return;
    if (strike.knockbackTier != null) {
        tryApplyKnockbackByTier(
            unit,
            strike.knockbackTier,
            { unitId: source.id, abilityId },
            origin.x,
            origin.y,
            knockbackCtxFromEngine(eng as Parameters<typeof knockbackCtxFromEngine>[0]),
        );
    }
    if (strike.stunSeconds != null) {
        tryApplyHardCcStun(unit, strike.stunSeconds, eng);
    }
}

function footprintRadius(footprint: LobbedBlastFootprint): number {
    return footprint.radius;
}

/** The landing footprint as an enemy circle telegraph: the inner disc fills the circle at `impactAt` (cast seconds). */
function drawFootprint(
    gr: IAbilityPreviewGraphics,
    footprint: LobbedBlastFootprint,
    at: { x: number; y: number },
    color: number,
    elapsed: number,
    impactAt: number,
): void {
    drawEnemyCircleHitboxTelegraph(gr, at.x, at.y, footprint.radius, elapsed, impactAt, { color });
}

/** Quadratic-bezier arc from `from` to `to` (path only; the caller strokes it). */
function drawArc(
    gr: IAbilityPreviewGraphics,
    from: { x: number; y: number },
    to: { x: number; y: number },
    arcHeight: number,
): void {
    const dist = Math.hypot(to.x - from.x, to.y - from.y);
    const arcH = Math.min(dist * 0.4, arcHeight);
    const ctrlX = (from.x + to.x) / 2;
    const ctrlY = (from.y + to.y) / 2 - arcH;
    for (let i = 0; i <= ARC_PREVIEW_SEGMENTS; i++) {
        const t = i / ARC_PREVIEW_SEGMENTS;
        const mt = 1 - t;
        const x = mt * mt * from.x + 2 * mt * t * ctrlX + t * t * to.x;
        const y = mt * mt * from.y + 2 * mt * t * ctrlY + t * t * to.y;
        if (i === 0) gr.moveTo(x, y);
        else gr.lineTo(x, y);
    }
}
