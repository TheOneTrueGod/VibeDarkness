/** `WARDEN_BIG_STRIKE`: the rules of the Iron Warden's big attacks. Nobody counts his misses. */

import type { BigStrikeRules } from '../gaolerAttacks/bigAttack';
import { JAILOR_BELL, JAILOR_RED } from '../19_enemy_jailor/jailorConstants';
import { WARDEN_BIG_DAMAGE } from './wardenConstants';

export const WARDEN_BIG_STRIKE: BigStrikeRules = {
    damage: WARDEN_BIG_DAMAGE,
    color: JAILOR_RED,
    bodyShare: JAILOR_BELL.bodyShare,
};
