/**
 * Lay Hands — a Punch with a tripled lunge that also throws the nearest light emitter at the target.
 *
 * The emitter is locked when the cast begins (nearest reachable emitter in the 5×5 around the
 * caster, the same definition Devour Light uses) and stored in the caster's ability note. At the
 * punch's impact the emitter is consumed and becomes a small light projectile that flies from where it
 * stood toward the clicked target, even if the punch missed. It hits the first enemy in its way.
 * If the emitter is gone by then, the projectile still leaves from the frozen position.
 *
 * Timings mirror Punch: 0.0–0.2 windup (lunge), 0.2–0.4 strike, 0.4–1.2 cooldown.
 */

import type { AbilityRecoveryRule, AbilityStatic, IAbilityPreviewGraphics } from '../../../abilities/Ability';
import { defineMeleeStrike } from '../../../abilities/archetypes/defineMeleeStrike';
import type { AbilityTimingInterval } from '../../../abilities/abilityTimings';
import { CastBehaviours } from '../../../abilities/CastBehaviours';
import type { CastBehaviourBaseContext, CastBehaviourTickContext } from '../../../abilities/castBehaviourTypes';
import { getDirectionFromTo } from '../../../abilities/targetHelpers';
import { findMeleeAimPixelInTargets } from '../../../abilities/targeting';
import { REACH_5X5_HALF_EXTENT, type Deployable } from '../../../game/deployables/Deployable';
import { isAbilityNote } from '../../../game/AbilityNote';
import type { Unit } from '../../../game/units/Unit';
import type { EngineContext } from '../../../game/EngineContext';
import { PROJECTILE_PARTICLE_TRAIL_PRESETS } from '../../../game/effects/projectileParticleTrails';
import { LIGHT_ORB_PROJECTILE_TYPE } from '../../../game/projectiles/projectile_defs/glowOrbDef';
import { type CardDef } from '../../types';
import {
    LAY_HANDS_ABILITY_ID,
    LAY_HANDS_ACTIVE,
    LAY_HANDS_COLOR,
    LAY_HANDS_COOLDOWN,
    LAY_HANDS_IMPACT_AT,
    LAY_HANDS_LIGHT_DAMAGE,
    LAY_HANDS_LIGHT_RADIUS,
    LAY_HANDS_LIGHT_RANGE,
    LAY_HANDS_LIGHT_SPEED,
    LAY_HANDS_LUNGE_DISTANCE,
    LAY_HANDS_MAX_USES,
    LAY_HANDS_PUNCH_DAMAGE,
    LAY_HANDS_RANGE,
    LAY_HANDS_THICKNESS,
    LAY_HANDS_WINDUP,
} from './0806Constants';
import { spawnLayHandsGather, type LayHandsVfxEngine } from './0806Vfx';
import { LAY_HANDS_SPELL_CIRCLE_INTENSITY, lightSpellCircle } from '../lightSpellCircle';

const CARD_ID = LAY_HANDS_ABILITY_ID;
/** Literal form of the id for the typed ability-note map (asserted equal in the test). */
const NOTE_ID = '0806' as const;
const RECOVERIES: AbilityRecoveryRule[] = [
    { chargeType: 'staminaCharge', chargesPerRecovery: 1, usesRecovered: 1 },
];

const LAY_HANDS_IMAGE = `<svg width="64" height="64" viewBox="0 0 64 64" xmlns="http://www.w3.org/2000/svg">
  <defs>
    <radialGradient id="layHandsGlow" cx="0.5" cy="0.5" r="0.6">
      <stop offset="0%" stop-color="#fffbe6"/>
      <stop offset="55%" stop-color="#ffe066"/>
      <stop offset="100%" stop-color="#7a5a10" stop-opacity="0.9"/>
    </radialGradient>
  </defs>
  <circle cx="32" cy="32" r="22" fill="url(#layHandsGlow)" stroke="#facc15" stroke-width="3"/>
  <rect x="23" y="26" width="18" height="12" rx="3" ry="3" fill="#fff8d0" stroke="#7a5a10" stroke-width="1.8"/>
  <path d="M32 8 L32 16 M14 20 L20 24 M50 20 L44 24" stroke="#fffbe6" stroke-width="2" stroke-linecap="round"/>
</svg>`;

type Point = { x: number; y: number };
type DeployableEngine = Pick<EngineContext, 'findDeployables' | 'consumeDeployable'>;

