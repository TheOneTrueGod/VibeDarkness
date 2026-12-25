/**
 * DashBehaviour — movement CastBehaviour for dash/dodge abilities.
 *
 * Moves the caster toward a pixel target over the full timing window, terrain-aware.
 * Optional afterimage trail: spawned here (not via emitterDef) because the trail
 * velocity is perpendicular to the dash direction, requiring runtime direction data.
 *
 * Optional hitbox via addHitbox(): caster-anchored touch detection that deals damage
 * and fires ON_ATTACK_HIT events per hit unit (enabling abilityEvents side-effects such
 * as knockback). Uses touch semantics: a unit is hit when the two circles overlap.
 *
 * Optional extensions (all off by default, so existing dashes are unchanged):
 *  - withPassThroughTerrain(): the dash ignores terrain collision (wall-penetrating dashes).
 *  - withBoreThroughTerrain(canBore): the dash collides with terrain except tiles `canBore` accepts,
 *    which the ability clears on entry (Digging Claws breaking rock, but not Brick it cannot affect).
 *  - withOnPathTile(cb): called once per tile the caster's centre enters along the path, so an
 *    ability can react to the ground it crosses (damage rock with `strikeTerrain`, leave a trail).
 *  - withMaxDistanceFn(fn): the distance is read from the caster when the dash starts (e.g. "two body
 *    lengths"), instead of one fixed `withMaxDistance` number.
 *  - withConstantSpeed(): covers `maxDistance` over the window, so a short dash arrives early and
 *    waits instead of slowing down to fill the window.
 *  - withTravelFullDistance(): travels the full max distance along the aim, even when the aim
 *    point is closer. A pick with no direction stays put. Terrain can still stop the dash short.
 *  - addHitbox(..., { maxTargets }): cap on the distinct units one dash may hit.
 *  - addHitbox(..., { forwardOffset }): push the hitbox centre ahead of the caster along the dash, so
 *    the dash connects before the bodies meet (Digging Claws striking a charger before it lands).
 *  - withOnEndWithoutHit(cb): called once when the window ends and the hitbox hit nothing (a whiff),
 *    so an ability can follow up where the dash landed (Pounce's Spirit Flurry).
 *  - createTargetPreview(): a targeting preview whose line stops where this dash would, using the same
 *    terrain rules (walls stop it; bore-through tiles do not), so the aim never promises more than the dash.
 *  - withSlashTrail(colors): a slash trail (`game/effects/slashTrail.ts`) from the start to the planned end,
 *    growing over the window, like Spirit Storm's reposition (Bramble Patch's opening dash).
 */

import type { Unit } from '../../game/units/Unit';
import { compareHitPriority } from '../../game/units/hitPriority';
import { FIXED_DT } from '../../game/gameConstants';
import type {
    CastBehaviour,
    CastBehaviourBaseContext,
    CastBehaviourSetupContext,
    CastBehaviourTickContext,
} from '../castBehaviourTypes';
import type { AbilityEngineContext } from '../AbilityEngineContext';
import { drawMovementLine, type RenderTargetingPreviewFn } from '../previewHelpers';
import { getDirectionFromTo } from '../targetHelpers';
import { computeForcedDisplacement } from '../../game/forceMove';
import { clampToChain } from '../../game/chains/chainGeometry';
import { getBodyColorForUnit, getCharacterSpriteKey } from '../../game/units/unit_defs/unitDef';
import { Effect } from '../../game/effects/Effect';
import type { HitboxDef } from '../hitboxDef';
import { tryDamageOrBlock } from '../blockingHelpers';
import { areEnemies } from '../../game/teams';
import { worldToTile, type TileCoord } from '../tileAreaHelpers';
import { createSlashTrail, type SlashTrailColors } from '../../game/effects/slashTrail';

/** What the dash's terrain rules read: the caster and the engine. A cast and a targeting preview both have them. */
export type DashTerrainContext = Pick<CastBehaviourBaseContext, 'caster' | 'engine'>;

const AFTERIMAGE_DURATION = 6 / 60;
const AFTERIMAGE_INITIAL_ALPHA = 0.75;

