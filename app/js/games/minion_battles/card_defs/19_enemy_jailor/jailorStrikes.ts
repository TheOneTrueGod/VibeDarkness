/**
 * What the Jailor's attacks share. The attacks any gaoler has (slam, shackle, chain lane, close swing) and the big
 * attack they are built on live in `../gaolerAttacks`; this file is his side of it: `JAILOR_BIG_STRIKE`, the rules of
 * all his big attacks. Every one of them, whatever its shape, is built from `bigStrike` or ends in `landBigStrike`, so
 * they all look the same red, count a hero's body the same way, and put a mark on his tally when they touch nobody.
 *
 * Also here: the middle of the yard and the walk there, and the chains he holds himself (`takeReins`).
 */

import type { AbilityStatic } from '../../abilities/Ability';
import type { AbilityEngineContext } from '../../abilities/AbilityEngineContext';
import { CastBehaviours } from '../../abilities/CastBehaviours';
import type { ShapeStrikeBehaviour, ShapeStrikeResult } from '../../abilities/CastBehaviours/ShapeStrikeBehaviour';
import type { CastBehaviour, CastBehaviourTickContext } from '../../abilities/castBehaviourTypes';
import type { Point } from '../../abilities/strikeShapes';
import { getClosingArea } from '../../game/arenas/closingAreaView';
import { getBattleVariable, setBattleVariable } from '../../game/battleVariables';
import { chainUnit } from '../../game/chains/chainOps';
import { chainOn } from '../../game/units/components/chainBind';
import type { Unit } from '../../game/units/Unit';
import { livingHeroes } from '../gaolerAttacks/aim';
import { floatText, ringOut } from '../gaolerAttacks/airMarks';
import * as bigAttack from '../gaolerAttacks/bigAttack';
import {
    JAILOR_BELL,
    JAILOR_BIG_DAMAGE,
    JAILOR_IRON,
    JAILOR_RED,
    JAILOR_REINS,
    JAILOR_TALLY_VARIABLE,
} from './jailorConstants';

// What his other attacks take from the shared ones.
export {
    castTargetSpot,
    castTargetUnit,
    livingHeroes,
    SCRIPT_REACH_PX as YARD_REACH_PX,
    SCRIPTED_CAST,
    stakeSpot,
    STRIKE_SEC,
} from '../gaolerAttacks/aim';
export { floatText, ringOut } from '../gaolerAttacks/airMarks';
export { closingAreaEdge as yardWallPoint, OPEN_GROUND_REACH_PX } from '../gaolerAttacks/laneReach';
export type { BigAttackDef } from '../gaolerAttacks/bigAttack';

/** How much of a hero's body has to be in a big attack. The same as in the bell, so one rule holds for all of them. */
export const JAILOR_BODY_SHARE = JAILOR_BELL.bodyShare;

const TALLY_PULSE_RADIUS = 46;

// --- The yard ------------------------------------------------------------------------

/** The middle of the yard; where he stands when there is none. */
export function yardMiddle(engine: unknown, caster: Point): Point {
    return getClosingArea(engine)?.centre ?? { x: caster.x, y: caster.y };
}

/**
 * Carries him to the middle of the yard over its window; walls and heroes do not stop him. What follows has to start
 * later than this window ends, or read `yardMiddle`: he is set down on the middle in the window's last tick, after
 * whatever opens in that same tick.
 */
export function walkToYardMiddle(): CastBehaviour {
    return CastBehaviours.KinematicTravel({ waypoints: ({ engine, caster }) => [yardMiddle(engine, caster)] });
}

// --- Big attacks --------------------------------------------------------------------

/** A big attack touched nobody: one more mark on the wall. The arena fire director reads the count. */
export function raiseTally(engine: AbilityEngineContext, caster: Unit): void {
    setBattleVariable(engine, JAILOR_TALLY_VARIABLE, getBattleVariable(engine, JAILOR_TALLY_VARIABLE) + 1);
    ringOut(engine, caster, JAILOR_IRON, TALLY_PULSE_RADIUS);
    floatText(engine, caster, 'Missed: one mark', JAILOR_IRON);
}

/** All his big attacks: a clean miss goes on the tally. */
export const JAILOR_BIG_STRIKE: bigAttack.BigStrikeRules = {
    damage: JAILOR_BIG_DAMAGE,
    color: JAILOR_RED,
    bodyShare: JAILOR_BODY_SHARE,
    onMiss: raiseTally,
};

/** `withOnLand` of every big attack: iron comes down on its shapes, and a clean miss goes on the tally. */
export function landBigStrike(ctx: CastBehaviourTickContext, result: ShapeStrikeResult): void {
    bigAttack.landBigStrike(JAILOR_BIG_STRIKE, ctx, result);
}

/** The strike of a big attack: where it lands is settled when its window opens. */
export function bigStrike(shapes: bigAttack.StrikeShapes): ShapeStrikeBehaviour {
    return bigAttack.bigStrike(JAILOR_BIG_STRIKE, shapes);
}

/** A big attack that is nothing but its marks. `timing` is its entry in `jailorConstants.ts`. */
export function defineBigAttack(def: bigAttack.BigAttackDef): AbilityStatic {
    return bigAttack.defineBigAttack(JAILOR_BIG_STRIKE, def);
}

// --- The chains in his own hand -----------------------------------------------------

/**
 * Chains every living hero who is not on a chain of his yet to him, for good. Nobody is yanked: a hero farther out
 * than the chain is long starts at the distance they stand at, and the chain comes in from there.
 */
export function takeReins(engine: AbilityEngineContext, caster: Unit, abilityId: string): void {
    const { lengthPx, pullSpeed } = JAILOR_REINS;
    for (const hero of livingHeroes(engine, caster)) {
        if (chainOn(hero)?.anchorUnitId === caster.id) continue;
        const distance = Math.hypot(hero.x - caster.x, hero.y - caster.y);
        chainUnit(engine, hero, {
            anchorUnitId: caster.id,
            sourceUnitId: caster.id,
            abilityId,
            lengthPx: Math.max(distance, lengthPx),
            startedAt: engine.gameTime,
            expiresAt: null,
            ...(distance > lengthPx ? { change: { toPx: lengthPx, pxPerSec: pullSpeed } } : {}),
        });
    }
}

/** Pulls in, or pays out, every chain in his hand. */
export function changeReins(engine: Pick<AbilityEngineContext, 'units'>, caster: Unit, toPx: number, pxPerSec: number): void {
    for (const unit of engine.units) {
        const bind = chainOn(unit);
        if (bind?.anchorUnitId === caster.id) bind.change = { toPx, pxPerSec };
    }
}
