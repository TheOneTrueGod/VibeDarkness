/**
 * Singularity - focus gravitational disturbances into a micro black hole, then launch it.
 *
 * A heavy 1.1 s charge under the Gravity spell circle; the aim is read as the charge ends and the orb
 * leaves along it, drifting very slowly while it shrinks to half size. It damages each enemy it touches
 * once (up to five; after that it keeps going and only knocks them back) and pulses on enemies near its edge (the nearest five per pulse) a few times each: every pulse deals
 * a little damage and tugs them toward its centre, each tug weaker, so it gathers stragglers without dragging
 * them along. An enemy it hits is knocked away and no longer tugged, but still takes its remaining pulses. All of it is projectile data.
 */

import { AbilityPhase } from '../../../abilities/abilityTimings';
import { CastBehaviours } from '../../../abilities/CastBehaviours';
import { defineAbility } from '../../../abilities/defineAbility';
import { nullHitbox } from '../../../hitboxes';
import { resolveSelectStepAim } from '../../../abilities/targeting';
import type { Unit } from '../../../game/units/Unit';
import { SINGULARITY_PALETTE, SINGULARITY_PROJECTILE_TYPE } from '../../../game/projectiles/projectile_defs/singularityDef';
import { LENSED_ORB_LOOK, lensedOrbFrame } from '../../../game/projectiles/projectile_defs/lensedOrb';
import { paintLensedOrb, type LensedOrbGraphics } from '../../../game/effect_defs/lensedOrbSpecks';
import { getCastElapsedAt } from '../../../game/time/actorClock';
import type { ActiveAbility } from '../../../game/types';
import { GRAVITY_VIOLET } from '../../../game/effect_defs/aoeEffects';
import { type CardDef } from '../../types';
import {
    SINGULARITY_ABILITY_ID,
    SINGULARITY_COOLDOWN_DURATION,
    SINGULARITY_DAMAGE,
    SINGULARITY_END_RADIUS,
    SINGULARITY_GRAVITY_COST,
    SINGULARITY_HELD_SHARE,
    SINGULARITY_KNOCKBACK_TIER,
    SINGULARITY_LAUNCH_DURATION,
    SINGULARITY_MAX_HITS,
    SINGULARITY_PREFIRE_TIME,
    SINGULARITY_PULL_DAMAGE,
    SINGULARITY_PULL_INTERVAL,
    SINGULARITY_PULL_NUDGE_DURATION,
    SINGULARITY_PULL_NUDGES,
    SINGULARITY_PULL_REACH,
    SINGULARITY_PULSE_MAX_TARGETS,
    SINGULARITY_RANGE,
    SINGULARITY_SPEED,
    SINGULARITY_SPELL_CIRCLE_INTENSITY,
    SINGULARITY_START_RADIUS,
    SINGULARITY_USES_PER_ROUND,
} from '../gravityConstants';
import { gravitySpellCircle } from '../gravitySpellCircle';

const CARD_ID = SINGULARITY_ABILITY_ID;
const MAX_USES = SINGULARITY_USES_PER_ROUND;
const LAUNCH_END = SINGULARITY_PREFIRE_TIME + SINGULARITY_LAUNCH_DURATION;
const CAST_END = LAUNCH_END + SINGULARITY_COOLDOWN_DURATION;

/**
 * The orb as the caster holds it: `grow` 0..1 through the windup, from no size to full size. With an aim
 * `dir` it moves out as it grows, ending {@link SINGULARITY_HELD_SHARE} of the way to the launch point (the
 * caster's edge along `dir`), just short of where it leaves. With no aim (`null`) it stays on the caster's
 * centre. Its pull band grows with it.
 */
export function singularityHeldOrb(
    caster: Pick<Unit, 'x' | 'y' | 'radius'>,
    dir: { x: number; y: number } | null,
    grow: number,
): { x: number; y: number; radius: number; pullRadius: number } {
    const g = Math.max(0, Math.min(1, grow));
    const radius = SINGULARITY_START_RADIUS * g;
    const pullRadius = radius + SINGULARITY_PULL_REACH * g;
    const len = dir ? Math.hypot(dir.x, dir.y) : 0;
    if (!dir || len < 1e-6) return { x: caster.x, y: caster.y, radius, pullRadius };
    const out = caster.radius * SINGULARITY_HELD_SHARE * g;
    return { x: caster.x + (dir.x / len) * out, y: caster.y + (dir.y / len) * out, radius, pullRadius };
}

/** Windup growth: eases in and out, so the orb swells fastest mid-charge and settles at full size. */
function windupGrow(elapsed: number): number {
    const t = Math.max(0, Math.min(1, elapsed / SINGULARITY_PREFIRE_TIME));
    return t * t * (3 - 2 * t);
}

