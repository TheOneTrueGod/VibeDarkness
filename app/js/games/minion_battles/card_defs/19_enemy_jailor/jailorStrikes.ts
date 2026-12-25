/**
 * What the Jailor's big attacks share. Every one of them, whatever its shape, is built from `bigStrike` or ends in
 * `landBigStrike`, so they all look the same red, count a hero's body the same way, and put a mark on his tally when
 * they touch nobody. `defineBigAttack` is a whole ability of that kind: he stands, the floor is marked, it lands.
 *
 * Also here: where the yard ends (`yardWallPoint`), its middle and the walk there, who he fights, and the chains he
 * holds himself (`takeReins`).
 */

import type { AbilityAISettings, AbilityStatic } from '../../abilities/Ability';
import type { AbilityEngineContext } from '../../abilities/AbilityEngineContext';
import { AbilityPhase, type AbilityTimingInterval } from '../../abilities/abilityTimings';
import { CastBehaviours } from '../../abilities/CastBehaviours';
import {
    renderShapeStrikeTelegraph,
    type ShapeStrikeBehaviour,
    type ShapeStrikeResult,
} from '../../abilities/CastBehaviours/ShapeStrikeBehaviour';
import type { CastBehaviour, CastBehaviourBaseContext, CastBehaviourTickContext } from '../../abilities/castBehaviourTypes';
import { defineAbility } from '../../abilities/defineAbility';
import { strikeShapeCentre, type Point, type StrikeShape } from '../../abilities/strikeShapes';
import type { TargetDef } from '../../abilities/targeting';
import { getClosingArea } from '../../game/arenas/closingAreaView';
import { getBattleVariable, setBattleVariable } from '../../game/battleVariables';
import { liveChainOn } from '../../game/chains/chainGeometry';
import { chainUnit } from '../../game/chains/chainOps';
import { IRON_STRIKE_EFFECT_TYPE, type IronStrikeEffectData } from '../../game/effect_defs/jailorEffects';
import { Effect } from '../../game/effects/Effect';
import { areEnemies } from '../../game/teams';
import { chainOn } from '../../game/units/components/chainBind';
import { peekPetState } from '../../game/units/components/petComponent';
import type { Unit } from '../../game/units/Unit';
import { isCloneUnit } from '../../game/units/unitTag';
import {
    JAILOR_BELL,
    JAILOR_BIG_DAMAGE,
    JAILOR_IRON,
    JAILOR_RED,
    JAILOR_REINS,
    JAILOR_TALLY_VARIABLE,
} from './jailorConstants';

/** How much of a hero's body has to be in a big attack. The same as in the bell, so one rule holds for all of them. */
export const JAILOR_BODY_SHARE = JAILOR_BELL.bodyShare;
/** Farther than any two spots in the yard: his script picks the target, and no cast loses it to a range. */
export const YARD_REACH_PX = 2000;
/** How far a lane reaches where there are no bars to stop it. */
export const OPEN_GROUND_REACH_PX = 640;
/** The instant a strike has landed, between the warning and the recovery. */
export const STRIKE_SEC = 1 / 60;

const IRON_STRIKE_EFFECT_SEC = 0.55;
const FLOATING_TEXT_SEC = 1.4;
const FLOATING_TEXT_RISE_PX = 26;
const RING_OUT_SEC = 0.5;
const TALLY_PULSE_RADIUS = 46;

/** `aiSettings` of everything his attack script casts: the script picks when and at whom. */
export const SCRIPTED_CAST: AbilityAISettings = { minRange: 0, maxRange: YARD_REACH_PX, ninjutsu: { ignore: true } };

// --- The yard ------------------------------------------------------------------------

