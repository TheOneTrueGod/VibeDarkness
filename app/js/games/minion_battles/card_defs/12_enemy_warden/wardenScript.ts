/**
 * The Iron Warden's attack order, run by the `scriptedBoss` AI tree (see `attackScript.ts`). Not in it: the chain
 * flick (`proximityCast`) and the call (`hpStep`), which go off beside whatever this says.
 *
 * He throws a shackle only when nobody is on a chain of his, so there is never more than one.
 *
 * Unit defs import this file, so it must only import types and constants.
 */

import type { AttackScriptDef, AttackScriptStep } from '../../game/units/unitAI/scriptedBoss/attackScript';
import { WARDEN_PACE, WARDEN_SHACKLE_ID, WARDEN_SLAM_ID, WARDEN_STRIP_ID } from './wardenConstants';

const slam: AttackScriptStep = { cast: WARDEN_SLAM_ID };

export const WARDEN_ATTACK_SCRIPT: AttackScriptDef = {
    stalkStopPx: WARDEN_PACE.stalkStopPx,
    guard: { noticePx: WARDEN_PACE.noticePx },
    phases: [
        {
            opener: [{ stalk: WARDEN_PACE.openerSec }],
            loop: [
                { cast: WARDEN_SHACKLE_ID, at: 'farthestUnchained', onlyIf: 'nobodyChained' },
                { cast: WARDEN_STRIP_ID, at: 'chained' },
                slam,
                { stalk: WARDEN_PACE.firstWalkSec },
                slam,
                { stalk: WARDEN_PACE.secondWalkSec },
            ],
        },
    ],
};
