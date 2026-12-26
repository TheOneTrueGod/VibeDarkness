/**
 * Chain lane: a strip from him over the target's stake and on. It covers the middle of a chained hero's circle and
 * leaves both sides of it: out to the end of the chain, across the lane, is safe.
 */

import type { AbilityStatic } from '../../abilities/Ability';
import type { CastBehaviourBaseContext } from '../../abilities/castBehaviourTypes';
import type { Point } from '../../abilities/strikeShapes';
import { stakeSpot } from './aim';
import { defineBigAttack, type BigStrikeRules, type GaolerAttackText, type StrikeReach } from './bigAttack';
import { closingAreaEdge, firstSolidPoint } from './laneReach';

/**
 * How far a lane runs: `bars` = to the bars of the battle's closing area, over anything in between; `solid` = to the
 * first solid tile on its middle line, so a pillar is cover for whoever is behind it. A shut gate does not stop it.
 */
export type LaneEnd = 'bars' | 'solid';

export interface ChainLaneDef extends GaolerAttackText {
    numbers: { width: number; windupSec: number; recoverSec: number };
    strike: BigStrikeRules;
    reach?: StrikeReach;
    runsTo: LaneEnd;
}

function laneEnd({ caster, engine }: CastBehaviourBaseContext, through: Point, runsTo: LaneEnd): Point {
    return runsTo === 'bars' ? closingAreaEdge(engine, caster, through) : firstSolidPoint(engine.terrainManager, caster, through);
}

export function defineChainLane({ numbers, strike, runsTo, reach, ...text }: ChainLaneDef): AbilityStatic {
    return defineBigAttack(strike, {
        ...text,
        timing: numbers,
        reach,
        targets: [{ type: 'unit', label: 'Target' }],
        shapes: (ctx) => {
            const { caster } = ctx;
            const end = laneEnd(ctx, stakeSpot(ctx), runsTo);
            return [{ kind: 'lane', x0: caster.x, y0: caster.y, x1: end.x, y1: end.y, width: numbers.width }];
        },
    });
}
