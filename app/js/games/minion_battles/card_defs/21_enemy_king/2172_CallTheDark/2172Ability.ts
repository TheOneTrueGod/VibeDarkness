/**
 * Call the Dark - he raises a hand and the edge behind him answers with shots. All it does is raise a battle variable;
 * the `edgeVolleys` director listens for it, warns of its shots and fires them.
 */

import type { AbilityStatic } from '../../../abilities/Ability';
import { AbilityPhase } from '../../../abilities/abilityTimings';
import { CastBehaviours } from '../../../abilities/CastBehaviours';
import { defineAbility } from '../../../abilities/defineAbility';
import { getBattleVariable, setBattleVariable } from '../../../game/battleVariables';
import { SCRIPT_REACH_PX, SCRIPTED_CAST, STRIKE_SEC } from '../../gaolerAttacks/aim';
import { ringOut } from '../../gaolerAttacks/airMarks';
import { KING_CALL, KING_CALL_ID, KING_CALL_VARIABLE, KING_VIOLET } from '../kingConstants';

const RECOVER_FROM = KING_CALL.windupSec + STRIKE_SEC;
const CAST_END = RECOVER_FROM + KING_CALL.recoverSec;
const RING_PX = 70;

const IMAGE = `<svg width="64" height="64" xmlns="http://www.w3.org/2000/svg">
  <circle cx="32" cy="32" r="30" fill="#14171d"/>
  <path d="M8 14 Q18 20 14 28 Q20 36 14 44 Q18 50 12 54 Q2 44 3 30 Q3 20 8 14 Z" fill="#0d0719" stroke="#8b5cf6" stroke-width="2"/>
  <path d="M20 20 L44 20 M20 32 L54 32 M20 44 L44 44" stroke="#b18cff" stroke-width="2" stroke-linecap="round" stroke-dasharray="6 4"/>
  <circle cx="48" cy="20" r="4" fill="#b18cff"/><circle cx="56" cy="32" r="4" fill="#b18cff"/><circle cx="48" cy="44" r="4" fill="#b18cff"/>
</svg>`;

export const CallTheDarkAbility_2172: AbilityStatic = defineAbility({
    id: KING_CALL_ID,
    name: 'Call the Dark',
    image: IMAGE,
    resourceCost: null,
    rechargeTurns: 0,
    maxUses: 1,
    prefireTime: KING_CALL.windupSec,
    abilityTimings: [
        { id: 'windup', start: 0, end: KING_CALL.windupSec, abilityPhase: AbilityPhase.Windup, timelineLabel: 'Calls the dark' },
        {
            id: 'call',
            start: KING_CALL.windupSec,
            end: RECOVER_FROM,
            abilityPhase: AbilityPhase.Active,
            doNotRefund: true,
            behaviour: CastBehaviours.Instant(({ caster, engine }) => {
                setBattleVariable(engine, KING_CALL_VARIABLE, getBattleVariable(engine, KING_CALL_VARIABLE) + 1);
                ringOut(engine, caster, KING_VIOLET, RING_PX);
            }),
        },
        { id: 'cooldown', start: RECOVER_FROM, end: CAST_END, abilityPhase: AbilityPhase.Cooldown },
    ],
    targets: [],
    windupMovement: 'stopped',
    windupMovementUntil: CAST_END,
    warningSeenInDark: true,
    canStrike: false,
    aiSettings: SCRIPTED_CAST,
    getRange: () => ({ minRange: 0, maxRange: SCRIPT_REACH_PX }),
    getTooltipText: () => ['Shots come out of the dark behind him, one after the other.'],
});
