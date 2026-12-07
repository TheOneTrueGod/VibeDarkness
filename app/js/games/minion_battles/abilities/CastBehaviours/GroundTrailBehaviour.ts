import type { CastBehaviour, CastBehaviourBaseContext, CastBehaviourSetupContext, CastBehaviourTickContext } from '../castBehaviourTypes';
import type { TerrainLayerName } from '../../game/TerrainLayerManager';
import { CELL_SIZE } from '../../terrain/TerrainGrid';
import { applyTerrainGrow, type TerrainGrowSpec } from '../../terrain/terrainGrowth';
import { getDirectionFromTo, getPixelTargetPosition } from '../targetHelpers';
import { worldToTile, type TileCoord } from '../tileAreaHelpers';

type Resolvable<T> = T | ((ctx: CastBehaviourTickContext) => T);

export interface GroundTrailConfig {
    /** Terrain-effect type laid on every tile of the trail (e.g. `'dark_thorn'`). */
    effectType: string;
    /** Terrain layer (default `'ground'`). */
    layer?: TerrainLayerName;
    /**
     * Tiles in the trail. A function so a cast can roll its length: draw it from `ctx.engine.generateRandomInteger`.
     * It runs once per cast, when the trail is planned (see `GroundTrailPlanner`), so every client, preview and
     * telegraph sees the same value.
     */
    tiles: number | ((ctx: CastBehaviourBaseContext) => number);
    /** Trail start (default: the caster's position when the trail is planned). Locked at plan time. */
    origin?: (ctx: CastBehaviourBaseContext) => { x: number; y: number };
    /** Heading (default: from the origin toward the cast's pixel target). Locked at plan time. */
    direction?: (ctx: CastBehaviourBaseContext) => { x: number; y: number } | null;
    /** Guaranteed lifetime of every laid tile, in seconds from the moment it is laid. */
    lifetimeSec: Resolvable<number>;
    /** Effect params stored on every tile. */
    params?: Resolvable<Record<string, unknown>>;
    /**
     * Id prefix stem; `${idPrefix}-${caster.id}-${gameTime}` plus tile coords is used. Also the key a
     * `GroundTrailPlanner` stores its plan under, so a planner and a layer built from one config find each other.
     */
    idPrefix: string;
    /**
     * Ground each laid tile grows along the `growsInto` chain, before its effect is laid (so a drained or crumbled
     * tile can take the effect). Own area: the tile itself.
     */
    grow?: TerrainGrowSpec;
    /** Called when the head reaches a new tile (index 0 is the first tile), for visuals. Render-only side effects. */
    onTile?: (ctx: CastBehaviourTickContext, tile: TileCoord, index: number) => void;
    /** Called once, the tick the trail has been fully laid (the head "retracts" from here). */
    onComplete?: (ctx: CastBehaviourTickContext, tiles: readonly TileCoord[]) => void;
}

/** A trail decided before any of it is laid: where it starts and runs, how many tiles were rolled, and which. */
export interface GroundTrailPlan {
    origin: { x: number; y: number };
    /** Unit heading. */
    dir: { x: number; y: number };
    /** The rolled tile count (the cast's one `generateRandomInteger` draw). */
    count: number;
    /** Tiles in order from the origin outward. */
    tiles: TileCoord[];
}

/** One planned tile and the cast-elapsed second it is laid at. */
export interface GroundTrailScheduleEntry {
    tile: TileCoord;
    index: number;
    layAt: number;
}

/** Layer state in the cast's behaviour payload. */
interface GroundTrailPayload {
    /** How many tiles are already laid. */
    laid: number;
    /** Set only when no `GroundTrailPlanner` stored a plan first: the layer planned on its own first tick. */
    plan?: GroundTrailPlan;
}

/** The cast payload slot planners write to (`castPayload.groundTrailPlans[idPrefix]`). JSON-safe, so it snapshots. */
interface PlanHolder {
    groundTrailPlans?: Record<string, GroundTrailPlan>;
}

function resolve<T>(value: Resolvable<T>, ctx: CastBehaviourTickContext): T {
    return typeof value === 'function' ? (value as (c: CastBehaviourTickContext) => T)(ctx) : value;
}

