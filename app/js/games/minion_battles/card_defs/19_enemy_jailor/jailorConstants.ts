/**
 * The Jailor fight in numbers: ids, sizes, timings and damage, in one place so the fight can be tuned here.
 * World seconds and world px unless a name says otherwise. Dependency-light on purpose (unit defs import it).
 */

import type { AreaSections } from '../../game/arenas/areaSections';
import { CELL_SIZE } from '../../terrain/TerrainGrid';

// --- Ability ids (group 19) --------------------------------------------------
export const JAILOR_SLAM_ID = '1901';
export const JAILOR_SHACKLE_ID = '1902';
export const JAILOR_CHAIN_LANE_ID = '1903';
export const JAILOR_CHAIN_RING_ID = '1904';
export const JAILOR_TWIN_LANES_ID = '1905';
export const JAILOR_DEAD_WEIGHT_ID = '1906';
export const JAILOR_CHARGE_ID = '1907';
export const JAILOR_BELL_ID = '1908';
export const JAILOR_DOUBLE_BELL_ID = '1909';
export const JAILOR_LAST_NAME_ID = '1910';
export const JAILOR_REEL_ID = '1911';
export const JAILOR_KEYS_ID = '1912';
export const JAILOR_RATS_ID = '1913';
export const CELL_RAT_BITE_ID = '1914';
export const YARD_ARROW_ID = '1915';
export const YARD_LOB_ID = '1916';

/** His big attacks: red, blockable, and each counts on the tally when it touches nobody. */
export const JAILOR_BIG_ATTACK_IDS: readonly string[] = [
    JAILOR_SLAM_ID,
    JAILOR_CHAIN_LANE_ID,
    JAILOR_CHAIN_RING_ID,
    JAILOR_TWIN_LANES_ID,
    JAILOR_DEAD_WEIGHT_ID,
    JAILOR_CHARGE_ID,
    JAILOR_BELL_ID,
    JAILOR_DOUBLE_BELL_ID,
    JAILOR_REEL_ID,
];

// --- Characters --------------------------------------------------------------
export const JAILOR_CHARACTER_ID = 'jailor';
/** The Jailor as part of the map: on his round behind the bars, out of everybody's reach. Not the boss. */
export const JAILOR_ON_ROUNDS_CHARACTER_ID = 'jailor_on_rounds';
export const GAOL_STAKE_CHARACTER_ID = 'gaol_stake';
export const CELL_RAT_CHARACTER_ID = 'cell_rat';

export const JAILOR_BASE_HP = 400;
export const JAILOR_HP_PER_PLAYER = 200;
export const JAILOR_SPEED = 42;
/** On his round, where nobody is after him. Quicker than in the fight, so that he gets to his bell in time. */
export const JAILOR_ON_ROUNDS_SPEED = 60;
/** Health below which each unit phase starts: Lockdown, then The Last Name. */
export const JAILOR_LOCKDOWN_AT = 0.65;
export const JAILOR_LAST_NAME_AT = 0.3;

/** About three hits of a chapter 3 hero (a punch deals 8 and up); more hands make it five. */
export const GAOL_STAKE_HP_SOLO = 26;
export const GAOL_STAKE_HP_PARTY = 42;

export const CELL_RAT_HP = 4;
export const CELL_RAT_SPEED = 72;

// --- Battle variables and director ids -----------------------------------------
/** Marks on the wall: big attacks that touched nobody. */
export const JAILOR_TALLY_VARIABLE = 'jailor_tally';
/** Counts the bells, so the slow third knows when to move. */
export const JAILOR_BELL_VARIABLE = 'jailor_bells';
export const JAILOR_YARD_AREA_ID = 'jailor_yard';
export const JAILOR_FIRE_DIRECTOR_ID = 'jailor_yard_fire';
export const JAILOR_SLOW_DIRECTOR_ID = 'jailor_serving_time';

// --- Colours -------------------------------------------------------------------
/** Big attacks. */
export const JAILOR_RED = 0xff4d3d;
/** His chains, keys and lamps. */
export const JAILOR_IRON = 0xffb44d;
/** Arrows and chain links. */
export const JAILOR_STEEL = 0xdbe4f0;
/** Darkness thrown over the bars. */
export const JAILOR_DARK = 0xb18cff;
/** The slow third. */
export const JAILOR_SLOW_BLUE = 0x7aa8ff;

// --- The yard ------------------------------------------------------------------
export const YARD_TILES = 20;
/** Floor tiles across once his health is at or below each fraction. */
export const YARD_STEPS: readonly { healthBelow: number; tilesAcross: number }[] = [
    { healthBelow: 0.85, tilesAcross: 18 },
    { healthBelow: JAILOR_LOCKDOWN_AT, tilesAcross: 16 },
    { healthBelow: 0.45, tilesAcross: 14 },
    { healthBelow: JAILOR_LAST_NAME_AT, tilesAcross: 12 },
    { healthBelow: 0.15, tilesAcross: 10 },
];
export const YARD_CLOSE_SECONDS = 2.6;
/** The floor in three, seen from the middle. A line points straight up. */
export const YARD_SECTIONS: AreaSections = { slices: 3, turn: -Math.PI / 2 };

