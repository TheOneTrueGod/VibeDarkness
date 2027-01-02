/**
 * The Fallen King fight in numbers: ids, sizes, timings and damage, in one place so the fight can be tuned here.
 * World seconds and world px unless a name says otherwise. Dependency-light on purpose (unit defs import it).
 */

import { CROWD_SPACING_PLAYER_RADIUS_PADDING } from '../../game/crowdSpacing/crowdSpacingConstants';
import type { NightfallStage } from '../../game/directors/nightfall/nightfallDirector';
import type { ApproachArc } from '../../game/units/approachArc';
import type { TornShadowSettings } from '../../game/units/components/tornShadow';
import type { AheadOfDark } from '../../game/units/unitAI/scriptedBoss/attackScript';
import type { EnemySpawnDef } from '../../storylines/types';
import { CELL_SIZE } from '../../terrain/TerrainGrid';

// --- Ability ids (group 21) --------------------------------------------------
export const KING_SWEEP_ID = '2101';
/** Shadow Wave: one lane, three lanes one after the other, three at once. */
export const KING_WAVE_ID = '2110';
export const KING_WAVES_IN_TURN_ID = '2111';
export const KING_WAVES_AT_ONCE_ID = '2112';
/** Devoured Light, one per room, each with its own patterns. */
export const KING_DEVOUR_THRONE_ID = '2120';
export const KING_DEVOUR_BOARD_ID = '2121';
export const KING_DEVOUR_HALL_ID = '2122';
export const KING_DEVOUR_NAVE_ID = '2123';
export const KING_DEVOUR_ALTAR_ID = '2124';
/** Falling Dark: plain, bursting into shots, and the smaller one of the chapel. */
export const KING_FALLING_DARK_ID = '2130';
export const KING_BURSTING_DARK_ID = '2131';
export const KING_LATE_FALLING_DARK_ID = '2132';
/** Falling Dark, lump after lump round the chandelier, and the last one breaks it. */
export const KING_BARRAGE_ID = '2133';
/** Sever, with the short guard and with the long one. */
export const KING_SEVER_ID = '2140';
export const KING_LONG_SEVER_ID = '2141';
export const KING_DECREE_ID = '2150';
export const KING_ECLIPSE_ID = '2160';
/** Crown of Shots, and a short one for in between. */
export const KING_CROWN_ID = '2170';
export const KING_SHORT_CROWN_ID = '2171';
/** Calls shots out of the dark edge (raises {@link KING_CALL_VARIABLE}). */
export const KING_CALL_ID = '2172';
/** Nobody casts these: they own the damage of the edge, of a burst and of the chandelier. */
export const DARK_EDGE_SHOT_ID = '2180';
export const DARK_BURST_ID = '2181';
export const GHOST_BITE_ID = '2190';
export const FALLING_CHANDELIER_ID = '2191';

// --- Characters --------------------------------------------------------------
/** The king of part one (throne room and board), and of part two (great hall to altar). */
export const KING_CHARACTER_ID = 'fallen_king';
export const KING_LAST_CHARACTER_ID = 'fallen_king_last';
export const KING_GHOST_CHARACTER_ID = 'king_ghost';
export const TORN_SHADOW_CHARACTER_ID = 'torn_shadow';

export const KING_RADIUS = 32;
export const KING_SPEED = 46;

export const KING_GHOST_HP = 4;
export const KING_GHOST_SPEED = 64;
export const KING_GHOST_RADIUS = 16;
/** Ghosts come in a curve, from both sides. */
export const KING_GHOST_ARC: ApproachArc = { minDeg: 20, maxDeg: 40 };

export const TORN_SHADOW_RADIUS = 16;

/** `reachPx` has to be more than the two bodies touching (16 and 18 to 22), or a ghost is held just out of its own reach. */
export const GHOST_BITE = { damage: 2, windupSec: 0.5, recoverSec: 0.9, reachPx: 40 } as const;

export const ENEMY_KING_GHOST: EnemySpawnDef = {
    characterId: KING_GHOST_CHARACTER_ID,
    name: 'Ghost',
    position: { x: 0, y: 0 },
    teamId: 'enemy',
    abilities: [GHOST_BITE_ID],
    // Units give a hero more room than its body takes up; the reach counts that in.
    aiSettings: { maxRange: GHOST_BITE.reachPx + CROWD_SPACING_PLAYER_RADIUS_PADDING },
    unitAITreeId: 'hunt',
};

