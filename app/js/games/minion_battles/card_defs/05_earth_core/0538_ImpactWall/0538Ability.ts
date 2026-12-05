/**
 * Impact Wall — the wall variant of Rock Slide (0537), granted by the Impact Wall research, which
 * replaces the Rock Slide card. Same cast (`buildRockSlideAbility`), but three rocks launch side by
 * side across the slide, each lands a slightly lighter hit, and the volley strikes each unit once.
 *
 * The slot has a Slide / Wall mode strip: Slide casts Rock Slide (its own uses and rock cost). When
 * Wall can't be paid for, the slot casts Rock Slide instead.
 */

import type { AbilityStatic } from '../../../abilities/Ability';
import { type CardDef } from '../../types';
import { buildRockSlideAbility, RockSlideAbility_0537 } from '../0537_RockSlide/0537Ability';
import {
    IMPACT_WALL_DAMAGE,
    IMPACT_WALL_MAX_USES,
    IMPACT_WALL_ROCK_COST,
    ROCK_SLIDE_KNOCKBACK_TIER,
    STONE_WALL_LENGTH,
} from '../earthCoreConstants';

const ABILITY_ID = '0538';

/** Mode ids on the card's Slide / Wall strip. */
export const IMPACT_WALL_SLIDE_MODE = 'slide';
export const IMPACT_WALL_WALL_MODE = 'wall';

const IMPACT_WALL_IMAGE = `<svg width="40" height="40" xmlns="http://www.w3.org/2000/svg">
  <rect x="4" y="3" width="13" height="10" rx="2" fill="#757575" stroke="#4a4a4a" stroke-width="1.5"/>
  <rect x="4" y="15" width="13" height="10" rx="2" fill="#757575" stroke="#4a4a4a" stroke-width="1.5"/>
  <rect x="4" y="27" width="13" height="10" rx="2" fill="#757575" stroke="#4a4a4a" stroke-width="1.5"/>
  <path d="M22 8 L34 8 M30 4 L34 8 L30 12 M22 20 L34 20 M30 16 L34 20 L30 24 M22 32 L34 32 M30 28 L34 32 L30 36" fill="none" stroke="#e5e7eb" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>
</svg>`;

export const ImpactWallAbility_0538: AbilityStatic = buildRockSlideAbility({
    id: ABILITY_ID,
    name: 'Impact Wall',
    flavorText: 'The stone does not lie down where it lands.',
    image: IMPACT_WALL_IMAGE,
    wall: true,
    damage: IMPACT_WALL_DAMAGE,
    rockCost: IMPACT_WALL_ROCK_COST,
    maxUses: IMPACT_WALL_MAX_USES,
    tooltip: [
        `Launch {${STONE_WALL_LENGTH}} stones side by side, dealing {${IMPACT_WALL_DAMAGE}} damage to each enemy once`,
        `{Knockback ${ROCK_SLIDE_KNOCKBACK_TIER}}`,
        `When you can't pay for it, the slot casts Rock Slide instead.`,
    ],
    abilityModes: {
        // The base card is always the left segment.
        modes: [IMPACT_WALL_SLIDE_MODE, IMPACT_WALL_WALL_MODE],
        defaultMode: IMPACT_WALL_WALL_MODE,
        toggleStyle: 'cycle',
        modeAbilityIds: { [IMPACT_WALL_SLIDE_MODE]: RockSlideAbility_0537.id },
        modeLabels: { [IMPACT_WALL_WALL_MODE]: 'Wall', [IMPACT_WALL_SLIDE_MODE]: 'Slide' },
        modeDescriptions: {
            [IMPACT_WALL_WALL_MODE]: `Launch ${STONE_WALL_LENGTH} stones side by side`,
            [IMPACT_WALL_SLIDE_MODE]: 'Cast Rock Slide instead',
        },
        fallbackMode: IMPACT_WALL_SLIDE_MODE,
        ownedCardModes: [IMPACT_WALL_SLIDE_MODE],
    },
});

export const ImpactWallCard: CardDef = {
    abilityId: ABILITY_ID,
};
