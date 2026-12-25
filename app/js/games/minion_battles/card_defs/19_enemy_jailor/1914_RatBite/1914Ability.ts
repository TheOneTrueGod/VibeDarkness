/**
 * Rat Bite - a cell rat's nip. The rat is 24 px across and so is everything drawn for its bite: the closing circle on
 * the victim and the teeth that snap shut.
 */

import { BasicAttackBuilder } from '../../../abilities/archetypes/BasicAttackBuilder';
import { CROWD_SPACING_PLAYER_RADIUS_PADDING } from '../../../game/crowdSpacing/crowdSpacingConstants';
import { RAT_BITE_EFFECT_TYPE } from '../../../game/effect_defs/jailorEffects';
import { UNIT_SIZE_MAP } from '../../../game/units/unit_defs/unitConstants';
import { CELL_RAT_BITE, CELL_RAT_BITE_ID, JAILOR_DARK } from '../jailorConstants';

/** Nothing drawn for the bite is wider than the rat itself (px). */
export const CELL_RAT_BITE_MAX_WIDTH_PX = UNIT_SIZE_MAP.Tiny * 2;
/**
 * Centre to centre distance (px) at which a rat bites. Units give a hero more room than its body takes up; without
 * that room on top, a rat would be held just out of its own reach. Its unit's `aiSettings.maxRange` is this too.
 */
export const CELL_RAT_BITE_AI_RANGE_PX = CELL_RAT_BITE.reachPx + CROWD_SPACING_PLAYER_RADIUS_PADDING;
/** Radius (px) the closing circle starts at, and that of the teeth. */
const LOOK_RADIUS_PX = 10;

const IMAGE = `<svg width="64" height="64" xmlns="http://www.w3.org/2000/svg">
  <circle cx="32" cy="32" r="30" fill="#14171d"/>
  <path d="M12 22 Q32 10 52 22" stroke="#6b7280" stroke-width="3" fill="none" stroke-linecap="round"/>
  <path d="M25 18 L28 33 L32 18 Z M33 18 L37 33 L40 18 Z" fill="#e8eef6"/>
  <path d="M12 44 Q32 56 52 44" stroke="#6b7280" stroke-width="3" fill="none" stroke-linecap="round"/>
  <path d="M27 49 L29 39 L32 50 Z M33 50 L36 39 L38 49 Z" fill="#dbe4f0"/>
</svg>`;

const { ability: RatBiteAbility_1914, card: RatBiteCard_1914 } = BasicAttackBuilder({
    id: CELL_RAT_BITE_ID,
    name: 'Rat Bite',
    description: `A quick nip for {${CELL_RAT_BITE.damage}} damage.`,
    damage: CELL_RAT_BITE.damage,
    // Light, like everything else in the yard that is not a big attack: it banks no injury.
    injuryRatio: 0,
    image: IMAGE,
    windupDuration: CELL_RAT_BITE.windupSec,
    cooldownDuration: CELL_RAT_BITE.recoverSec,
    telegraphColor: JAILOR_DARK,
    aiMaxRange: CELL_RAT_BITE_AI_RANGE_PX,
    look: {
        telegraphStartRadius: LOOK_RADIUS_PX,
        hitEffect: { effectType: RAT_BITE_EFFECT_TYPE, radius: LOOK_RADIUS_PX },
        maxDrawnWidthPx: CELL_RAT_BITE_MAX_WIDTH_PX,
    },
}).build();

export { RatBiteAbility_1914, RatBiteCard_1914 };
