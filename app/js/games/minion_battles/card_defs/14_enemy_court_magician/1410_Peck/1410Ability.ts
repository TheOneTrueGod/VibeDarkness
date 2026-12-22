/**
 * Peck - the familiar raven's only attack: a quick stab of the beak. Its reflection pecks along with it (`reflection`
 * component), so a hero between the two is pecked from both sides.
 */

import { BasicAttackBuilder } from '../../../abilities/archetypes/BasicAttackBuilder';
import { COURT_TELEGRAPH_RED, PECK_ABILITY_ID } from '../courtMagicianConstants';
import IMAGE from './peck.svg?raw';

export const PECK_DAMAGE = 2;

const { ability: PeckAbility_1410, card: PeckCard_1410 } = BasicAttackBuilder({
    id: PECK_ABILITY_ID,
    name: 'Peck',
    description: `Peck the target for {${PECK_DAMAGE}} damage.`,
    damage: PECK_DAMAGE,
    image: IMAGE,
    windupDuration: 0.4,
    // With the 0.1 s strike, one peck every 2 s.
    cooldownDuration: 1.5,
    telegraphColor: COURT_TELEGRAPH_RED,
    // Line 30 + thickness 20 + the target's radius 20, like the Swarmling Bite.
    aiMaxRange: 70,
}).build();

export { PeckAbility_1410, PeckCard_1410 };
