/**
 * Ghost Bite - what a king's ghost does to a hero when there is no torn shadow to go for. (Its bite at a torn shadow is
 * not a cast: see `game/tornShadows`.) Its `aiSettings` must not look for targets in passing (`candidateScope`), or
 * ghosts on their way to a shadow would stop to bite heroes.
 */

import type { AbilityStatic } from '../../../abilities/Ability';
import { BasicAttackBuilder } from '../../../abilities/archetypes/BasicAttackBuilder';
import { RAT_BITE_EFFECT_TYPE } from '../../../game/effect_defs/jailorEffects';
import { ENEMY_KING_GHOST, GHOST_BITE, GHOST_BITE_ID, KING_GHOST_RADIUS, KING_VIOLET } from '../kingConstants';

/** Radius (px) of the teeth. */
const TEETH_PX = 12;

const IMAGE = `<svg width="64" height="64" xmlns="http://www.w3.org/2000/svg">
  <circle cx="32" cy="32" r="30" fill="#14101f"/>
  <path d="M10 22 Q32 8 54 22 M10 44 Q32 58 54 44" stroke="#8b5cf6" stroke-width="3" fill="none" stroke-linecap="round"/>
  <path d="M18 18 L22 34 L27 15 Z M37 15 L42 34 L46 18 Z M22 49 L26 34 L31 52 Z M33 52 L38 34 L42 49 Z" fill="#d9ccff"/>
</svg>`;

const { ability } = BasicAttackBuilder({
    id: GHOST_BITE_ID,
    name: 'Ghost Bite',
    description: `Cold teeth, for {${GHOST_BITE.damage}} damage.`,
    damage: GHOST_BITE.damage,
    // Light: it banks no injury.
    injuryRatio: 0,
    image: IMAGE,
    windupDuration: GHOST_BITE.windupSec,
    cooldownDuration: GHOST_BITE.recoverSec,
    telegraphColor: KING_VIOLET,
    aiMaxRange: ENEMY_KING_GHOST.aiSettings?.maxRange,
    look: {
        telegraphStartRadius: TEETH_PX,
        hitEffect: { effectType: RAT_BITE_EFFECT_TYPE, radius: TEETH_PX },
        maxDrawnWidthPx: KING_GHOST_RADIUS * 2,
    },
}).build();

export const GhostBiteAbility_2190: AbilityStatic = { ...ability, warningSeenInDark: true };
