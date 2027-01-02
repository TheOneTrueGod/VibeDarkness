/**
 * LaneSurge: a strike that runs down a lane. Its front runs out to the far end, then its tail follows, and whatever is
 * between the two is hit, thrown out sideways, and hit again if it is still there a moment later.
 *
 * It takes two intervals: the warning on the windup, the run on the one right after it.
 *
 *     const surge = CastBehaviours.LaneSurge({ lanes, widthPx: 104, runOutSec: 0.45, flowSec: 0.6, ... });
 *     defineAbility({
 *         abilityTimings: [
 *             { id: 'windup', start: 0, end: 1.3, abilityPhase: AbilityPhase.Windup, behaviour: surge.warning() },
 *             { id: 'run', start: 1.3, end: 1.3 + laneSurgeSeconds(surge.config), abilityPhase: AbilityPhase.Active, behaviour: surge },
 *             { id: 'recover', ..., abilityPhase: AbilityPhase.Cooldown },
 *         ],
 *         renderActivePreview: renderLaneSurgeTelegraph,
 *         hitImpact: { hitstopSeconds: 0, hitstunSeconds: 0 },
 *     });
 *
 * - `lanes` is asked once, when the warning begins. `laneAcrossMap` makes one that runs to the edge of
 *   the map. With `delaySec` a lane
 *   starts later and its warning stays up until then; make the run longer by the longest delay
 *   (`laneSurgeSeconds(config, delaySec)`).
 * - Several surges in one cast, each aimed when its own warning begins: one `LaneSurge` for each, every one with an `id`
 *   of its own, on intervals that may overlap (or `castBehaviours` entries with a `timingEnd`). They share the memory of
 *   when somebody was last hit, but each starts at `damage.first` again.
 * - With `lingerSec` it lies on the floor for a while before it flows on, by itself: the run's interval only has to last
 *   until the front is at the far end (`laneSurgeSeconds` knows), and the caster is free after it.
 * - Turn `hitImpact` off as above. A strike pause at every hit would hold up the caster, and with it the run.
 * - The run goes by the caster's clock, the time between two hits by world time. Nobody is hit while a hit of this cast
 *   is still throwing them. Throwing does not interrupt what they cast (see `laneThrow.ts`).
 * - Walls and pillars are cover: a lane is made of strips, and each ends at the first wall in its way (`laneCover.ts`),
 *   so it runs on past a pillar but not behind it. The warning shows it.
 * - With `breaksRock` the stone in its way is worn down meanwhile, and gone when the surge is (`laneSurgeRock.ts`).
 * - A raised shield is cover too, for its bearer and for whoever stands behind them: no damage and no throw. It has to
 *   face the start of the lane.
 *
 * Drawing: `renderLaneSurgeTelegraph` draws the warning only. The run is drawn by whoever reads `getLaneSurges(active)`,
 * from `laneSurgeLive.ts`, and `engine.state.laneSurges` for those that linger.
 */

import { lastDelayOf, liveLanes } from '../../game/laneSurges/laneSurgeField';
import { getCastElapsedAt } from '../../game/time/actorClock';
import type { ActiveAbility } from '../../game/types';
import type { Unit } from '../../game/units/Unit';
import type { ActivePreviewEngineContext, IAbilityPreviewGraphics } from '../Ability';
import type { AbilityEngineContext } from '../AbilityEngineContext';
import { getAbility } from '../AbilityRegistry';
import {
    getEffectiveCastBehaviours,
    normalizeAbilityTimingsToIntervals,
    resolveAbilityTimingEntries,
} from '../abilityTimings';
import {
    resolveBehaviourTimingRef,
    type CastBehaviour,
    type CastBehaviourBaseContext,
    type CastBehaviourInterruptContext,
    type CastBehaviourSetupContext,
    type CastBehaviourTickContext,
} from '../castBehaviourTypes';
import { getCastHitIds, getCastHitTime, recordCastHits, recordCastHitTime } from '../castHitMemory';
import { wallReaches } from '../laneCover';
import { hitWithLaneSurge, laneShape } from '../laneSurgeHits';
import { wearRockInLanes } from '../laneSurgeRock';
import { drawStrikeShapes } from '../strikeShapes';
import { TELEGRAPH_STYLES } from '../telegraphStyles';
import {
    LANE_SURGE_PAYLOAD_PREFIX,
    laneSurgeLifeSeconds,
    type LaneSurgeLive,
    type LaneSurgeNumbers,
    type LaneSurgeState,
    type SurgeLane,
} from './laneSurgeLive';

export { getLaneSurges, laneSurgeLifeSeconds, laneSurgeSpan, type LaneSurgeLive, type SurgeLane } from './laneSurgeLive';

