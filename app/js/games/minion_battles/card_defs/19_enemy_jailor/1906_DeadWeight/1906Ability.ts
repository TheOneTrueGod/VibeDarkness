/**
 * Dead Weight - a slam on every chained hero at once, where they stand as he starts. With two of them on chains the
 * circles are a little smaller, so that one hero's way out is not the other's circle. With nobody on a chain it comes
 * down on the hero nearest to him.
 */

import type { AbilityStatic } from '../../../abilities/Ability';
import type { CastBehaviourBaseContext } from '../../../abilities/castBehaviourTypes';
import type { StrikeShape } from '../../../abilities/strikeShapes';
import { liveChainOn } from '../../../game/chains/chainGeometry';
import type { Unit } from '../../../game/units/Unit';
import { JAILOR_BIG_DAMAGE, JAILOR_DEAD_WEIGHT, JAILOR_DEAD_WEIGHT_ID } from '../jailorConstants';
import { defineBigAttack, livingHeroes } from '../jailorStrikes';

const IMAGE = `<svg width="64" height="64" xmlns="http://www.w3.org/2000/svg">
  <circle cx="32" cy="32" r="30" fill="#14171d"/>
  <circle cx="20" cy="42" r="12" fill="#ff4d3d" fill-opacity="0.25" stroke="#ff4d3d" stroke-width="2.5"/>
  <circle cx="45" cy="42" r="12" fill="#ff4d3d" fill-opacity="0.25" stroke="#ff4d3d" stroke-width="2.5"/>
  <path d="M32 8 L22 28 M32 8 L43 28" stroke="#ffb44d" stroke-width="3" stroke-dasharray="6 3" stroke-linecap="round"/>
  <circle cx="20" cy="38" r="7" fill="#4a505c" stroke="#9aa1ab" stroke-width="2"/>
  <circle cx="45" cy="38" r="7" fill="#4a505c" stroke="#9aa1ab" stroke-width="2"/>
</svg>`;

function weights({ engine, caster }: CastBehaviourBaseContext): StrikeShape[] {
    const heroes = livingHeroes(engine, caster);
    const chained = heroes.filter((hero) => liveChainOn(engine, hero) !== null);
    const marked = chained.length > 0 ? chained : nearest(heroes, caster);
    const r = marked.length > 1 ? JAILOR_DEAD_WEIGHT.radiusShared : JAILOR_DEAD_WEIGHT.radius;
    return marked.map(({ x, y }) => ({ kind: 'circle', x, y, r }));
}

function nearest(heroes: readonly Unit[], to: Unit): Unit[] {
    const away = (hero: Unit) => Math.hypot(hero.x - to.x, hero.y - to.y);
    return [...heroes].sort((a, b) => away(a) - away(b)).slice(0, 1);
}

export const DeadWeightAbility_1906: AbilityStatic = defineBigAttack({
    id: JAILOR_DEAD_WEIGHT_ID,
    name: 'Dead Weight',
    image: IMAGE,
    timing: JAILOR_DEAD_WEIGHT,
    windupLabel: 'Every chain pulled tight',
    // It finds its own marks: everyone on a chain.
    targets: [],
    shapes: weights,
    tooltip: `Slams every chained hero at once for {${JAILOR_BIG_DAMAGE}} damage`,
});