/** Paints the held orb (the projectile's own look) with seconds `time` driving its breathing. */
function paintHeldOrb(gr: LensedOrbGraphics, orb: ReturnType<typeof singularityHeldOrb>, time: number): void {
    if (orb.radius < 0.5) return;
    const frame = lensedOrbFrame(LENSED_ORB_LOOK, {
        worldX: orb.x,
        worldY: orb.y,
        radius: orb.radius,
        pullRadius: orb.pullRadius,
        time,
        pulseAge: null,
    });
    paintLensedOrb(gr, frame, SINGULARITY_PALETTE, { cx: orb.x, cy: orb.y });
}

/**
 * The windup's aim direction when it is already known: the order carried the pick (interactive target select
 * off). Null while the pick is still to come at the end of the windup (ITS on, `missingSelectLabels`).
 */
function knownAimDirection(
    caster: Unit,
    active: ActiveAbility,
    engine: unknown,
): { x: number; y: number } | null {
    if (active.missingSelectLabels?.includes(SINGULARITY_AIM_LABEL)) return null;
    const target = active.targetsByLabel?.[SINGULARITY_AIM_LABEL] ?? active.targets[0];
    if (!target) return null;
    const units = engine as { getUnit?: (id: string) => Unit | undefined | null } | undefined;
    const aim = resolveSelectStepAim(target, active.targets, { getUnit: (id) => units?.getUnit?.(id) ?? null });
    if (!aim) return null;
    const dx = aim.x - caster.x;
    const dy = aim.y - caster.y;
    return Math.hypot(dx, dy) > 1e-6 ? { x: dx, y: dy } : null;
}

export const SINGULARITY_DESCRIPTION = 'Focus gravitational disturbances to create a micro black hole, then launch it.';
export const SINGULARITY_AIM_LABEL = 'Direction';

const SINGULARITY_IMAGE = `<svg width="64" height="64" xmlns="http://www.w3.org/2000/svg">
  <defs>
    <radialGradient id="singularityHalo" cx="0.5" cy="0.5" r="0.5">
      <stop offset="45%" stop-color="#a855f7" stop-opacity="0.9"/>
      <stop offset="100%" stop-color="#6b21a8" stop-opacity="0"/>
    </radialGradient>
  </defs>
  <circle cx="32" cy="32" r="28" fill="url(#singularityHalo)"/>
  <ellipse cx="32" cy="32" rx="25" ry="8" fill="none" stroke="#c084fc" stroke-width="2" opacity="0.8" transform="rotate(-20 32 32)"/>
  <circle cx="32" cy="32" r="13" fill="#07030d" stroke="#a855f7" stroke-width="2.5"/>
</svg>`;

