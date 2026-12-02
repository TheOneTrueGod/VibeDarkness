import { ChargeAttack } from '../../../abilities/templates/ChargeAttack';
import type { AbilityRecoveryRule } from '../../../abilities/Ability';

/** Path capsule radius as a multiple of the wolf's radius (1 = the body itself). */
export const DARK_WOLF_BITE_CAPSULE_RADIUS_MULTIPLIER = 1;

const MAX_USES = 4;
const RECOVERIES: AbilityRecoveryRule[] = [
    { chargeType: 'staminaCharge', chargesPerRecovery: 1, usesRecovered: 1 },
];

const DARK_WOLF_BITE_IMAGE = `<svg width="64" height="64" xmlns="http://www.w3.org/2000/svg">
  <circle cx="32" cy="32" r="20" fill="#2d2d2d" stroke="#1a1a1a" stroke-width="2"/>
  <path d="M20 28 L28 32 L20 36 M44 28 L36 32 L44 36" stroke="#fff" stroke-width="3" fill="none" stroke-linecap="round"/>
</svg>`;

const wolfBite = new ChargeAttack({
    id: '0003',
    name: 'Dark Wolf Bite',
    image: DARK_WOLF_BITE_IMAGE,
    damage: 3,
    windupTime: 1,
    lungeDuration: 0.4,
    cooldownDuration: 2,
    baseMaxRange: 100,
    aiMaxRange: 80,
    capsuleRadiusMultiplier: DARK_WOLF_BITE_CAPSULE_RADIUS_MULTIPLIER,
    knockbackTierOnBlock: 1,
    preview: { color: 0xff0000, width: 12 },
    effectType: 'bite',
    effectDuration: 0.2,
    tooltipText: 'Lunge at a target, dealing {3} damage to each enemy crossed',
    maxUses: MAX_USES,
    recoveries: RECOVERIES,
});

export const DarkWolfBiteAbility = wolfBite;
export const DarkWolfBiteCard = wolfBite.cardDef;