/**
 * The single emitter query shared by lock and preview (they must agree): own-team light
 * emitters in the caster's 5x5, nearest-first. Returns the nearest, or null.
 */
function findNearestEmitter(engine: unknown, caster: Unit): Deployable | null {
    const eng = engine as Partial<DeployableEngine> | undefined;
    if (!eng?.findDeployables) return null;
    return (
        eng.findDeployables({
            castingTeam: caster.teamId,
            near: { x: caster.x, y: caster.y },
            halfExtent: REACH_5X5_HALF_EXTENT,
            tags: ['lightEmitter'],
        })[0] ?? null
    );
}

/** Windup start: lock the nearest reachable emitter into the cast note and draw its light inward. */
function lockEmitter(ctx: CastBehaviourTickContext): void {
    const emitter = findNearestEmitter(ctx.engine, ctx.caster);
    ctx.caster.setAbilityNote({
        abilityId: NOTE_ID,
        abilityNote: { emitterId: emitter?.id ?? null, x: emitter?.x ?? 0, y: emitter?.y ?? 0 },
    });
    if (emitter) {
        spawnLayHandsGather(ctx.engine as unknown as LayHandsVfxEngine, emitter);
    }
}

/**
 * The locked emitter re-resolved by id (same team + tag filter as the lock; no reach limit, since the
 * lunge may have carried the caster away). `emitter` is null once it is gone; `at` is then the frozen
 * position. Null when the cast locked nothing.
 */
function lockedLight(ctx: CastBehaviourBaseContext): { emitter: Deployable | null; at: Point } | null {
    const note = ctx.caster.abilityNote;
    if (!isAbilityNote(note, NOTE_ID) || note.abilityNote.emitterId == null) return null;
    const { emitterId, x, y } = note.abilityNote;
    const eng = ctx.engine as unknown as Partial<DeployableEngine>;
    const emitter = eng.findDeployables?.({
        castingTeam: ctx.caster.teamId,
        near: { x, y },
        tags: ['lightEmitter'],
    }).find((d) => d.id === emitterId) ?? null;
    return { emitter, at: emitter ? { x: emitter.x, y: emitter.y } : { x, y } };
}

/** The clicked target: the picked unit where it stands now, else the clicked point. */
function clickedPoint(ctx: CastBehaviourBaseContext): Point | null {
    const picked = ctx.target?.type === 'unit' && ctx.target.unitId ? ctx.engine.getUnit(ctx.target.unitId) : undefined;
    return picked ? { x: picked.x, y: picked.y } : findMeleeAimPixelInTargets(ctx.allTargets);
}

/** Unit direction from the locked light to the clicked target; null (no launch) without a light or a heading. */
function lightHeading(ctx: CastBehaviourBaseContext): Point | null {
    const light = lockedLight(ctx);
    const to = clickedPoint(ctx);
    if (!light || !to) return null;
    const { dirX, dirY, dist } = getDirectionFromTo(light.at.x, light.at.y, to.x, to.y);
    return dist > 0 ? { x: dirX, y: dirY } : null;
}

/** Strike impact, right after the launch: the emitter became the projectile, so it leaves the map. */
function consumeLight(ctx: CastBehaviourTickContext): void {
    const emitter = lockedLight(ctx)?.emitter;
    if (emitter) (ctx.engine as unknown as Partial<DeployableEngine>).consumeDeployable?.(emitter);
}

/** Preview: the emitter that would lock, and the path its light would fly toward the aim. */
function drawLayHandsPreviewExtras(
    gr: IAbilityPreviewGraphics,
    { caster, aim, engine }: { caster: Unit; aim: Point; engine: unknown },
): void {
    const half = REACH_5X5_HALF_EXTENT;
    // Faint 5×5 reach square around the caster.
    gr.moveTo(caster.x - half, caster.y - half);
    gr.lineTo(caster.x + half, caster.y - half);
    gr.lineTo(caster.x + half, caster.y + half);
    gr.lineTo(caster.x - half, caster.y + half);
    gr.lineTo(caster.x - half, caster.y - half);
    gr.stroke({ color: LAY_HANDS_COLOR, width: 1, alpha: 0.2 });

    const emitter = findNearestEmitter(engine, caster);
    if (!emitter) return;
    const { dirX, dirY, dist } = getDirectionFromTo(emitter.x, emitter.y, aim.x, aim.y);
    if (dist > 0) {
        gr.moveTo(emitter.x, emitter.y);
        gr.lineTo(emitter.x + dirX * LAY_HANDS_LIGHT_RANGE, emitter.y + dirY * LAY_HANDS_LIGHT_RANGE);
        gr.stroke({ color: LAY_HANDS_COLOR, width: LAY_HANDS_LIGHT_RADIUS * 2, alpha: 0.15 });
        gr.moveTo(emitter.x, emitter.y);
        gr.lineTo(aim.x, aim.y);
        gr.stroke({ color: LAY_HANDS_COLOR, width: 2, alpha: 0.6 });
    }
    // Locked marker on the emitter itself.
    gr.circle(emitter.x, emitter.y, 8);
    gr.stroke({ color: 0xffffff, width: 2, alpha: 0.95 });
}

