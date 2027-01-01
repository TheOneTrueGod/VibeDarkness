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
 * - `lanes` is asked once, when the warning begins. A lane ends at the first wall in its middle. With `delaySec` a lane
 *   starts later and its warning stays up until then; make the run longer by the longest delay
 *   (`laneSurgeSeconds(config, delaySec)`).
 * - Several surges in one cast, each aimed when its own warning begins: one `LaneSurge` for each, every one with an `id`
 *   of its own, on intervals that may overlap (or `castBehaviours` entries with a `timingEnd`). They share the memory of
 *   when somebody was last hit, but each starts at `damage.first` again.
 * - Turn `hitImpact` off as above. A strike pause at every hit would hold up the caster, and with it the run.
 * - The run goes by the caster's clock, the time between two hits by world time. Nobody is hit while a hit of this cast
 *   is still throwing them. Throwing does not interrupt what they cast (see `laneThrow.ts`).
 * - A block has to face the start of the lane.
 *
 * Drawing: `renderLaneSurgeTelegraph` draws the warning only. The run is drawn by whoever reads `getLaneSurges(active)`,
 * from `laneSurgeLive.ts`.
 */

import { canHit } from '../../game/hitRule';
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
import { tryDamageOrBlock } from '../blockingHelpers';
import {
    resolveBehaviourTimingRef,
    type CastBehaviour,
    type CastBehaviourBaseContext,
    type CastBehaviourInterruptContext,
    type CastBehaviourSetupContext,
    type CastBehaviourTickContext,
} from '../castBehaviourTypes';
import { getCastHitIds, getCastHitTime, recordCastHits, recordCastHitTime } from '../castHitMemory';
import { filterCombatHitTargets } from '../combatTargetFilter';
import { throwOutOfLane } from '../laneThrow';
import { drawStrikeShapes, isInStrikeShape, type StrikeShape } from '../strikeShapes';
import { TELEGRAPH_STYLES } from '../telegraphStyles';
import { LANE_SURGE_PAYLOAD_PREFIX, type LaneSurgeLive, type LaneSurgeState, type SurgeLane } from './laneSurgeLive';

export { getLaneSurges, type LaneSurgeLive, type SurgeLane } from './laneSurgeLive';

/** The tail lets go slowly and then flows faster. */
const TAIL_EASE = 1.3;
/** How closely a lane looks for the wall that ends it. */
const PROBE_PX = 4;
/** A lane, or the covered part of one, shorter than this hits nobody. */
const MIN_LENGTH_PX = 1;
const TIME_EPSILON = 1e-6;
const HIT_GROUP = 'laneSurge';

export interface LaneSurgeConfig {
    /** Where it runs. Asked once, when the warning begins. */
    lanes: (ctx: CastBehaviourBaseContext) => readonly SurgeLane[];
    widthPx: number;
    runOutSec: number;
    flowSec: number;
    /** To a unit's first hit by this surge (all its lanes together), and to every one after it. A blocked hit counts as one. */
    damage: { first: number; next: number };
    /** After a hit a unit is safe from every lane of the cast for this long (world seconds). */
    againEverySec: number;
    /** How long being thrown out of the lane takes. Keep it under `againEverySec`. */
    throwSec: number;
    /** A block stops the damage but not the throw. Default: a block stops both. */
    pushesThroughBlock?: boolean;
    /** Colour of the warning. Default big-attack red. */
    color?: number;
    /** Tells several surges of one cast apart. Not needed for a single one. */
    id?: string;
}

type LiveLane = LaneSurgeLive['lanes'][number];

/** How long the run's interval has to be. `lastDelaySec`: the longest `delaySec` among its lanes. */
export function laneSurgeSeconds({ runOutSec, flowSec }: Pick<LaneSurgeConfig, 'runOutSec' | 'flowSec'>, lastDelaySec = 0): number {
    return lastDelaySec + runOutSec + flowSec;
}