// --- Battle variables and director ids -----------------------------------------
/** Number of the room the fight is in: `KING_ROOMS_ONE` in part one, `KING_ROOMS_TWO` in part two. */
export const KING_ROOM_VARIABLE = 'king_room';
export const KING_ROOMS_ONE = { throne: 1, board: 2 } as const;
export const KING_ROOMS_TWO = { hall: 1, yard: 2, nave: 3, altar: 4 } as const;
/** Lights the dark has taken, all rooms together. */
export const KING_LIGHTS_OUT_VARIABLE = 'king_lights_out';
/** 1 once every light of the room is out. */
export const KING_THRONE_DARK_VARIABLE = 'king_throne_dark';
/** 1 once only a few crystals burn at the board: its gate goes up, and the escape begins. */
export const KING_GATE_OPEN_VARIABLE = 'king_gate_open';
/** 1 once the whole party is through that gate. */
export const KING_BOARD_LEFT_VARIABLE = 'king_board_left';
export const KING_HALL_DARK_VARIABLE = 'king_hall_dark';
export const KING_CHANDELIER_DOWN_VARIABLE = 'king_chandelier_down';
/** 1 once the chandelier will roll no further: his barrage begins. */
export const KING_CHANDELIER_STUCK_VARIABLE = 'king_chandelier_stuck';
/** Rises by one with every lump of his barrage that lands. Each knocks sparks out of the chandelier. */
export const KING_CHANDELIER_HITS_VARIABLE = 'king_chandelier_hits';
/** Rises by one as the sparks of a lump arrive: the next crystal of the chapel lights up, and the altar with the last. */
export const KING_SPARKS_LANDED_VARIABLE = 'king_sparks_landed';
/** 1 once he has broken the chandelier: the way to the altar begins. */
export const KING_ALTAR_AWAKE_VARIABLE = 'king_altar_awake';
export const KING_NAVE_DARK_VARIABLE = 'king_nave_dark';
/** Torn shadows: loose now; come home since he last cut. */
export const KING_SHADOWS_OUT_VARIABLE = 'king_shadows_out';
export const KING_SHADOWS_HOME_VARIABLE = 'king_shadows_home';
/** Rises when he calls shots out of the edge. */
export const KING_CALL_VARIABLE = 'king_run_cue';
export const ALTAR_PULSES_VARIABLE = 'altar_pulses';
/** Decrees he has spoken: which of his words comes next. */
export const KING_DECREES_VARIABLE = 'king_decrees';
/** This many pulses of the altar end him. */
export const ALTAR_PULSES_TO_WIN = 3;

export const KING_NIGHTFALL_ID = 'king_nightfall';
export const KING_EDGE_VOLLEYS_ID = 'king_edge_volleys';
export const KING_CHANDELIER_ID = 'king_chandelier';

// --- Colours -------------------------------------------------------------------
/** His big attacks, and only those. */
export const KING_RED = 0xe0445a;
/** Light attacks: shots out of the dark, thin lines. */
export const KING_VIOLET = 0xb18cff;
export const KING_DEEP_VIOLET = 0x8b5cf6;
/** Decree: the word of a king. */
export const KING_GOLD = 0xffd36b;
/** A torn shadow. */
export const TORN_SHADOW_COLD = 0xd9ccff;
/** The dark itself. */
export const KING_VOID = 0x0d0719;

