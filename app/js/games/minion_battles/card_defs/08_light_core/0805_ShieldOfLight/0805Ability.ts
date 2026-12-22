/**
 * Shield of Light — wrap the caster in a short-lived yellowish absorb shield.
 *
 * A directional block (`defineDirectionalShield`, aimed at cast start) with Create Shield's break-off
 * at half the block. No windup: the block opens on the first frame, while the Light spell circle plays over
 * its first half second. When the block opens it also wraps the caster in the HP shield: same absorb rules
 * as Gravity Shield, full for half a round, then draining over the rest of that round
 * (`shieldHoldThenDrain`). Blinding Flare research adds a darkness-only knockback explosion when the block
 * ends (`ON_CAST_END`): after its full length, or early when it is broken off or interrupted.
 */

import { AbilityEventType } from '../../../abilities/Ability';
import type { AbilityEventRuntimeContext } from '../../../abilities/events';
import { CastBehaviours } from '../../../abilities/CastBehaviours';
import { defineDirectionalShield } from '../../../abilities/archetypes/defineDirectionalShield';
import { WINDUP_MOVEMENT_MULTIPLIERS } from '../../../abilities/windupMovement';
import { spawnCasterChargeUpEffect } from '../../../abilities/casterChargeUpVisual';
import { getAbilityModifier } from '../../../abilities/abilityModifierHelpers';
import { damageEnemiesInCircle } from '../../../abilities/targetHelpers';
import { tryDamageOrBlock } from '../../../abilities/blockingHelpers';
import { spawnGatherLightWindupRing, type EngineWithGatherLight } from '../../../abilities/gatherLightHelpers';
import { ShieldBuff, shieldHoldThenDrain } from '../../../buffs/ShieldBuff';
import { Effect } from '../../../game/effects/Effect';
import type { EngineContext } from '../../../game/EngineContext';
import type { Unit } from '../../../game/units/Unit';
import type { KnockbackSource } from '../../../game/units/unitTypes';
import type { ActiveAbility, ResolvedTarget } from '../../../game/types';
import { SHIELD_OF_LIGHT_SPELL_CIRCLE_INTENSITY, lightSpellCircle } from '../lightSpellCircle';
import { isDarkCreatureCharacterId } from '../../../game/units/unit_defs/unitDef';
import { knockbackCtxFromEngine, tryApplyKnockbackByTier } from '../../../crowdControl/knockbackKeywords';
import { type CardDef } from '../../types';
import {
    LIGHT_SHIELD_BLOCK_DURATION,
    LIGHT_SHIELD_BLOCK_INTERRUPT_AT,
    LIGHT_SHIELD_COLOR,
    LIGHT_SHIELD_COLOR_INNER,
    LIGHT_SHIELD_DURATION_ROUNDS,
    LIGHT_SHIELD_DURATION_SECONDS,
    LIGHT_SHIELD_HOLD_FRACTION,
    LIGHT_SHIELD_FLARE_DAMAGE,
    LIGHT_SHIELD_FLARE_KNOCKBACK_TIER,
    LIGHT_SHIELD_FLARE_RADIUS,
    LIGHT_SHIELD_FLARE_TAG,
    LIGHT_SHIELD_HP,
    LIGHT_SHIELD_LIGHT_COST,
    LIGHT_SHIELD_SPELL_CIRCLE_SECONDS,
    SHIELD_OF_LIGHT_ABILITY_ID,
} from './0805Constants';

const CARD_ID = SHIELD_OF_LIGHT_ABILITY_ID;
const MAX_USES = 1;

const SHIELD_OF_LIGHT_IMAGE = `<svg width="64" height="64" xmlns="http://www.w3.org/2000/svg">
  <defs>
    <radialGradient id="solGlow" cx="0.5" cy="0.4" r="0.65">
      <stop offset="0%" stop-color="#fff8d0"/>
      <stop offset="55%" stop-color="#ffe066"/>
      <stop offset="100%" stop-color="#7a5a10" stop-opacity="0.9"/>
    </radialGradient>
  </defs>
  <path d="M32 8 L50 16 L50 32 C50 46 42 54 32 58 C22 54 14 46 14 32 L14 16 Z"
        fill="url(#solGlow)" stroke="#ffe066" stroke-width="2.5" opacity="0.95"/>
  <circle cx="32" cy="30" r="8" fill="#7a5a10" opacity="0.55"/>
  <circle cx="32" cy="30" r="3" fill="#fff8d0"/>
</svg>`;

function spawnShieldOfLightImpact(engine: EngineContext, position: { x: number; y: number }, radius: number): void {
    engine.addEffect(new Effect({
        x: position.x,
        y: position.y,
        duration: 0.35,
        effectType: 'Explosion',
        effectRadius: radius,
        effectProperties: { radius, color: LIGHT_SHIELD_COLOR, direction: 'expand' },
    }));
}

