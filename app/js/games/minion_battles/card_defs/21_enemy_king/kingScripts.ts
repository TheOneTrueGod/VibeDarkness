/**
 * The Fallen King room by room: what he casts and in which order, his place in front of the dark, and the step through
 * his own shadow into the next room. One script per unit phase; the first is the room the mission starts in. Run by
 * the `scriptedBoss` AI tree (`attackScript.ts`).
 *
 * - Nobody can touch him, so his phases follow battle variables the mission sets: the room, and the altar's pulses.
 * - While a room's lights hold he shows its own attack, then he uses everything. His big (red) attacks never overlap: the
 *   warning of one starts when the one before is over, mostly after a walk, or a call for light shots out of the edge.
 * - Lengths of the casts in seconds, for tuning: sweep 1.6, wave 2.7 (in turn 5), devour 2, falling dark 1.9, sever
 *   2.2, decree 3.5, eclipse 2.9, crown 3.5 and 0.8 more with every pulse, short crown 2.5, call 0.5. From the cut to
 *   the first shadow home it takes 7.7 seconds, and 12.7 with the long guard.
 *
 * Unit defs import this file, so it must only import types, constants and plain data helpers.
 */

import { AHEAD_OF_DARK_RULE, burrowPreset, type PhaseTransitionDef, type UnitPhaseDef } from '../../game/units/components/phaseDef';
import type { AttackScriptDef, AttackScriptStep } from '../../game/units/unitAI/scriptedBoss/attackScript';
import { CELL_SIZE } from '../../terrain/TerrainGrid';
import {
    ALTAR_PULSES_TO_WIN,
    ALTAR_PULSES_VARIABLE,
    KING_ALTAR,
    KING_BANDS,
    KING_BOARD_DARK_VARIABLE,
    KING_BURSTING_DARK_ID,
    KING_CALL_ID,
    KING_CROWN_ID,
    KING_DECREE_ID,
    KING_DEVOUR_ALTAR_ID,
    KING_DEVOUR_BOARD_ID,
    KING_DEVOUR_HALL_ID,
    KING_DEVOUR_NAVE_ID,
    KING_DEVOUR_THRONE_ID,
    KING_ECLIPSE_ID,
    KING_FALLING_DARK_ID,
    KING_HALL_DARK_VARIABLE,
    KING_LATE_FALLING_DARK_ID,
    KING_LONG_SEVER_ID,
    KING_ROOM_VARIABLE,
    KING_ROOMS_ONE,
    KING_ROOMS_TWO,
    KING_SEVER_ID,
    KING_SHADOW_STEP,
    KING_SHADOWS_OUT_VARIABLE,
    KING_SHORT_CROWN_ID,
    KING_SWEEP_ID,
    KING_THRONE_DARK_VARIABLE,
    KING_WAVE_ID,
    KING_WAVES_AT_ONCE_ID,
    KING_WAVES_IN_TURN_ID,
} from './kingConstants';

/** Without a dark edge he follows like any other boss, and stops out of reach of a hero's sword. */
const STALK_STOP_PX = 130;
/** In a room where he only keeps his place in front of the dark. */
const KEEPS_HIS_PLACE: readonly AttackScriptStep[] = [{ stalk: 5 }];

const sweep: AttackScriptStep = { cast: KING_SWEEP_ID, at: 'nearest' };
const wave: AttackScriptStep = { cast: KING_WAVE_ID };
const call: AttackScriptStep = { cast: KING_CALL_ID };
const eclipse: AttackScriptStep = { cast: KING_ECLIPSE_ID };

// --- Part one: the throne room and the board ------------------------------------------------------

export const KING_SCRIPT: AttackScriptDef = {
    stalkStopPx: STALK_STOP_PX,
    phases: [
        // Throne room. His plain attacks first, while the lights hold; then every loop a Decree takes the next row
        // of them, lit or not. With the last light out he neither rolls the dark on into the next room nor cuts a shadow.
        {
            aheadOfDark: KING_BANDS.throne,
            opener: [
                { stalk: 2 },
                sweep,
                { stalk: 1.6 },
                wave,
                { stalk: 1.8 },
                { cast: KING_FALLING_DARK_ID },
                { stalk: 1 },
                call,
                { stalk: 2 },
                { cast: KING_DEVOUR_THRONE_ID },
                { stalk: 1.2 },
            ],
            loop: [
                { cast: KING_DECREE_ID, unlessVariable: KING_THRONE_DARK_VARIABLE },
                { stalk: 1.4 },
                { cast: KING_SEVER_ID, unlessVariable: KING_THRONE_DARK_VARIABLE },
                { stalk: 1.2 },
                { anyOrder: [wave, { cast: KING_DEVOUR_THRONE_ID }] },
                { stalk: 1 },
                call,
                { stalk: 1.6 },
                { anyOrder: [sweep, { cast: KING_FALLING_DARK_ID }] },
                { stalk: 1.4 },
            ],
        },
        // The board. The pieces and the slits are the attack here, and he gives them time to show themselves.
        {
            aheadOfDark: KING_BANDS.board,
            opener: [{ stalk: 15 }],
            loop: [{ cast: KING_DEVOUR_BOARD_ID }, { stalk: 3.5 }, call, { stalk: 4 }],
        },
        // The board is dark and the gate is open: he lets them go.
        { aheadOfDark: KING_BANDS.board, loop: KEEPS_HIS_PLACE },
    ],
};

