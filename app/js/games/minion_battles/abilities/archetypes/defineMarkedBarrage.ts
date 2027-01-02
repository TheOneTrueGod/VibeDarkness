/**
 * defineMarkedBarrage: the caster plants itself and lands one blow after another. Each has its own mark on the floor,
 * which shows `warnSec` before it lands, so several are on their way at once. For a single strike, or one that dashes
 * up first, see `defineMarkedStrike`.
 */

import type { EngineContext } from '../../game/EngineContext';
import { getCastElapsedAt } from '../../game/time/actorClock';
import type { ActiveAbility } from '../../game/types';
import type { Unit } from '../../game/units/Unit';
import type { AbilityAISettings, AbilityStatic, ActivePreviewEngineContext, IAbilityPreviewGraphics } from '../Ability';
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

/** The instant after the last blow, between the warnings and the recovery. */
const LAST_SEC = 1 / 60;
const WINDUP_ID = 'windup';

export interface BarrageBlow {
    /** Its mark appears this long after the cast begins. */
    atSec: number;
    /** Where it lands is asked as its mark appears. */
    strike: ShapeStrikeConfig;
    /** The floor it hit is left dark. */
    leavesDark?: DarkFloor;
    /** After its hits, also when it touched nobody. */
    onLand?: (ctx: CastBehaviourTickContext, result: ShapeStrikeResult) => void;
}

export interface MarkedBarrageDef {
    id: string;
    name: string;
    image: string;
    tooltip: readonly string[];
    /** Shown on the battle timeline while the blows come down. */
    windupLabel: string;
    blows: readonly BarrageBlow[];
    /** From a mark to its blow. */
    warnSec: number;
    recoverSec: number;
    aiSettings: AbilityAISettings;
    /** Drawn over each mark while it shows. `progress` runs from 0 to 1. */
    drawOver?: (gr: IAbilityPreviewGraphics, caster: Unit, marks: readonly StrikeShape[], progress: number) => void;
    /** The marks show on unlit floor too (`AbilityStatic.warningSeenInDark`). */
    warningSeenInDark?: boolean;
}

/** Where blow `index` of this unit's running cast lands. Empty before its mark has appeared. */
export function barrageMarks(active: Pick<ActiveAbility, 'castBehaviourPayloads'> | undefined, index: number): readonly StrikeShape[] {
    const payload = active?.castBehaviourPayloads?.[`${WINDUP_ID}_${index}`] as { shapes?: StrikeShape[] } | undefined;
    return payload?.shapes ?? [];
}

export function defineMarkedBarrage(def: MarkedBarrageDef): AbilityStatic {
    const { id, name, image, tooltip, windupLabel, blows, warnSec, recoverSec, aiSettings, drawOver, warningSeenInDark } = def;
    const lastLandsAt = Math.max(...blows.map(({ atSec }) => atSec)) + warnSec;
    const recoverFrom = lastLandsAt + LAST_SEC;
    const castEnd = recoverFrom + recoverSec;

    const abilityTimings: AbilityTimingInterval[] = [
        {
            id: WINDUP_ID,
            start: 0,
            end: lastLandsAt,
            abilityPhase: AbilityPhase.Windup,
            timelineLabel: windupLabel,
            // The blows come first: `barrageMarks` counts on it.
            castBehaviours: blows.map(({ atSec, strike, leavesDark, onLand }) => ({
                timingStart: atSec,
                timingEnd: atSec + warnSec,
                behaviour: CastBehaviours.ShapeStrike(strike).withOnLand((ctx, result) => {
                    if (leavesDark) {
                        darkenFloor(ctx.engine as EngineContext, result.shapes, leavesDark, { unitId: ctx.caster.id, abilityId: id });
                    }
                    onLand?.(ctx, result);
                }),
            })),
        },
        { id: 'last', start: lastLandsAt, end: recoverFrom, abilityPhase: AbilityPhase.Active, doNotRefund: true },
        { id: 'cooldown', start: recoverFrom, end: castEnd, abilityPhase: AbilityPhase.Cooldown },
    ];

    function renderActivePreview(
        gr: IAbilityPreviewGraphics,
        caster: Unit,
        active: ActiveAbility,
        gameTime: number,
        engine?: ActivePreviewEngineContext,
    ): void {
        renderShapeStrikeTelegraph(gr, caster, active, gameTime, engine);
        if (!drawOver) return;
        const elapsed = getCastElapsedAt(active, gameTime);
        blows.forEach(({ atSec }, i) => {
            const progress = (elapsed - atSec) / warnSec;
            const marks = barrageMarks(active, i);
            if (progress >= 0 && progress < 1 && marks.length > 0) drawOver(gr, caster, marks, progress);
        });
    }

    return defineAbility({
        id,
        name,
        image,
        resourceCost: null,
        rechargeTurns: 0,
        maxUses: 1,
        prefireTime: lastLandsAt,
        abilityTimings,
        targets: [],
        windupMovement: 'stopped',
        windupMovementUntil: castEnd,
        aiSettings,
        getRange: () => ({ minRange: 0, maxRange: aiSettings.maxRange }),
        getDamage: () => Math.max(...blows.map(({ strike }) => strike.damage)),
        renderActivePreview,
        ...(warningSeenInDark ? { warningSeenInDark } : {}),
        getTooltipText: () => [...tooltip],
    });
}
