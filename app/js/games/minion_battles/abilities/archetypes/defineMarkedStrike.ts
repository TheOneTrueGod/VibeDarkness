/**
 * defineMarkedStrike: the caster plants itself, the floor is marked, and everything on the marks is hit at once when the
 * windup is over. For the big attacks of bosses: any mix of strike shapes, optionally with dark floor left behind and
 * something more happening as it lands. With `approach` it dashes up to its target first and goes back after.
 */

import type { EngineContext } from '../../game/EngineContext';
import { getCastElapsedAt } from '../../game/time/actorClock';
import type { ActiveAbility } from '../../game/types';
import type { Unit } from '../../game/units/Unit';
import type {
    AbilityAISettings,
    AbilityStatic,
    ActivePreviewEngineContext,
    IAbilityPreviewGraphics,
} from '../Ability';
import { AbilityPhase, type AbilityTimingInterval } from '../abilityTimings';
import { CastBehaviours } from '../CastBehaviours';
import {
    renderShapeStrikeTelegraph,
    type ShapeStrikeConfig,
    type ShapeStrikeResult,
} from '../CastBehaviours/ShapeStrikeBehaviour';
import { readKinematicTravelPayload } from '../CastBehaviours/KinematicTravelBehaviour';
import type { CastBehaviourBaseContext, CastBehaviourTickContext } from '../castBehaviourTypes';
import { darkenFloor, type DarkFloor } from '../darkenFloor';
import { defineAbility } from '../defineAbility';
import type { Point, StrikeShape } from '../strikeShapes';
import type { TargetDef } from '../targeting';

/** The instant the strike has landed, between the warning and the recovery. */
const STRIKE_SEC = 1 / 60;
/** `castBehaviourPayloads` key of the strike: the first behaviour of the windup. */
const STRIKE_PAYLOAD_KEY = 'windup_0';
/** ... and of the dash before it, which remembers where the caster came from. */
const DASH_PAYLOAD_KEY = 'dash_0';
/** The dash sets the caster down in its last tick, after whatever opens in that tick: the marks wait for it. */
const SETTLE_SEC = 2 / 60;

export interface StrikeApproach {
    dashSec: number;
    returnSec: number;
    /** Where it strikes from. Asked once, as it sets off. Walls do not stop it on the way. */
    to: (ctx: CastBehaviourBaseContext) => Point;
    /** As it sets off, for drawing. `awaySec`: until it is back. */
    onDash?: (ctx: CastBehaviourTickContext, awaySec: number) => void;
}

export interface MarkedStrikeDef {
    id: string;
    name: string;
    image: string;
    tooltip: readonly string[];
    /** Shown on the battle timeline during the windup. */
    windupLabel: string;
    timing: { windupSec: number; recoverSec: number };
    /** Where it lands, how hard, in which colour. */
    strike: ShapeStrikeConfig;
    /** Default one unit. Empty for a strike that finds its own marks. */
    targets?: TargetDef[];
    aiSettings: AbilityAISettings;
    /** Dash to a spot, mark the floor from there, strike, and go back to where it was. */
    approach?: StrikeApproach;
    /** As the marks appear, for drawing. */
    onMark?: (ctx: CastBehaviourTickContext) => void;
    /** The floor it hit is left dark. */
    leavesDark?: DarkFloor;
    /** After the hits, and after the floor went dark. Also when it touched nobody. */
    onLand?: (ctx: CastBehaviourTickContext, result: ShapeStrikeResult) => void;
    /** Drawn over the marks while they show. `progress` runs from 0 to 1, `aims` are those of the strike (`ShapeStrikeConfig.aims`). */
    drawOver?: (
        gr: IAbilityPreviewGraphics,
        caster: Unit,
        marks: readonly StrikeShape[],
        progress: number,
        aims: readonly number[],
    ) => void;
    /** The marks show on unlit floor too (`AbilityStatic.warningSeenInDark`). */
    warningSeenInDark?: boolean;
}

