/**
 * Ease Burdens - lighten an ally's weight so they move and act at double speed.
 *
 * Ally buff (self allowed), picked partway through a 0.7 s charge under the Gravity spell circle: the ally
 * is chosen at 0.3 s and the haste lands at 0.7 s, with no cooldown after. The ability only applies a focal
 * TimeDilationBuff; the speed-up, the world slow-down and the expiry all come from the engine's time system.
 */

import { AbilityPhase } from '../../../abilities/abilityTimings';
import { CastBehaviours } from '../../../abilities/CastBehaviours';
import { defineAbility } from '../../../abilities/defineAbility';
import { spawnCasterChargeUpEffect } from '../../../abilities/casterChargeUpVisual';
import {
    TIME_DILATION_PRESETS,
    TimeDilationBuff,
    applyTimeDilationBuff,
} from '../../../buffs/TimeDilationBuff';
import type { Effect } from '../../../game/effects/Effect';
import type { EngineContext } from '../../../game/EngineContext';
import type { Unit } from '../../../game/units/Unit';
import type { ActiveAbility, ResolvedTarget } from '../../../game/types';
import { unitRangeHitbox } from '../../../hitboxes';
import { AbilityGroupId, formatGroupId } from '../../AbilityGroupId';
import { type CardDef } from '../../types';
import { GRAVITY_VIOLET } from '../../../game/effect_defs/aoeEffects';
import {
    EASE_BURDENS_ACTIVE_DURATION,
    EASE_BURDENS_GRAVITY_COST,
    EASE_BURDENS_MAX_RANGE,
    EASE_BURDENS_MAX_USES,
    EASE_BURDENS_PREFIRE_TIME,
    EASE_BURDENS_SELECT_AT,
    EASE_BURDENS_SOURCE_ID,
    EASE_BURDENS_SPELL_CIRCLE_INTENSITY,
    EASE_BURDENS_TARGET_LABEL,
} from '../gravityConstants';
import { gravitySpellCircle } from '../gravitySpellCircle';

const CARD_ID = `${formatGroupId(AbilityGroupId.Gravity)}06`;
const EASE_BURDENS_HITBOX = unitRangeHitbox(EASE_BURDENS_MAX_RANGE, 0, true);
const EASE_BURDENS_PRESET = TIME_DILATION_PRESETS.focalHaste2x;

const EASE_BURDENS_IMAGE = `<svg width="64" height="64" xmlns="http://www.w3.org/2000/svg">
  <circle cx="32" cy="32" r="22" fill="#1e1033" stroke="#c084fc" stroke-width="2.5" opacity="0.95"/>
  <path d="M20 22 L34 32 L20 42 Z" fill="#a855f7"/>
  <path d="M34 22 L48 32 L34 42 Z" fill="#c084fc"/>
</svg>`;

export const EaseBurdensAbility = defineAbility({
    id: CARD_ID,
    name: 'Ease Burdens',
    flavorText: 'Their feet barely touch the ground.',
    image: EASE_BURDENS_IMAGE,
    resourceCost: { resourceId: 'gravity', amount: EASE_BURDENS_GRAVITY_COST },
    rechargeTurns: 1,
    maxUses: EASE_BURDENS_MAX_USES,
    recoveries: [{ chargeType: 'roundCharge', chargesPerRecovery: 1, usesRecovered: 1 }],
    prefireTime: EASE_BURDENS_PREFIRE_TIME,
    windupMovement: 'swift',
    aiSettings: { minRange: 0, maxRange: EASE_BURDENS_MAX_RANGE },
    clearMovementOnComplete: true,
    abilityTimings: [
        {
            id: 'windup',
            start: 0,
            end: EASE_BURDENS_SELECT_AT,
            abilityPhase: AbilityPhase.Windup,
            // The circle runs the whole charge, through the pick, and lands with the haste.
            castBehaviours: [gravitySpellCircle(EASE_BURDENS_SPELL_CIRCLE_INTENSITY, EASE_BURDENS_PREFIRE_TIME)],
        },
        {
            id: 'select',
            start: EASE_BURDENS_SELECT_AT,
            end: EASE_BURDENS_PREFIRE_TIME,
            abilityPhase: AbilityPhase.Active,
            targetDef: {
                kind: 'select',
                label: EASE_BURDENS_TARGET_LABEL,
                hitbox: EASE_BURDENS_HITBOX,
                filter: 'ally',
                allowMiss: false,
                includeSelf: true,
                // Picked 0.3 s into the charge, not before the cast.
                pickAtEntry: true,
            },
        },
        {
            id: 'active',
            start: EASE_BURDENS_PREFIRE_TIME,
            end: EASE_BURDENS_PREFIRE_TIME + EASE_BURDENS_ACTIVE_DURATION,
            abilityPhase: AbilityPhase.Active,
            // Interrupted before the haste lands refunds the Gravity and the use.
            doNotRefund: true,
            castBehaviours: [
                {
                    timingStart: 'start',
                    targetIndex: 0,
                    behaviour: CastBehaviours.Instant((ctx) => {
                        const eng = ctx.engine as EngineContext;
                        const targetUnit = ctx.target.type === 'unit' && ctx.target.unitId
                            ? eng.getUnit(ctx.target.unitId)
                            : null;
                        if (!targetUnit?.isAlive()) return;

                        applyTimeDilationBuff(
                            targetUnit,
                            TimeDilationBuff.fromPreset(EASE_BURDENS_PRESET, EASE_BURDENS_SOURCE_ID),
                            eng.gameTime,
                            eng.roundNumber,
                            eng.eventBus,
                        );
                    }),
                },
            ],
        },
    ],
    targets: [],

    getRange(_caster: Unit): { minRange: number; maxRange: number } {
        return { minRange: 0, maxRange: EASE_BURDENS_MAX_RANGE };
    },

    beginActiveCast(engine: unknown, caster: Unit, _targets: ResolvedTarget[], _active: ActiveAbility): void {
        spawnCasterChargeUpEffect(
            engine as { addEffect(effect: Effect): void },
            caster,
            EASE_BURDENS_PREFIRE_TIME + EASE_BURDENS_ACTIVE_DURATION,
            { color: GRAVITY_VIOLET },
        );
    },

    getTooltipText(): string[] {
        return [
            `An ally moves and acts twice as fast for {${EASE_BURDENS_PRESET.durationSeconds}} seconds`,
        ];
    },
});

export const EaseBurdensCard: CardDef = {
    abilityId: CARD_ID,
};
