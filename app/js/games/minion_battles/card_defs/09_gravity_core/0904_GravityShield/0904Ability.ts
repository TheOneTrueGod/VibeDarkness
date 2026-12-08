/**
 * Gravity Shield — wrap an ally in a short-lived crush of compressed space.
 *
 * Point-and-click peel: pick a nearby ally (including yourself) and grant a Constant Shield
 * (`buffs/constantShield.ts`) for `GRAVITY_SHIELD_DURATION_SECONDS`: it refills to `GRAVITY_SHIELD_FLOOR`
 * after every hit, so each hit is reduced by that much, until `GRAVITY_SHIELD_MAX_HITS` absorbs or the time ends.
 * Each of the first `GRAVITY_SHIELD_REFUND_BLOCKS` attacks the shield absorbs returns some Gravity to the caster (ON_BLOCK_SUCCESS fired
 * by the sourced ShieldBuff), with a faint Gravity spell circle flashed on the caster.
 *
 * Research: `shieldFlat` raises the floor, `shieldHitsFlat` the hit limit, `resourceGainFlat` the refund
 * (added by the `grantResource` effect itself), and `triggerCapFlat` how many blocks refund (the event's `maxTriggers`).
 */

import { AbilityEventType } from '../../../abilities/Ability';
import { AbilityPhase } from '../../../abilities/abilityTimings';
import { CastBehaviours } from '../../../abilities/CastBehaviours';
import { defineAbility } from '../../../abilities/defineAbility';
import { spawnCasterChargeUpEffect } from '../../../abilities/casterChargeUpVisual';
import { getAbilityModifier } from '../../../abilities/abilityModifierHelpers';
import { getCasterAbilityModifier, getShieldMaxHits, getShieldValue } from '../../../abilities/abilityModifierScales';
import { createConstantShield } from '../../../buffs/constantShield';
import { Effect } from '../../../game/effects/Effect';
import type { EngineContext } from '../../../game/EngineContext';
import type { Unit } from '../../../game/units/Unit';
import type { ActiveAbility, ResolvedTarget } from '../../../game/types';
import { unitRangeHitbox } from '../../../hitboxes';
import { AbilityGroupId, formatGroupId } from '../../AbilityGroupId';
import { type CardDef } from '../../types';
import { GRAVITY_VIOLET } from '../../../game/effect_defs/aoeEffects';
import { ResourceId } from '../../../resources/resourceIds';
import {
    GRAVITY_INVERSION_SHOCKWAVE_COLORS,
    GRAVITY_SHIELD_ACTIVE_DURATION,
    GRAVITY_SHIELD_COOLDOWN_DURATION,
    GRAVITY_SHIELD_DURATION_SECONDS,
    GRAVITY_SHIELD_BLOCK_GRAVITY_REFUND,
    GRAVITY_SHIELD_FLOOR,
    GRAVITY_SHIELD_MAX_HITS,
    GRAVITY_SHIELD_IMPACT_SHOCKWAVE_SCALE,
    GRAVITY_SHIELD_MAX_RANGE,
    GRAVITY_SHIELD_PREFIRE_TIME,
    GRAVITY_SHIELD_REFUND_BLOCKS,
    GRAVITY_SHIELD_TARGET_LABEL,
    GRAVITY_SHIELD_SPELL_CIRCLE_INTENSITY,
} from '../gravityConstants';
import { GRAVITY_GAIN_SPELL_CIRCLE, GRAVITY_SHIELD_PARTICLE_AURA, gravitySpellCircle } from '../gravitySpellCircle';
import { getAbilityTheme } from '../../../themes/abilityTheme';

const CARD_ID = `${formatGroupId(AbilityGroupId.Gravity)}04`;
const MAX_USES = 1;
const HOWL_SHOCKWAVE_EFFECT_TYPE = 'HowlShockwave';

// The Gravity theme's primary, the same purple as Force Push's aim.
const GRAVITY_SHIELD_HITBOX = unitRangeHitbox(GRAVITY_SHIELD_MAX_RANGE, 0, true, {
    color: getAbilityTheme(CARD_ID).primaryNum,
});
const GRAVITY_SHIELD_CAST_END = GRAVITY_SHIELD_PREFIRE_TIME + GRAVITY_SHIELD_ACTIVE_DURATION + GRAVITY_SHIELD_COOLDOWN_DURATION;

const GRAVITY_SHIELD_IMAGE = `<svg width="64" height="64" xmlns="http://www.w3.org/2000/svg">
  <defs>
    <radialGradient id="gsGlow" cx="0.5" cy="0.4" r="0.65">
      <stop offset="0%" stop-color="#c084fc"/>
      <stop offset="55%" stop-color="#a855f7"/>
      <stop offset="100%" stop-color="#1e1033" stop-opacity="0.9"/>
    </radialGradient>
  </defs>
  <path d="M32 8 L50 16 L50 32 C50 46 42 54 32 58 C22 54 14 46 14 32 L14 16 Z"
        fill="url(#gsGlow)" stroke="#c084fc" stroke-width="2.5" opacity="0.95"/>
  <circle cx="32" cy="30" r="8" fill="#1e1033" opacity="0.85"/>
  <circle cx="32" cy="30" r="3" fill="#a855f7"/>
</svg>`;

function spawnGravityShieldImpact(engine: EngineContext, position: { x: number; y: number }): void {
    engine.addEffect(new Effect({
        x: position.x,
        y: position.y,
        duration: 0.4,
        effectType: HOWL_SHOCKWAVE_EFFECT_TYPE,
        effectData: {
            colors: [...GRAVITY_INVERSION_SHOCKWAVE_COLORS],
            scale: GRAVITY_SHIELD_IMPACT_SHOCKWAVE_SCALE,
        },
    }));
}

