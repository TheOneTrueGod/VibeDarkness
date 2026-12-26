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
/** The Head Warden's own. The flick and the call are every Warden's. */
export const HEAD_WARDEN_SHACKLE_ID = '1206';
export const HEAD_WARDEN_SLAM_ID = '1207';
export const HEAD_WARDEN_STRIP_ID = '1208';

// --- The unit ------------------------------------------------------------------
export const WARDEN_CHARACTER_ID = 'iron_warden';
/** The stronger one, with the keys (`docs/plans/prison-missions-2-3.md`, Step 6). */
export const HEAD_WARDEN_CHARACTER_ID = 'head_warden';
/** Nearly all of it per hero: two heroes take him down more than twice as fast as one. */
export const WARDEN_BASE_HP = 10;
export const WARDEN_HP_PER_PLAYER = 140;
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
/** Longer than a chapter 3 hero's swings hold them (up to about 1.7 s), unless husk gas slows them. */
export const WARDEN_SLAM = { radius: 58, windupSec: 1.8, recoverSec: 0.6 } as const;
/** Quicker than the slam: it is what makes hanging on a chain dangerous. */
export const WARDEN_STRIP = { width: 64, windupSec: 1.5, recoverSec: 0.5 } as const;
export const WARDEN_SHACKLE = { markRadius: 26, windupSec: 1, recoverSec: 0.4, lengthPx: 3 * CELL_SIZE, holdSec: 6 } as const;
/** Weaker than the Jailor's: about two hits of a chapter 3 hero, three with friends about. */
export const WARDEN_STAKE_HP = { solo: 16, party: 26 } as const;
export const WARDEN_FLICK = { radius: 84, damage: 2, windupSec: 0.7, recoverSec: 0.3, shovePx: 26, lingerSec: 0.6, everySec: 3.2 } as const;

// --- The call --------------------------------------------------------------------
/** Share of his health at which he calls, once. */
export const WARDEN_CALL_AT = 0.5;
export const WARDEN_CALL = { windupSec: 0.8, recoverSec: 0.3, ringPx: 70 } as const;
/** Battle variable that counts how often a Warden has called for his husks. Missions and directors listen to it. */
export const WARDEN_CALL_VARIABLE = 'iron_warden_calls';

/** Battle variable: while it is 1 or more no Warden throws a chain. A mission sets it while everybody has to run. */
export const WARDEN_NO_CHAINS_VARIABLE = 'wardens_throw_no_chains';
