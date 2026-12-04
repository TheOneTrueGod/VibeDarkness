/**
 * Swift Dash - the Winddancer's sweeping dash, granted by its own research node and held alongside Dodge.
 *
 * Design: Dodge's dash (constant-speed, iframes, a select "Dash direction", Swift windup walking), trailing
 * breeze lines at full density while it is active. Two wings ride beside the caster on the same interval
 * (`DashWings`): every enemy a wing is on slides along the dash direction with the caster, through
 * non-interrupting nudges, until it drifts off the wing's back or the dash ends. There is no Punch restore:
 * Swift Dash repositions and sweeps enemies out of place.
 * Ground and air effects hostile to the caster are destroyed ahead of it and under the wings
 * (`ClearHostileTerrain`), so it does not suffer them.
 */

import { AbilityState } from '../../../abilities/Ability';
import type { AbilityStateEntry } from '../../../abilities/Ability';
import { AbilityPhase } from '../../../abilities/abilityTimings';
import { CastBehaviours } from '../../../abilities/CastBehaviours';
import { hostileClearAheadOfMovement } from '../../../abilities/CastBehaviours/ClearHostileTerrainBehaviour';
import { defineAbility } from '../../../abilities/defineAbility';
import { createMovementTargetPreview } from '../../../abilities/previewHelpers';
import { BUFF_PARTICLE_AURA_PRESETS } from '../../../game/effects/buffParticleAura';
import { nullHitbox } from '../../../hitboxes';
import { type CardDef } from '../../types';
import {
    SWIFT_DASH_ABILITY_ID,
    SWIFT_DASH_CLEAR_AHEAD_BODY_LENGTHS,
    SWIFT_DASH_COLLISION_STEP,
    SWIFT_DASH_DISTANCE,
    SWIFT_DASH_DURATION,
    SWIFT_DASH_MAX_USES,
    SWIFT_DASH_WING_LENGTH_BODY_LENGTHS,
    SWIFT_DASH_WING_SLIDE_FRACTION,
    SWIFT_DASH_WING_WIDTH_BODY_LENGTHS,
} from '../winddancerConstants';
import SWIFT_DASH_IMAGE from './swiftDash.svg?raw';

const CARD_ID = SWIFT_DASH_ABILITY_ID;

export const SwiftDashAbility_1702 = defineAbility({
    id: CARD_ID,
    name: 'Swift Dash',
    image: SWIFT_DASH_IMAGE,
    resourceCost: { resourceId: 'movement_points', amount: 1 },
    rechargeTurns: 0,
    maxUses: SWIFT_DASH_MAX_USES,
    prefireTime: SWIFT_DASH_DURATION,
    windupMovement: 'swift',
    // Wind lines rush forward through the wings, where enemies are swept along.
    activeParticleAura: BUFF_PARTICLE_AURA_PRESETS.breeze({
        lengthBodyLengths: SWIFT_DASH_WING_LENGTH_BODY_LENGTHS,
        widthBodyLengths: SWIFT_DASH_WING_WIDTH_BODY_LENGTHS,
    }),
    abilityTimings: [
        {
            id: 'iframe',
            start: 0,
            end: SWIFT_DASH_DURATION,
            abilityPhase: AbilityPhase.Active,
            tags: ['iframe'] as const,
            targetDef: { kind: 'select', label: 'Dash direction', hitbox: nullHitbox, filter: 'any', allowMiss: true },
            // The wings are listed after Dash so they use that tick's dash movement.
            castBehaviours: [
                {
                    timingStart: 'start',
                    timingEnd: 'end',
                    behaviour: CastBehaviours.Dash()
                        .withMaxDistance(SWIFT_DASH_DISTANCE)
                        .withCollisionStep(SWIFT_DASH_COLLISION_STEP)
                        .withAfterimages(true),
                },
                {
                    timingStart: 'start',
                    timingEnd: 'end',
                    behaviour: CastBehaviours.DashWings({
                        lengthBodyLengths: SWIFT_DASH_WING_LENGTH_BODY_LENGTHS,
                        widthBodyLengths: SWIFT_DASH_WING_WIDTH_BODY_LENGTHS,
                        slideFraction: SWIFT_DASH_WING_SLIDE_FRACTION,
                        filter: 'enemy',
                    }),
                },
                {
                    timingStart: 'start',
                    timingEnd: 'end',
                    behaviour: CastBehaviours.ClearHostileTerrain(
                        hostileClearAheadOfMovement({
                            aheadBodyLengths: SWIFT_DASH_CLEAR_AHEAD_BODY_LENGTHS,
                            lengthBodyLengths: SWIFT_DASH_WING_LENGTH_BODY_LENGTHS,
                            widthBodyLengths: SWIFT_DASH_WING_WIDTH_BODY_LENGTHS,
                        }),
                    ),
                },
            ],
        },
    ],
    targets: [],
    aiSettings: { minRange: 0, maxRange: SWIFT_DASH_DISTANCE },
    getRange: () => ({ minRange: 0, maxRange: SWIFT_DASH_DISTANCE }),

    getTooltipText(_gameState?: unknown): string[] {
        return [
            'Avoid attacks while {Dodging} towards a point',
            'Enemies beside you are swept along in your direction',
            'Blows away harmful ground and air effects ahead of and beside you',
        ];
    },

    getAbilityStates(currentTime: number): AbilityStateEntry[] {
        if (currentTime < SWIFT_DASH_DURATION) return [{ state: AbilityState.IFRAMES }];
        return [];
    },

    renderTargetingPreviewSelectedTargets: createMovementTargetPreview(SWIFT_DASH_DISTANCE, SWIFT_DASH_COLLISION_STEP),
});

export const SwiftDashCard_1702: CardDef = {
    abilityId: CARD_ID,
};
