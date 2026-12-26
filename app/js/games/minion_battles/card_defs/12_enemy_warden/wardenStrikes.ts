/** The rules of the Wardens' big attacks. Nobody counts their misses. */

import type { BigStrikeRules } from '../gaolerAttacks/bigAttack';
import { JAILOR_BELL, JAILOR_RED } from '../19_enemy_jailor/jailorConstants';
import { HEAD_WARDEN_BIG_DAMAGE, WARDEN_BIG_DAMAGE } from './wardenConstants';

export const WARDEN_BIG_STRIKE: BigStrikeRules = {
    damage: WARDEN_BIG_DAMAGE,
    color: JAILOR_RED,
    bodyShare: JAILOR_BELL.bodyShare,
};

export const HEAD_WARDEN_BIG_STRIKE: BigStrikeRules = { ...WARDEN_BIG_STRIKE, damage: HEAD_WARDEN_BIG_DAMAGE };