// --- Part two: from the great hall to the altar ------------------------------------------------------

/** One round of guarding at the altar, about 30 seconds. All he does during the guard leaves room to stand by a shadow. */
const ALTAR_LOOP: readonly AttackScriptStep[] = [
    { cast: KING_CROWN_ID },
    { stalk: 1 },
    { cast: KING_LONG_SEVER_ID },
    { stalk: 1.25 },
    { cast: KING_LATE_FALLING_DARK_ID },
    { stalk: 1.25 },
    { cast: KING_SHORT_CROWN_ID },
    { stalk: 1.25 },
    { cast: KING_DEVOUR_ALTAR_ID },
    { stalk: 2.5 },
    // Every shadow settled and no pulse: they were all eaten. With one still out there is nowhere to run to.
    { cast: KING_ECLIPSE_ID, unlessVariable: KING_SHADOWS_OUT_VARIABLE },
    call,
    wave,
    { stalk: 1 },
];
/** A pulse starts a phase of its own, so the end of the round comes here, once he stands straight again. */
const AFTER_PULSE: readonly AttackScriptStep[] = [eclipse, { stalk: 0.8 }, call, wave, { stalk: 1.2 }];

export const KING_LAST_SCRIPT: AttackScriptDef = {
    stalkStopPx: STALK_STOP_PX,
    phases: [
        // Great hall: Eclipse, and learning to stand under the chandelier. None once the last crystal is out: that is
        // when the chandelier comes down on whoever is under it.
        {
            aheadOfDark: KING_BANDS.hall,
            opener: [{ stalk: 2.5 }, eclipse, { stalk: 1.6 }, sweep, { stalk: 1.6 }, eclipse, { stalk: 1.6 }, sweep, { stalk: 2 }],
            loop: [
                { cast: KING_SEVER_ID, unlessVariable: KING_HALL_DARK_VARIABLE },
                { stalk: 1.4 },
                { cast: KING_BURSTING_DARK_ID },
                { stalk: 1.4 },
                { cast: KING_WAVES_IN_TURN_ID },
                { stalk: 1.4 },
                { cast: KING_ECLIPSE_ID, unlessVariable: KING_HALL_DARK_VARIABLE },
                { stalk: 1.4 },
                { anyOrder: [{ cast: KING_DEVOUR_HALL_ID }, { stalk: 1.4 }, sweep] },
                { stalk: 1.4 },
            ],
        },
        // Churchyard: the vines and the ghosts have it. He only comes along.
        { aheadOfDark: KING_BANDS.yard, loop: KEEPS_HIS_PLACE },
        // Nave: first the long guard by itself, with shots out of the edge to walk between.
        {
            aheadOfDark: KING_BANDS.nave,
            opener: [
                { stalk: 2 },
                { cast: KING_LONG_SEVER_ID },
                { stalk: 2.6 },
                call,
                { stalk: 3.4 },
                call,
                { stalk: 3.5 },
                sweep,
                { stalk: 2 },
            ],
            loop: [
                { cast: KING_LONG_SEVER_ID },
                { stalk: 2 },
                { cast: KING_WAVES_AT_ONCE_ID },
                { stalk: 1.6 },
                call,
                { stalk: 1.6 },
                { cast: KING_LATE_FALLING_DARK_ID },
                { stalk: 1.6 },
                { anyOrder: [{ cast: KING_DEVOUR_NAVE_ID }, { stalk: 1.6 }, sweep] },
                { stalk: 1.4 },
            ],
        },
        // Altar, and the same again after the first and the second pulse.
        { aheadOfDark: KING_BANDS.altar, opener: [{ stalk: 1.4 }], loop: ALTAR_LOOP },
        { aheadOfDark: KING_BANDS.altar, opener: AFTER_PULSE, loop: ALTAR_LOOP },
        { aheadOfDark: KING_BANDS.altar, opener: AFTER_PULSE, loop: ALTAR_LOOP },
        // The third pulse is the end of him, and the mission does the rest.
        { aheadOfDark: KING_BANDS.altar, loop: KEEPS_HIS_PLACE },
    ],
};