/** Blinding Flare: knockback explosion, as the block ends, that only hits darkness creatures. */
function applyLightShieldFlare(engine: EngineContext, caster: Unit): void {
    if (!caster.isAlive()) return;
    const mod = caster.abilityModifiers[CARD_ID];
    if (!mod?.addTags?.includes(LIGHT_SHIELD_FLARE_TAG)) return;

    const damage = mod.explosionDamageFlat ?? LIGHT_SHIELD_FLARE_DAMAGE;
    const knockbackTier = mod.knockbackTier ?? LIGHT_SHIELD_FLARE_KNOCKBACK_TIER;
    const center = { x: caster.x, y: caster.y };
    const knockbackSource: KnockbackSource = { unitId: caster.id, abilityId: CARD_ID };
    const knockbackCtx = knockbackCtxFromEngine(engine);

    spawnShieldOfLightImpact(engine, center, LIGHT_SHIELD_FLARE_RADIUS);
    damageEnemiesInCircle({
        engine,
        caster,
        center,
        radius: LIGHT_SHIELD_FLARE_RADIUS,
        damage,
        abilityId: CARD_ID,
        attackType: 'melee',
        onHit: (unit) => {
            if (!isDarkCreatureCharacterId(unit.characterId)) return;
            tryDamageOrBlock(unit, {
                engine,
                gameTime: engine.gameTime,
                eventBus: engine.eventBus,
                attackerX: center.x,
                attackerY: center.y,
                attackerId: caster.id,
                abilityId: CARD_ID,
                damage,
                attackType: 'melee',
            });
            tryApplyKnockbackByTier(unit, knockbackTier, knockbackSource, center.x, center.y, knockbackCtx);
        },
    });
}

function applyShieldOfLightCast(engine: EngineContext, caster: Unit): void {
    const timing = shieldHoldThenDrain(LIGHT_SHIELD_HP, LIGHT_SHIELD_DURATION_SECONDS, LIGHT_SHIELD_HOLD_FRACTION);
    caster.addBuff(
        new ShieldBuff(LIGHT_SHIELD_HP, timing.drainPerSecond, 'light', 0, null, {
            drainDelaySeconds: timing.drainDelaySeconds,
        }),
        engine.gameTime,
        engine.roundNumber,
        engine.eventBus,
    );
    spawnShieldOfLightImpact(engine, { x: caster.x, y: caster.y }, caster.radius + 8);
}

export const ShieldOfLightAbility = defineDirectionalShield({
    id: CARD_ID,
    name: 'Shield of Light',
    image: SHIELD_OF_LIGHT_IMAGE,
    resourceCost: { resourceId: 'light', amount: LIGHT_SHIELD_LIGHT_COST },
    rechargeTurns: 1,
    maxUses: MAX_USES,
    recoveries: [{ chargeType: 'roundCharge', chargesPerRecovery: 1, usesRecovered: 1 }],
    clearMovementOnComplete: true,

    // No windup: the block (aimed at cast start) and the HP shield are up from the first frame.
    duration: LIGHT_SHIELD_BLOCK_DURATION,
    freeInterruptAt: LIGHT_SHIELD_BLOCK_INTERRUPT_AT,
    blockStartBehaviour: CastBehaviours.Instant((ctx) => {
        applyShieldOfLightCast(ctx.engine as EngineContext, ctx.caster);
    }),
    // The gather ring and spell circle play over the start of the block, the circle for its own short length.
    blockCastBehaviours: [
        {
            timingStart: 'start',
            behaviour: CastBehaviours.Instant((ctx) => {
                spawnGatherLightWindupRing(
                    ctx.engine as EngineWithGatherLight,
                    ctx.caster,
                    LIGHT_SHIELD_COLOR,
                );
            }),
        },
        lightSpellCircle(SHIELD_OF_LIGHT_SPELL_CIRCLE_INTENSITY, { castSeconds: LIGHT_SHIELD_SPELL_CIRCLE_SECONDS }),
    ],
    blockTags: ['juggernaut'],
    fillColor: LIGHT_SHIELD_COLOR,
    strokeColor: LIGHT_SHIELD_COLOR_INNER,
    blockImpact: { sparkColor: LIGHT_SHIELD_COLOR },
    movementPenalty: WINDUP_MOVEMENT_MULTIPLIERS.stopped,
    windupMovement: 'stopped',

    beginActiveCast(engine: unknown, caster: Unit, _targets: ResolvedTarget[], _active: ActiveAbility): void {
        spawnCasterChargeUpEffect(
            engine as { addEffect(effect: Effect): void },
            caster,
            LIGHT_SHIELD_BLOCK_DURATION,
            { color: LIGHT_SHIELD_COLOR },
        );
    },

    abilityEvents: {
        [AbilityEventType.ON_CAST_END]: [
            {
                conditions: [{ type: 'always' }],
                effects: [{
                    type: 'custom',
                    effectId: 'lightShieldFlare',
                    comment: 'Blinding Flare: the block bursts when it ends, whether it ran out or was cut short.',
                }],
            },
        ],
    },

    customEffectHandlers: {
        lightShieldFlare: (_params, ctx) => {
            const runtime = ctx as AbilityEventRuntimeContext;
            applyLightShieldFlare(runtime.engine as EngineContext, runtime.caster);
        },
    },

    getTooltipText(gameState?: unknown): string[] {
        const mod = getAbilityModifier(gameState, undefined, CARD_ID);
        const lines = [
            `Block attacks from the front for {${LIGHT_SHIELD_BLOCK_DURATION}} seconds. Gain a {*${LIGHT_SHIELD_HP}} shield for {${LIGHT_SHIELD_DURATION_ROUNDS}} round`,
        ];
        if (mod.addTags?.includes(LIGHT_SHIELD_FLARE_TAG)) {
            const damage = mod.explosionDamageFlat ?? LIGHT_SHIELD_FLARE_DAMAGE;
            lines.push(`When the block ends, a burst deals {${damage}} damage to nearby dark creatures and {knocks them back}`);
        }
        return lines;
    },
});

export const ShieldOfLightCard: CardDef = {
    abilityId: CARD_ID,
};