interface DashHitboxConfig {
    def: HitboxDef;
    damage: number | ((ctx: CastBehaviourTickContext) => number);
    attackType: 'melee' | 'charging';
    filter: 'enemy' | 'ally' | 'any';
    /** Cap on distinct units hit across the whole dash; null = unlimited. */
    maxTargets: number | null;
    /** Pixels the hitbox centre sits ahead of the caster, along the dash direction. */
    forwardOffset: number;
}

interface DashPayload {
    /** Where the dash began. The targeting preview draws the taken path from here once the caster has moved. */
    startX: number;
    startY: number;
    endX: number;
    endY: number;
    totalDistance: number;
    // The max distance this dash resolved at setup (set when `withMaxDistanceFn` is used).
    maxDistance?: number;
    // Afterimage state — null when afterimages are disabled.
    afterimage: {
        bodyColor: number;
        radius: number;
        characterSpriteKey?: string;
        perpX: number; // unit vector perpendicular to dash direction
        perpY: number;
        tickCount: number;
    } | null;
    // Hit-dedup set — null when no hitbox is configured.
    hitIds: Set<string> | null;
    // Tiles already reported to the path-tile hook, as `col,row` keys (an array, not a Set, so the
    // payload stays JSON-friendly). Stays empty when no hook is configured.
    visitedTiles: string[];
    // When stopAfterHits is set, set to true once that many units have been hit so
    // subsequent ticks skip movement.
    stopped: boolean;
    // True once the end-without-hit callback has run (it fires at most once per dash).
    endHandled?: boolean;
}

export class DashBehaviour implements CastBehaviour {
    private _maxDistance: number = 140;
    private _maxDistanceFn: ((caster: Unit) => number) | null = null;
    private _collisionStep: number = 4;
    private _afterimagesEnabled: boolean = false;
    private _afterimageEveryNTicks: number = 2;
    private _hitbox: DashHitboxConfig | null = null;
    /** Stop dash movement after this many successful hits; null = never stop on hit. */
    private _stopAfterHits: number | null = null;
    private _onHitCallback: ((hitUnit: Unit, ctx: CastBehaviourTickContext) => void) | null = null;
    private _onEndWithoutHit: ((ctx: CastBehaviourTickContext) => void) | null = null;
    /** When true the dash ignores terrain collision (see {@link withPassThroughTerrain}). */
    private _passThroughTerrain: boolean = false;
    /** Impassable tiles the dash may still enter (see {@link withBoreThroughTerrain}); null = none. */
    private _canBoreThrough: ((ctx: DashTerrainContext, tile: TileCoord) => boolean) | null = null;
    /** When true the dash covers `maxDistance` over the window instead of the clamped distance. */
    private _constantSpeed: boolean = false;
    /** When true a closer aim does not shorten the dash (see {@link withTravelFullDistance}). */
    private _travelFullDistance: boolean = false;
    private _onPathTile: ((ctx: CastBehaviourTickContext, tile: TileCoord) => void) | null = null;
    private _slashTrail: SlashTrailColors | null = null;
    withMaxDistance(px: number): this {
        this._maxDistance = px;
        this._maxDistanceFn = null;
        return this;
    }

    /**
     * Read the max distance from the caster when the dash starts, e.g. `(c) => 4 * c.radius` for "two
     * body lengths". Overrides {@link withMaxDistance}; the value is fixed for the rest of the dash.
     */
    withMaxDistanceFn(fn: (caster: Unit) => number): this {
        this._maxDistanceFn = fn;
        return this;
    }

    withCollisionStep(px: number): this {
        this._collisionStep = px;
        return this;
    }

    /** Spawn an afterimage trail during the dash. everyNTicks controls emission rate (default 2 = 15 Hz at 30 Hz physics). */
    withAfterimages(enabled = true, everyNTicks = 2): this {
        this._afterimagesEnabled = enabled;
        this._afterimageEveryNTicks = everyNTicks;
        return this;
    }

    /** Optional callback fired once per hit unit during `_processHitbox`. Runs after the hit is confirmed. */
    withOnHit(cb: (hitUnit: Unit, ctx: CastBehaviourTickContext) => void): this {
        this._onHitCallback = cb;
        return this;
    }

