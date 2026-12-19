/**
 * Resurrect - pick one fallen player's corpse in reach and bring that player back where they fell.
 *
 * The first user of the corpse targeting tags (`SelectTargetDef.targetLife` / `targetPlayers`). A test ability:
 * registered and castable, but no item, research node or mission grants it.
 */

import { AbilityPhase } from '../../../abilities/abilityTimings';
import { CastBehaviours } from '../../../abilities/CastBehaviours';
import { spawnCasterChargeUpEffect } from '../../../abilities/casterChargeUpVisual';
import { defineAbility } from '../../../abilities/defineAbility';
import type { EngineContext } from '../../../game/EngineContext';
import type { Unit } from '../../../game/units/Unit';
import { unitRangeHitbox } from '../../../hitboxes';
import { type CardDef } from '../../types';
import {
    RESURRECT_ABILITY_ID,
    RESURRECT_ACTIVE,
    RESURRECT_COLOR,
    RESURRECT_COOLDOWN,
    RESURRECT_HP_FRACTION,
    RESURRECT_RANGE,
    RESURRECT_WINDUP,
} from './0602Constants';

const CARD_ID = RESURRECT_ABILITY_ID;
const ACTIVE_END = RESURRECT_WINDUP + RESURRECT_ACTIVE;

/** A figure rising through a ring of light. */
const RESURRECT_IMAGE = `<svg width="64" height="64" viewBox="0 0 64 64" xmlns="http://www.w3.org/2000/svg">
  <circle cx="32" cy="32" r="28" fill="#3b2f0b"/>
  <ellipse cx="32" cy="48" rx="18" ry="5" fill="none" stroke="#ffe066" stroke-width="2.5"/>
  <circle cx="32" cy="20" r="6" fill="#fffbe6"/>
  <path d="M24 46 C24 34 27 29 32 29 C37 29 40 34 40 46 Z" fill="#fffbe6"/>
  <path d="M15 34 V24 M11 28 L15 23 L19 28 M49 34 V24 M45 28 L49 23 L53 28" fill="none" stroke="#ffe066" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"/>
</svg>`;

/** Brings the picked corpse back. Does nothing when it is already gone (someone else got there first). */
const raiseTarget = CastBehaviours.Instant((ctx) => {
    if (ctx.target?.type !== 'unit' || !ctx.target.unitId) return;
    const engine = ctx.engine as EngineContext;
    engine.reviveCorpse(ctx.target.unitId, {
        hpFraction: RESURRECT_HP_FRACTION,
        sourceUnitId: ctx.caster.id,
    });
});

export const ResurrectAbility = defineAbility({
    id: CARD_ID,
    name: 'Resurrect',
    flavorText: 'Not yet. Get up.',
    image: RESURRECT_IMAGE,
    resourceCost: null,
    rechargeTurns: 1,
    maxUses: 1,
    prefireTime: RESURRECT_WINDUP,
    windupMovement: 'heavy',
    clearMovementOnComplete: true,
    abilityTimings: [
        {
            id: 'windup',
            start: 0,
            end: RESURRECT_WINDUP,
            abilityPhase: AbilityPhase.Windup,
        },
        {
            id: 'active',
            start: RESURRECT_WINDUP,
            end: ACTIVE_END,
            abilityPhase: AbilityPhase.Active,
            doNotRefund: true,
            targetDef: {
                kind: 'select',
                label: 'Fallen player',
                hitbox: unitRangeHitbox(RESURRECT_RANGE, 0, false, { color: RESURRECT_COLOR }),
                filter: 'ally',
                targetLife: 'corpse',
                targetPlayers: 'player',
                allowMiss: false,
            },
            behaviour: raiseTarget,
        },
        {
            id: 'cooldown',
            start: ACTIVE_END,
            end: ACTIVE_END + RESURRECT_COOLDOWN,
            abilityPhase: AbilityPhase.Cooldown,
        },
    ],
    targets: [],

    getRange(_caster: Unit): { minRange: number; maxRange: number } {
        return { minRange: 0, maxRange: RESURRECT_RANGE };
    },

    beginActiveCast(engine: unknown, caster: Unit): void {
        spawnCasterChargeUpEffect(engine as EngineContext, caster, RESURRECT_WINDUP, { color: RESURRECT_COLOR });
    },

    getTooltipText(): string[] {
        return [`Revive a fallen player with {${RESURRECT_HP_FRACTION * 100}%} health`];
    },
});

export const ResurrectCard: CardDef = {
    abilityId: CARD_ID,
};