// --- Attacks --------------------------------------------------------------------
export const KING_BIG_DAMAGE = 12;
/** How much of a hero's body has to be in one of his big attacks (the ribbons take any part of it). As with the Jailor. */
export const KING_BODY_SHARE = 0.5;
export const KING_SWEEP = {
    /** Less than his other big attacks: he brings it to wherever a hero is. */
    damage: 5,
    /** Half the opening angle, in radians. */
    halfAngle: 0.68,
    reachPx: 192,
    /**
     * He dashes to this far from a hero (middle to middle), who is in the middle of the sweep then. Change it together
     * with the reach and the angle: out to the side and out at the back are both about 75 px from there.
     */
    standOffPx: 115,
    dashSec: 0.35,
    windupSec: 1.25,
    recoverSec: 0.3,
    /** Back to where he was. */
    returnSec: 0.45,
} as const;
/** The ribbons. Walls, pillars and raised shields are cover, but stone does not outlast the wave. */
export const KING_WAVE = {
    widthPx: 104,
    windupSec: 1.3,
    /** To the edge of the map. He stands until it is there. */
    runOutSec: 0.8,
    /** Then it lies there by itself while he goes on: every spot of the lane is covered for about 5 seconds. */
    lingerSec: 4.5,
    flowSec: 0.6,
    damage: { first: 6, next: 3 },
    againEverySec: 0.2,
    throwSec: 0.18,
    breaksRock: true,
    recoverSec: 0.3,
    /**
     * From one lane to the next when they come in turn. Out of a lane is 72 px (half of it and a hero's body), 0.8
     * seconds at a hero's walk, so there is time to read the next one before stepping again.
     */
    turnDelaySec: 1.1,
    /** Between two that come at once (radians). A hero fits between them from about 160 px away from him. */
    fanRad: 0.95,
} as const;
/** The floor he takes stays pitch dark for `darkSec`, and keeps thin dark after it. */
export const KING_DEVOUR = { windupSec: 1.7, recoverSec: 0.3, darkSec: 5 } as const;
export const KING_FALLING_DARK = {
    windupSec: 1.6,
    recoverSec: 0.3,
    darkSec: 5,
    /** Tiles whose middle is this far inside the blow are left dark: two to six, by where it lands. */
    darkRimPx: 0.2 * CELL_SIZE,
    /** One more falls where somebody walking will be after this long. */
    leadSec: 0.8,
    radius: 58,
    burst: 8,
    late: { radius: 50, burst: 6 },
    /**
     * The ones that burst come down behind their hero as he sees them, this far off and turned to one side or the other
     * by up to this much (radians), so it is their shots that matter.
     */
    beyond: { nearPx: 3 * CELL_SIZE, farPx: 6 * CELL_SIZE, turn: { from: 0.3, to: 0.7 }, apartPx: 3 * CELL_SIZE, roomPx: 15 },
} as const;
/**
 * Lumps of dark come down all round the chandelier, one after another, and the last one onto it. They go round it in
 * steps, in turn near to it and further out, so there is always room to step between two of them.
 */
export const KING_BARRAGE = {
    lumps: 9,
    everySec: 0.5,
    warnSec: 1.5,
    radius: 50,
    /** From the chandelier to the middle of a lump, in turn. */
    awayPx: [62, 118],
    /** Places round it from one lump to the next. Without a common divisor with `lumps`, so that none is hit twice. */
    step: 4,
    /** Many come down, so each hurts half as much as one alone. */
    damage: KING_BIG_DAMAGE / 2,
    /** Shorter than elsewhere: this is the only way on. */
    darkSec: 2.5,
    last: { afterSec: 0.9, radius: 96, damage: KING_BIG_DAMAGE },
    /** From a lump landing to its sparks lighting the next crystal. */
    sparksFlySec: 0.8,
    recoverSec: 0.4,
} as const;
/** Shots out of the edge, out of a burst, and his own. Stone breaks after this many of them; Brick never does. */
export const DARK_SHOT = { damage: 2, speed: 150, radius: 7, warnSec: 0.9, rockHitsToBreak: 8 } as const;
export const DARK_BURST = { ...DARK_SHOT, speed: 130, rangePx: 16 * CELL_SIZE } as const;
export const KING_DECREE = {
    windupSec: 2,
    recoverSec: 0.4,
    pxPerSec: 330,
    carryAheadPx: 76,
    rideAheadPx: 26,
    blockedDamage: 3,
    /** He stands this long while the dark rolls: enough for the longest way it goes. */
    rushSec: 1.1,
    /** It rolls to just short of the last light of this row ahead (lights within a tile of each other are one row). */
    rows: 1,
    stopShortTiles: 0.6,
    atLeastTiles: 3.6,
} as const;
/** What he says with it, in turn. */
export const KING_DECREE_WORDS = ['Back.', 'Out of my light.', 'Kneel further away.'] as const;
/** Everything darker than `safeLight` is hit at once. Only the middle of a body counts. */
export const KING_ECLIPSE = {
    windupSec: 2.6,
    recoverSec: 0.3,
    /** A crystal and the altar give this much 4 tiles away, the chandelier 3. */
    safeLight: 5,
    /** It looks where the light is again after this many ticks. */
    lookEveryTicks: 6,
    /** It strikes the floor this many tiles round the heroes, to every side. */
    aroundTiles: 16,
    /** He leaves it when a hero could not walk into some light with this much time to spare. */
    spareSec: 0.3,
} as const;
export const KING_CROWN = {
    shots: 9,
    spreadRad: 1.9,
    everySec: 0.8,
    waves: 3,
    /** One more wave with every pulse of the altar, up to this. */
    maxWaves: 5,
    short: { shots: 7, waves: 2 },
    recoverSec: 0.3,
} as const;
/** A wave of the hand; what comes out of the edge has its own warning. */
export const KING_CALL = { windupSec: 0.3, recoverSec: 0.2 } as const;

