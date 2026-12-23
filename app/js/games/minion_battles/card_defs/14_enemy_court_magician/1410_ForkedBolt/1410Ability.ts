/**
 * Forked Bolt - the familiar raven's only attack: two small bolts that part in a V around the aim. They are the
 * Displacer Spirit's bolt (0017) in size, speed and look. Its reflection fires along with it (`reflection`
 * component), so a hero between the two is shot at from both sides.
 */

import { AbilityPhase } from '../../../abilities/abilityTimings';
import type { AbilityStatic } from '../../../abilities/Ability';
import { CastBehaviours } from '../../../abilities/CastBehaviours';
import { defineAbility } from '../../../abilities/defineAbility';
import { deactivateProjectileOnBlock } from '../../../abilities/effectHelpers';
import type { TargetDef } from '../../../abilities/targeting';
import { TerrainType } from '../../../terrain/TerrainType';
import {
    DISPLACER_BOLT_PROJECTILE_RADIUS,
    DISPLACER_BOLT_SPEED,
    DISPLACER_BOLT_SPRITE_CONFIG,
} from '../../dark_animals/0017_DisplacerBolt/0017Ability';
import type { CardDef } from '../../types';
import { COURT_TELEGRAPH_RED, FORKED_BOLT_ABILITY_ID } from '../courtMagicianConstants';
import IMAGE from './forkedBolt.svg?raw';

/** Damage of each bolt. */
export const FORKED_BOLT_DAMAGE = 1;
/** Degrees each bolt leaves off the aim, one to either side. */
export const FORKED_BOLT_OFFSETS_DEG: readonly number[] = [-15, 15];
/** The AI fires from here in. Farther out, both bolts would pass either side of a hero who stands still. */
const AI_RANGE = 85;
/** How far each bolt flies (px). */
const TRAVEL_DISTANCE = 200;

const WINDUP_SEC = 0.5;
const FIRE_SEC = 0.1;
/** With the windup and the shot, one volley every 2 s. */
const COOLDOWN_SEC = 1.4;
const FIRE_END = WINDUP_SEC + FIRE_SEC;

export const ForkedBoltAbility_1410: AbilityStatic = defineAbility({
    id: FORKED_BOLT_ABILITY_ID,
    name: 'Forked Bolt',
    image: IMAGE,
    resourceCost: null,
    rechargeTurns: 0,
    prefireTime: WINDUP_SEC,
    windupMovement: 'medium',
    telegraph: {
        kind: 'aimLines',
        color: COURT_TELEGRAPH_RED,
        lengthPx: 40,
        offsetsDeg: FORKED_BOLT_OFFSETS_DEG,
    },
    abilityTimings: [
        { id: 'draw', start: 0, end: WINDUP_SEC, abilityPhase: AbilityPhase.Windup },
        {
            id: 'fire',
            start: WINDUP_SEC,
            end: FIRE_END,
            abilityPhase: AbilityPhase.Active,
            doNotRefund: true,
            castBehaviours: FORKED_BOLT_OFFSETS_DEG.map((deg) => ({
                timingStart: 'start' as const,
                behaviour: CastBehaviours.ProjectileLaunch()
                    .withSpeed(DISPLACER_BOLT_SPEED)
                    .withMaxRange(TRAVEL_DISTANCE)
                    .withTravelFullRange()
                    .withBaseDamage(FORKED_BOLT_DAMAGE)
                    .withRadius(DISPLACER_BOLT_PROJECTILE_RADIUS)
                    .withSpriteConfig(DISPLACER_BOLT_SPRITE_CONFIG)
                    .withAimOffset(deg)
                    .withCollidesWithTerrain([TerrainType.Rock]),
            })),
        },
        { id: 'cooldown', start: FIRE_END, end: FIRE_END + COOLDOWN_SEC, abilityPhase: AbilityPhase.Cooldown },
    ],
    targets: [{ type: 'pixel', label: 'Target' }] as TargetDef[],
    aiSettings: { minRange: 0, maxRange: AI_RANGE },
    getRange: () => ({ minRange: 0, maxRange: AI_RANGE }),
    getDamage: () => FORKED_BOLT_DAMAGE,
    onAttackBlocked(_engine, _defender, attackInfo) {
        deactivateProjectileOnBlock(attackInfo);
    },
    getTooltipText: () => [`Shoots two bolts in a V, dealing {${FORKED_BOLT_DAMAGE}} damage each`],
});

export const ForkedBoltCard_1410: CardDef = { abilityId: FORKED_BOLT_ABILITY_ID };
