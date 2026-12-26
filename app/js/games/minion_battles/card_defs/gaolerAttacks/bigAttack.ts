/**
 * Big attacks: he plants himself, the floor is marked, everything on it lands at once. What a gaoler's big attacks
 * have in common (damage, colour, how much of a body counts, what a clean miss costs him) is one `BigStrikeRules`
 * table, so all of his look and count alike.
 */

import type { AbilityStatic } from '../../abilities/Ability';
import type { AbilityEngineContext } from '../../abilities/AbilityEngineContext';
import { AbilityPhase, type AbilityTimingInterval } from '../../abilities/abilityTimings';
import { CastBehaviours } from '../../abilities/CastBehaviours';
import { casterSlideMagnitude } from '../../abilities/CastBehaviours/CasterSlideBehaviour';
import {
    renderShapeStrikeTelegraph,
    type ShapeStrikeBehaviour,
    type ShapeStrikeResult,
} from '../../abilities/CastBehaviours/ShapeStrikeBehaviour';
import type { CastBehaviourBaseContext, CastBehaviourTickContext } from '../../abilities/castBehaviourTypes';
import { defineAbility } from '../../abilities/defineAbility';
import { strikeShapeCentre, type Point, type StrikeShape } from '../../abilities/strikeShapes';
import type { TargetDef } from '../../abilities/targeting';
import { getClosingArea } from '../../game/arenas/closingAreaView';
import { IRON_REACH_EFFECT_TYPE, type IronReachEffectData, type IronReachLook } from '../../game/effect_defs/ironReachEffects';
import { IRON_STRIKE_EFFECT_TYPE, type IronStrikeEffectData } from '../../game/effect_defs/jailorEffects';
import { Effect } from '../../game/effects/Effect';
import { getCastElapsed } from '../../game/time/actorClock';
import type { ActiveAbility } from '../../game/types';
import type { Unit } from '../../game/units/Unit';
import { SCRIPT_REACH_PX, SCRIPTED_CAST, STRIKE_SEC } from './aim';

const IRON_STRIKE_EFFECT_SEC = 0.55;

export interface BigStrikeRules {
    damage: number;
    color: number;
    /** How much of a hero's body has to be in it (1 = touching is enough). */
    bodyShare: number;
    /** It came down and touched nobody (a blocked hit touches). */
    onMiss?: (engine: AbilityEngineContext, caster: Unit) => void;
}

/** What is marked, asked once as the windup starts. */
export type StrikeShapes = (ctx: CastBehaviourBaseContext) => readonly StrikeShape[];

/** The strike of a big attack: where it lands is settled when its window opens. */
export function bigStrike(rules: BigStrikeRules, shapes: StrikeShapes): ShapeStrikeBehaviour {
    const { damage, color, bodyShare } = rules;
    return CastBehaviours.ShapeStrike({ damage, color, bodyShare, shapes })
        .withOnLand((ctx, result) => landBigStrike(rules, ctx, result));
}