// --- Torn shadows -----------------------------------------------------------------
export const KING_SEVER = { windupSec: 1.5, recoverSec: 0.7, radius: 40 } as const;

/** Nine seconds of guarding, or six with a hero beside it all the time, then four beside it. His script is timed around both (`kingScripts.ts`). */
export const KING_TORN_SHADOW: TornShadowSettings = {
    characterId: TORN_SHADOW_CHARACTER_ID,
    guardSec: 9,
    guardSpeedNear: 1.5,
    reclaimSec: 4,
    reclaimReachPx: 66,
    biteTakes: { life: 3, injury: 3 },
    flingPx: 5.5 * CELL_SIZE,
    flingSec: 0.7,
    // Slow beside a hero's 90: fetching it is quicker, but one that is out of reach comes by itself, a few seconds after
    // the guarding is over. The dark edge is quicker too (`KING_EDGE`), so out of the dark it comes once that rests.
    driftPxPerSec: 20,
    haunt: { template: ENEMY_KING_GHOST, firstSec: 0.3, everySec: 1.5, distancePx: 205, maxAlive: 8 },
    outVariable: KING_SHADOWS_OUT_VARIABLE,
    homeVariable: KING_SHADOWS_HOME_VARIABLE,
    weakness: 0.5,
    freeWhenRises: KING_ROOM_VARIABLE,
};
/** So close to the altar the dark holds on five seconds longer, and its ghosts come a little slower. */
export const KING_TORN_SHADOW_LONG: TornShadowSettings = {
    ...KING_TORN_SHADOW,
    guardSec: KING_TORN_SHADOW.guardSec + 5,
    haunt: { ...KING_TORN_SHADOW.haunt, everySec: 1.9 },
};

// --- His place in front of the dark ----------------------------------------------------
const BAND: AheadOfDark = { minPx: 62, maxPx: 150, stopShortPx: 105, settlePx: 38 };
/** In a room the party has just come to. The dark rushes after it, and he walks there with the dark, in plain sight. */
const NEXT_ROOM_BAND: AheadOfDark = { ...BAND, hurry: 3.5 };
export const KING_BANDS = {
    throne: BAND,
    // The top of the board: in the corridor, where he stands once the dark has come to rest there (y 1000). He does not
    // wait for it, so he is in his place while the party still looks at the board.
    board: { ...NEXT_ROOM_BAND, maxPx: 70, waitsAtPx: 1060 },
    hall: BAND,
    yard: { ...NEXT_ROOM_BAND, maxPx: 90 },
    nave: NEXT_ROOM_BAND,
    altar: { ...NEXT_ROOM_BAND, maxPx: 170 },
} as const satisfies Record<string, AheadOfDark>;

// --- The dark edge and the lights ----------------------------------------------------------
export const KING_EDGE = { speedPxPerSec: 34, holdBackPx: 3.5 * CELL_SIZE } as const;
/** Nothing dies for two rounds, then a light every half round. */
export const KING_LIGHTS: Pick<NightfallStage, 'pauseRounds' | 'everySec' | 'drainSec'> = { pauseRounds: 2, everySec: 5, drainSec: 2.8 };
/**
 * From the broken chandelier to the altar: the chapel's crystals catch, and a moment later he takes one after another.
 * The dark comes up behind them, slower than a hero walks.
 */