/** Tiles a head walking from `origin` along the unit vector (dirX, dirY) enters, one per tile of travel, no repeats. */
export function trailTiles(origin: { x: number; y: number }, dirX: number, dirY: number, count: number): TileCoord[] {
    const out: TileCoord[] = [];
    const seen = new Set<string>();
    // Sample at half-tile steps so a diagonal heading never skips a tile; stop once `count` distinct tiles are found.
    for (let step = 1; out.length < count && step <= count * 4 + 4; step++) {
        const d = (step * CELL_SIZE) / 2;
        const tile = worldToTile(origin.x + dirX * d, origin.y + dirY * d);
        const key = `${tile.col},${tile.row}`;
        if (seen.has(key)) continue;
        seen.add(key);
        out.push(tile);
    }
    return out;
}

/**
 * Fraction (0-1) of the lay window at which tile `index` of `total` is laid: the first at the window's start, the rest
 * evenly after, the last one a tile's share before the end. THE pacing rule: the layer, `groundTrailDueCount` and
 * `groundTrailSchedule` (so the telegraph) all read it, so what is shown and what is laid cannot drift apart.
 */
export function groundTrailLayFraction(index: number, total: number): number {
    return total > 0 ? index / total : 1;
}

/** How many of `total` tiles are due once the lay window is `windowProgress` (0-1) through. */
export function groundTrailDueCount(total: number, windowProgress: number, isLastTick = false): number {
    if (isLastTick) return total;
    let due = 0;
    while (due < total && groundTrailLayFraction(due, total) <= windowProgress + 1e-6) due++;
    return due;
}

/** Every tile of a plan with the cast-elapsed second it is laid at, for a lay window `[windowStart, windowEnd]`. */
export function groundTrailSchedule(
    plan: Pick<GroundTrailPlan, 'tiles'>,
    windowStart: number,
    windowEnd: number,
): GroundTrailScheduleEntry[] {
    const total = plan.tiles.length;
    return plan.tiles.map((tile, index) => ({
        tile,
        index,
        layAt: windowStart + groundTrailLayFraction(index, total) * (windowEnd - windowStart),
    }));
}

/**
 * Decide a trail: origin, heading, the rolled count (the cast's single random draw) and the tiles. Returns undefined
 * (and rolls nothing) when there is no heading to take.
 */
export function planGroundTrail(config: GroundTrailConfig, ctx: CastBehaviourBaseContext): GroundTrailPlan | undefined {
    const origin = config.origin?.(ctx) ?? { x: ctx.caster.x, y: ctx.caster.y };
    let dir = config.direction?.(ctx) ?? null;
    if (!dir) {
        const aim = getPixelTargetPosition(ctx.allTargets, 0);
        if (!aim) return undefined;
        const d = getDirectionFromTo(origin.x, origin.y, aim.x, aim.y);
        dir = { x: d.dirX, y: d.dirY };
    }
    const rolled = typeof config.tiles === 'function' ? config.tiles(ctx) : config.tiles;
    const count = Math.max(0, Math.round(rolled));
    return { origin: { ...origin }, dir: { ...dir }, count, tiles: trailTiles(origin, dir.x, dir.y, count) };
}

function planHolder(castPayload: unknown): PlanHolder | null {
    return castPayload != null && typeof castPayload === 'object' ? (castPayload as PlanHolder) : null;
}

/** The plan a `GroundTrailPlanner` stored for `idPrefix` on this cast, if any. */
export function readGroundTrailPlan(castPayload: unknown, idPrefix: string): GroundTrailPlan | undefined {
    return planHolder(castPayload)?.groundTrailPlans?.[idPrefix];
}

/**
 * Plans a trail at the start of the interval it sits in (put it in the windup so the plan, including the rolled tile
 * count, exists before anything is laid) and stores it on the cast payload under the config's `idPrefix`. Shares one
 * config with the `GroundTrail` layer, which then lays exactly the planned tiles. The cast payload must be an object
 * (any ability with a `telegraph` has one); otherwise nothing is stored and the layer plans for itself, late.
 */
export class GroundTrailPlannerBehaviour implements CastBehaviour {
    constructor(private readonly config: GroundTrailConfig) {}