/** `withOnLand` of every big attack: iron comes down on its shapes. */
export function landBigStrike(
    { color, onMiss }: BigStrikeRules,
    { caster, engine }: CastBehaviourTickContext,
    { shapes, touched }: ShapeStrikeResult,
): void {
    const first = shapes[0];
    if (first) {
        const { x, y } = strikeShapeCentre(first);
        const clip = getClosingArea(engine)?.rect;
        const effectData: IronStrikeEffectData = {
            shapes,
            color,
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
    if (touched.length === 0) onMiss?.(engine, caster);
}

/** What every gaoler attack is called and says about itself. */
export interface GaolerAttackText {
    id: string;
    name: string;
    image: string;
    /** Shown on the battle timeline while he winds up. */
    windupLabel: string;
    tooltip: string;
}

/**
 * How the blow gets from him to where it lands. Drawing only: he lunges at the mark as it lands, and an iron weight on
 * a chain crosses the gap so as to arrive with it.
 */
export interface StrikeReach {
    /** `thrown` = hurled in an arc onto the mark, `thrust` = driven straight along it. */
    look: IronReachLook;
    /** How long before the blow it leaves his hand, and how long it takes to be hauled back. His seconds. */
    travelSec: number;
    returnSec: number;
    /** How far he lunges. */
    slidePx: number;
}

export interface BigAttackDef extends GaolerAttackText {
    timing: { windupSec: number; recoverSec: number };
    /** What it is aimed at. Empty for one that finds its own marks. */
    targets: TargetDef[];
    shapes: StrikeShapes;
    /** Default none: only the warning and the blow are drawn. */
    reach?: StrikeReach;
}

// --- The reach: a weight on a chain, and his lunge ------------------------------------

/** `castBehaviourPayloads` key of the strike: the first behaviour of the windup. */
const STRIKE_PAYLOAD_KEY = 'windup_0';

/** Where the running cast lands: the middle of a circle, the far end of a lane. */
function reachSpot(active: ActiveAbility | undefined): Point | null {
    const shape = (active?.castBehaviourPayloads?.[STRIKE_PAYLOAD_KEY] as { shapes?: StrikeShape[] } | undefined)?.shapes?.[0];
    if (!shape) return null;
    return shape.kind === 'lane' ? { x: shape.x1, y: shape.y1 } : strikeShapeCentre(shape);
}

/** The weight leaves his hand. It runs on his clock, so haste and slow do not part it from the blow. */
function sendReach({ look, travelSec, returnSec }: StrikeReach, { caster, engine, abilityId }: CastBehaviourTickContext): void {
    const to = reachSpot(caster.activeAbilities.find((a) => a.abilityId === abilityId));
    if (!to) return;
    const effectData: IronReachEffectData = { look, toX: to.x, toY: to.y, landAt: travelSec / (travelSec + returnSec) };
    engine.addEffect(new Effect({
        x: caster.x,
        y: caster.y,
        duration: travelSec + returnSec,
        effectType: IRON_REACH_EFFECT_TYPE,
        effectData: { ...effectData },
        timeDomain: 'owner',
        ownerActorId: caster.id,
    }));
}

/** Seconds of his lunge: into the blow, and back out of it. */
const LUNGE_SEC = { into: 0.18, back: 0.32 } as const;

/** He slides at the mark like a melee attacker, is farthest forward as it lands, and slides back. */
function lungeOffset({ slidePx }: StrikeReach, windupSec: number, caster: Unit, active: ActiveAbility, elapsed: number): Point | null {
    const since = elapsed - (windupSec - LUNGE_SEC.into);
    const length = LUNGE_SEC.into + LUNGE_SEC.back;
    if (since <= 0 || since >= length) return null;
    const to = reachSpot(active);
    const away = to ? Math.hypot(to.x - caster.x, to.y - caster.y) : 0;
    if (!to || away < 1) return null;
    const out = casterSlideMagnitude(since / length, LUNGE_SEC.into / length, slidePx, 0) / away;
    return { x: (to.x - caster.x) * out, y: (to.y - caster.y) * out };
}

/** A big attack that is nothing but its marks. */
export function defineBigAttack(
    rules: BigStrikeRules,
    { id, name, image, timing, windupLabel, targets, shapes, tooltip, reach }: BigAttackDef,
): AbilityStatic {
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
                { timingStart: 'start', timingEnd: 'end', behaviour: bigStrike(rules, shapes) },
                { timingStart: 'start', timingEnd: 'end', behaviour: CastBehaviours.CasterShake({ from: 0.3, to: 2.5 }) },
                ...(reach
                    ? [{ timingStart: Math.max(0, timing.windupSec - reach.travelSec), behaviour: CastBehaviours.Instant((ctx) => sendReach(reach, ctx)) }]
                    : []),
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
        getRange: () => ({ minRange: 0, maxRange: SCRIPT_REACH_PX }),
        getDamage: () => rules.damage,
        renderActivePreview: renderShapeStrikeTelegraph,
        ...(reach
            ? {
                  getCasterRenderOffset: (caster: Unit, active: ActiveAbility, _gameTime: number, engine?: unknown) =>
                      lungeOffset(reach, timing.windupSec, caster, active, getCastElapsed(caster, active, engine as { gameTime: number })),
              }
            : {}),
        getTooltipText: () => [tooltip],
    });
}