/** Where a straight line from `from` through `to` leaves the live yard. Without one, a long way along it. */
export function yardWallPoint(engine: unknown, from: Point, to: Point): Point {
    const length = Math.hypot(to.x - from.x, to.y - from.y);
    const dx = length > 1e-6 ? (to.x - from.x) / length : 1;
    const dy = length > 1e-6 ? (to.y - from.y) / length : 0;
    const rect = getClosingArea(engine)?.rect;
    const reach = rect
        ? Math.max(0, Math.min(distanceOut(from.x, dx, rect.x, rect.x + rect.w), distanceOut(from.y, dy, rect.y, rect.y + rect.h)))
        : OPEN_GROUND_REACH_PX;
    return { x: from.x + dx * reach, y: from.y + dy * reach };
}

/** How far to go in steps of `step` until `at` has left [min, max]. */
function distanceOut(at: number, step: number, min: number, max: number): number {
    if (Math.abs(step) < 1e-9) return Infinity;
    return ((step > 0 ? max : min) - at) / step;
}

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

// --- Who he fights -------------------------------------------------------------------

/** The living heroes: no pets, no illusions. */
export function livingHeroes(engine: Pick<AbilityEngineContext, 'units'>, caster: Unit): Unit[] {
    return engine.units.filter(
        (u) =>
            u.isAlive() &&
            u.isPlayerControlled() &&
            areEnemies(caster.teamId, u.teamId) &&
            !isCloneUnit(u) &&
            peekPetState(u)?.ownerUnitId === undefined,
    );
}

/** The unit this cast was aimed at, if it is still there. */
export function castTargetUnit({ allTargets, engine }: Pick<CastBehaviourBaseContext, 'allTargets' | 'engine'>): Unit | null {
    const id = allTargets[0]?.unitId;
    return (id !== undefined && engine.getUnit(id)) || null;
}

/** Where this cast was aimed: its unit's spot right now, else the point it was given, else his own feet. */
export function castTargetSpot(ctx: Pick<CastBehaviourBaseContext, 'allTargets' | 'engine' | 'caster'>): Point {
    const { x, y } = castTargetUnit(ctx) ?? ctx.allTargets[0]?.position ?? ctx.caster;
    return { x, y };
}

/** The stake the target is chained to. Its own spot when it is not chained, or chained to him instead of a stake. */
export function stakeSpot(ctx: Pick<CastBehaviourBaseContext, 'allTargets' | 'engine' | 'caster'>): Point {
    const target = castTargetUnit(ctx);
    const chain = target ? liveChainOn(ctx.engine, target) : null;
    return chain && chain.bind.anchorUnitId !== ctx.caster.id ? { x: chain.ax, y: chain.ay } : castTargetSpot(ctx);
}

// --- Marks in the air, and the tally ------------------------------------------------

/** Text that rises off a unit. */
export function floatText(engine: Pick<AbilityEngineContext, 'addEffect'>, at: Unit, text: string, color: number): void {
    const y = at.y - at.radius;
    engine.addEffect(new Effect({
        x: at.x,
        y,
        duration: FLOATING_TEXT_SEC,
        effectType: 'FloatingText',
        effectData: { text, color, amount: 0, originX: at.x, originY: y, dirX: 0, dirY: -1, flightPx: FLOATING_TEXT_RISE_PX, arcPx: 0 },
    }));
}

/** Thin rings that run outwards over the floor from a spot. */
export function ringOut(engine: Pick<AbilityEngineContext, 'addEffect'>, { x, y }: Point, color: number, radius: number): void {
    engine.addEffect(new Effect({
        x,
        y,
        duration: RING_OUT_SEC,
        effectType: 'Pulse',
        effectData: { colors: [color, color, color], maxRadius: radius },
    }));
}

/** A big attack touched nobody: one more mark on the wall. The arena fire director reads the count. */
export function raiseTally(engine: AbilityEngineContext, caster: Unit): void {
    setBattleVariable(engine, JAILOR_TALLY_VARIABLE, getBattleVariable(engine, JAILOR_TALLY_VARIABLE) + 1);
    ringOut(engine, caster, JAILOR_IRON, TALLY_PULSE_RADIUS);
    floatText(engine, caster, 'Missed: one mark', JAILOR_IRON);
}

