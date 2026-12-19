/*
 * Husk Grasp — the Husk's slow, heavy lurch. For the first half of the wind-up it keeps turning to follow its
 * target (Tracking), then its aim holds (it is a juggernaut throughout the wind-up), giving players time to step out of the line. The short lunge grabs the
 * first enemy it touches (through blocks): foul gas closes in on the held unit, which flashes, takes damage and is
 * thrown a short way in a random direction.
 */

import { ChargeAttack } from '../../../abilities/templates/ChargeAttack';
import { TELEGRAPH_STYLES } from '../../../abilities/telegraphStyles';
import type { AbilityRecoveryRule } from '../../../abilities/Ability';
import { AbilityGroupId, formatGroupId } from '../../AbilityGroupId';
import { defineGrab } from '../../../crowdControl/grab/grabTypes';
import {
    MIASMA_GRAB_SLOW_SEC,
    MIASMA_SLOW_AURA_COLOR,
    MIASMA_SLOW_SOURCE_ID,
    MIASMA_SLOW_TEMPO,
} from '../../../game/terrainEffects/terrainEffectDefs';

export const HUSK_GRASP_ABILITY_ID = `${formatGroupId(AbilityGroupId.EnemyHusk)}01`;

const MAX_USES = 2;
const RECOVERIES: AbilityRecoveryRule[] = [
    { chargeType: 'staminaCharge', chargesPerRecovery: 1, usesRecovered: 1 },
];

const HUSK_GRASP_IMAGE = `<svg width="64" height="64" xmlns="http://www.w3.org/2000/svg">
  <circle cx="32" cy="32" r="20" fill="#3a4a2a" stroke="#1a1a1a" stroke-width="2"/>
  <path d="M18 40 L26 24 M26 40 L32 22 M34 40 L38 24 M42 40 L46 28" stroke="#c8d6a0" stroke-width="3" fill="none" stroke-linecap="round"/>
</svg>`;

/** Damage the grabbed unit takes when the Husk lets go. */
export const HUSK_GRASP_GRAB_DAMAGE = 5;
/** Seconds the Husk holds its victim while the gas closes in. */
export const HUSK_GRASP_HOLD_SEC = 1.2;
/** Ground distance (px) the victim is thrown on release. */
export const HUSK_GRASP_THROW_PX = 60;

/** Miasma palette (see the `miasma` terrain effect art). */
const MIASMA_PUFF_COLORS = [0x6b7f3a, 0x556b2f, 0x4a3b5c, 0xa3b86c] as const;

export const HUSK_GRASP_GRAB = defineGrab({
    id: 'huskGrasp',
    holdSeconds: HUSK_GRASP_HOLD_SEC,
    converge: { count: 16, startRadiusFactor: 3.5, sizePx: 11, colors: MIASMA_PUFF_COLORS },
    flash: { color: 0xecfccb, leadSeconds: 0.2 },
    release: {
        damage: HUSK_GRASP_GRAB_DAMAGE,
        throw: { distancePx: HUSK_GRASP_THROW_PX, airTime: 0.25, slideTime: 0.15, direction: 'random' },
        slow: {
            sourceId: MIASMA_SLOW_SOURCE_ID,
            tempo: MIASMA_SLOW_TEMPO,
            durationSec: MIASMA_GRAB_SLOW_SEC,
            auraColor: MIASMA_SLOW_AURA_COLOR,
        },
    },
});

const huskGrasp = new ChargeAttack({
    id: HUSK_GRASP_ABILITY_ID,
    name: 'Husk Grasp',
    image: HUSK_GRASP_IMAGE,
    damage: 0,
    windupTime: 1.5,
    trackingFraction: 0.5,
    // The charge line widens while the Husk still turns, then only lengthens once its aim holds.
    telegraphGrowth: 'trackThenLength',
    juggernautWindup: true,
    grab: HUSK_GRASP_GRAB,
    lungeDuration: 0.35,
    cooldownDuration: 2.5,
    baseMaxRange: 90,
    aiMaxRange: 70,
    capsuleRadiusMultiplier: 1.2,
    // Red danger line: the lunge is the threat, the green is kept for the gas it leaves.
    preview: { color: TELEGRAPH_STYLES.danger.color, width: 14 },
    effectType: 'bite',
    effectDuration: 0.25,
    tooltipText: `{Tracking}. {Grab} the first enemy hit for {${HUSK_GRASP_GRAB_DAMAGE}} damage. Their time runs at {${MIASMA_SLOW_TEMPO * 100}%} for {${MIASMA_GRAB_SLOW_SEC}s}`,
    maxUses: MAX_USES,
    recoveries: RECOVERIES,
});

export const HuskGraspAbility = huskGrasp;
export const HuskGraspCard = huskGrasp.cardDef;
