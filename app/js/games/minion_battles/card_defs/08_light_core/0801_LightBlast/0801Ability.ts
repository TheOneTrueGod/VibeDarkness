/**
 * Light Blast - Ranged AoE that damages enemies, heals allies, and leaves FireLight at the target.
 *
 * Targets a pixel within MAX_RANGE. Brief windup, then a burst of light in a circle
 * around the target point. Allies in the circle are healed; a FireLight source is left behind.
 */

import { AbilityPhase } from '../../../abilities/abilityTimings';
import { circleAoEHitbox, unitOverlapsCircle } from '../../../hitboxes';
import type { HitboxEngineContext } from '../../../hitboxes/Hitbox';
import { spawnBrightLight, type EngineWithLight } from '../../../abilities/brightKeyword';
import { type CardDef } from '../../types';
import { CastBehaviours } from '../../../abilities/CastBehaviours';
import { defineAbility } from '../../../abilities/defineAbility';
import { tryDamageOrBlock } from '../../../abilities/blockingHelpers';
import { createMovementPenaltyStates } from '../../../abilities/shieldHelpers';
import { areEnemies } from '../../../game/teams';
import type { Unit } from '../../../game/units/Unit';
import { applyHeal, DEFAULT_HEAL_PENALTY_PCT } from '../../../game/units/unitHeal';
import { Effect } from '../../../game/effects/Effect';
import { resolveTooltipContext } from '../../../abilities/abilityModifierHelpers';
import {
    formatTooltipLegacyLines,
    type TooltipTokenBindings,
} from '../../../abilities/tooltipTokens';
import {
    collectStrictAoEHits,
    extractCommittedUnitIds,
} from '../../../abilities/priorityFillHits';
import { findMeleeAimPixelInTargets } from '../../../abilities/targeting';
import { LIGHT_BLAST_SPELL_CIRCLE_INTENSITY, lightSpellCircle } from '../lightSpellCircle';
import { LIGHT_BLAST_BRIGHT_MAGNITUDE, LIGHT_BLAST_ABILITY_ID, LIGHT_BLAST_RADIUS, getLightBlastRadius } from './0801Constants';

const CARD_ID = LIGHT_BLAST_ABILITY_ID;
const MAX_USES = 2;
const PREFIRE_TIME = 0.4;
export const LIGHT_BLAST_MAX_RANGE = 200;
const MAX_RANGE = LIGHT_BLAST_MAX_RANGE;
export { LIGHT_BLAST_RADIUS } from './0801Constants';
export const LIGHT_BLAST_DAMAGE = 8;
export const LIGHT_BLAST_MAX_TARGETS = 5;

const LIGHT_BLAST_HITBOX = circleAoEHitbox({
    castRange: LIGHT_BLAST_MAX_RANGE,
    aoeRadius: LIGHT_BLAST_RADIUS,
    numTargets: LIGHT_BLAST_MAX_TARGETS,
    previewStyle: {
        color: 0xffd97a,
        lineWidth: 1,
        lineAlpha: 0.45,
        fillAlpha: 0.1,
        strokeAlpha: 0.3,
        showCrosshair: false,
    },
    resolveAoeRadius: getLightBlastRadius,
});
const LIGHT_BLAST_HEAL = 5;
export { LIGHT_BLAST_BRIGHT_MAGNITUDE } from './0801Constants';
export const LIGHT_BLAST_LIGHT_COST = 1;

const TOOLTIP_LINES = [
    'Create a sudden blast of light, dealing {{DAMAGE}} damage to up to {{MAX_TARGETS}} enemies.',
    'Heals allies in the blast for {{HEAL}}.',
    `{Bright ${LIGHT_BLAST_BRIGHT_MAGNITUDE}}`,
] as const;

const TOOLTIP_BINDINGS: TooltipTokenBindings = {
    DAMAGE: { kind: 'damage', base: LIGHT_BLAST_DAMAGE },
    MAX_TARGETS: { kind: 'plain', value: LIGHT_BLAST_MAX_TARGETS },
    HEAL: { kind: 'plain', value: LIGHT_BLAST_HEAL },
};

const LIGHT_BLAST_IMAGE = `<svg width="64" height="64" xmlns="http://www.w3.org/2000/svg">
  <defs>
    <radialGradient id="lightBlastCore" cx="0.5" cy="0.5" r="0.5">
      <stop offset="0%" stop-color="#ffffff"/>
      <stop offset="40%" stop-color="#ffe066"/>
      <stop offset="100%" stop-color="#ff9900" stop-opacity="0.0"/>
    </radialGradient>
  </defs>
  <circle cx="32" cy="32" r="28" fill="url(#lightBlastCore)" opacity="0.9"/>
  <line x1="32" y1="2"  x2="32" y2="14" stroke="#ffe066" stroke-width="3" stroke-linecap="round"/>
  <line x1="32" y1="50" x2="32" y2="62" stroke="#ffe066" stroke-width="3" stroke-linecap="round"/>
  <line x1="2"  y1="32" x2="14" y2="32" stroke="#ffe066" stroke-width="3" stroke-linecap="round"/>
  <line x1="50" y1="32" x2="62" y2="32" stroke="#ffe066" stroke-width="3" stroke-linecap="round"/>
  <line x1="10" y1="10" x2="18" y2="18" stroke="#ffe066" stroke-width="2" stroke-linecap="round"/>
  <line x1="46" y1="46" x2="54" y2="54" stroke="#ffe066" stroke-width="2" stroke-linecap="round"/>
  <line x1="54" y1="10" x2="46" y2="18" stroke="#ffe066" stroke-width="2" stroke-linecap="round"/>
  <line x1="18" y1="46" x2="10" y2="54" stroke="#ffe066" stroke-width="2" stroke-linecap="round"/>
</svg>`;