/** A lane shorter than this is none. */
const MIN_LENGTH_PX = 1;
const HIT_GROUP = 'laneSurge';

export interface LaneSurgeConfig extends LaneSurgeNumbers {
    /** Where it runs. Asked once, when the warning begins. */
    lanes: (ctx: CastBehaviourBaseContext) => readonly SurgeLane[];
    /** Colour of the warning. Default big-attack red. */
    color?: number;
    /** Tells several surges of one cast apart. Not needed for a single one. */
    id?: string;
}

/**
 * How long the run's interval has to be: until it is gone, or for one that lingers, until its front has run out.
 * `lastDelaySec`: the longest `delaySec` among its lanes.
 */
export function laneSurgeSeconds(config: Pick<LaneSurgeConfig, 'runOutSec' | 'lingerSec' | 'flowSec'>, lastDelaySec = 0): number {
    return config.lingerSec ? lastDelaySec + config.runOutSec : laneSurgeLifeSeconds(config, lastDelaySec);
}

/** A lane from a spot to the edge of the map, in the direction `angle` (radians). Without a map it is as long as `fallbackPx`. */
export function laneAcrossMap(
    { terrainManager }: Pick<AbilityEngineContext, 'terrainManager'>,
    { x, y }: { x: number; y: number },
    angle: number,
    fallbackPx = 1000,
): SurgeLane {
    const [dx, dy] = [Math.cos(angle), Math.sin(angle)];
    const room = (at: number, towards: number, size: number): number =>
        Math.abs(towards) < 1e-9 ? Infinity : Math.max(0, ((towards > 0 ? size : 0) - at) / towards);
    const grid = terrainManager?.grid;
    const length = grid ? Math.min(room(x, dx, grid.worldWidth), room(y, dy, grid.worldHeight)) : fallbackPx;
    return { x0: x, y0: y, x1: x + dx * length, y1: y + dy * length };
}

export class LaneSurgeBehaviour implements CastBehaviour {
    constructor(readonly config: LaneSurgeConfig) {}

    /** The behaviour for the interval before the run: settles the lanes and has them drawn. */
    warning(): LaneSurgeWarningBehaviour {
        return new LaneSurgeWarningBehaviour(this);
    }

    /** Settle where it runs. */
    plan(ctx: CastBehaviourBaseContext): LaneSurgeState {
        const lanes = this.config.lanes(ctx)
            .filter((lane) => Math.hypot(lane.x1 - lane.x0, lane.y1 - lane.y0) >= MIN_LENGTH_PX)
            .map((lane): SurgeLane => {
                const reaches = wallReaches(ctx.engine.terrainManager, lane, this.config.widthPx);
                return reaches ? { ...lane, reaches } : { ...lane };
            });
        const state: LaneSurgeState = { lanes, runSec: 0, live: null, done: false };
        const active = castOf(ctx);
        if (active) (active.castBehaviourPayloads ??= {})[this.payloadKey] = state;
        return state;
    }

    onSetup(ctx: CastBehaviourSetupContext): void {
        // Without a warning it is aimed as it starts.
        const state = this.stateOf(castOf(ctx)) ?? this.plan(ctx);
        state.runSec = ctx.windowSeconds ?? laneSurgeSeconds(this.config, lastDelayOf(state.lanes));
        if (this.config.lingerSec) this.leaveOnFloor(ctx, state);
    }

    onTick(ctx: CastBehaviourTickContext): void {
        const state = this.stateOf(castOf(ctx));
        if (!state || state.done) return;
        if (!this.config.lingerSec) {
            state.live = liveLanes({ ...this.config, lanes: state.lanes }, ctx.windowProgress * state.runSec);
            this.hitUnits(ctx, state, state.live);
            const ranSec = ctx.windowProgress * state.runSec;
            wearRockInLanes(ctx.engine, ctx.caster.id, { ...this.config, lanes: state.lanes }, state.wornSec ?? 0, ranSec);
            state.wornSec = ranSec;
        }
        if (ctx.isLastTick) this.stop(ctx);
    }

    onInterrupt(ctx: CastBehaviourInterruptContext): void {
        this.stop(ctx);
    }

    /** Nothing more to hit or draw. */
    stop(ctx: CastBehaviourBaseContext): void {
        const state = this.stateOf(castOf(ctx));
        if (!state) return;
        state.live = null;
        state.done = true;
    }

