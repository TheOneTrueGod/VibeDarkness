/**
 * Swift Dash - the Winddancer's towing dash, granted by its own research node and held alongside Dodge.
 *
 * Design: Dodge's dash (constant-speed, iframes, a select "Dash direction", Swift windup walking), trailing
 * breeze lines at full density while it is active. A Tow behaviour on the same interval pulls any enemy that
 * comes within reach of the caster's edge along behind the caster, through non-interrupting nudges, and lets
 * go when the dash ends. There is no Punch restore: Swift Dash repositions and drags enemies out of place.
 */

import { AbilityState } from '../../../abilities/Ability';
import type { AbilityStateEntry } from '../../../abilities/Ability';
import { AbilityPhase } from '../../../abilities/abilityTimings';
import { CastBehaviours } from '../../../abilities/CastBehaviours';
import { defineAbility } from '../../../abilities/defineAbility';
import { createMovementTargetPreview } from '../../../abilities/previewHelpers';
import { BUFF_PARTICLE_AURA_PRESETS } from '../../../game/effects/buffParticleAura';
import { nullHitbox } from '../../../hitboxes';
import { type CardDef } from '../../types';
import {
    SWIFT_DASH_ABILITY_ID,
    SWIFT_DASH_COLLISION_STEP,
    SWIFT_DASH_DISTANCE,
    SWIFT_DASH_DURATION,
    SWIFT_DASH_MAX_USES,
    SWIFT_DASH_TOW_FOLLOW_FRACTION,
    SWIFT_DASH_TOW_REACH_BODY_LENGTHS,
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
    activeParticleAura: BUFF_PARTICLE_AURA_PRESETS.breeze(),
    abilityTimings: [
        {
            id: 'iframe',
            start: 0,
            end: SWIFT_DASH_DURATION,
            abilityPhase: AbilityPhase.Active,
            tags: ['iframe'] as const,
            targetDef: { kind: 'select', label: 'Dash direction', hitbox: nullHitbox, filter: 'any', allowMiss: true },
            // Tow is listed after Dash so it follows that tick's dash movement.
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
                    behaviour: CastBehaviours.Tow({
                        reachBodyLengths: SWIFT_DASH_TOW_REACH_BODY_LENGTHS,
                        followFraction: SWIFT_DASH_TOW_FOLLOW_FRACTION,
                        filter: 'enemy',
                    }),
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
            'Enemies you pass close to are pulled along behind you',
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
