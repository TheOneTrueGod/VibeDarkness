/**
 * Call - he bangs on the wall, and somewhere cells open. Harmless: it adds one to `WARDEN_CALL_VARIABLE`, and whatever
 * listens to that (a director, a level event) sends the husks. The `hpStep` component casts it when his health drops
 * far enough, beside whatever else he is doing; it slows neither his walk nor that other cast.
 */

import type { AbilityStatic } from '../../../abilities/Ability';
import { AbilityPhase } from '../../../abilities/abilityTimings';
import { CastBehaviours } from '../../../abilities/CastBehaviours';
import { defineAbility } from '../../../abilities/defineAbility';
import { getBattleVariable, setBattleVariable } from '../../../game/battleVariables';
import { JAILOR_IRON } from '../../19_enemy_jailor/jailorConstants';
import { COMPONENT_CAST, STRIKE_SEC } from '../../gaolerAttacks/aim';
import { ringOut } from '../../gaolerAttacks/airMarks';
import { WARDEN_CALL, WARDEN_CALL_ID, WARDEN_CALL_VARIABLE } from '../wardenConstants';

const CALLED_AT = WARDEN_CALL.windupSec + STRIKE_SEC;

const IMAGE = `<svg width="64" height="64" xmlns="http://www.w3.org/2000/svg">
  <circle cx="32" cy="32" r="30" fill="#14171d"/>
  <path d="M8 12 L20 12 L20 52 L8 52 Z" fill="#4a505c" stroke="#9aa1ab" stroke-width="2"/>
  <path d="M8 25 L20 25 M8 39 L20 39" stroke="#9aa1ab" stroke-width="2"/>
  <circle cx="28" cy="32" r="7" fill="#9aa1ab" stroke="#dbe4f0" stroke-width="2"/>
  <path d="M39 24 A11 11 0 0 1 39 40 M45 18 A19 19 0 0 1 45 46" stroke="#ffb44d" stroke-width="3" fill="none" stroke-linecap="round"/>
</svg>`;

export const CallAbility_1205: AbilityStatic = defineAbility({
    id: WARDEN_CALL_ID,
    name: 'Call',
    image: IMAGE,
    resourceCost: null,
    rechargeTurns: 0,
    maxUses: 1,
    prefireTime: WARDEN_CALL.windupSec,
    windupMovement: 'swift',
    abilityTimings: [
        {
            id: 'windup',
            start: 0,
            end: WARDEN_CALL.windupSec,
            abilityPhase: AbilityPhase.Windup,
            timelineLabel: 'Bangs on the wall',
        },
        {
            id: 'call',
            start: WARDEN_CALL.windupSec,
            end: CALLED_AT,
            abilityPhase: AbilityPhase.Active,
            doNotRefund: true,
            behaviour: CastBehaviours.Instant(({ engine, caster }) => {
                setBattleVariable(engine, WARDEN_CALL_VARIABLE, getBattleVariable(engine, WARDEN_CALL_VARIABLE) + 1);
                ringOut(engine, caster, JAILOR_IRON, WARDEN_CALL.ringPx);
            }),
        },
        { id: 'cooldown', start: CALLED_AT, end: CALLED_AT + WARDEN_CALL.recoverSec, abilityPhase: AbilityPhase.Cooldown },
    ],
    targets: [],
    aiSettings: COMPONENT_CAST,
    getRange: () => ({ minRange: 0, maxRange: 0 }),
    getTooltipText: () => ['Bangs on the wall when he is badly hurt, and the husks in the cells come to him'],
});