/** Which part of its lane a surge covers `age` seconds after it started, both 0 to 1. */
export function laneSurgeSpan(
    { runOutSec, flowSec }: Pick<LaneSurgeConfig, 'runOutSec' | 'flowSec'>,
    age: number,
): { front: number; tail: number } {
    const share = (seconds: number, of: number): number => (seconds <= 0 ? 0 : of > 0 ? Math.min(1, seconds / of) : 1);
    return { front: share(age, runOutSec), tail: share(age - runOutSec, flowSec) ** TAIL_EASE };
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
            .map((lane) => cutAtWall(ctx.engine, lane))
            .filter((lane) => laneLength(lane) >= MIN_LENGTH_PX);
        const state: LaneSurgeState = { lanes, runSec: 0, live: null, done: false };
        const active = castOf(ctx);
        if (active) (active.castBehaviourPayloads ??= {})[this.payloadKey] = state;
        return state;
    }

    onSetup(ctx: CastBehaviourSetupContext): void {
        // Without a warning it is aimed as it starts.
        const state = this.stateOf(castOf(ctx)) ?? this.plan(ctx);
        const lastDelay = Math.max(0, ...state.lanes.map((lane) => lane.delaySec ?? 0));
        state.runSec = ctx.windowSeconds ?? laneSurgeSeconds(this.config, lastDelay);
    }

    onTick(ctx: CastBehaviourTickContext): void {
        const state = this.stateOf(castOf(ctx));
        if (!state || state.done) return;
        const elapsed = ctx.windowProgress * state.runSec;
        state.live = {
            lanes: state.lanes.map(({ x0, y0, x1, y1, delaySec = 0 }) => ({
                x0, y0, x1, y1, ...laneSurgeSpan(this.config, elapsed - delaySec),
            })),
            widthPx: this.config.widthPx,
        };
        this.hitUnits(ctx, state, state.live.lanes);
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

    private hitUnits(ctx: CastBehaviourTickContext, state: LaneSurgeState, lanes: readonly LiveLane[]): void {
        const { widthPx, damage, againEverySec, throwSec, pushesThroughBlock = false } = this.config;
        const { caster, engine, abilityId } = ctx;
        const covered = lanes
            .map((lane) => ({ lane, shape: coveredPart(lane, widthPx) }))
            .filter(({ shape }) => laneLength(shape) >= MIN_LENGTH_PX);
        if (covered.length === 0) return;

        const now = engine.gameTime;
        const struck = getCastHitIds(caster, abilityId, this.payloadKey);
        const source = { unitId: caster.id, abilityId };
        const targets = filterCombatHitTargets(
            engine.units.filter((u) => u.id !== caster.id && canHit(undefined, caster.teamId, u)),
            now,
        );
        for (const unit of targets) {
            // A block or a counter can end the cast from inside this loop.
            if (state.done) return;
            const lane = covered.find(({ shape }) => isInStrikeShape(shape, unit.x, unit.y, unit.radius))?.lane;
            if (!lane || isThrownBy(unit, source)) continue;
            const lastHit = getCastHitTime(caster, abilityId, unit.id, HIT_GROUP);
            if (lastHit !== undefined && now - lastHit < againEverySec - TIME_EPSILON) continue;

            const outcome = tryDamageOrBlock(unit, {
                engine,
                gameTime: now,
                eventBus: engine.eventBus,
                attackerX: lane.x0,
                attackerY: lane.y0,
                attackerId: caster.id,
                abilityId,
                damage: struck.has(unit.id) ? damage.next : damage.first,
                attackType: 'melee',
            });
            if (!outcome.hit && !outcome.blocked) continue;
            recordCastHitTime(caster, abilityId, unit.id, now, HIT_GROUP);
            recordCastHits(caster, abilityId, [unit.id], this.payloadKey);
            if (!unit.isAlive() || (!outcome.hit && !pushesThroughBlock)) continue;
            throwOutOfLane(engine, unit, { ...lane, widthPx }, throwSec, source, { throughJuggernaut: !outcome.hit });
        }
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

/** Is the last hit of this cast still carrying the unit out? */
function isThrownBy({ knockback }: Unit, source: { unitId: string; abilityId: string }): boolean {
    return knockback?.knockbackSource.unitId === source.unitId && knockback.knockbackSource.abilityId === source.abilityId;
}

type LaneShape = Extract<StrikeShape, { kind: 'lane' }>;
type Ends = Pick<SurgeLane, 'x0' | 'y0' | 'x1' | 'y1'>;

const laneLength = ({ x0, y0, x1, y1 }: Ends): number => Math.hypot(x1 - x0, y1 - y0);

const laneShape = ({ x0, y0, x1, y1 }: Ends, width: number): LaneShape => ({ kind: 'lane', x0, y0, x1, y1, width });

/** What lies between tail and front. */
function coveredPart({ x0, y0, x1, y1, front, tail }: LiveLane, width: number): LaneShape {
    const at = (share: number) => ({ x: x0 + (x1 - x0) * share, y: y0 + (y1 - y0) * share });
    const from = at(tail);
    const to = at(front);
    return laneShape({ x0: from.x, y0: from.y, x1: to.x, y1: to.y }, width);
}

/** The lane up to the first wall in its middle. It may start inside something solid: only what comes after open floor ends it. */
function cutAtWall({ terrainManager }: AbilityEngineContext, lane: SurgeLane): SurgeLane {
    const length = laneLength(lane);
    if (!terrainManager || length < MIN_LENGTH_PX) return { ...lane };
    const steps = Math.ceil(length / PROBE_PX);
    const at = (step: number) => ({
        x: lane.x0 + ((lane.x1 - lane.x0) * step) / steps,
        y: lane.y0 + ((lane.y1 - lane.y0) * step) / steps,
    });
    let open = false;
    for (let step = 0; step <= steps; step++) {
        const { x, y } = at(step);
        // Water stops nothing that runs along the floor.
        if (terrainManager.isForcedMovementPassable(x, y)) open = true;
        else if (open) {
            const end = at(step - 1);
            return { ...lane, x1: end.x, y1: end.y };
        }
    }
    return { ...lane };
}
