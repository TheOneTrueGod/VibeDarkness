/**
 * Devoured Light (2120 to 2124) - he marks a pattern of tiles, hits whoever stands on it, and takes the light off them:
 * pitch dark for a while, then a thin dark that stays until daylight clears it. Every room has patterns of its own, and
 * each pattern its own way out.
 */

import type { AbilityStatic } from '../../../abilities/Ability';
import { defineMarkedStrike } from '../../../abilities/archetypes/defineMarkedStrike';
import { tilePatternsInTurn, type TilePatternTurn } from '../../../abilities/tilePatternStrike';
import { GATHER_LIGHT_TILE_DARKNESS } from '../../08_light_core/0804_GatherLight/0804Constants';
import { SCRIPTED_CAST } from '../../gaolerAttacks/aim';
import {
    KING_BIG_DAMAGE,
    KING_BODY_SHARE,
    KING_DEVOUR,
    KING_DEVOUR_ALTAR_ID,
    KING_DEVOUR_BOARD_ID,
    KING_DEVOUR_HALL_ID,
    KING_DEVOUR_NAVE_ID,
    KING_DEVOUR_THRONE_ID,
    KING_RED,
} from '../kingConstants';

const IMAGE = `<svg width="64" height="64" xmlns="http://www.w3.org/2000/svg">
  <circle cx="32" cy="32" r="30" fill="#0d0719"/>
  <path d="M27 14 h10 v10 h-10 Z M17 24 h10 v10 h-10 Z M37 24 h10 v10 h-10 Z M27 34 h10 v10 h-10 Z M7 34 h10 v10 h-10 Z M47 34 h10 v10 h-10 Z" fill="#e0445a" fill-opacity="0.3" stroke="#e0445a" stroke-width="2" stroke-linejoin="round"/>
  <path d="M27 50 L32 44 L37 50 L32 56 Z" fill="#ffd36b" opacity="0.85"/>
</svg>`;

function defineDevour(id: string, patterns: readonly TilePatternTurn[]): AbilityStatic {
    const { windupSec, recoverSec, darkSec } = KING_DEVOUR;
    return defineMarkedStrike({
        id,
        name: 'Devoured Light',
        image: IMAGE,
        tooltip: [
            `Devours the light on a pattern of tiles: {${KING_BIG_DAMAGE}} damage to everyone on them`,
            `No light reaches that floor for {${darkSec}} seconds, and a thin dark stays behind`,
        ],
        windupLabel: 'He draws in the light',
        timing: { windupSec, recoverSec },
        strike: {
            damage: KING_BIG_DAMAGE,
            color: KING_RED,
            bodyShare: KING_BODY_SHARE,
            shapes: tilePatternsInTurn(patterns, `king_devour_${id}`),
        },
        aiSettings: SCRIPTED_CAST,
        leavesDark: { pitchDarkSec: darkSec, tileDarkness: GATHER_LIGHT_TILE_DARKNESS },
        warningSeenInDark: true,
    });
}

export const DevourThroneAbility_2120 = defineDevour(KING_DEVOUR_THRONE_ID, [{ id: 'rays' }, { id: 'crown' }]);
/** One colour of the squares now, the other one next time. */
export const DevourBoardAbility_2121 = defineDevour(KING_DEVOUR_BOARD_ID, [{ id: 'squares' }]);
export const DevourHallAbility_2122 = defineDevour(KING_DEVOUR_HALL_ID, [{ id: 'spiral' }]);
/** The crescent lies round the hero, open on the side away from him. */
export const DevourNaveAbility_2123 = defineDevour(KING_DEVOUR_NAVE_ID, [{ id: 'crescent', round: 'target' }, { id: 'maw' }]);
export const DevourAltarAbility_2124 = defineDevour(KING_DEVOUR_ALTAR_ID, [{ id: 'rays' }, { id: 'maw' }]);
