/**
 * Gravity Locus — deploys a gravity field at a point that nudges nearby enemies.
 *
 * The cast itself is short (~1s); the field is carried by GravityLocusFieldBuff on the
 * caster and keeps pulsing for GRAVITY_LOCUS_FIELD_DURATION seconds after the cast.
 * Push mode repels enemies from the locus; Pull mode draws them inward (stopping at the center).
 * Uses non-interrupting nudges — enemy windups are unaffected. Enemies inside the field
 * also take GRAVITY_LOCUS_FIELD_TOTAL_DAMAGE spread across the field's pulses.
 */

import { AbilityPhase } from '../../../abilities/abilityTimings';
import { CastBehaviours } from '../../../abilities/CastBehaviours';
import type { CastBehaviourTickContext } from '../../../abilities/castBehaviourTypes';
import { nullHitbox } from '../../../hitboxes';
import { type CardDef } from '../../types';
import { AbilityGroupId, formatGroupId } from '../../AbilityGroupId';
import { defineAbility } from '../../../abilities/defineAbility';
import { createMovementPenaltyStates } from '../../../abilities/shieldHelpers';
import type { Unit } from '../../../game/units/Unit';
import type { ResolvedTarget } from '../../../game/types';
import type { EngineContext } from '../../../game/EngineContext';
import { GravityLocusFieldBuff, type GravityLocusRepulseConfig } from '../../../buffs/GravityLocusFieldBuff';
import {
    GRAVITY_ABILITY_MODE_LABELS,
    GRAVITY_ABILITY_MODE_PULL,
    GRAVITY_ABILITY_MODE_PUSH,
    GRAVITY_CAST_MOVE_MULT,
    GRAVITY_LOCUS_CAST_ACTIVE_DURATION,
    GRAVITY_LOCUS_COOLDOWN_DURATION,
    GRAVITY_LOCUS_FIELD_DAMAGE_PER_TICK,
    GRAVITY_LOCUS_FIELD_TOTAL_DAMAGE,
    GRAVITY_LOCUS_FIELD_DURATION,
    GRAVITY_LOCUS_FIELD_RADIUS,
    GRAVITY_LOCUS_GRAVITY_COST,
    GRAVITY_LOCUS_MAX_RANGE,
    GRAVITY_LOCUS_PREFIRE_TIME,
    GRAVITY_LOCUS_SPELL_CIRCLE_INTENSITY,
} from '../gravityConstants';
import { gravitySpellCircle } from '../gravitySpellCircle';
import { GRAVITY_VIOLET } from '../../../game/effect_defs/aoeEffects';
import { getAbilityModifier } from '../../../abilities/abilityModifierHelpers';

const CARD_ID = `${formatGroupId(AbilityGroupId.Gravity)}01`;
const MAX_USES = 1;
const LOCUS_CAST_END = GRAVITY_LOCUS_PREFIRE_TIME + GRAVITY_LOCUS_CAST_ACTIVE_DURATION + GRAVITY_LOCUS_COOLDOWN_DURATION;

const GRAVITY_LOCUS_IMAGE = `<svg width="64" height="64" xmlns="http://www.w3.org/2000/svg">
  <defs>
    <radialGradient id="locusCore" cx="0.5" cy="0.5" r="0.5">
      <stop offset="0%" stop-color="#c084fc"/>
      <stop offset="50%" stop-color="#a855f7"/>
      <stop offset="100%" stop-color="#6b21a8" stop-opacity="0.0"/>
    </radialGradient>
  </defs>
  <circle cx="32" cy="32" r="26" fill="url(#locusCore)" opacity="0.9"/>
  <circle cx="32" cy="32" r="10" fill="#1e1033" opacity="0.85"/>
  <circle cx="32" cy="32" r="4" fill="#a855f7"/>
</svg>`;

function getPixelTargetPosition(
    targets: ResolvedTarget[],
    index: number = 0,
): { x: number; y: number } | null {
    const target = targets[index];
    if (!target || target.type !== 'pixel' || !target.position) return null;
    return target.position;
}

/** Adds the Gravity Locus field buff to the caster at the picked point, with the ability's mode and modifiers. */
function deployLocusField(ctx: CastBehaviourTickContext): void {
    const locus = getPixelTargetPosition(ctx.allTargets, 0);
    if (!locus) return;

    const engine = ctx.engine as unknown as EngineContext;
    const mod = ctx.caster.abilityModifiers[CARD_ID] ?? {};
    const duration = GRAVITY_LOCUS_FIELD_DURATION * (mod.durationMult ?? 1);
    const repulse: GravityLocusRepulseConfig | undefined = mod.addTags?.includes('GravityRepulse')
        ? { explosionDamage: mod.explosionDamageFlat ?? 0, knockbackTier: mod.knockbackTier ?? 1 }
        : undefined;

    ctx.caster.addBuff(
        new GravityLocusFieldBuff(
            locus,
            ctx.abilityMode ?? GRAVITY_ABILITY_MODE_PULL,
            duration,
            repulse,
            { total: GRAVITY_LOCUS_FIELD_TOTAL_DAMAGE, perTick: GRAVITY_LOCUS_FIELD_DAMAGE_PER_TICK },
        ),
        engine.gameTime,
        engine.roundNumber,
        engine.eventBus,
    );
}

