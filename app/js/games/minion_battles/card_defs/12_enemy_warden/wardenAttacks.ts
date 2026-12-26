/**
 * What every Warden throws, so far as it is the same: the shared attacks of `../gaolerAttacks` with a Warden's words,
 * pictures and colours. Each Warden hands in his own id, numbers and strike rules.
 */

import type { AbilityStatic } from '../../abilities/Ability';
import { GAOL_STAKE_CHARACTER_ID, JAILOR_IRON } from '../19_enemy_jailor/jailorConstants';
import type { BigStrikeRules } from '../gaolerAttacks/bigAttack';
import { defineChainLane, type ChainLaneDef } from '../gaolerAttacks/chainLane';
import { defineShackle, type ShackleNumbers } from '../gaolerAttacks/shackle';
import { defineSlam, type SlamDef } from '../gaolerAttacks/slam';
import { WARDEN_SLAM_REACH, WARDEN_STAKE_HITS, WARDEN_STRIP_REACH } from './wardenConstants';

const SHACKLE_IMAGE = `<svg width="64" height="64" xmlns="http://www.w3.org/2000/svg">
  <circle cx="32" cy="32" r="30" fill="#14171d"/>
  <path d="M32 8 L32 22" stroke="#dbe4f0" stroke-width="4" stroke-dasharray="6 4" stroke-linecap="round"/>
  <path d="M21 34 A12 12 0 1 0 43 34" fill="none" stroke="#ffb44d" stroke-width="5" stroke-linecap="round"/>
  <path d="M21 34 A11 11 0 0 1 43 34" fill="none" stroke="#c4cad4" stroke-width="4" stroke-linecap="round"/>
  <circle cx="21" cy="34" r="3" fill="#dbe4f0"/><circle cx="43" cy="34" r="3" fill="#dbe4f0"/>
</svg>`;

const SLAM_IMAGE = `<svg width="64" height="64" xmlns="http://www.w3.org/2000/svg">
  <circle cx="32" cy="32" r="30" fill="#14171d"/>
  <ellipse cx="32" cy="47" rx="19" ry="8" fill="#ff4d3d" fill-opacity="0.25" stroke="#ff4d3d" stroke-width="2.5"/>
  <path d="M22 22 L22 34 Q22 44 32 44 Q42 44 42 34 L42 22 Z" fill="#4a505c" stroke="#9aa1ab" stroke-width="2.5" stroke-linejoin="round"/>
  <path d="M27 22 L27 32 M32 22 L32 33 M37 22 L37 32" stroke="#9aa1ab" stroke-width="2" stroke-linecap="round"/>
  <path d="M32 6 L32 16" stroke="#ffb44d" stroke-width="3" stroke-dasharray="5 3" stroke-linecap="round"/>
</svg>`;

const STRIP_IMAGE = `<svg width="64" height="64" xmlns="http://www.w3.org/2000/svg">
  <circle cx="32" cy="32" r="30" fill="#14171d"/>
  <path d="M8 24 L48 24 L48 40 L8 40 Z" fill="#ff4d3d" fill-opacity="0.25" stroke="#ff4d3d" stroke-width="2.5" stroke-linejoin="round"/>
  <path d="M10 32 L44 32" stroke="#ffb44d" stroke-width="4" stroke-dasharray="7 4" stroke-linecap="round"/>
  <path d="M50 16 L58 16 L58 48 L50 48 Z" fill="#4a505c" stroke="#9aa1ab" stroke-width="2"/>
</svg>`;

/** Chains one hero to a stake that comes up beside them. */
export function wardenShackle(id: string, numbers: ShackleNumbers): AbilityStatic {
    return defineShackle({
        id,
        name: 'Shackle',
        image: SHACKLE_IMAGE,
        windupLabel: 'Shackle thrown',
        tooltip: `Chains a hero to a stake for {${numbers.holdSec}} seconds; dodge it, or break the stake with {${WARDEN_STAKE_HITS}} hits`,
        numbers,
        stake: { characterId: GAOL_STAKE_CHARACTER_ID, name: 'Gaol Stake', health: { hits: WARDEN_STAKE_HITS } },
        color: JAILOR_IRON,
    });
}

/** A circle on the target's spot. */
export function wardenSlam(id: string, numbers: SlamDef['numbers'], strike: BigStrikeRules): AbilityStatic {
    return defineSlam({
        id,
        name: 'Slam',
        image: SLAM_IMAGE,
        windupLabel: 'Fist raised',
        tooltip: `Slams a marked circle for {${strike.damage}} damage`,
        numbers,
        strike,
        reach: WARDEN_SLAM_REACH,
    });
}

/** A strip from him over the target's stake, up to the first solid tile: a pillar is cover. */
export function wardenStrip(id: string, numbers: ChainLaneDef['numbers'], strike: BigStrikeRules): AbilityStatic {
    return defineChainLane({
        id,
        name: 'Chain Strip',
        image: STRIP_IMAGE,
        windupLabel: 'Chain drawn back',
        tooltip: `Whips a chain through the stake: {${strike.damage}} damage in a strip up to the first wall or pillar`,
        numbers,
        strike,
        reach: WARDEN_STRIP_REACH,
        runsTo: 'solid',
    });
}