    onSetup(ctx: CastBehaviourSetupContext): void {
        const holder = planHolder(ctx.castPayload);
        if (!holder) return;
        if (holder.groundTrailPlans?.[this.config.idPrefix]) return; // the roll happens once per cast
        const plan = planGroundTrail(this.config, ctx);
        if (!plan) return;
        (holder.groundTrailPlans ??= {})[this.config.idPrefix] = plan;
    }
}

/**
 * A runner: over its window a head grows from the origin along a heading and lays a ground effect on each tile it
 * reaches (the Creeper's thorn trail). The trail is planned once per cast (origin, heading and the rolled length are
 * locked at plan time), the tiles are laid in order as the window progresses (`groundTrailLayFraction`; the last one
 * is guaranteed by the window's last tick), and each tile lives for `lifetimeSec` from the moment it is laid. Pure
 * placement plus the `onTile` / `onComplete` hooks for visuals; it never moves the caster.
 *
 * Planning: when the cast also has a `GroundTrailPlanner` entry (same config) earlier, e.g. at the start of the
 * windup, the plan exists before the window opens, and `getTileSchedule` reports each tile's lay time so a
 * `groundTiles` ability telegraph can tell every tile ahead of time. Without a planner the layer plans on its own first
 * tick (same result, nothing to show earlier). Either way the roll happens once. State is the cast payload's plan plus
 * this behaviour's payload (tiles laid), so a snapshot mid-trail resumes identically.
 *
 * Reusable for fire trails, slime trails or frost runners: swap `effectType`, `params` and `tiles`.
 */
export class GroundTrailBehaviour implements CastBehaviour {
    constructor(private readonly config: GroundTrailConfig) {}

    onTick(ctx: CastBehaviourTickContext): void {
        const eng = ctx.engine;
        if (!eng.terrainLayers) return;
        const payload: GroundTrailPayload = (ctx.behaviourPayload as GroundTrailPayload | undefined) ?? { laid: 0 };
        let plan = readGroundTrailPlan(ctx.castPayload, this.config.idPrefix) ?? payload.plan;
        if (!plan) {
            plan = planGroundTrail(this.config, ctx);
            if (!plan) return;
            payload.plan = plan;
        }
        const total = plan.tiles.length;
        const due = groundTrailDueCount(total, ctx.windowProgress, ctx.isLastTick);
        const { config } = this;
        for (let index = payload.laid; index < due; index++) {
            const tile = plan.tiles[index]!;
            if (config.grow) {
                applyTerrainGrow(eng.terrainManager, config.grow, (tile.col + 0.5) * CELL_SIZE, (tile.row + 0.5) * CELL_SIZE, 0, {
                    sourceUnitId: ctx.caster.id,
                    seed: eng.gameTick ?? 0,
                });
            }
            eng.terrainLayers.add({
                id: `${config.idPrefix}-${ctx.caster.id}-${eng.gameTime}-${tile.col}-${tile.row}`,
                layer: config.layer ?? 'ground',
                effectType: config.effectType,
                placedAtGameTime: eng.gameTime,
                expiresAtGameTime: eng.gameTime + resolve(config.lifetimeSec, ctx),
                ownerUnitId: ctx.caster.id,
                ownerAbilityId: ctx.abilityId,
                teamId: ctx.caster.teamId,
                area: { type: 'cell', col: tile.col, row: tile.row },
                params: config.params ? resolve(config.params, ctx) : {},
            });
            config.onTile?.(ctx, tile, index);
        }
        if (due > payload.laid) {
            payload.laid = due;
            if (due >= total) config.onComplete?.(ctx, plan.tiles);
        }
        ctx.setBehaviourPayload(payload);
    }

    getTileSchedule(ctx: { castPayload: unknown; behaviourPayload: unknown; windowStart: number; windowEnd: number }): GroundTrailScheduleEntry[] | null {
        const plan = readGroundTrailPlan(ctx.castPayload, this.config.idPrefix) ?? (ctx.behaviourPayload as GroundTrailPayload | undefined)?.plan;
        return plan ? groundTrailSchedule(plan, ctx.windowStart, ctx.windowEnd) : null;
    }
}

export function GroundTrail(config: GroundTrailConfig): GroundTrailBehaviour {
    return new GroundTrailBehaviour(config);
}

export function GroundTrailPlanner(config: GroundTrailConfig): GroundTrailPlannerBehaviour {
    return new GroundTrailPlannerBehaviour(config);
}
