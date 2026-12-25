/**
 * Slit Arrow - what comes out of the slits in the yard's bars. Nobody casts it: the arena fire director
 * (`game/directors/arenaFire`) aims, warns and fires the arrows, and this ability owns their damage, so they can be
 * blocked, are named in the battle log and show up in the bestiary.
 */

import type { AbilityStatic } from '../../../abilities/Ability';
import { AbilityPhase } from '../../../abilities/abilityTimings';
import { defineAbility } from '../../../abilities/defineAbility';
import { deactivateProjectileOnBlock } from '../../../abilities/effectHelpers';
import { YARD_ARROW, YARD_ARROW_ID } from '../jailorConstants';

const IMAGE = `<svg width="64" height="64" xmlns="http://www.w3.org/2000/svg">
  <circle cx="32" cy="32" r="30" fill="#14171d"/>
  <path d="M10 8 V56 M18 5 V59" stroke="#4b5563" stroke-width="4" stroke-linecap="round"/>
  <path d="M6 32 H24" stroke="#e8eef6" stroke-width="2" opacity="0.45" stroke-linecap="round"/>
  <path d="M22 32 H48" stroke="#dbe4f0" stroke-width="3" stroke-linecap="round"/>
  <path d="M57 32 L45 25 L48 32 L45 39 Z" fill="#dbe4f0"/>
  <path d="M27 32 L21 26 M27 32 L21 38" stroke="#94a3b8" stroke-width="2" stroke-linecap="round"/>
</svg>`;

export const YardArrowAbility_1915: AbilityStatic = defineAbility({
    id: YARD_ARROW_ID,
    name: 'Slit Arrow',
    image: IMAGE,
    resourceCost: null,
    rechargeTurns: 0,
    prefireTime: 0,
    // Never runs (nobody casts it); every registered ability has at least one interval.
    abilityTimings: [{ id: 'fire', start: 0, end: 0.1, abilityPhase: AbilityPhase.Active }],
    targets: [],
    getRange: () => null,
    // Light: it stings, but it banks no injury and holds nobody for a beat: not its owner, who is nowhere near it, and
    // not the hero, who may be on the way out of a big attack.
    injuryRatio: 0,
    hitImpact: { hitstopSeconds: 0, hitstunSeconds: 0 },
    getDamage: () => YARD_ARROW.damage,
    onAttackBlocked(_engine, _defender, attackInfo) {
        deactivateProjectileOnBlock(attackInfo);
    },
    getTooltipText: () => [`Arrows fly in through the bars, dealing {${YARD_ARROW.damage}} damage`],
});
