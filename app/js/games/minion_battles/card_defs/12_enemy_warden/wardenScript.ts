/**
 * The Wardens' attack orders, run by the `scriptedBoss` AI tree (see `attackScript.ts`). Not in them: the chain flick
 * (`proximityCast`) and the call (`hpStep`), which go off beside whatever these say.
 *
 * A Warden throws a shackle only when nobody is on a chain of his, so there is never more than one, and none at all
 * while the mission says so (`WARDEN_NO_CHAINS_VARIABLE`).
 *
 * Unit defs import this file, so it must only import types and constants.
 */

import type { AttackScriptDef, AttackScriptStep } from '../../game/units/unitAI/scriptedBoss/attackScript';
import {
    HEAD_WARDEN_PACE,
    HEAD_WARDEN_SHACKLE_ID,
    HEAD_WARDEN_SLAM_ID,
    HEAD_WARDEN_STRIP_ID,
    WARDEN_NO_CHAINS_VARIABLE,
    WARDEN_PACE,
    WARDEN_SHACKLE_ID,
    WARDEN_SLAM_ID,
    WARDEN_STRIP_ID,
} from './wardenConstants';

const shackle = (cast: string): AttackScriptStep => ({
    cast,
    at: 'farthestUnchained',
    onlyIf: 'nobodyChained',
    unlessVariable: WARDEN_NO_CHAINS_VARIABLE,
});

export const WARDEN_ATTACK_SCRIPT: AttackScriptDef = {
    stalkStopPx: WARDEN_PACE.stalkStopPx,
    guard: { noticePx: WARDEN_PACE.noticePx },
    phases: [
        {
            opener: [{ stalk: WARDEN_PACE.openerSec }],
            loop: [
                shackle(WARDEN_SHACKLE_ID),
                { cast: WARDEN_STRIP_ID, at: 'chained' },
                { cast: WARDEN_SLAM_ID },
                { stalk: WARDEN_PACE.firstWalkSec },
                { cast: WARDEN_SLAM_ID },
                { stalk: WARDEN_PACE.secondWalkSec },
            ],
        },
    ],
};

/** He stands no guard: he comes for them from wherever he is, and strikes when he has them in sight. */
export const HEAD_WARDEN_ATTACK_SCRIPT: AttackScriptDef = {
    stalkStopPx: HEAD_WARDEN_PACE.stalkStopPx,
    phases: [
        {
            opener: [{ stalk: HEAD_WARDEN_PACE.comeSec, untilSeenPx: HEAD_WARDEN_PACE.seenPx }],
            loop: [
                shackle(HEAD_WARDEN_SHACKLE_ID),
                { cast: HEAD_WARDEN_STRIP_ID, at: 'chained' },
                { cast: HEAD_WARDEN_SLAM_ID },
                { stalk: HEAD_WARDEN_PACE.firstWalkSec },
                { cast: HEAD_WARDEN_STRIP_ID, at: 'chained' },
                { cast: HEAD_WARDEN_SLAM_ID },
                { stalk: HEAD_WARDEN_PACE.secondWalkSec },
            ],
        },
    ],
};
