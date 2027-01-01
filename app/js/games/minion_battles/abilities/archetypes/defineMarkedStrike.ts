/**
 * defineMarkedStrike: the caster plants itself, the floor is marked, and everything on the marks is hit at once when the
 * windup is over. For the big attacks of bosses: any mix of strike shapes, optionally with dark floor left behind and
 * something more happening as it lands.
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
import type { CastBehaviourTickContext } from '../castBehaviourTypes';
import { darkenFloor, type DarkFloor } from '../darkenFloor';
import { defineAbility } from '../defineAbility';
import type { StrikeShape } from '../strikeShapes';
import type { TargetDef } from '../targeting';

/** The instant the strike has landed, between the warning and the recovery. */
const STRIKE_SEC = 1 / 60;
/** `castBehaviourPayloads` key of the strike: the first behaviour of the windup. */
const STRIKE_PAYLOAD_KEY = 'windup_0';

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
    /** The floor it hit is left dark. */
    leavesDark?: DarkFloor;
    /** After the hits, and after the floor went dark. Also when it touched nobody. */
    onLand?: (ctx: CastBehaviourTickContext, result: ShapeStrikeResult) => void;
    /** Drawn over the marks while they show. `progress` runs from 0 to 1. */
    drawOver?: (gr: IAbilityPreviewGraphics, caster: Unit, marks: readonly StrikeShape[], progress: number) => void;
    /** The marks show on unlit floor too (`AbilityStatic.warningSeenInDark`). */
    warningSeenInDark?: boolean;
}

export function defineMarkedStrike(def: MarkedStrikeDef): AbilityStatic {
    const { id, name, image, tooltip, windupLabel, strike, aiSettings, leavesDark, onLand, drawOver, warningSeenInDark } = def;
    const { windupSec, recoverSec } = def.timing;
    const strikeEnd = windupSec + STRIKE_SEC;
    const castEnd = strikeEnd + recoverSec;

    const behaviour = CastBehaviours.ShapeStrike(strike).withOnLand((ctx, result) => {
        if (leavesDark) {
            darkenFloor(ctx.engine as EngineContext, result.shapes, leavesDark, { unitId: ctx.caster.id, abilityId: id });
        }
        onLand?.(ctx, result);
    });
    const abilityTimings: AbilityTimingInterval[] = [
        {
            id: 'windup',
            start: 0,
            end: windupSec,
            abilityPhase: AbilityPhase.Windup,
            timelineLabel: windupLabel,
            castBehaviours: [
                { timingStart: 'start', timingEnd: 'end', behaviour },
                { timingStart: 'start', timingEnd: 'end', behaviour: CastBehaviours.CasterShake({ from: 0.3, to: 2.5 }) },
            ],
        },
        { id: 'strike', start: windupSec, end: strikeEnd, abilityPhase: AbilityPhase.Active, doNotRefund: true },
        { id: 'cooldown', start: strikeEnd, end: castEnd, abilityPhase: AbilityPhase.Cooldown },
    ];

    function renderActivePreview(
        gr: IAbilityPreviewGraphics,
        caster: Unit,
        active: ActiveAbility,
        gameTime: number,
        engine?: ActivePreviewEngineContext,
    ): void {
        renderShapeStrikeTelegraph(gr, caster, active, gameTime, engine);
        const elapsed = getCastElapsedAt(active, gameTime);
        if (!drawOver || elapsed < 0 || elapsed >= windupSec) return;
        const payload = active.castBehaviourPayloads?.[STRIKE_PAYLOAD_KEY] as { shapes?: StrikeShape[] } | undefined;
        if (payload?.shapes?.length) drawOver(gr, caster, payload.shapes, elapsed / windupSec);
    }

    return defineAbility({
        id,
        name,
        image,
        resourceCost: null,
        rechargeTurns: 0,
        maxUses: 1,
        prefireTime: windupSec,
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
