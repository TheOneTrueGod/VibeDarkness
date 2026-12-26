/**
 * The Iron Warden in numbers: ids, sizes, timings and damage, in one place so the fight can be tuned here. World
 * seconds and world px unless a name says otherwise. Dependency-light on purpose (unit defs import it).
 *
 * He is the Jailor's lesser cousin: his attacks are the shared ones in `../gaolerAttacks`, slower and lighter, and
 * his colours, his stake and how much of a body a big attack needs are the Jailor's.
 */

import { CELL_SIZE } from '../../terrain/TerrainGrid';

// --- Ability ids (group 12) --------------------------------------------------
export const WARDEN_SHACKLE_ID = '1201';
export const WARDEN_SLAM_ID = '1202';
export const WARDEN_STRIP_ID = '1203';
export const WARDEN_FLICK_ID = '1204';
export const WARDEN_CALL_ID = '1205';

// --- The unit ------------------------------------------------------------------
export const WARDEN_CHARACTER_ID = 'iron_warden';
/** Nearly all of it per hero: two heroes take him down more than twice as fast as one. */
export const WARDEN_BASE_HP = 6;
export const WARDEN_HP_PER_PLAYER = 84;
export const WARDEN_SPEED = 48;

// --- His pace (`wardenScript.ts`) ------------------------------------------------
/**
 * One round is the shackle, the strip, two slams and the two walks between them. The strip and the first slam have to
 * land while the chain holds (`WARDEN_SHACKLE.holdSec`), and the round has to be longer than the chain.
 */
export const WARDEN_PACE = {
    /** He stands guard until a hero he can see is this close. */
    noticePx: 300,
    /** He stops this far from the hero he follows: just outside his flick. */
    stalkStopPx: 110,
    openerSec: 1,
    firstWalkSec: 2.5,
    secondWalkSec: 2,
} as const;

// --- Attacks ---------------------------------------------------------------------
export const WARDEN_BIG_DAMAGE = 6;
/**
 * How his big attacks get to where they land (drawing only, see `StrikeReach`): for the slam he hurls a weight on a
 * chain, for the strip he drives it straight down the lane.
 */
export const WARDEN_SLAM_REACH = { look: 'thrown', travelSec: 0.5, returnSec: 0.3, slidePx: 22 } as const;
export const WARDEN_STRIP_REACH = { look: 'thrust', travelSec: 0.2, returnSec: 0.3, slidePx: 34 } as const;
/** Longer than a chapter 3 hero's swings hold them (up to about 1.7 s), unless husk gas slows them. */
export const WARDEN_SLAM = { radius: 58, windupSec: 1.8, recoverSec: 0.6 } as const;
/** Quicker than the slam: it is what makes hanging on a chain dangerous. */
export const WARDEN_STRIP = { width: 64, windupSec: 1.5, recoverSec: 0.5 } as const;
export const WARDEN_SHACKLE = { markRadius: 26, windupSec: 1, recoverSec: 0.4, lengthPx: 3 * CELL_SIZE, holdSec: 6 } as const;
/** Every hit on his stake takes 1, however hard it is, so this many hits break it. */
export const WARDEN_STAKE_HITS = 3;
export const WARDEN_FLICK = { radius: 84, damage: 2, windupSec: 0.9, recoverSec: 0.3, shovePx: 26, lingerSec: 0.6, everySec: 3.2 } as const;

// --- The call --------------------------------------------------------------------
/** Share of his health at which he calls, once. */
export const WARDEN_CALL_AT = 0.5;
export const WARDEN_CALL = { windupSec: 0.8, recoverSec: 0.3, ringPx: 70 } as const;
/** Battle variable that counts how often a Warden has called for his husks. Missions and directors listen to it. */
export const WARDEN_CALL_VARIABLE = 'iron_warden_calls';