// --- Where he comes up ----------------------------------------------------------------------------------

interface Point {
    x: number;
    y: number;
}

/** Middles of these mission cells. */
const cells = (cols: readonly number[], rows: readonly number[]): Point[] =>
    cols.flatMap((col) => rows.map((row) => ({ x: (col + 0.5) * CELL_SIZE, y: (row + 0.5) * CELL_SIZE })));

/**
 * World px in the map of his mission (part one: 61_44 above 61_45; part two: 61_46, 62_46, 63_46 in a row). He takes
 * the one nearest his place in front of the edge, and waits below while none is within the band. So the first of each
 * room has to be within the band's `maxPx` of where the edge rests before that room's first light dies, which is
 * `KING_EDGE.holdBackPx` short of that light. The rest are for an edge that has come further.
 */
export const KING_SPROUT_POINTS = {
    /** The edge rests at y 1000, so only the doorway (cols 10 and 11) is near enough. He follows it out of there. */
    board: [{ x: 440, y: 1066 }, ...cells([7, 10, 11, 14], [29, 31, 33, 35])],
    /** The edge comes through the east door behind the chandelier and waits at about x 860 while that is stuck. */
    yard: [{ x: 900, y: 420 }, ...cells([23, 25, 27], [8, 10, 12])],
    /** The edge rests at x 1200, just short of the chapel's first pair of crystals. */
    nave: [...cells([32], [9, 10, 11]), ...cells([36, 40, 44], [10])],
    altar: cells([48, 50, 52, 54, 56], [7, 10, 13]),
} as const satisfies Record<string, readonly Point[]>;

// --- Phases -------------------------------------------------------------------------------------------------

/** He sinks where he stands and comes up in front of the dark in the next room. */
function shadowStep(sproutPoints: readonly Point[]): PhaseTransitionDef {
    return burrowPreset({
        closeSeconds: 0,
        sinkSeconds: KING_SHADOW_STEP.sinkSec,
        travelSeconds: KING_SHADOW_STEP.travelSec,
        riseSeconds: KING_SHADOW_STEP.riseSec,
        sproutPoints: [...sproutPoints],
        pointRule: AHEAD_OF_DARK_RULE,
    });
}

/** A burrow that never goes under: it stops what he is casting and holds him where he is, shaking. */
const stagger = (): PhaseTransitionDef => burrowPreset(
    {
        closeSeconds: KING_ALTAR.staggerSec,
        sinkSeconds: 0,
        travelSeconds: 0,
        riseSeconds: 0,
        sproutPoints: [],
        windup: { shakePx: 2.5 },
    },
    'He staggers',
);

const fromRoom = (room: number): UnitPhaseDef['enterWhen'] => ({
    kind: 'battle_variable_at_least',
    variable: KING_ROOM_VARIABLE,
    value: room,
});
const afterPulse = (pulses: number): UnitPhaseDef['enterWhen'] => ({
    kind: 'battle_variable_at_least',
    variable: ALTAR_PULSES_VARIABLE,
    value: pulses,
});

/** The script after the first belongs to the first of these, and so on. */
export const KING_PHASES: UnitPhaseDef[] = [
    { id: 'board', label: 'The Board', enterWhen: fromRoom(KING_ROOMS_ONE.board), transition: shadowStep(KING_SPROUT_POINTS.board) },
    {
        id: 'board_dark',
        label: 'The Board',
        enterWhen: { kind: 'battle_variable_at_least', variable: KING_BOARD_DARK_VARIABLE, value: 1 },
    },
];

export const KING_LAST_PHASES: UnitPhaseDef[] = [
    { id: 'yard', label: 'The Churchyard', enterWhen: fromRoom(KING_ROOMS_TWO.yard), transition: shadowStep(KING_SPROUT_POINTS.yard) },
    { id: 'nave', label: 'The Nave', enterWhen: fromRoom(KING_ROOMS_TWO.nave), transition: shadowStep(KING_SPROUT_POINTS.nave) },
    { id: 'altar', label: 'The Altar', enterWhen: fromRoom(KING_ROOMS_TWO.altar), transition: shadowStep(KING_SPROUT_POINTS.altar) },
    { id: 'first_pulse', label: 'The Altar', enterWhen: afterPulse(1), transition: stagger() },
    { id: 'second_pulse', label: 'The Altar', enterWhen: afterPulse(2), transition: stagger() },
    // Long enough for his last words: after this one the mission ends him.
    { id: 'third_pulse', label: 'The Altar', enterWhen: afterPulse(ALTAR_PULSES_TO_WIN), transition: stagger() },
];