// --- Arena fire -----------------------------------------------------------------
/** Circles only come above a heat of 0.2. Light hits add up over a whole fight: keep these low. */
export const YARD_FIRE_HEAT: readonly { healthBelow: number; heat: number }[] = [
    { healthBelow: 1, heat: 0.1 },
    { healthBelow: 0.85, heat: 0.22 },
    { healthBelow: JAILOR_LOCKDOWN_AT, heat: 0.28 },
    { healthBelow: 0.45, heat: 0.36 },
    { healthBelow: JAILOR_LAST_NAME_AT, heat: 0.45 },
    { healthBelow: 0.15, heat: 0.6 },
];
export const YARD_EXTRA_HERO_RATE = 0.7;
export const YARD_ARROW = { damage: 2, speed: 250, radius: 5, warnSec: 0.75 } as const;
export const YARD_LOB = { damage: 2, radius: 46, warnSec: 1.25 } as const;
/** From this health, every big attack brings one light shot. */
export const YARD_COMPANY = { healthBelow: 0.85, delaySec: 0.3 } as const;
/** Ten marks: a lone hero who dodges everything would fill five every half minute. */
export const JAILOR_TALLY = { heatPer: 0.03, full: 10, volleys: 5, volleySeconds: 3 } as const;

// --- Big attacks -----------------------------------------------------------------
export const JAILOR_BIG_DAMAGE = 12;
/** Slam and Dead Weight have to be left on foot from the slow third too (`SERVING_TIME.tempo`). */
export const JAILOR_SLAM = { radius: 70, windupSec: 1.45, recoverSec: 0.5 } as const;
export const JAILOR_CHAIN_LANE = { width: 96, windupSec: 1.45, recoverSec: 0.45 } as const;
export const JAILOR_CHAIN_RING = { innerPx: 62, outerPx: 150, windupSec: 1.55, recoverSec: 0.45 } as const;
/** Two lanes side by side, `offsetPx` either way from the stake. */
export const JAILOR_TWIN_LANES = { width: 88, offsetPx: 74, halfLengthPx: 190, windupSec: 1.55, recoverSec: 0.45 } as const;
/** A circle on every chained hero at once. */
export const JAILOR_DEAD_WEIGHT = { radius: 66, radiusShared: 62, windupSec: 1.45, recoverSec: 0.5 } as const;
export const JAILOR_CHARGE = {
    width: 60,
    windupSec: 1.8,
    speed: 360,
    /** Longest run; he stops at the bars. */
    runSec: 1.7,
    recoverSec: 0.8,
    /** How tight a chain has to be to trip him, and how far from either end he has to meet it. */
    tripStretch: 0.85,
    tripAnchorGapPx: 10,
    tripUnitGapPx: 14,
    downSec: 4,
    downDamageMultiplier: 2,
    tripDamage: 20,
} as const;
export const JAILOR_BELL = {
    walkSec: 1.6,
    /** The lines and rings glow, nothing marked yet. */
    showSec: 1.1,
    /** Long enough for a lone hero to walk to the safe floor from anywhere in the largest yard the bell tolls in. */
    windupSec: 3.1,
    secondWindupSec: 3,
    /** A third is only picked when every hero can walk to it with this much time to spare. */
    spareSec: 0.5,
    recoverSec: 0.6,
    /** Ring edges round the middle. The ring at his feet is never the safe one twice in a row. */
    ringEdgesPx: [0, 95, 185, 275, 365, 640],
    /** Only half a hero's body counts, so a ring 90 px deep is room enough to stand in. */
    bodyShare: 0.5,
} as const;

// --- The chain -------------------------------------------------------------------
export const JAILOR_SHACKLE = { markRadius: 26, windupSec: 0.8, recoverSec: 0.4, lengthPx: 3 * CELL_SIZE, holdSec: 10 } as const;
export const JAILOR_REINS = {
    lengthPx: 260,
    minLengthPx: 92,
    pullSpeed: 58,
    payOutSpeed: 200,
    pullSec: 3.2,
    slamWindupSec: 1.8,
    slamRadius: 138,
    recoverSec: 0.5,
} as const;
/** Tiles (from the yard's middle corner) where the four posts rise. */
export const JAILOR_POST_OFFSETS: readonly { col: number; row: number }[] = [
    { col: -3, row: -3 },
    { col: 2, row: -3 },
    { col: -3, row: 2 },
    { col: 2, row: 2 },
];

// --- Light attacks -----------------------------------------------------------------
export const JAILOR_KEYS = { radius: 104, damage: 3, windupSec: 0.85, recoverSec: 0.35, shovePx: 34, lingerSec: 0.6, everySec: 3.4 } as const;

// --- Cell rats ---------------------------------------------------------------------
/** Health at which he opens the grates, and how many rats come besides one per hero. */
export const JAILOR_RAT_PACKS: readonly { healthBelow: number; count: number }[] = [
    { healthBelow: 0.62, count: 4 },
    { healthBelow: 0.42, count: 4 },
    { healthBelow: 0.15, count: 2 },
];
export const CELL_RAT_BITE = { damage: 1, windupSec: 0.55, recoverSec: 1, reachPx: 36 } as const;

// --- Serving time --------------------------------------------------------------------
export const SERVING_TIME = { tempo: 0.75, warnSec: 2 } as const;
export const SERVING_TIME_SLOW_ID = 'serving_time';