const base = defineMeleeStrike({
    melee: false,
    id: CARD_ID,
    name: 'Lay Hands',
    image: LAY_HANDS_IMAGE,
    resourceCost: null,
    rechargeTurns: 1,
    maxUses: LAY_HANDS_MAX_USES,
    recoveries: RECOVERIES,
    damage: LAY_HANDS_PUNCH_DAMAGE,
    range: LAY_HANDS_RANGE,
    thickness: LAY_HANDS_THICKNESS,
    impactType: 'punch',
    impactAt: LAY_HANDS_IMPACT_AT,
    forwardDistance: 12,
    backwardDistance: 0,
    windupDuration: LAY_HANDS_WINDUP,
    activeDuration: LAY_HANDS_ACTIVE,
    cooldownDuration: LAY_HANDS_COOLDOWN,
    windupMovement: 'stopped',
    windupMovementUntil: LAY_HANDS_WINDUP + LAY_HANDS_ACTIVE,
    lunge: { distance: LAY_HANDS_LUNGE_DISTANCE },
    aiMaxRange: LAY_HANDS_RANGE + LAY_HANDS_LUNGE_DISTANCE,

    getTooltipText(): string[] {
        return [
            `Deal {{DAMAGE}} damage, and the nearest light emitter flies at the target for {${LAY_HANDS_LIGHT_DAMAGE}} damage`,
        ];
    },
});

const LAUNCH_AT = `${LAY_HANDS_IMPACT_AT * 100}%` as const;

const launchLight = CastBehaviours.ProjectileLaunch()
    .withProjectileType(LIGHT_ORB_PROJECTILE_TYPE)
    .withParticleTrail(PROJECTILE_PARTICLE_TRAIL_PRESETS.themedMotes('light'))
    .withSpeed(LAY_HANDS_LIGHT_SPEED)
    .withRadius(LAY_HANDS_LIGHT_RADIUS)
    .withMaxRange(LAY_HANDS_LIGHT_RANGE)
    .withBaseDamage(LAY_HANDS_LIGHT_DAMAGE)
    .withModifiers(['stopsAtWalls'])
    .withOrigin((ctx) => lockedLight(ctx)?.at ?? ctx.caster)
    .withDirection(lightHeading);

export const LayHandsAbility: AbilityStatic = {
    ...base,
    abilityTimings: (base.abilityTimings ?? []).map((entry) => {
        const timing = entry as AbilityTimingInterval;
        if (timing.id === 'windup') {
            return {
                ...timing,
                castBehaviours: [
                    { timingStart: 'start' as const, behaviour: CastBehaviours.Instant(lockEmitter) },
                    lightSpellCircle(LAY_HANDS_SPELL_CIRCLE_INTENSITY),
                ],
            };
        }
        if (timing.id === 'strike' && timing.behaviour && timing.targetDef?.kind === 'select') {
            return {
                ...timing,
                targetDef: { ...timing.targetDef, renderPreviewExtras: drawLayHandsPreviewExtras },
                castBehaviours: [
                    { timingStart: 'start' as const, timingEnd: 'end' as const, behaviour: timing.behaviour },
                    // Launch before consuming: both read the emitter's live position.
                    { timingStart: LAUNCH_AT, behaviour: launchLight },
                    { timingStart: LAUNCH_AT, behaviour: CastBehaviours.Instant(consumeLight) },
                ],
            };
        }
        return entry;
    }),
};

export const LayHandsCard: CardDef = {
    abilityId: CARD_ID,
};