    /**
     * Optional callback fired once on the window's last tick when the dash hit no unit (including a dash
     * with nowhere to go). Runs after that tick's movement and hit checks, with the caster at the end point.
     */
    withOnEndWithoutHit(cb: (ctx: CastBehaviourTickContext) => void): this {
        this._onEndWithoutHit = cb;
        return this;
    }

    /**
     * Ignore terrain collision: the dash travels the full distance through walls, rock and other
     * impassable tiles (Digging Claws). Pair with {@link withOnPathTile} to react to what is crossed.
     * The ability is responsible for the caster not being left inside a wall (see the wall-unstick
     * system and `conditionalCancel`).
     */
    withPassThroughTerrain(enabled = true): this {
        this._passThroughTerrain = enabled;
        return this;
    }

    /**
     * Bore through some impassable tiles: the dash collides with terrain as usual, except that a tile
     * `canBore` accepts counts as open ground. The ability is expected to clear those tiles as the
     * caster enters them (pair with {@link withOnPathTile}, e.g. Digging Claws breaking rock it can
     * affect while still stopping at Brick it has no access to). The tile the caster starts in also
     * counts as open, so a caster already inside a wall can always move out of it. The path is fixed
     * at setup, from the terrain as it is when the dash starts. Ignored when
     * {@link withPassThroughTerrain} is on.
     */
    withBoreThroughTerrain(canBore: (ctx: DashTerrainContext, tile: TileCoord) => boolean): this {
        this._canBoreThrough = canBore;
        return this;
    }

    /** Collision options for the dash path: none, plain terrain, or terrain plus bore-through tiles. */
    private _collisionOptions(ctx: DashTerrainContext): Parameters<typeof computeForcedDisplacement>[5] {
        const tm = ctx.engine.terrainManager ?? null;
        if (this._passThroughTerrain || !tm) return { terrainManager: null, step: this._collisionStep };
        const canBore = this._canBoreThrough;
        if (!canBore) return { terrainManager: tm, step: this._collisionStep };
        // A caster already inside a wall may always dig its way out of the tile it starts in.
        const start = worldToTile(ctx.caster.x, ctx.caster.y);
        return {
            terrainManager: tm,
            step: this._collisionStep,
            passable: (x, y) => {
                if (tm.isPassable(x, y)) return true;
                const tile = worldToTile(x, y);
                return (tile.col === start.col && tile.row === start.row) || canBore(ctx, tile);
            },
        };
    }

    /**
     * Where this dash would go from the caster toward `target`: the same terrain collision, bore-through
     * tiles, max distance and full-distance rule the cast uses.
     */
    resolveDisplacement(ctx: DashTerrainContext, targetX: number, targetY: number): ReturnType<typeof computeForcedDisplacement> {
        const maxDistance = this._maxDistanceFn ? this._maxDistanceFn(ctx.caster) : this._maxDistance;
        const collision = this._collisionOptions(ctx);
        const free = computeForcedDisplacement(
            ctx.caster.x, ctx.caster.y,
            targetX, targetY,
            maxDistance,
            this._travelFullDistance ? { ...collision, travelFullDistance: true } : collision,
        );
        // A chained caster dashes no farther than its chain, so plan (and show) that end.
        const end = clampToChain(ctx.engine, ctx.caster, ctx.caster.x + free.dx, ctx.caster.y + free.dy);
        const dx = end.x - ctx.caster.x;
        const dy = end.y - ctx.caster.y;
        if (Math.hypot(dx - free.dx, dy - free.dy) < 1e-6) return free;
        // That is another way than the one just checked: a wall or post can stand on it.
        return computeForcedDisplacement(ctx.caster.x, ctx.caster.y, end.x, end.y, Math.hypot(dx, dy), collision);
    }

    /**
     * Targeting preview for this dash: a line from the caster that stops where the dash would stop
     * (at walls it cannot pass or bore through, and at its max distance). Use it as the ability's
     * `renderTargetingPreviewSelectedTargets` so the aim matches the cast.
     */
    createTargetPreview(): RenderTargetingPreviewFn {
        return (gr, caster, _currentTargets, mouseWorld, _units, gameState) => {
            gr.clear();
            const engine = (gameState ?? {}) as AbilityEngineContext;
            const displacement = this.resolveDisplacement({ caster, engine }, mouseWorld.x, mouseWorld.y);
            drawMovementLine(gr, caster.x, caster.y, displacement);
        };
    }