export const SingularityAbility_0907 = defineAbility({
    id: CARD_ID,
    name: 'Singularity',
    flavorText: 'A pinprick of night that drinks the light around it.',
    image: SINGULARITY_IMAGE,
    resourceCost: { resourceId: 'gravity', amount: SINGULARITY_GRAVITY_COST },
    rechargeTurns: 1,
    maxUses: MAX_USES,
    recoveries: [{ chargeType: 'roundCharge', chargesPerRecovery: 1, usesRecovered: SINGULARITY_USES_PER_ROUND }],
    prefireTime: SINGULARITY_PREFIRE_TIME,
    abilityTimings: [
        {
            id: 'windup',
            start: 0,
            end: SINGULARITY_PREFIRE_TIME,
            abilityPhase: AbilityPhase.Windup,
            castBehaviours: [gravitySpellCircle(SINGULARITY_SPELL_CIRCLE_INTENSITY)],
        },
        {
            id: 'launch',
            start: SINGULARITY_PREFIRE_TIME,
            end: LAUNCH_END,
            abilityPhase: AbilityPhase.Active,
            doNotRefund: true,
            targetDef: {
                kind: 'select',
                label: SINGULARITY_AIM_LABEL,
                hitbox: nullHitbox,
                filter: 'any',
                allowMiss: true,
                // Aim as the charge ends, then the orb leaves along it.
                pickAtEntry: true,
            },
            behaviour: CastBehaviours.ProjectileLaunch()
                .withProjectileType(SINGULARITY_PROJECTILE_TYPE)
                .withSpeed(SINGULARITY_SPEED)
                .withMaxRange(SINGULARITY_RANGE)
                .withTravelFullRange()
                .withSpawnAtCasterEdge()
                .withRadiusOverFlight(SINGULARITY_START_RADIUS, SINGULARITY_END_RADIUS)
                .withBaseDamage(SINGULARITY_DAMAGE)
                .withHitPolicy({
                    damagingHits: SINGULARITY_MAX_HITS,
                    // Past its fifth hit it keeps drifting and only knocks enemies back.
                    overflow: 'knockbackOnly',
                    knockback: { tier: SINGULARITY_KNOCKBACK_TIER, direction: { kind: 'travel' } },
                })
                .withGravityWell({
                    reachBeyondRadius: SINGULARITY_PULL_REACH,
                    pulseIntervalSec: SINGULARITY_PULL_INTERVAL,
                    nudgeDistances: SINGULARITY_PULL_NUDGES,
                    nudgeDurationSec: SINGULARITY_PULL_NUDGE_DURATION,
                    pulseDamage: SINGULARITY_PULL_DAMAGE,
                    // Each pulse reaches only the nearest few enemies.
                    maxTargetsPerPulse: SINGULARITY_PULSE_MAX_TARGETS,
                    // A unit it hits is knocked away, then let go: the pull never drags it back in, but its
                    // remaining pulses still hurt.
                    releaseOnHit: true,
                }),
        },
        {
            id: 'cooldown',
            start: LAUNCH_END,
            end: CAST_END,
            abilityPhase: AbilityPhase.Cooldown,
        },
    ],
    targets: [],
    windupMovement: 'heavy',
    windupMovementUntil: CAST_END,
    clearMovementOnComplete: true,
    aiSettings: { minRange: 0, maxRange: SINGULARITY_RANGE },

    getRange(_caster: Unit): { minRange: number; maxRange: number } {
        return { minRange: 0, maxRange: SINGULARITY_RANGE };
    },

    getTooltipText(): string[] {
        return [
            SINGULARITY_DESCRIPTION,
            `It drifts slowly, dealing {${SINGULARITY_DAMAGE}} damage to the first {${SINGULARITY_MAX_HITS}} enemies it touches`,
            `Pulses up to {${SINGULARITY_PULL_NUDGES.length}} times on each nearby enemy, dealing {${SINGULARITY_PULL_DAMAGE}} damage and tugging it toward the orb. Each pulse affects at most {${SINGULARITY_PULSE_MAX_TARGETS}} enemies`,
        ];
    },

    /**
     * The cast animation: the orb forms inside the caster and grows to full size over the windup. If the aim is
     * already known (picked with the order) it grows out toward it; if it is picked at the end of the windup it
     * grows on the caster's centre. While the owner is picking, the targeting preview draws the held orb instead
     * (shifted out toward the cursor), so it is skipped here for them; other viewers keep it centred.
     */
    renderActivePreview(gr, caster, activeAbility, gameTime, engine): void {
        const active = activeAbility as ActiveAbility;
        const elapsed = getCastElapsedAt(active, gameTime);
        const aiming = active.awaitingPickLabel === SINGULARITY_AIM_LABEL || active.pendingSelectGate !== undefined;
        if (elapsed >= SINGULARITY_PREFIRE_TIME && !aiming) return;
        if (aiming && engine?.getLocalPlayerUnit?.()?.id === caster.id) return;
        paintHeldOrb(gr, singularityHeldOrb(caster, knownAimDirection(caster, active, engine), windupGrow(elapsed)), gameTime);
    },

    renderTargetingPreviewSelectedTargets(gr, caster, _targets, mouseWorld): void {
        gr.clear();
        const dx = mouseWorld.x - caster.x;
        const dy = mouseWorld.y - caster.y;
        const len = Math.hypot(dx, dy);
        if (len < 1e-6) return;
        const dirX = dx / len;
        const dirY = dy / len;
        // Held in front of the caster, turned toward the cursor, at full size: what is about to be launched.
        paintHeldOrb(gr, singularityHeldOrb(caster, { x: dirX, y: dirY }, 1), performance.now() / 1000);
        const start = { x: caster.x + dirX * caster.radius, y: caster.y + dirY * caster.radius };
        const end = { x: start.x + dirX * SINGULARITY_RANGE, y: start.y + dirY * SINGULARITY_RANGE };
        gr.moveTo(start.x, start.y);
        gr.lineTo(end.x, end.y);
        gr.stroke({ color: GRAVITY_VIOLET, alpha: 0.45, width: 1 });
        // The orb at launch (with its pull reach) and where it ends, half the size.
        gr.circle(start.x, start.y, SINGULARITY_START_RADIUS);
        gr.stroke({ color: GRAVITY_VIOLET, alpha: 0.4, width: 2 });
        gr.circle(start.x, start.y, SINGULARITY_START_RADIUS + SINGULARITY_PULL_REACH);
        gr.stroke({ color: GRAVITY_VIOLET, alpha: 0.15, width: 1 });
        gr.circle(end.x, end.y, SINGULARITY_END_RADIUS);
        gr.stroke({ color: GRAVITY_VIOLET, alpha: 0.3, width: 1.5 });
    },
});

export const SingularityCard_0907: CardDef = {
    abilityId: CARD_ID,
};