export const KING_NAVE = {
    lights: { pauseRounds: 0.4, everySec: 3, drainSec: 2.2 },
    edgePxPerSec: 55,
    /** From one call for shots out of the edge to the next. */
    callPauseSec: 3.5,
    /** What waits between the pews comes out when a hero is this near. */
    ambush: {
        nearPx: 4.5 * CELL_SIZE,
        warnSec: 0.8,
        ghosts: 3,
        wolves: 2,
        size: [{ minPlayers: 1, count: 1 }, { minPlayers: 3, count: 2 }],
    },
} as const;
/** Ghosts out of the edge: with every second light. */
export const KING_EDGE_WAVE = {
    every: 2,
    count: [{ minPlayers: 1, count: 2 }, { minPlayers: 3, count: 3 }],
} as const;

// --- The board --------------------------------------------------------------------------------
/** Slits in the side walls, turn about. */
export const KING_BOARD_SLITS = { everySec: 1.15 } as const;
/** Pieces have this much of the health they have in the Great Hall mission. */
export const KING_BOARD_PIECE_HEALTH = 0.5;
/** Pieces on the board at a time: two, and one for each hero. */
export const KING_BOARD_PIECES = [1, 2, 3, 4, 5, 6].map((n) => ({ minPlayers: n, count: 2 + n }));
/** The gate is up, and everything comes at once until the party is through it. Against the same things above. */
export const KING_ESCAPE = {
    /** The gate goes up when this many crystals still burn. They go on dying at their usual pace. */
    crystalsLeft: 2,
    pieces: [1, 2, 3, 4, 5, 6].map((n) => ({ minPlayers: n, count: 4 + n })),
    nextPieceRounds: 0.08,
    pieceTempo: { moveIntervalSec: 0.7, piecesPerActivation: 2 },
    slitsEverySec: 0.7,
    /** From one call for shots out of the edge to the next. A call itself takes half a second. */
    callPauseSec: 1.6,
} as const;

// --- The chandelier ----------------------------------------------------------------------------
export const KING_CHANDELIER = {
    light: { amount: 6, radius: 2.5 },
    swing: { reachPx: { x: 84, y: 150 }, periodSec: 15 },
    /** The dark his blows leave on the floor does nothing under it, until he breaks it. */
    liftsDark: true,
    fall: { warnSec: 1.6, fallSec: 0.6, crushRadiusPx: 54, damage: KING_BIG_DAMAGE, waitSec: 1.5 },
    hallPxPerSec: 80,
    yardPxPerSec: 34,
    stuckSec: 5,
    quickens: { radiusPx: 128, speed: 1.25 },
    /** For every hero in its light, until he breaks it. */
    heals: { health: 1, everySec: 1 },
} as const;
/**
 * Ghosts out of the edge all the time, in the great hall and in the churchyard: this many at a time, and the next one
 * this long after one is gone. In the hall the waves that come with dying crystals (`KING_EDGE_WAVE`) are on top.
 */
export const KING_STEADY_GHOSTS = {
    count: [{ minPlayers: 1, count: 1 }, { minPlayers: 2, count: 2 }, { minPlayers: 4, count: 3 }],
    delayRounds: 0.6,
    /** In the hall the first one comes this soon. */
    firstInHallRounds: 0.3,
} as const;
/**
 * Shots out of the edge in the great hall. Brisk from the start, while no crystal has died; after that midway between
 * two dying ones (`KING_LIGHTS.everySec`), which burst into shots themselves, until the last one is out.
 */
export const KING_HALL_SHOTS = {
    opening: { firstSec: 2, everySec: 3 },
    between: { firstSec: KING_LIGHTS.everySec / 2, everySec: KING_LIGHTS.everySec },
} as const;

// --- The altar ------------------------------------------------------------------------------------
export const KING_ALTAR = {
    light: { amount: 6, radius: 3 },
    /** He staggers this long after each pulse. */
    staggerSec: 3,
    /** Each pulse throws the dark back; between pulses it presses on, never nearer to the altar than this. */
    pushBackTiles: 2.4,
    pushSec: 0.7,
    pressTilesPerCycle: 1.6,
    keepsOffTiles: 7,
} as const;
