/**
 * Sceptre Sweep - a wide swing at whoever is near. The way out is back, or round to his side.
 */

import type { AbilityStatic } from '../../../abilities/Ability';
import { defineMarkedStrike } from '../../../abilities/archetypes/defineMarkedStrike';
import type { CastBehaviourBaseContext } from '../../../abilities/castBehaviourTypes';
import type { StrikeShape } from '../../../abilities/strikeShapes';
import { castTargetSpot, SCRIPTED_CAST } from '../../gaolerAttacks/aim';
import { KING_BIG_DAMAGE, KING_BODY_SHARE, KING_RED, KING_SWEEP, KING_SWEEP_ID } from '../kingConstants';
import { crackFloor } from '../kingMarks';

const IMAGE = `<svg width="64" height="64" xmlns="http://www.w3.org/2000/svg">
  <circle cx="32" cy="32" r="30" fill="#0d0719"/>
  <path d="M14 46 L30 8 A40 40 0 0 1 56 36 Z" fill="#e0445a" fill-opacity="0.28" stroke="#e0445a" stroke-width="2.5" stroke-linejoin="round"/>
  <path d="M12 50 L44 22" stroke="#cbb27a" stroke-width="4" stroke-linecap="round"/>
  <circle cx="46" cy="20" r="6" fill="#1e1033" stroke="#ffd36b" stroke-width="2.5"/>
</svg>`;

function sweep(ctx: CastBehaviourBaseContext): StrikeShape[] {
    const { caster } = ctx;
    const at = castTargetSpot(ctx);
    const facing = Math.atan2(at.y - caster.y, at.x - caster.x);
    const { halfAngle, reachPx } = KING_SWEEP;
    return [{ kind: 'sector', x: caster.x, y: caster.y, r0: 0, r1: reachPx, from: facing - halfAngle, to: facing + halfAngle }];
}

export const SceptreSweepAbility_2101: AbilityStatic = defineMarkedStrike({
    id: KING_SWEEP_ID,
    name: 'Sceptre Sweep',
    image: IMAGE,
    tooltip: [`Swings his sceptre in a wide arc in front of him: {${KING_BIG_DAMAGE}} damage`],
    windupLabel: 'Sceptre raised',
    timing: KING_SWEEP,
    strike: { damage: KING_BIG_DAMAGE, color: KING_RED, bodyShare: KING_BODY_SHARE, shapes: sweep },
    aiSettings: SCRIPTED_CAST,
    onLand: crackFloor,
    warningSeenInDark: true,
});
