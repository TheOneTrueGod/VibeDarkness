/**
 * Thrown Dark - darkness lobbed over the yard's bars onto a marked circle. Nobody casts it: the arena fire director
 * (`game/directors/arenaFire`) marks the floor and lands it, and this ability owns its damage, so it can be blocked
 * (from the middle of the circle), is named in the battle log and shows up in the bestiary.
 */

import type { AbilityStatic } from '../../../abilities/Ability';
import { AbilityPhase } from '../../../abilities/abilityTimings';
import { defineAbility } from '../../../abilities/defineAbility';
import { YARD_LOB, YARD_LOB_ID } from '../jailorConstants';

const IMAGE = `<svg width="64" height="64" xmlns="http://www.w3.org/2000/svg">
  <circle cx="32" cy="32" r="30" fill="#14171d"/>
  <ellipse cx="32" cy="50" rx="20" ry="6" fill="none" stroke="#b18cff" stroke-width="2" stroke-dasharray="5 4"/>
  <path d="M14 10 Q30 6 34 20" stroke="#b18cff" stroke-width="2" fill="none" opacity="0.5" stroke-linecap="round"/>
  <circle cx="34" cy="30" r="11" fill="#1e063c" stroke="#b18cff" stroke-width="2.5"/>
  <circle cx="30" cy="26" r="3" fill="#e2d4ff" opacity="0.7"/>
</svg>`;

export const ThrownDarkAbility_1916: AbilityStatic = defineAbility({
    id: YARD_LOB_ID,
    name: 'Thrown Dark',
    image: IMAGE,
    resourceCost: null,
    rechargeTurns: 0,
    prefireTime: 0,
    // Never runs (nobody casts it); every registered ability has at least one interval.
    abilityTimings: [{ id: 'land', start: 0, end: 0.1, abilityPhase: AbilityPhase.Active }],
    targets: [],
    getRange: () => null,
    // Light: it stings, but it banks no injury and holds nobody for a beat: not its owner, who is nowhere near it, and
    // not the hero, who may be on the way out of a big attack.
    injuryRatio: 0,
    hitImpact: { hitstopSeconds: 0, hitstunSeconds: 0 },
    getDamage: () => YARD_LOB.damage,
    getTooltipText: () => [`Darkness lands on a marked circle, dealing {${YARD_LOB.damage}} damage to everyone in it`],
});
