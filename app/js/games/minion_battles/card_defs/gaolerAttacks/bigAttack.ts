/**
 * Big attacks: he plants himself, the floor is marked, everything on it lands at once. What a gaoler's big attacks
 * have in common (damage, colour, how much of a body counts, what a clean miss costs him) is one `BigStrikeRules`
 * table, so all of his look and count alike.
 */

import type { AbilityStatic } from '../../abilities/Ability';
import type { AbilityEngineContext } from '../../abilities/AbilityEngineContext';
import { AbilityPhase, type AbilityTimingInterval } from '../../abilities/abilityTimings';
import { CastBehaviours } from '../../abilities/CastBehaviours';
import {
    renderShapeStrikeTelegraph,
    type ShapeStrikeBehaviour,
    type ShapeStrikeResult,
} from '../../abilities/CastBehaviours/ShapeStrikeBehaviour';
import type { CastBehaviourBaseContext, CastBehaviourTickContext } from '../../abilities/castBehaviourTypes';
import { defineAbility } from '../../abilities/defineAbility';
import { strikeShapeCentre, type StrikeShape } from '../../abilities/strikeShapes';
import type { TargetDef } from '../../abilities/targeting';
import { getClosingArea } from '../../game/arenas/closingAreaView';
import { IRON_STRIKE_EFFECT_TYPE, type IronStrikeEffectData } from '../../game/effect_defs/jailorEffects';
import { Effect } from '../../game/effects/Effect';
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

export interface BigAttackDef extends GaolerAttackText {
    timing: { windupSec: number; recoverSec: number };
    /** What it is aimed at. Empty for one that finds its own marks. */
    targets: TargetDef[];
    shapes: StrikeShapes;
}

/** A big attack that is nothing but its marks. */
export function defineBigAttack(
    rules: BigStrikeRules,
    { id, name, image, timing, windupLabel, targets, shapes, tooltip }: BigAttackDef,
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
        getTooltipText: () => [tooltip],
    });
}