    /**
     * Path-hit hook: called once for each tile the caster's centre enters during the dash, after the
     * tick's movement, in path order. A tile is reported once per dash. The tile is reported whatever
     * its terrain, so the callback decides what counts (for example `strikeTerrain` only affects
     * intact rock).
     */
    withOnPathTile(cb: (ctx: CastBehaviourTickContext, tile: TileCoord) => void): this {
        this._onPathTile = cb;
        return this;
    }

    /** Leave a slash trail from the start to the planned end, growing over the window (a dash that moves). */
    withSlashTrail(colors: SlashTrailColors): this {
        this._slashTrail = colors;
        return this;
    }

    /**
     * Move at the fixed speed `maxDistance / windowLength` rather than spreading the (possibly
     * shorter) clamped distance over the whole window. A dash aimed closer than `maxDistance`
     * arrives early and then waits out the window, instead of crawling to fill it.
     */
    withConstantSpeed(enabled = true): this {
        this._constantSpeed = enabled;
        return this;
    }

    /**
     * Travel the full max distance in the aim direction, even when the aim point is closer than that.
     * An aim with no direction (a pick on the caster) still stays put. Terrain can still stop the dash short.
     */
    withTravelFullDistance(enabled = true): this {
        this._travelFullDistance = enabled;
        return this;
    }

    /**
     * Stop dash movement after the touch hitbox registers its Nth successful hit.
     * The timing window continues to run (for afterimages, effects, etc.) but
     * no further displacement is applied. Existing dashes without this are unaffected.
     */
    withStopAfterHits(count: number): this {
        this._stopAfterHits = count;
        return this;
    }

    /** Shorthand for {@link withStopAfterHits}(1). */
    withStopOnHit(enabled = true): this {
        this._stopAfterHits = enabled ? 1 : null;
        return this;
    }

    /**
     * Add a caster-anchored hitbox that deals damage to units the caster touches during the dash.
     * anchor must be 'caster' (only supported value). def describes the shape; for circle with
     * range 'caster', the radius equals caster.radius at call time. Hit semantics: dist <= hitRadius + unit.radius.
     * Fires ON_ATTACK_HIT via tryDamageOrBlock, allowing abilityEvents rules to handle side-effects.
     */
    addHitbox(
        _anchor: 'caster',
        def: HitboxDef,
        attack: {
            damage: number | ((ctx: CastBehaviourTickContext) => number);
            attackType: 'melee' | 'charging';
            filter?: 'enemy' | 'ally' | 'any';
            /** Cap on distinct units hit across the whole dash; the nearest are hit first when more touch at once. */
            maxTargets?: number;
            /** Pixels to push the hitbox centre ahead of the caster along the dash direction (default 0). */
            forwardOffset?: number;
        },
    ): this {
        this._hitbox = {
            def,
            damage: attack.damage,
            attackType: attack.attackType,
            filter: attack.filter ?? 'enemy',
            maxTargets: attack.maxTargets ?? null,
            forwardOffset: attack.forwardOffset ?? 0,
        };
        return this;
    }

