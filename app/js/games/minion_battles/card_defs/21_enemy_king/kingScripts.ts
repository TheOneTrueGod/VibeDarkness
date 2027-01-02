/**
 * The Fallen King room by room: what he casts and in which order, and his place in front of the dark. He walks from one
 * room to the next with the dark, so he is always there to be seen. One script per unit phase; the first is the room
 * the mission starts in. Run by the `scriptedBoss` AI tree (`attackScript.ts`).
 *
 * - Nobody can touch him, so his phases follow battle variables the mission sets: the room, and the altar's pulses.
 * - While a room's lights hold he shows its own attack, then he uses everything. His big (red) attacks never overlap: the
 *   warning of one starts when the one before is over, mostly after a walk, or a call for light shots out of the edge.
 *   Only his waves lie on the floor for 5 seconds more, beside whatever comes next.
 * - Lengths of the casts in seconds, for tuning: sweep 2.4, wave 2.4 (in turn 4.6), devour 2, falling dark 1.9, sever
 *   2.2, barrage 6.8, decree 3.5, eclipse 2.9, crown 3.5 and 0.8 more with every pulse, short crown 2.5, call 0.5. From the cut to
 *   the first shadow home it takes 13.7 seconds, and 18.7 with the long guard; with a hero beside it all the time
 *   10.7 and 14.
 *
 * Unit defs import this file, so it must only import types, constants and plain data helpers.
 */

import { burrowPreset, type PhaseTransitionDef, type UnitPhaseDef } from '../../game/units/components/phaseDef';
import type { AttackScriptDef, AttackScriptStep } from '../../game/units/unitAI/scriptedBoss/attackScript';
import {
    ALTAR_PULSES_TO_WIN,
    ALTAR_PULSES_VARIABLE,
    KING_ALTAR,
    KING_ALTAR_AWAKE_VARIABLE,
    KING_BANDS,
    KING_BARRAGE_ID,
    KING_BOARD_LEFT_VARIABLE,
    KING_BURSTING_DARK_ID,
    KING_CALL_ID,
    KING_CHANDELIER_STUCK_VARIABLE,
    KING_CROWN_ID,
    KING_DECREE_ID,
    KING_DEVOUR_ALTAR_ID,
    KING_DEVOUR_BOARD_ID,
    KING_DEVOUR_HALL_ID,
    KING_DEVOUR_THRONE_ID,
    KING_ECLIPSE_ID,
    KING_ESCAPE,
    KING_FALLING_DARK_ID,
    KING_GATE_OPEN_VARIABLE,
    KING_HALL_DARK_VARIABLE,
    KING_LATE_FALLING_DARK_ID,
    KING_LONG_SEVER_ID,
    KING_NAVE,
    KING_ROOM_VARIABLE,
    KING_ROOMS_ONE,
    KING_ROOMS_TWO,
    KING_SEVER_ID,
    KING_SHADOWS_OUT_VARIABLE,
    KING_SHORT_CROWN_ID,
    KING_SWEEP_ID,
    KING_THRONE_DARK_VARIABLE,
    KING_WAVE_ID,
    KING_WAVES_IN_TURN_ID,
} from './kingConstants';

/** Without a dark edge he follows like any other boss, and stops out of reach of a hero's sword. */
const STALK_STOP_PX = 130;
/** In a room where he only keeps his place in front of the dark. */
const KEEPS_HIS_PLACE: readonly AttackScriptStep[] = [{ stalk: 5 }];

const sweep: AttackScriptStep = { cast: KING_SWEEP_ID };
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
        // The gate is up and they run for it: one call after another.
        { aheadOfDark: KING_BANDS.board, loop: [call, { stalk: KING_ESCAPE.callPauseSec }] },
        // They are through: he lets them go.
        { aheadOfDark: KING_BANDS.board, loop: KEEPS_HIS_PLACE },
    ],
};

// --- Part two: from the great hall to the altar ------------------------------------------------------