    /**
     * Draw the lanes that have not started yet. `elapsed`: seconds since the warning began; `warnSec`: how long it is.
     * See `renderLaneSurgeTelegraph`.
     */
    drawWarning(gr: IAbilityPreviewGraphics, active: ActiveAbility, elapsed: number, warnSec: number): void {
        const state = this.stateOf(active);
        if (!state || state.done) return;
        const { widthPx, color = TELEGRAPH_STYLES.danger.color } = this.config;
        for (const lane of state.lanes) {
            const startsAt = warnSec + (lane.delaySec ?? 0);
            if (elapsed >= startsAt) continue;
            drawStrikeShapes(gr, [laneShape(lane, widthPx)], { progress: elapsed / startsAt, color });
        }
    }

    private get payloadKey(): string {
        return LANE_SURGE_PAYLOAD_PREFIX + (this.config.id ?? 'surge');
    }

    private stateOf(active: ActiveAbility | undefined): LaneSurgeState | undefined {
        return active?.castBehaviourPayloads?.[this.payloadKey] as LaneSurgeState | undefined;
    }

    /** From here on it is the battle's, not the cast's. */
    private leaveOnFloor({ caster, engine, abilityId }: CastBehaviourBaseContext, { lanes }: LaneSurgeState): void {
        const { widthPx, runOutSec, lingerSec, flowSec, damage, againEverySec, throwSec, breaksRock } = this.config;
        engine.state?.laneSurges?.add({
            widthPx, runOutSec, lingerSec, flowSec, againEverySec, throwSec,
            ...(breaksRock ? { breaksRock } : {}),
            damage: { ...damage },
            casterId: caster.id,
            teamId: caster.teamId,
            abilityId,
            lanes: lanes.map((lane) => ({ ...lane })),
            startedAt: engine.gameTime,
            struckIds: [],
            live: null,
        });
    }

    private hitUnits({ caster, engine, abilityId }: CastBehaviourTickContext, state: LaneSurgeState, live: LaneSurgeLive): void {
        const struck = getCastHitIds(caster, abilityId, this.payloadKey);
        hitWithLaneSurge(engine, { casterId: caster.id, teamId: caster.teamId, abilityId }, this.config, live, {
            hasStruck: (unitId) => struck.has(unitId),
            lastHitAt: (unitId) => getCastHitTime(caster, abilityId, unitId, HIT_GROUP),
            record: (unitId) => {
                recordCastHitTime(caster, abilityId, unitId, engine.gameTime, HIT_GROUP);
                recordCastHits(caster, abilityId, [unitId], this.payloadKey);
            },
            // A block or a counter can end the cast while it is hitting.
            isOver: () => state.done,
        });
    }
}

/** The warning of a `LaneSurge`, for the interval before it (`surge.warning()`). */
export class LaneSurgeWarningBehaviour implements CastBehaviour {
    constructor(readonly surge: LaneSurgeBehaviour) {}

    onSetup(ctx: CastBehaviourSetupContext): void {
        this.surge.plan(ctx);
    }

    onInterrupt(ctx: CastBehaviourInterruptContext): void {
        this.surge.stop(ctx);
    }
}

/** Factory for `CastBehaviours.LaneSurge(config)`. */
export const laneSurge = (config: LaneSurgeConfig): LaneSurgeBehaviour => new LaneSurgeBehaviour(config);

/**
 * Draws the warning of every `LaneSurge` of a cast that has begun to warn, each lane until it starts running. Its
 * signature is that of `AbilityStatic.renderActivePreview`, so an ability can use it as is.
 */
export function renderLaneSurgeTelegraph(
    gr: IAbilityPreviewGraphics,
    caster: Unit,
    active: ActiveAbility,
    /** The caster's local time (what `renderActivePreview` is given). */
    gameTime: number,
    engine?: ActivePreviewEngineContext,
): void {
    const ability = getAbility(active.abilityId);
    if (!ability) return;
    const elapsed = getCastElapsedAt(active, gameTime);
    for (const interval of normalizeAbilityTimingsToIntervals(resolveAbilityTimingEntries(ability, caster, engine))) {
        for (const { behaviour, timingStart, timingEnd } of getEffectiveCastBehaviours(interval) ?? []) {
            if (!(behaviour instanceof LaneSurgeWarningBehaviour)) continue;
            const start = resolveBehaviourTimingRef(timingStart, interval.start, interval.end);
            const end = resolveBehaviourTimingRef(timingEnd ?? 'end', interval.start, interval.end);
            if (elapsed >= start) behaviour.surge.drawWarning(gr, active, elapsed - start, end - start);
        }
    }
}

function castOf({ caster, abilityId }: CastBehaviourBaseContext): ActiveAbility | undefined {
    return caster.activeAbilities.find((a) => a.abilityId === abilityId);
}
