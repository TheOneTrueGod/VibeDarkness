/**
 * Slit Arrow (2001), Iron Ring (2002) and Lights Out (2003): the name and picture of what the prison wing does to
 * people. Nobody casts them; directors set them off (see `trapConstants.ts`, `bellConstants.ts`) and these own the hit, so it can be
 * blocked and is named in the battle log.
 */

import type { AbilityStatic } from '../../abilities/Ability';
import { AbilityPhase } from '../../abilities/abilityTimings';
import { defineAbility } from '../../abilities/defineAbility';
import { deactivateProjectileOnBlock } from '../../abilities/effectHelpers';
import { LIGHTS_OUT, LIGHTS_OUT_ID } from './bellConstants';
import { IRON_RING_ID, WALL_ARROW, WALL_ARROW_ID } from './trapConstants';

const icon = (body: string): string =>
    `<svg width="64" height="64" xmlns="http://www.w3.org/2000/svg"><circle cx="32" cy="32" r="30" fill="#14171d"/>${body}</svg>`;

const SLIT_ARROW_IMAGE = icon(
    '<rect x="6" y="8" width="16" height="48" rx="2" fill="#3a3f49"/><rect x="12" y="18" width="5" height="28" rx="2" fill="#05060a"/>' +
        '<path d="M22 32 H48" stroke="#dbe4f0" stroke-width="3" stroke-linecap="round"/><path d="M57 32 L45 25 L48 32 L45 39 Z" fill="#dbe4f0"/>',
);
const IRON_RING_IMAGE = icon(
    '<circle cx="32" cy="38" r="13" fill="none" stroke="#6b7280" stroke-width="6"/><circle cx="32" cy="38" r="13" fill="none" stroke="#dbe4f0" stroke-width="1.5"/>' +
        '<ellipse cx="32" cy="22" rx="5" ry="7" fill="none" stroke="#ffb44d" stroke-width="3"/><ellipse cx="32" cy="12" rx="4" ry="6" fill="none" stroke="#dbe4f0" stroke-width="3"/>',
);
const LIGHTS_OUT_IMAGE = icon(
    '<path d="M14 6 H26 V14 H20 V20" fill="none" stroke="#6b7280" stroke-width="4" stroke-linecap="round"/><path d="M12 22 H28 L25 40 H15 Z" fill="#2a2d35" stroke="#6b7280" stroke-width="2.5"/>' +
        '<path d="M36 46 Q36 26 46 26 Q56 26 56 46 L59 50 H33 Z" fill="#8a6a2f" stroke="#ffb44d" stroke-width="2"/><circle cx="46" cy="53" r="3" fill="#ffb44d"/>',
);

/** What is common to a source of damage that nobody casts. */
const NEVER_CAST = {
    resourceCost: null,
    rechargeTurns: 0,
    prefireTime: 0,
    // Never runs; every registered ability has at least one interval.
    abilityTimings: [{ id: 'fire', start: 0, end: 0.1, abilityPhase: AbilityPhase.Active }],
    targets: [],
    getRange: () => null,
    hitImpact: { hitstopSeconds: 0, hitstunSeconds: 0 },
};

export const CASTLE_TRAP_ABILITIES: readonly AbilityStatic[] = [
    defineAbility({
        ...NEVER_CAST,
        id: WALL_ARROW_ID,
        name: 'Slit Arrow',
        image: SLIT_ARROW_IMAGE,
        injuryRatio: 0,
        getDamage: () => WALL_ARROW.damage,
        onAttackBlocked(_engine, _defender, attackInfo) {
            deactivateProjectileOnBlock(attackInfo);
        },
        getTooltipText: () => [`An arrow flies out of a slit in the wall, dealing {${WALL_ARROW.damage}} damage`],
    }),
    defineAbility({
        ...NEVER_CAST,
        id: IRON_RING_ID,
        name: 'Iron Ring',
        image: IRON_RING_IMAGE,
        injuryRatio: 0,
        damageModifierMultiplier: 0,
        getDamage: () => 0,
        getTooltipText: () => ['A ring in the floor chains the first foot that touches it'],
    }),
    defineAbility({
        ...NEVER_CAST,
        id: LIGHTS_OUT_ID,
        name: 'Lights Out',
        image: LIGHTS_OUT_IMAGE,
        getDamage: () => LIGHTS_OUT.damage,
        getTooltipText: () => [`The bell rings and all lamps go out but two. Whoever is not under one takes {${LIGHTS_OUT.damage}} damage`],
    }),
];