/** One round of guarding at the altar, about 36 seconds. All he does during the guard leaves room to stand by a shadow. */
const ALTAR_LOOP: readonly AttackScriptStep[] = [
    { cast: KING_CROWN_ID },
    { stalk: 1 },
    { cast: KING_LONG_SEVER_ID },
    { stalk: 1.25 },
    { cast: KING_LATE_FALLING_DARK_ID },
    { stalk: 1.25 },
    { cast: KING_SHORT_CROWN_ID },
    { stalk: 1.25 },
    call,
    { stalk: 2.5 },
    { cast: KING_DEVOUR_ALTAR_ID },
    { stalk: 2.5 },
    call,
    { stalk: 2.5 },
    // With a shadow still out there is nowhere to run to.
    { cast: KING_ECLIPSE_ID, unlessVariable: KING_SHADOWS_OUT_VARIABLE },
    call,
    wave,
    { stalk: 1 },
];
/** The Eclipse that opens the altar fight waits this long for heroes who are still on their way there. */
const ALTAR_ECLIPSE_PATIENCE_SEC = 10;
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
        // The chandelier is stuck for good: he breaks it, and nothing else until he has.
        { aheadOfDark: KING_BANDS.yard, loop: [{ cast: KING_BARRAGE_ID, unlessVariable: KING_ALTAR_AWAKE_VARIABLE }, { stalk: 1 }] },
        // Nave: the lights die fast and the dark comes on behind the party. He brings it, and calls shots out of it.
        { aheadOfDark: KING_BANDS.nave, opener: [{ stalk: 2 }], loop: [call, { stalk: KING_NAVE.callPauseSec }] },
        // Altar: he stops outside its light and puts out everything else, as soon as all of them can be in it. And his
        // round again after the first and the second pulse.
        {
            aheadOfDark: KING_BANDS.altar,
            opener: [{ stalk: 0.8 }, { cast: KING_ECLIPSE_ID, patienceSec: ALTAR_ECLIPSE_PATIENCE_SEC }, { stalk: 1 }],
            loop: ALTAR_LOOP,
        },
        { aheadOfDark: KING_BANDS.altar, opener: AFTER_PULSE, loop: ALTAR_LOOP },
        { aheadOfDark: KING_BANDS.altar, opener: AFTER_PULSE, loop: ALTAR_LOOP },
        // The third pulse is the end of him, and the mission does the rest.
        { aheadOfDark: KING_BANDS.altar, loop: KEEPS_HIS_PLACE },
    ],
};

// --- Phases -------------------------------------------------------------------------------------------------

/** Into the next room: he drops what he is casting and goes. */
const MOVES_ON: PhaseTransitionDef = { kind: 'none', interruptsCasts: true };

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
const isSet = (variable: string): UnitPhaseDef['enterWhen'] => ({ kind: 'battle_variable_at_least', variable, value: 1 });
const afterPulse = (pulses: number): UnitPhaseDef['enterWhen'] => ({
    kind: 'battle_variable_at_least',
    variable: ALTAR_PULSES_VARIABLE,
    value: pulses,
});

/** The script after the first belongs to the first of these, and so on. */
export const KING_PHASES: UnitPhaseDef[] = [
    { id: 'board', label: 'The Board', enterWhen: fromRoom(KING_ROOMS_ONE.board), transition: MOVES_ON },
    { id: 'escape', label: 'The Board', enterWhen: isSet(KING_GATE_OPEN_VARIABLE) },
    { id: 'board_left', label: 'The Board', enterWhen: isSet(KING_BOARD_LEFT_VARIABLE) },
];

export const KING_LAST_PHASES: UnitPhaseDef[] = [
    { id: 'yard', label: 'The Churchyard', enterWhen: fromRoom(KING_ROOMS_TWO.yard), transition: MOVES_ON },
    // Phases come one after another, so this one must not hold up the next if the party is there already.
    {
        id: 'barrage',
        label: 'The Churchyard',
        enterWhen: { kind: 'any', conditions: [isSet(KING_CHANDELIER_STUCK_VARIABLE), fromRoom(KING_ROOMS_TWO.nave)] },
    },
    { id: 'nave', label: 'The Nave', enterWhen: fromRoom(KING_ROOMS_TWO.nave), transition: MOVES_ON },
    { id: 'altar', label: 'The Altar', enterWhen: fromRoom(KING_ROOMS_TWO.altar), transition: MOVES_ON },
    { id: 'first_pulse', label: 'The Altar', enterWhen: afterPulse(1), transition: stagger() },
    { id: 'second_pulse', label: 'The Altar', enterWhen: afterPulse(2), transition: stagger() },
    // Long enough for his last words: after this one the mission ends him.
    { id: 'third_pulse', label: 'The Altar', enterWhen: afterPulse(ALTAR_PULSES_TO_WIN), transition: stagger() },
];
