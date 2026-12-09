/**
 * SlimeShot - Slime ranged ability. Aims for 0.5s, locks target, lobs a slow glob at 1.0s.
 * Migrated to CastBehaviours.ProjectileLaunch() on the Active interval.
 */

import type { AbilityStatic, AttackBlockedInfo, IAbilityPreviewGraphics } from '../../abilities/Ability';
import { AbilityPhase } from '../../abilities/abilityTimings';
import type { TargetDef } from '../../abilities/targeting';
import type { ResolvedTarget } from '../../game/types';
import type { Unit } from '../../game/units/Unit';
import { TerrainType } from '../../terrain/TerrainType';
import { type CardDef } from '../types';
import { DIRECTIONAL_ORB_LOOK } from '../../game/projectiles/projectile_defs/directionalOrb';
import { AbilityGroupId, formatGroupId } from '../AbilityGroupId';
import { isAbilityNote } from '../../game/AbilityNote';
import { getPixelTargetPosition, getDirectionFromTo } from '../../abilities/targetHelpers';
import { deactivateProjectileOnBlock } from '../../abilities/effectHelpers';
import { CastBehaviours } from '../../abilities/CastBehaviours';
import type { ProjectileLaunchBehaviour } from '../../abilities/CastBehaviours/ProjectileLaunchBehaviour';
import type { CastBehaviour, CastBehaviourSetupContext } from '../../abilities/castBehaviourTypes';
import { findMeleeAimPixelInTargets } from '../../abilities/targeting';
import {
    computeSlimeWedgeDirections,
    getSlimeExtraProjectileCount,
    getSlimeWedgePreviewLength,
} from './slimeWedge';
import type { AbilityEngineContext } from '../../abilities/AbilityEngineContext';
import { defineAbility } from '../../abilities/defineAbility';
import { resolveTooltipContext } from '../../abilities/abilityModifierHelpers';
import {
    formatTooltipLegacyLines,
    type TooltipTokenBindings,
} from '../../abilities/tooltipTokens';
import { getCastElapsedAt } from '../../game/time/actorClock';

const CARD_ID = `${formatGroupId(AbilityGroupId.Enemy)}01`;
export const SLIME_SHOT_LOCK_TIME = 0.5;
const LOCK_TIME = SLIME_SHOT_LOCK_TIME;
const PREFIRE_TIME = 1.0;
/** Side guides open this far off the aim and close over the windup. */
export const SLIME_AIM_SPREAD_DEG = 30;
/** Thin, translucent stroke while the guides are still apart. */
export const SLIME_AIM_SIDE_WIDTH = 1;
export const SLIME_AIM_SIDE_ALPHA = 0.22;
/** Full stroke. Drawn once, and only once the guides have met at the shot. */
export const SLIME_AIM_LINE_WIDTH = 3;
export const SLIME_AIM_LINE_ALPHA = 1;
/** Below this opening the two guides have met, so one aim line replaces them. */
export const SLIME_AIM_MERGED_ANGLE_DEG = 2;
export const SLIME_SHOT_PROJECTILE_SPEED = 75;
const PROJECTILE_SPEED = SLIME_SHOT_PROJECTILE_SPEED;
export const SLIME_SHOT_MAX_DISTANCE = 200;
const MAX_DISTANCE = SLIME_SHOT_MAX_DISTANCE;
/** How far the glob flies before expiring (px); 2.5x the aim range so misses keep going. */
export const SLIME_SHOT_MAX_PROJECTILE_DISTANCE = 1000;
const MAX_PROJECTILE_DISTANCE = SLIME_SHOT_MAX_PROJECTILE_DISTANCE;
const DAMAGE = 4;
const PROJECTILE_RADIUS = 5;
const PROJECTILE_SCALE = 0.5;
const RED = 0xff0000;

const TOOLTIP_LINES = [
    'Lobs a slow glob dealing {{DAMAGE}} damage to an enemy',
] as const;

const TOOLTIP_BINDINGS: TooltipTokenBindings = {
    DAMAGE: { kind: 'damage', base: DAMAGE },
};

const SLIME_SPIT_F1_URL = new URL('../../assets/projectiles/slime_spit_f1.svg', import.meta.url).href;
const SLIME_SPIT_F2_URL = new URL('../../assets/projectiles/slime_spit_f2.svg', import.meta.url).href;
const SLIME_SPIT_F3_URL = new URL('../../assets/projectiles/slime_spit_f3.svg', import.meta.url).href;
const SLIME_SPIT_F4_URL = new URL('../../assets/projectiles/slime_spit_f4.svg', import.meta.url).href;

