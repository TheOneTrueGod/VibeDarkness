/**
 * Sceptre Sweep - he dashes up to a hero, wherever they are, and blasts the floor in front of him with tendrils of
 * shadow: the hero stands in the middle of it as he marks it. The way out is back, or round to his side. Then he goes
 * back to where he was; the shadow he leaves stretched behind him shows where that is.
 */

import type { AbilityStatic } from '../../../abilities/Ability';
import { defineMarkedStrike } from '../../../abilities/archetypes/defineMarkedStrike';
import type { CastBehaviourBaseContext } from '../../../abilities/castBehaviourTypes';
import { spotBeside } from '../../../abilities/standBeside';
import type { Point, StrikeShape } from '../../../abilities/strikeShapes';
import { walkAheadSpot } from '../../../abilities/walkAhead';
import type { EngineContext } from '../../../game/EngineContext';
import { castTargetSpot, castTargetUnit, SCRIPTED_CAST } from '../../gaolerAttacks/aim';
import { KING_BIG_DAMAGE, KING_BODY_SHARE, KING_RED, KING_SWEEP, KING_SWEEP_ID } from '../kingConstants';
import { crackFloor } from '../kingMarks';
import { shadowLeftBehind, tendrilsGather, tendrilsLash } from './sweepVfx';

const IMAGE = `<svg width="64" height="64" xmlns="http://www.w3.org/2000/svg">
  <circle cx="32" cy="32" r="30" fill="#0d0719"/>
  <path d="M14 46 L30 8 A40 40 0 0 1 56 36 Z" fill="#e0445a" fill-opacity="0.28" stroke="#e0445a" stroke-width="2.5" stroke-linejoin="round"/>
  <path d="M12 50 L44 22" stroke="#cbb27a" stroke-width="4" stroke-linecap="round"/>
  <circle cx="46" cy="20" r="6" fill="#1e1033" stroke="#ffd36b" stroke-width="2.5"/>
</svg>`;

/** From here the hero is in the middle of the sweep, also one who walks on while he comes. */
function besideTarget(ctx: CastBehaviourBaseContext): Point {
    const target = castTargetUnit(ctx);
    const ahead = target && walkAheadSpot(ctx.engine as EngineContext, target, KING_SWEEP.dashSec);
    return spotBeside(ctx.engine.terrainManager, ctx.caster, ahead ?? castTargetSpot(ctx), KING_SWEEP.standOffPx);
}

function sweep(ctx: CastBehaviourBaseContext): [Extract<StrikeShape, { kind: 'sector' }>] {
    const { caster } = ctx;
    const at = castTargetSpot(ctx);
    const facing = Math.atan2(at.y - caster.y, at.x - caster.x);
    const { halfAngle, reachPx } = KING_SWEEP;
    return [{ kind: 'sector', x: caster.x, y: caster.y, r0: 0, r1: reachPx, from: facing - halfAngle, to: facing + halfAngle }];
}

const seedOf = ({ engine }: CastBehaviourBaseContext): number => Math.floor(engine.gameTime) % 97;

export const SceptreSweepAbility_2101: AbilityStatic = defineMarkedStrike({
    id: KING_SWEEP_ID,
    name: 'Sceptre Sweep',
    image: IMAGE,
    tooltip: [`Dashes up to a hero and lashes out with his shadow, in a wide arc in front of him: {${KING_BIG_DAMAGE}} damage. Then he goes back`],
    windupLabel: 'Sceptre raised',
    timing: KING_SWEEP,
    strike: { damage: KING_BIG_DAMAGE, color: KING_RED, bodyShare: KING_BODY_SHARE, shapes: sweep },
    aiSettings: SCRIPTED_CAST,
    approach: {
        dashSec: KING_SWEEP.dashSec,
        returnSec: KING_SWEEP.returnSec,
        to: besideTarget,
        onDash: ({ caster, engine }, awaySec) => engine.addEffect(shadowLeftBehind(caster, awaySec)),
    },
    onMark: (ctx) => ctx.engine.addEffect(tendrilsGather(ctx.caster, sweep(ctx)[0], KING_SWEEP.windupSec, seedOf(ctx))),
    onLand: (ctx, result) => {
        crackFloor(ctx, result);
        for (const shape of result.shapes) {
            if (shape.kind === 'sector') for (const effect of tendrilsLash(ctx.caster, shape, seedOf(ctx))) ctx.engine.addEffect(effect);
        }
    },
    warningSeenInDark: true,
});
