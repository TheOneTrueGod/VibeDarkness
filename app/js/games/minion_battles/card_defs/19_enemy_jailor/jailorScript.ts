/**
 * The Jailor's attack order, one script per unit phase: Intake, Lockdown, The Last Name. Run by the `scriptedBoss`
 * AI tree (see `attackScript.ts`). Not in it: the key ring (`proximityCast`) and the rats (`hpStep`), which go off
 * beside whatever this says.
 *
 * Unit defs import this file, so it must only import types and constants.
 */

import type { AttackScriptDef, AttackScriptStep } from '../../game/units/unitAI/scriptedBoss/attackScript';
import {
    JAILOR_BELL_ID,
    JAILOR_CHAIN_LANE_ID,
    JAILOR_CHAIN_RING_ID,
    JAILOR_CHARGE_ID,
    JAILOR_DEAD_WEIGHT_ID,
    JAILOR_DOUBLE_BELL_ID,
    JAILOR_LAST_NAME_ID,
    JAILOR_REEL_ID,
    JAILOR_SHACKLE_ID,
    JAILOR_SLAM_ID,
    JAILOR_TWIN_LANES_ID,
} from './jailorConstants';

/** Just outside his keys, so he does not walk onto a hero. */
const STALK_STOP_PX = 130;

const slam: AttackScriptStep = { cast: JAILOR_SLAM_ID };
const shackle: AttackScriptStep = { cast: JAILOR_SHACKLE_ID, at: 'farthestUnchained' };
const deadWeight: AttackScriptStep = { cast: JAILOR_DEAD_WEIGHT_ID };
/** The three shapes round a stake, in an order that cannot be learnt. */
const chainShapes: AttackScriptStep = {
    anyOrder: [
        { cast: JAILOR_CHAIN_LANE_ID, at: 'chained' },
        { cast: JAILOR_CHAIN_RING_ID, at: 'chained' },
        { cast: JAILOR_TWIN_LANES_ID, at: 'chained' },
    ],
};

export const JAILOR_ATTACK_SCRIPT: AttackScriptDef = {
    stalkStopPx: STALK_STOP_PX,
    phases: [
        // Intake: one thing at a time, and a chain that turns into an opening. He walks up first, so nobody is struck
        // before they have looked round.
        {
            opener: [{ stalk: 2.5 }],
            loop: [
                slam,
                { stalk: 1.6 },
                shackle,
                chainShapes,
                { cast: JAILOR_CHARGE_ID, at: 'chained' },
                { stalk: 1.6 },
            ],
        },
        // Lockdown: the bell, and weight on everybody who is chained. No charge: the slow third, the rats and the bell
        // already take the room it needs. The three attacks fit inside the time a chain holds.
        {
            loop: [
                slam,
                { stalk: 2 },
                { cast: JAILOR_BELL_ID },
                shackle,
                { anyOrder: [deadWeight, deadWeight, { cast: JAILOR_CHAIN_LANE_ID, at: 'chained' }] },
                { stalk: 1.6 },
            ],
        },
        // The Last Name: every chain in his own hands.
        {
            opener: [{ cast: JAILOR_LAST_NAME_ID }],
            loop: [{ cast: JAILOR_REEL_ID }, slam, { cast: JAILOR_DOUBLE_BELL_ID }, { stalk: 1.6 }],
        },
    ],
};