const SLIME_SHOT_IMAGE = `<svg width="64" height="64" xmlns="http://www.w3.org/2000/svg">
  <defs>
    <radialGradient id="g" cx="40%" cy="35%" r="60%">
      <stop offset="0%" stop-color="#f0c0ff"/>
      <stop offset="45%" stop-color="#9933cc"/>
      <stop offset="100%" stop-color="#330055"/>
    </radialGradient>
  </defs>
  <circle cx="32" cy="32" r="28" fill="#9933cc" opacity="0.2"/>
  <circle cx="32" cy="32" r="20" fill="url(#g)"/>
  <circle cx="24" cy="24" r="6" fill="white" opacity="0.35"/>
</svg>`;

function getTargetPosition(caster: Unit, active: { targets: ResolvedTarget[] }): { x: number; y: number } | null {
    if (isAbilityNote(caster.abilityNote, '0001')) {
        return caster.abilityNote.abilityNote.position;
    }
    return getPixelTargetPosition(active.targets, 0);
}

const WEDGE_RED = 0xff8a8a;

/** Windup progress (0 = just aimed, 1 = the shot) for a given opening angle of the side guides. */
export function slimeAimProgressForAngle(angleDeg: number): number {
    return 1 - angleDeg / SLIME_AIM_SPREAD_DEG;
}

/** Windup progress where the two guides have met and the single aim line takes over. */
const AIM_MERGED_PROGRESS = slimeAimProgressForAngle(SLIME_AIM_MERGED_ANGLE_DEG);

/**
 * How the converging aim guides are stroked. While they are apart they stay a thin, see-through
 * stroke. There is no centre line under them. The full stroke is drawn once, at the shot, when
 * the guides have met.
 */
export function getSlimeAimGuideStyle(progress: number): { width: number; alpha: number; merged: boolean } {
    const clamped = Math.min(1, Math.max(0, progress));
    if (clamped >= AIM_MERGED_PROGRESS) {
        return { width: SLIME_AIM_LINE_WIDTH, alpha: SLIME_AIM_LINE_ALPHA, merged: true };
    }
    return { width: SLIME_AIM_SIDE_WIDTH, alpha: SLIME_AIM_SIDE_ALPHA, merged: false };
}

/** Darkness-upgrade extra projectile count for this caster (enemy team only; 0 without the bag). */
function getWedgeCount(caster: Unit, bonuses: AbilityEngineContext['darknessUpgradeBonuses']): number {
    if (caster.teamId !== 'enemy') return 0;
    return getSlimeExtraProjectileCount(bonuses);
}

/**
 * Wraps the standard projectile launch: fires the main glob, then (Empowered Spirits) extra
 * globs in a wedge around the aim direction at the same range and damage.
 */
class SlimeShotLaunch implements CastBehaviour {
    readonly handlesOnProjectileHit = true as const;
    constructor(private readonly inner: ProjectileLaunchBehaviour) {}

    onSetup(ctx: CastBehaviourSetupContext): void {
        this.inner.onSetup(ctx);
        const extra = getWedgeCount(ctx.caster, ctx.engine.darknessUpgradeBonuses);
        if (extra <= 0) return;
        const aim =
            findMeleeAimPixelInTargets(ctx.allTargets) ??
            (ctx.target?.type === 'pixel' ? ctx.target.position : null) ??
            getPixelTargetPosition(ctx.allTargets, 0);
        if (!aim) return;
        const { dist } = getDirectionFromTo(ctx.caster.x, ctx.caster.y, aim.x, aim.y);
        if (dist === 0) return;
        const aimAngle = Math.atan2(aim.y - ctx.caster.y, aim.x - ctx.caster.x);
        for (const angle of computeSlimeWedgeDirections(aimAngle, extra)) {
            const pos = { x: ctx.caster.x + Math.cos(angle) * dist, y: ctx.caster.y + Math.sin(angle) * dist };
            const target: ResolvedTarget = { type: 'pixel', position: pos };
            this.inner.onSetup({ ...ctx, target, allTargets: [target] });
        }
    }
}