    onSetup(ctx: CastBehaviourSetupContext): void {
        const target = ctx.target;
        if (target.type !== 'pixel' || !target.position) {
            ctx.setBehaviourPayload({
                startX: ctx.caster.x, startY: ctx.caster.y,
                endX: ctx.caster.x, endY: ctx.caster.y,
                totalDistance: 0, afterimage: null, hitIds: null, visitedTiles: [], stopped: false,
            });
            return;
        }

        const { x: targetX, y: targetY } = target.position;
        const maxDistance = this._maxDistanceFn ? this._maxDistanceFn(ctx.caster) : this._maxDistance;
        const { dirX, dirY } = getDirectionFromTo(ctx.caster.x, ctx.caster.y, targetX, targetY);

        const { dx, dy, distance: totalDistance } = this.resolveDisplacement(ctx, targetX, targetY);
        const endX = ctx.caster.x + dx;
        const endY = ctx.caster.y + dy;
        if (this._slashTrail && totalDistance > 0) {
            ctx.engine.addEffect(createSlashTrail(
                { x: ctx.caster.x, y: ctx.caster.y },
                { x: endX, y: endY },
                ctx.windowSeconds ?? 0.15,
                this._slashTrail,
            ));
        }

        let afterimage: DashPayload['afterimage'] = null;
        if (this._afterimagesEnabled) {
            afterimage = {
                bodyColor: getBodyColorForUnit(ctx.caster),
                radius: ctx.caster.radius,
                characterSpriteKey: getCharacterSpriteKey(ctx.caster.characterId),
                perpX: -dirY, // 90° counterclockwise
                perpY: dirX,
                tickCount: 0,
            };
        }

        ctx.setBehaviourPayload({
            startX: ctx.caster.x,
            startY: ctx.caster.y,
            endX,
            endY,
            totalDistance,
            ...(this._maxDistanceFn ? { maxDistance } : {}),
            afterimage,
            hitIds: this._hitbox ? new Set<string>() : null,
            visitedTiles: [],
            stopped: false,
        } satisfies DashPayload);
    }

    onTick(ctx: CastBehaviourTickContext): void {
        const payload = ctx.behaviourPayload as DashPayload | null;
        if (!payload) return;
        if (payload.totalDistance > 0) this._tickDash(ctx, payload);
        if (ctx.isLastTick) this._handleEnd(ctx, payload);
    }

    /** Fires the end-without-hit callback once, when nothing was hit. */
    private _handleEnd(ctx: CastBehaviourTickContext, payload: DashPayload): void {
        if (!this._onEndWithoutHit || payload.endHandled) return;
        payload.endHandled = true;
        ctx.setBehaviourPayload(payload);
        if ((payload.hitIds?.size ?? 0) > 0) return;
        this._onEndWithoutHit(ctx);
    }

    private _tickDash(ctx: CastBehaviourTickContext, payload: DashPayload): void {

        const distToEnd = Math.hypot(payload.endX - ctx.caster.x, payload.endY - ctx.caster.y);
        const stillDashing = !payload.stopped && distToEnd > 0;
        // Ghost through CrowdSpacing only while the dash is still displacing.
        if (stillDashing) {
            ctx.caster.claimAbilityMovement();
            const progressDelta = ctx.windowProgress - ctx.prevWindowProgress;
            const span = this._constantSpeed ? (payload.maxDistance ?? this._maxDistance) : payload.totalDistance;
            const moveThisTick = Math.min(progressDelta * span, distToEnd);
            if (moveThisTick > 0) {
                ctx.caster.invalidateMovementPath();
                ctx.caster.moveUnit(payload.endX, payload.endY, moveThisTick);
                if (this._onPathTile !== null) this._reportPathTile(ctx, payload);
            }
        }

        if (payload.afterimage) {
            // tickCount counts local ticks (FIXED_DT of the caster's local time), so the trail spacing follows tempo.
            // At pace 1 localDt === FIXED_DT, so this is the old integer count and every Nth tick spawns.
            const prevTicks = payload.afterimage.tickCount;
            payload.afterimage.tickCount += (ctx.localDt ?? FIXED_DT) / FIXED_DT;
            if (Math.floor(payload.afterimage.tickCount / this._afterimageEveryNTicks) > Math.floor(prevTicks / this._afterimageEveryNTicks)) {
                this._spawnAfterimage(ctx, payload.afterimage);
            }
            ctx.setBehaviourPayload(payload);
        }

        // Hitbox check runs after movement so hit detection uses the caster's new position.
        if (this._hitbox !== null && payload.hitIds !== null) {
            this._processHitbox(ctx, payload);
        }
    }

    /** Reports the tile the caster now stands in to the path hook, once per tile per dash. */
    private _reportPathTile(ctx: CastBehaviourTickContext, payload: DashPayload): void {
        const tile = worldToTile(ctx.caster.x, ctx.caster.y);
        const key = `${tile.col},${tile.row}`;
        if (payload.visitedTiles.includes(key)) return;
        payload.visitedTiles.push(key);
        ctx.setBehaviourPayload(payload);
        this._onPathTile!(ctx, tile);
    }

