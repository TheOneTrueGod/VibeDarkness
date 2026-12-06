/**
 * Rock Wall — the wall variant of Stone Tomb (0530), granted by the Rock Wall research, which
 * replaces the Stone Tomb card. Same two-stage cast (`buildStoneTombAbility`), but stage 1 raises a
 * 3x1 stone line across the caster's front and stage 2 lays gravel on every tile touching it.
 *
 * The slot has a Tomb / Wall mode strip: Tomb casts Stone Tomb (its own uses and rock cost). When
 * Wall can't be paid for, the slot casts Stone Tomb instead.
 */

import type { AbilityStatic } from '../../../abilities/Ability';
import { type CardDef } from '../../types';
import { buildStoneTombAbility, StoneTomb } from '../0530_StoneTomb/0530Ability';
import {
    STONE_TOMB_KNOCKBACK_TIER,
    STONE_TOMB_STAGE1_DAMAGE,
    STONE_TOMB_STAGE2_DAMAGE,
    STONE_WALL_LENGTH,
    ROCK_WALL_ROCK_COST,
} from '../earthCoreConstants';

const ABILITY_ID = '0539';

/** Mode ids on the card's Tomb / Wall strip. */
export const ROCK_WALL_TOMB_MODE = 'tomb';
export const ROCK_WALL_WALL_MODE = 'wall';

const ROCK_WALL_IMAGE = `<svg width="40" height="40" xmlns="http://www.w3.org/2000/svg">
  <rect x="3" y="24" width="34" height="10" rx="2" fill="#a08c6e" opacity="0.6"/>
  <rect x="3" y="14" width="10" height="12" rx="2" fill="#6b6b6b" stroke="#4a4a4a" stroke-width="1.5"/>
  <rect x="15" y="14" width="10" height="12" rx="2" fill="#6b6b6b" stroke="#4a4a4a" stroke-width="1.5"/>
  <rect x="27" y="14" width="10" height="12" rx="2" fill="#6b6b6b" stroke="#4a4a4a" stroke-width="1.5"/>
  <path d="M6 19 L10 19 M18 19 L22 19 M30 19 L34 19" stroke="#bdbdbd" stroke-width="1.5"/>
  <rect x="3" y="6" width="34" height="8" rx="2" fill="#a08c6e" opacity="0.6"/>
</svg>`;

export const RockWallAbility_0539: AbilityStatic = buildStoneTombAbility({
    id: ABILITY_ID,
    name: 'Rock Wall',
    flavorText: 'The ground stands up between you and what is coming.',
    image: ROCK_WALL_IMAGE,
    wall: true,
    rockCost: ROCK_WALL_ROCK_COST,
    tooltip: [
        `Raise a {${STONE_WALL_LENGTH}x1} stone wall, dealing {${STONE_TOMB_STAGE1_DAMAGE}} damage on it and {${STONE_TOMB_STAGE2_DAMAGE}} around it`,
        `{Knockback ${STONE_TOMB_KNOCKBACK_TIER}}`,
        `When you can't pay for it, the slot casts Stone Tomb instead.`,
    ],
    abilityModes: {
        // The base card is always the left segment.
        modes: [ROCK_WALL_TOMB_MODE, ROCK_WALL_WALL_MODE],
        defaultMode: ROCK_WALL_WALL_MODE,
        toggleStyle: 'cycle',
        modeAbilityIds: { [ROCK_WALL_TOMB_MODE]: StoneTomb.id },
        modeLabels: { [ROCK_WALL_WALL_MODE]: 'Wall', [ROCK_WALL_TOMB_MODE]: 'Tomb' },
        modeDescriptions: {
            [ROCK_WALL_WALL_MODE]: `Raise a ${STONE_WALL_LENGTH}x1 stone wall`,
            [ROCK_WALL_TOMB_MODE]: 'Cast Stone Tomb instead',
        },
        fallbackMode: ROCK_WALL_TOMB_MODE,
        ownedCardModes: [ROCK_WALL_TOMB_MODE],
    },
});

export const RockWallCard: CardDef = {
    abilityId: ABILITY_ID,
};
