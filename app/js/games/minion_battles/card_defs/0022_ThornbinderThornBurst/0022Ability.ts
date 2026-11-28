/**
 * Thornbinder - Thorn Burst: a lobbed thorn pod that bursts where it lands, damage only.
 *
 * The Thornbinder's fallback ranged attack while Bramble (0008) is spent. Slightly shorter range than
 * Bramble, a circular blast (not Bramble's tile disc), and no knockback, thorns or slow. Built on
 * `defineLobbedBlast`; every number below is a tunable const.
 */

import type { AbilityStatic } from '../../abilities/Ability';
import { defineLobbedBlast } from '../../abilities/archetypes/defineLobbedBlast';
import { type CardDef } from '../types';
import { AbilityGroupId, formatGroupId } from '../AbilityGroupId';

export const THORN_BURST_ABILITY_ID = `${formatGroupId(AbilityGroupId.Enemy)}22`;

/** Max targeting and projectile range in px (Bramble is 320). */
export const THORN_BURST_RANGE = 260;
/** Blast circle radius in px (VFX size and the hit circle). */
export const THORN_BURST_RADIUS = 60;
/** Flat damage; Light Hate does not weaken it. */
export const THORN_BURST_DAMAGE = 3;
/** Base windup before the +50% reactability stretch. */
const THORN_BURST_BASE_WINDUP = 1.0;
/** Windup ends / projectile launches at this elapsed time (seconds). */
export const THORN_BURST_LOCK_TIME = THORN_BURST_BASE_WINDUP * 1.5;
/** Projectile flight window after lock at max range (seconds). */
export const THORN_BURST_FLIGHT_DURATION = 1.6;
const THORN_BURST_ARC_HEIGHT = 80;
const THORN_BURST_COOLDOWN = 1.2;
/** Uses per round. No `recoveries` set, so round start refills all 3 (the default refill). */
export const THORN_BURST_MAX_USES = 3;

export const ThornbinderThornBurstAbility: AbilityStatic = defineLobbedBlast({
    id: THORN_BURST_ABILITY_ID,
    name: 'Thorn Burst',
    image: '',
    windupSec: THORN_BURST_LOCK_TIME,
    windupMovement: 'swift',
    flightSecAtMaxRange: THORN_BURST_FLIGHT_DURATION,
    cooldownSec: THORN_BURST_COOLDOWN,
    range: THORN_BURST_RANGE,
    arcHeight: THORN_BURST_ARC_HEIGHT,
    projectileType: 'bramble_spike',
    footprint: { kind: 'circle', radius: THORN_BURST_RADIUS },
    resolveStrike: () => ({ damage: THORN_BURST_DAMAGE }),
    landingEffect: { effectType: 'BrambleExplosion', duration: 0.5 },
    maxUses: THORN_BURST_MAX_USES,
    aiSettings: { priority: 0 },
    tooltip: ['Lob a thorn pod that bursts where it lands, damaging everything in the circle'],
});

export const ThornbinderThornBurstCard: CardDef = {
    abilityId: THORN_BURST_ABILITY_ID,
};