    private _processHitbox(ctx: CastBehaviourTickContext, payload: DashPayload): void {
        const { def, damage: damageOrFn, attackType, filter, maxTargets, forwardOffset } = this._hitbox!;
        const hitRadius = def.shape === 'circle'
            ? (def.range === 'caster' ? ctx.caster.radius : def.range) * (def.rangeScale ?? 1)
            : ctx.caster.radius;
        // Hitbox centre: the caster, pushed `forwardOffset` px along the dash (start -> end).
        let hitX = ctx.caster.x;
        let hitY = ctx.caster.y;
        if (forwardOffset !== 0 && payload.totalDistance > 0) {
            hitX += ((payload.endX - payload.startX) / payload.totalDistance) * forwardOffset;
            hitY += ((payload.endY - payload.startY) / payload.totalDistance) * forwardOffset;
        }

        const candidates: Unit[] = [];
        for (const unit of ctx.engine.units) {
            if (!unit.active || !unit.isAlive() || unit.isUntargetable()) continue;
            if (unit.id === ctx.caster.id) continue;
            if (filter === 'enemy' && !areEnemies(ctx.caster.teamId, unit.teamId)) continue;
            if (filter === 'ally' && areEnemies(ctx.caster.teamId, unit.teamId)) continue;
            if (payload.hitIds!.has(unit.id)) continue;
            if (unit.hasIFrames(ctx.engine.gameTime)) continue;

            const dist = Math.hypot(unit.x - hitX, unit.y - hitY);
            if (dist > hitRadius + unit.radius) continue;
            candidates.push(unit);
        }

        // Respect the dash-wide cap: when more units touch than slots remain, the nearest are hit first.
        const slotsRemaining = maxTargets !== null ? maxTargets - payload.hitIds!.size : Infinity;
        const toHit = candidates.length > slotsRemaining
            ? candidates
                .map((unit) => ({ unit, distSq: (unit.x - hitX) ** 2 + (unit.y - hitY) ** 2 }))
                .sort((a, b) => compareHitPriority(a.unit, b.unit) || a.distSq - b.distSq)
                .slice(0, Math.max(0, slotsRemaining))
                .map((entry) => entry.unit)
            : candidates;

        for (const unit of toHit) {
            const damage = typeof damageOrFn === 'function' ? damageOrFn(ctx) : damageOrFn;
            const outcome = tryDamageOrBlock(unit, {
                engine: ctx.engine,
                gameTime: ctx.engine.gameTime,
                eventBus: ctx.engine.eventBus,
                attackerX: ctx.caster.x,
                attackerY: ctx.caster.y,
                attackerId: ctx.caster.id,
                abilityId: ctx.abilityId,
                damage,
                attackType,
            });
            if (outcome.hit) {
                payload.hitIds!.add(unit.id);
                if (this._stopAfterHits !== null && payload.hitIds!.size >= this._stopAfterHits) {
                    payload.stopped = true;
                }
                this._onHitCallback?.(unit, ctx);
            }
        }
        ctx.setBehaviourPayload(payload);
    }

    private _spawnAfterimage(ctx: CastBehaviourTickContext, ai: NonNullable<DashPayload['afterimage']>): void {
        // cosmetic-only: afterimage drift is visual, not part of synced state
        // eslint-disable-next-line no-restricted-syntax
        const speed = (Math.random() - 0.5) * 50;
        const eng = ctx.engine as { addEffect(e: Effect): void };
        eng.addEffect(new Effect({
            x: ctx.caster.x,
            y: ctx.caster.y,
            duration: AFTERIMAGE_DURATION,
            // Hold the trail snapshot at a pause plane instead of letting it fade to nothing.
            pauseBehaviour: 'hold',
            effectType: 'Afterimage',
            effectData: {
                bodyColor: ai.bodyColor,
                radius: ai.radius,
                characterSpriteKey: ai.characterSpriteKey,
                initialAlpha: AFTERIMAGE_INITIAL_ALPHA,
                vx: ai.perpX * speed,
                vy: ai.perpY * speed,
            },
        }));
    }
}