export function defineMarkedStrike(def: MarkedStrikeDef): AbilityStatic {
    const { id, name, image, tooltip, windupLabel, strike, aiSettings, approach, onMark, leavesDark, onLand, drawOver, warningSeenInDark } = def;
    const { windupSec, recoverSec } = def.timing;
    const markAt = approach ? approach.dashSec + SETTLE_SEC : 0;
    const strikeAt = markAt + windupSec;
    const strikeEnd = strikeAt + STRIKE_SEC;
    const recoverEnd = strikeEnd + recoverSec;
    const castEnd = recoverEnd + (approach?.returnSec ?? 0);

    const behaviour = CastBehaviours.ShapeStrike(strike).withOnLand((ctx, result) => {
        if (leavesDark) {
            darkenFloor(ctx.engine as EngineContext, result.shapes, leavesDark, { unitId: ctx.caster.id, abilityId: id });
        }
        onLand?.(ctx, result);
    });
    const abilityTimings: AbilityTimingInterval[] = [
        ...(approach ? [dashUp(approach, castEnd)] : []),
        {
            id: 'windup',
            start: markAt,
            end: strikeAt,
            abilityPhase: AbilityPhase.Windup,
            timelineLabel: windupLabel,
            castBehaviours: [
                { timingStart: 'start', timingEnd: 'end', behaviour },
                { timingStart: 'start', timingEnd: 'end', behaviour: CastBehaviours.CasterShake({ from: 0.3, to: 2.5 }) },
                ...(onMark ? [{ timingStart: 'start' as const, behaviour: CastBehaviours.Instant(onMark) }] : []),
            ],
        },
        { id: 'strike', start: strikeAt, end: strikeEnd, abilityPhase: AbilityPhase.Active, doNotRefund: true },
        { id: 'cooldown', start: strikeEnd, end: recoverEnd, abilityPhase: AbilityPhase.Cooldown },
        ...(approach ? [goBack(recoverEnd, castEnd)] : []),
    ];

    function renderActivePreview(
        gr: IAbilityPreviewGraphics,
        caster: Unit,
        active: ActiveAbility,
        gameTime: number,
        engine?: ActivePreviewEngineContext,
    ): void {
        renderShapeStrikeTelegraph(gr, caster, active, gameTime, engine);
        const elapsed = getCastElapsedAt(active, gameTime) - markAt;
        if (!drawOver || elapsed < 0 || elapsed >= windupSec) return;
        const payload = active.castBehaviourPayloads?.[STRIKE_PAYLOAD_KEY] as { shapes?: StrikeShape[]; aims?: number[] } | undefined;
        if (payload?.shapes?.length) drawOver(gr, caster, payload.shapes, elapsed / windupSec, payload.aims ?? []);
    }

    return defineAbility({
        id,
        name,
        image,
        resourceCost: null,
        rechargeTurns: 0,
        maxUses: 1,
        prefireTime: strikeAt,
        abilityTimings,
        targets: def.targets ?? [{ type: 'unit', label: 'Target' }],
        windupMovement: 'stopped',
        windupMovementUntil: castEnd,
        aiSettings,
        getRange: () => ({ minRange: 0, maxRange: aiSettings.maxRange }),
        getDamage: () => strike.damage,
        renderActivePreview,
        ...(warningSeenInDark ? { warningSeenInDark } : {}),
        getTooltipText: () => [...tooltip],
    });
}

function dashUp({ dashSec, to, onDash }: StrikeApproach, castEnd: number): AbilityTimingInterval {
    return {
        id: 'dash',
        start: 0,
        end: dashSec,
        abilityPhase: AbilityPhase.Windup,
        timelineLabel: 'Dashes in',
        castBehaviours: [
            { timingStart: 'start', timingEnd: 'end', behaviour: CastBehaviours.KinematicTravel({ waypoints: (ctx) => [to(ctx)], ease: 'easeInOutCubic', overWalls: true }) },
            ...(onDash ? [{ timingStart: 'start' as const, behaviour: CastBehaviours.Instant((ctx) => onDash(ctx, castEnd)) }] : []),
        ],
    };
}

/** Active, or it would count as the cast's tail and lose its behaviour (`applyCoopTailSplit`). */
function goBack(start: number, end: number): AbilityTimingInterval {
    return {
        id: 'return',
        start,
        end,
        abilityPhase: AbilityPhase.Active,
        timelineLabel: 'Goes back',
        doNotRefund: true,
        castBehaviours: [{
            timingStart: 'start',
            timingEnd: 'end',
            behaviour: CastBehaviours.KinematicTravel({
                waypoints: ({ caster, abilityId }) => {
                    const cast = caster.activeAbilities.find((a) => a.abilityId === abilityId);
                    const home = readKinematicTravelPayload(cast?.castBehaviourPayloads?.[DASH_PAYLOAD_KEY])?.points[0];
                    return home ? [home] : null;
                },
                ease: 'easeInOutCubic',
                overWalls: true,
            }),
        }],
    };
}