export const LightBlastAbility = defineAbility({
    id: CARD_ID,
    name: 'Light Blast',
    bright: LIGHT_BLAST_BRIGHT_MAGNITUDE,
    image: LIGHT_BLAST_IMAGE,
    resourceCost: { resourceId: 'light', amount: LIGHT_BLAST_LIGHT_COST },
    rechargeTurns: 1,
    maxUses: MAX_USES,
    recoveries: [{ chargeType: 'roundCharge', chargesPerRecovery: 1, usesRecovered: 2 }],
    prefireTime: PREFIRE_TIME,
    abilityTimings: [
        {
            id: 'windup',
            start: 0,
            end: PREFIRE_TIME,
            abilityPhase: AbilityPhase.Windup,
						castBehaviours: [
							{
									timingStart: 'start',
									behaviour: CastBehaviours.Instant((ctx) => {
                // Rings converge from max range onto the caster, aligning as the windup ends.
                (ctx.engine as EngineWithLight).addEffect(new Effect({
                    x: ctx.caster.x,
                    y: ctx.caster.y,
                    duration: PREFIRE_TIME,
                    effectType: 'Explosion',
                    effectProperties: {
                        direction: 'contract',
                        shape: 'ring',
                        color: 0xffe066,
                        radius: MAX_RANGE,
                        endRadius: ctx.caster.radius,
                    },
                }));
									}),
							},
                lightSpellCircle(LIGHT_BLAST_SPELL_CIRCLE_INTENSITY),
					],
        },
        {
            id: 'active',
            start: PREFIRE_TIME,
            end: PREFIRE_TIME + 0.05,
            abilityPhase: AbilityPhase.Active,
            doNotRefund: true,
            targetDef: {
                kind: 'select',
                label: 'Target',
                hitbox: LIGHT_BLAST_HITBOX,
                filter: 'enemy',
                allowMiss: true,
                lockOnMode: 'strictHitbox',
            },
            behaviour: CastBehaviours.Instant((ctx) => {
                const pos = findMeleeAimPixelInTargets(ctx.allTargets)
                    ?? ctx.target.position
                    ?? { x: ctx.caster.x, y: ctx.caster.y };
                const eng = ctx.engine as EngineWithLight;
                const blastRadius = getLightBlastRadius(ctx.caster);

                eng.addEffect(new Effect({
                    x: pos.x,
                    y: pos.y,
                    duration: 0.35,
                    effectType: 'Explosion',
                    effectRadius: blastRadius,
                    effectProperties: { radius: blastRadius, color: 0xffe066, direction: 'expand' },
                }));

                const enemies = collectStrictAoEHits({
                    hitbox: LIGHT_BLAST_HITBOX,
                    engine: eng as unknown as HitboxEngineContext,
                    caster: ctx.caster,
                    aimX: pos.x,
                    aimY: pos.y,
                    committedIds: extractCommittedUnitIds(ctx.allTargets),
                    numTargets: LIGHT_BLAST_MAX_TARGETS,
                });
                for (const unit of enemies) {
                    tryDamageOrBlock(unit, {
                        engine: eng,
                        gameTime: eng.gameTime,
                        eventBus: eng.eventBus,
                        attackerX: pos.x,
                        attackerY: pos.y,
                        attackerId: ctx.caster.id,
                        abilityId: CARD_ID,
                        damage: LIGHT_BLAST_DAMAGE,
                        attackType: 'melee',
                    });
                }

                // Ally heal is a separate pass — does not consume enemy damage slots.
                const healPenaltyPct = ctx.caster.abilityModifiers[CARD_ID]?.healPenaltyPctOverride ?? DEFAULT_HEAL_PENALTY_PCT;
                for (const unit of eng.units) {
                    if (!unit.isAlive()) continue;
                    if (areEnemies(unit.teamId, ctx.caster.teamId)) continue;
                    if (!unitOverlapsCircle(unit, pos.x, pos.y, blastRadius)) continue;
                    applyHeal(unit, LIGHT_BLAST_HEAL, healPenaltyPct, { eventBus: eng.eventBus, sourceUnitId: ctx.caster.id });
                }

                spawnBrightLight(eng, pos.x, pos.y, LIGHT_BLAST_BRIGHT_MAGNITUDE, undefined, {
                    unitId: ctx.caster.id,
                    abilityId: CARD_ID,
                    teamId: ctx.caster.teamId,
                });
            }),
        },
        {
            id: 'cooldown',
            start: PREFIRE_TIME + 0.05,
            end: PREFIRE_TIME + 1.5,
            abilityPhase: AbilityPhase.Cooldown,
        },
    ],
    getAbilityStates: createMovementPenaltyStates(0.4, PREFIRE_TIME + 0.05),
    targets: [],
    clearMovementOnComplete: true,
    aiSettings: { minRange: 0, maxRange: MAX_RANGE },

    getRange(_caster: Unit): { minRange: number; maxRange: number } {
        return { minRange: 0, maxRange: MAX_RANGE };
    },

    getTooltipText(gameState?: unknown): string[] {
        return formatTooltipLegacyLines(
            TOOLTIP_LINES,
            TOOLTIP_BINDINGS,
            resolveTooltipContext(gameState, { ability: { id: CARD_ID } }),
        );
    },

});

export const LightBlastCard: CardDef = {
    abilityId: CARD_ID,
};