export const GravityShieldAbility = defineAbility({
    id: CARD_ID,
    name: 'Gravity Shield',
    flavorText: 'You pull the air tight around them, heavy enough to turn a blade.',
    image: GRAVITY_SHIELD_IMAGE,
    // Free (GRAVITY_SHIELD_GRAVITY_COST is 0), so the card shows no Gravity cost.
    resourceCost: null,
    rechargeTurns: 1,
    maxUses: MAX_USES,
    recoveries: [{ chargeType: 'roundCharge', chargesPerRecovery: 1, usesRecovered: 1 }],
    prefireTime: GRAVITY_SHIELD_PREFIRE_TIME,
    aiSettings: { minRange: 0, maxRange: GRAVITY_SHIELD_MAX_RANGE },
    clearMovementOnComplete: true,
    abilityTimings: [
        {
            id: 'windup',
            start: 0,
            end: GRAVITY_SHIELD_PREFIRE_TIME,
            abilityPhase: AbilityPhase.Windup,
            castBehaviours: [gravitySpellCircle(GRAVITY_SHIELD_SPELL_CIRCLE_INTENSITY)],
        },
        {
            id: 'active',
            start: GRAVITY_SHIELD_PREFIRE_TIME,
            end: GRAVITY_SHIELD_PREFIRE_TIME + GRAVITY_SHIELD_ACTIVE_DURATION,
            abilityPhase: AbilityPhase.Active,
            tags: ['juggernaut'] as const,
            doNotRefund: true,
            targetDef: {
                kind: 'select',
                label: GRAVITY_SHIELD_TARGET_LABEL,
                hitbox: GRAVITY_SHIELD_HITBOX,
                filter: 'ally',
                allowMiss: false,
                includeSelf: true,
            },
            behaviour: CastBehaviours.Instant((ctx) => {
                const eng = ctx.engine as EngineContext;
                const targetUnit = ctx.target.type === 'unit' && ctx.target.unitId
                    ? eng.getUnit(ctx.target.unitId)
                    : null;
                if (!targetUnit?.isAlive()) return;

                const mod = getCasterAbilityModifier(ctx.caster, CARD_ID);
                targetUnit.addBuff(
                    createConstantShield({
                        floor: getShieldValue(GRAVITY_SHIELD_FLOOR, mod),
                        seconds: GRAVITY_SHIELD_DURATION_SECONDS,
                        maxHits: getShieldMaxHits(GRAVITY_SHIELD_MAX_HITS, mod),
                        gameTime: eng.gameTime,
                        theme: 'gravity',
                        source: { unitId: ctx.caster.id, abilityId: CARD_ID },
                        particleAura: GRAVITY_SHIELD_PARTICLE_AURA,
                    }),
                    eng.gameTime,
                    eng.roundNumber,
                    eng.eventBus,
                );
                spawnGravityShieldImpact(eng, { x: targetUnit.x, y: targetUnit.y });
            }),
        },
        {
            id: 'cooldown',
            start: GRAVITY_SHIELD_PREFIRE_TIME + GRAVITY_SHIELD_ACTIVE_DURATION,
            end: GRAVITY_SHIELD_CAST_END,
            abilityPhase: AbilityPhase.Cooldown,
        },
    ],
    targets: [],
    windupMovement: 'heavy',
    windupMovementUntil: GRAVITY_SHIELD_CAST_END,

    abilityEvents: {
        // Fired by the ShieldBuff (not the cast), so `maxTriggers` counts per shield.
        [AbilityEventType.ON_BLOCK_SUCCESS]: [
            {
                conditions: [{ type: 'maxTriggers', count: GRAVITY_SHIELD_REFUND_BLOCKS }],
                effects: [{
                    type: 'grantResource',
                    resourceId: ResourceId.Gravity,
                    amount: GRAVITY_SHIELD_BLOCK_GRAVITY_REFUND,
                    spellCircle: GRAVITY_GAIN_SPELL_CIRCLE,
                }],
            },
        ],
    },

    getRange(_caster: Unit): { minRange: number; maxRange: number } {
        return { minRange: 0, maxRange: GRAVITY_SHIELD_MAX_RANGE };
    },

    beginActiveCast(engine: unknown, caster: Unit, _targets: ResolvedTarget[], _active: ActiveAbility): void {
        spawnCasterChargeUpEffect(
            engine as { addEffect(effect: Effect): void },
            caster,
            GRAVITY_SHIELD_PREFIRE_TIME + GRAVITY_SHIELD_ACTIVE_DURATION,
            { color: GRAVITY_VIOLET },
        );
    },

    getTooltipText(gameState?: unknown): string[] {
        const mod = getAbilityModifier(gameState, undefined, CARD_ID);
        const floor = getShieldValue(GRAVITY_SHIELD_FLOOR, mod);
        const hits = getShieldMaxHits(GRAVITY_SHIELD_MAX_HITS, mod);
        const refund = GRAVITY_SHIELD_BLOCK_GRAVITY_REFUND + (mod.resourceGainFlat ?? 0);
        const refundBlocks = GRAVITY_SHIELD_REFUND_BLOCKS + (mod.triggerCapFlat ?? 0);
        return [
            `Give an ally a {Constant Shield} of {${floor}} for {${hits}} hits or {${GRAVITY_SHIELD_DURATION_SECONDS}}s`,
            refundBlocks > 1
                ? `The first {${refundBlocks}} times it absorbs an attack, gain {${refund}} Gravity each time`
                : `The first time it absorbs an attack, gain {${refund}} Gravity`,
        ];
    },
});

export const GravityShieldCard: CardDef = {
    abilityId: CARD_ID,
};