export const GravityLocusAbility = defineAbility({
    id: CARD_ID,
    name: 'Gravity Locus',
    flavorText: 'You tie the pull to one spot on the ground and let it work.',
    image: GRAVITY_LOCUS_IMAGE,
    resourceCost: { resourceId: 'gravity', amount: GRAVITY_LOCUS_GRAVITY_COST },
    rechargeTurns: 1,
    maxUses: MAX_USES,
    recoveries: [{ chargeType: 'roundCharge', chargesPerRecovery: 1, usesRecovered: 1 }],
    prefireTime: GRAVITY_LOCUS_PREFIRE_TIME,
    abilityModes: {
        modes: [GRAVITY_ABILITY_MODE_PUSH, GRAVITY_ABILITY_MODE_PULL],
        defaultMode: GRAVITY_ABILITY_MODE_PULL,
        modeLabels: GRAVITY_ABILITY_MODE_LABELS,
        modeDescriptions: {
            [GRAVITY_ABILITY_MODE_PULL]: 'Pull enemies towards the center',
            [GRAVITY_ABILITY_MODE_PUSH]: 'Push enemies from the center',
        },
    },
    abilityTimings: [
        {
            id: 'windup',
            start: 0,
            end: GRAVITY_LOCUS_PREFIRE_TIME,
            abilityPhase: AbilityPhase.Windup,
            castBehaviours: [gravitySpellCircle(GRAVITY_LOCUS_SPELL_CIRCLE_INTENSITY)],
        },
        {
            id: 'active',
            start: GRAVITY_LOCUS_PREFIRE_TIME,
            end: GRAVITY_LOCUS_PREFIRE_TIME + GRAVITY_LOCUS_CAST_ACTIVE_DURATION,
            abilityPhase: AbilityPhase.Active,
            doNotRefund: true,
            // Deploy the field at the picked point as the windup ends. The buff carries the
            // pulses and field visual for GRAVITY_LOCUS_FIELD_DURATION, outliving the cast.
            castBehaviours: [{ timingStart: 'start', behaviour: CastBehaviours.Instant(deployLocusField) }],
            targetDef: {
                kind: 'select',
                label: 'Locus',
                hitbox: nullHitbox,
                filter: 'any',
                allowMiss: true,
            },
        },
        {
            id: 'cooldown',
            start: GRAVITY_LOCUS_PREFIRE_TIME + GRAVITY_LOCUS_CAST_ACTIVE_DURATION,
            end: LOCUS_CAST_END,
            abilityPhase: AbilityPhase.Cooldown,
        },
    ],
    targets: [],
    getAbilityStates: createMovementPenaltyStates(GRAVITY_CAST_MOVE_MULT, LOCUS_CAST_END),
    clearMovementOnComplete: true,
    aiSettings: { minRange: 0, maxRange: GRAVITY_LOCUS_MAX_RANGE },

    getRange(_caster: Unit): { minRange: number; maxRange: number } {
        return { minRange: 0, maxRange: GRAVITY_LOCUS_MAX_RANGE };
    },

    getTooltipText(gameState?: unknown): string[] {
        const mod = getAbilityModifier(gameState, undefined, CARD_ID);
        const duration = GRAVITY_LOCUS_FIELD_DURATION * (mod.durationMult ?? 1);
        const lines = [
            `Create a field for {${duration}}s that pulls or pushes enemies and deals {${GRAVITY_LOCUS_FIELD_TOTAL_DAMAGE}} damage`,
        ];
        if (mod.addTags?.includes('GravityRepulse')) {
            lines.push(
                `Repulse: it bursts at the end for {${mod.explosionDamageFlat ?? 0}} damage and knocks enemies back`,
            );
        }
        return lines;
    },

    renderTargetingPreviewSelectedTargets(gr, caster, _targets, mouseWorld): void {
        gr.clear();
        const dx = mouseWorld.x - caster.x;
        const dy = mouseWorld.y - caster.y;
        const dist = Math.hypot(dx, dy);
        const scale = dist > GRAVITY_LOCUS_MAX_RANGE ? GRAVITY_LOCUS_MAX_RANGE / dist : 1;
        const tx = caster.x + dx * scale;
        const ty = caster.y + dy * scale;

        gr.moveTo(caster.x, caster.y);
        gr.lineTo(tx, ty);
        gr.stroke({ color: GRAVITY_VIOLET, alpha: 0.45, width: 1 });

        gr.circle(tx, ty, GRAVITY_LOCUS_FIELD_RADIUS);
        gr.stroke({ color: GRAVITY_VIOLET, alpha: 0.35, width: 2 });
    },
});

export const GravityLocusCard: CardDef = {
    abilityId: CARD_ID,
};