const _base: AbilityStatic = defineAbility({
    id: CARD_ID,
    name: 'Slime Shot',
    image: SLIME_SHOT_IMAGE,
    resourceCost: null,
    rechargeTurns: 0,
    prefireTime: PREFIRE_TIME,
    windupMovement: 'medium',
    abilityTimings: [
        { id: 'draw', start: 0, end: LOCK_TIME, abilityPhase: AbilityPhase.Windup },
        {
            id: 'active',
            start: LOCK_TIME,
            end: PREFIRE_TIME,
            abilityPhase: AbilityPhase.Active,
            // Aims until PREFIRE_TIME, then fires: the timeline shows a short red tick when it fires.
            timelineDanger: 'end',
            doNotRefund: true,
            behaviour: new SlimeShotLaunch(CastBehaviours.ProjectileLaunch()
                .withSpeed(PROJECTILE_SPEED)
                .withMaxRange(MAX_PROJECTILE_DISTANCE)
                .withBaseDamage(DAMAGE)
                .withRadius(PROJECTILE_RADIUS)
                .withCollidesWithTerrain([TerrainType.Rock])
                .withSpriteConfig({
                    sprite: { fps: 8, scale: PROJECTILE_SCALE, frameFiles: [SLIME_SPIT_F1_URL, SLIME_SPIT_F2_URL, SLIME_SPIT_F3_URL, SLIME_SPIT_F4_URL] },
                    loop: true,
                    ...DIRECTIONAL_ORB_LOOK,
                })),
        },
        {
            id: 'cooldown',
            start: PREFIRE_TIME,
            end: PREFIRE_TIME + 3.0,
            abilityPhase: AbilityPhase.Cooldown,
        },
    ],
    targets: [{ type: 'pixel', label: 'Target location' }] as TargetDef[],
    aiSettings: { minRange: 0, maxRange: MAX_DISTANCE },
    getRange: (_caster: Unit) => ({ minRange: 0, maxRange: MAX_DISTANCE }),

    /** Base damage per hit (before modifiers); read by damage-per-round estimates. */
    getDamage(): number {
        return DAMAGE;
    },

    getTooltipText(gameState?: unknown): string[] {
        return formatTooltipLegacyLines(
            TOOLTIP_LINES,
            TOOLTIP_BINDINGS,
            resolveTooltipContext(gameState, { ability: { id: CARD_ID } }),
        );
    },

    onAttackBlocked(_engine: unknown, _defender: Unit, attackInfo: AttackBlockedInfo): void {
        deactivateProjectileOnBlock(attackInfo);
    },
});

export const SlimeShotAbility: AbilityStatic = {
    ..._base,

    renderActivePreview(
        gr: IAbilityPreviewGraphics,
        caster: Unit,
        activeAbility: { startTime: number; targets: ResolvedTarget[] },
        gameTime: number,
        engine?: { darknessUpgradeBonuses?: AbilityEngineContext['darknessUpgradeBonuses'] },
    ): void {
        const elapsed = getCastElapsedAt(activeAbility, gameTime);
        // The glob launches the instant the aim phase ends (the Active interval starts at LOCK_TIME),
        // so the telegraph must vanish then rather than linger through the rest of the cast.
        if (elapsed >= LOCK_TIME) return;
        const target = getTargetPosition(caster, activeAbility);
        if (!target) return;

        const { dirX: ux, dirY: uy, dist } = getDirectionFromTo(caster.x, caster.y, target.x, target.y);
        if (dist === 0) return;
        const lineLen = Math.min(MAX_DISTANCE, dist);
        const aimEndX = caster.x + ux * lineLen;
        const aimEndY = caster.y + uy * lineLen;

        {
            const progress = elapsed / LOCK_TIME;
            const style = getSlimeAimGuideStyle(progress);
            if (style.merged) {
                // The guides have met: one full stroke down the aim. Nothing is drawn there before this.
                gr.moveTo(caster.x, caster.y);
                gr.lineTo(aimEndX, aimEndY);
                gr.stroke({ color: RED, width: style.width, alpha: style.alpha });
            } else {
                const angleDeg = SLIME_AIM_SPREAD_DEG * (1 - progress);
                const angleRad = (angleDeg * Math.PI) / 180;
                const cos = Math.cos(angleRad);
                const sin = Math.sin(angleRad);

                const leftX = cos * ux + sin * uy;
                const leftY = -sin * ux + cos * uy;
                gr.moveTo(caster.x, caster.y);
                gr.lineTo(caster.x + leftX * lineLen, caster.y + leftY * lineLen);
                gr.stroke({ color: RED, width: style.width, alpha: style.alpha });

                const rightX = cos * ux - sin * uy;
                const rightY = sin * ux + cos * uy;
                gr.moveTo(caster.x, caster.y);
                gr.lineTo(caster.x + rightX * lineLen, caster.y + rightY * lineLen);
                gr.stroke({ color: RED, width: style.width, alpha: style.alpha });
            }
        }

        // Empowered Spirits: short, pale, non-narrowing lines for the extra wedge shots.
        const wedgeCount = getWedgeCount(caster, engine?.darknessUpgradeBonuses);
        if (wedgeCount > 0) {
            const wedgeLen = getSlimeWedgePreviewLength(caster.radius);
            const aimAngle = Math.atan2(uy, ux);
            for (const angle of computeSlimeWedgeDirections(aimAngle, wedgeCount)) {
                gr.moveTo(caster.x, caster.y);
                gr.lineTo(caster.x + Math.cos(angle) * wedgeLen, caster.y + Math.sin(angle) * wedgeLen);
                gr.stroke({ color: WEDGE_RED, width: 1.5, alpha: 0.5 });
            }
        }

        gr.circle(aimEndX, aimEndY, 7);
        gr.stroke({ color: RED, width: 2, alpha: 0.85 });
        gr.circle(aimEndX, aimEndY, 2.5);
        gr.fill({ color: RED, alpha: 0.95 });
    },
};

export const SlimeShotCard: CardDef = {
    abilityId: CARD_ID,
};