/** `withOnLand` of every big attack: iron comes down on its shapes, and a clean miss goes on the tally. */
export function landBigStrike({ caster, engine }: CastBehaviourTickContext, { shapes, touched }: ShapeStrikeResult): void {
    const first = shapes[0];
    if (first) {
        const { x, y } = strikeShapeCentre(first);
        const clip = getClosingArea(engine)?.rect;
        const effectData: IronStrikeEffectData = {
            shapes,
            color: JAILOR_RED,
            seed: Math.floor(engine.gameTime * 60) % 997,
            ...(clip ? { clip } : {}),
        };
        engine.addEffect(new Effect({
            x,
            y,
            duration: IRON_STRIKE_EFFECT_SEC,
            effectType: IRON_STRIKE_EFFECT_TYPE,
            effectData: { ...effectData },
        }));
    }
    if (touched.length === 0) raiseTally(engine, caster);
}

// --- Big attacks --------------------------------------------------------------------

/** The strike of a big attack: where it lands is settled when its window opens. */
export function bigStrike(shapes: (ctx: CastBehaviourBaseContext) => readonly StrikeShape[]): ShapeStrikeBehaviour {
    return CastBehaviours.ShapeStrike({
        damage: JAILOR_BIG_DAMAGE,
        color: JAILOR_RED,
        bodyShare: JAILOR_BODY_SHARE,
        shapes,
    }).withOnLand(landBigStrike);
}

export interface BigAttackDef {
    id: string;
    name: string;
    image: string;
    /** `windupSec` and `recoverSec` of the attack's entry in `jailorConstants.ts`. */
    timing: { windupSec: number; recoverSec: number };
    /** Shown on the battle timeline while he winds up. */
    windupLabel: string;
    /** What it is aimed at. Empty for one that finds its own marks. */
    targets: TargetDef[];
    /** What is marked, asked once as the windup starts. */
    shapes: (ctx: CastBehaviourBaseContext) => readonly StrikeShape[];
    tooltip: string;
}

/** A big attack that is nothing but its marks: he plants himself, the floor is marked, everything on it lands at once. */
export function defineBigAttack({ id, name, image, timing, windupLabel, targets, shapes, tooltip }: BigAttackDef): AbilityStatic {
    const strikeEnd = timing.windupSec + STRIKE_SEC;
    const castEnd = strikeEnd + timing.recoverSec;
    const abilityTimings: AbilityTimingInterval[] = [
        {
            id: 'windup',
            start: 0,
            end: timing.windupSec,
            abilityPhase: AbilityPhase.Windup,
            timelineLabel: windupLabel,
            castBehaviours: [
                { timingStart: 'start', timingEnd: 'end', behaviour: bigStrike(shapes) },
                { timingStart: 'start', timingEnd: 'end', behaviour: CastBehaviours.CasterShake({ from: 0.3, to: 2.5 }) },
            ],
        },
        { id: 'strike', start: timing.windupSec, end: strikeEnd, abilityPhase: AbilityPhase.Active, doNotRefund: true },
        { id: 'cooldown', start: strikeEnd, end: castEnd, abilityPhase: AbilityPhase.Cooldown },
    ];
    return defineAbility({
        id,
        name,
        image,
        resourceCost: null,
        rechargeTurns: 0,
        maxUses: 1,
        prefireTime: timing.windupSec,
        abilityTimings,
        targets,
        windupMovement: 'stopped',
        windupMovementUntil: castEnd,
        aiSettings: SCRIPTED_CAST,
        getRange: () => ({ minRange: 0, maxRange: YARD_REACH_PX }),
        getDamage: () => JAILOR_BIG_DAMAGE,
        renderActivePreview: renderShapeStrikeTelegraph,
        getTooltipText: () => [tooltip],
    });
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
