/**
 * TerrainStrike — reusable CastBehaviour that damages or consumes rock at a point or over a set of
 * tiles. It is the terrain half of an attack: pair it with a damage behaviour (MeleeAttack, Pulse,
 * Instant) in the same timing window and the strike and the hit share one footprint.
 *
 * Two effects, chosen with a fluent call:
 *  - `damageRock(amount?)`: every intact rock tile in the area takes `amount` durability damage
 *    (default `EARTH_CORE_STONE_DAMAGE_PER_INSTANCE`). Used by Shaking Ground (the tile under the
 *    caster) and Gather Stone (a tile patch).
 *  - `consumeRock(radiusTiles)`: destroys the single intact rock nearest the area's first tile
 *    within `radiusTiles` (`TerrainManager.consumeRockInRadius`). Used by Shatter.
 *  - `breakRock()`: every intact rock tile in the area takes enough damage to break, whatever its
 *    durability (`TerrainManager.destroyRock`). Used by Gather Stone and Digging Claws.
 *
 * `siphon(types, tilesWorth, { convertTo })` skips tiles of `types` (no damage, whatever the caster's
 * access) and counts each as `tilesWorth` of a tile toward `rockDamaged`; with `convertTo` the tile
 * becomes that terrain. Several siphons may be set. Gather Stone siphons Brick (left standing) and
 * Gravel (scraped down to Dirt).
 *
 * Every rock tile a strike breaks (any effect) fires `ON_ROCK_BROKEN` on the cast's ability, so an
 * ability rewards breaking rock declaratively in `abilityEvents` (see `strikeTerrainForCast`).
 *
 * The area comes from `atPoint(resolver)` (the tile containing the point) or `atTiles(resolver)`
 * (an explicit tile list, e.g. `TileAreaHitboxSpec.resolveCells`). With neither, it is the tile at
 * the cast's target point, falling back to the tile under the caster.
 *
 * Stateless: it fires on the first tick of its window (`at('start')`, default) or the last tick
 * (`at('end')`), so it behaves identically in preview and committed runs.
 *
 * `strikeTerrain` is the same logic as a plain function, for hooks that are not a behaviour (for
 * example `DashBehaviour.withOnPathTile`).
 *
 * `previewTerrainStrike` (and the behaviour's `preview`) forecasts a strike without changing terrain,
 * so a targeting preview can show what the cast will yield (e.g. Gather Stone's rock label).
 *
 * Usage:
 *   behaviour: terrainStrike().atPoint((ctx) => ctx.caster).damageRock()   // CastBehaviours.TerrainStrike() once indexed
 */

import type { Unit } from '../../game/units/Unit';
import type { CastBehaviour, CastBehaviourTickContext } from '../castBehaviourTypes';
import type { AbilityEngineContext } from '../AbilityEngineContext';
import { resolveTargetToPoint } from '../targeting';
import type { TileCoord } from '../tileAreaHelpers';
import { triggerAbilityEventFromRockBroken } from '../events';
import type { TerrainType } from '../../terrain/TerrainType';
import { EARTH_CORE_STONE_DAMAGE_PER_INSTANCE } from '../../card_defs/05_earth_core/earthCoreConstants';

/**
 * Terrain a strike draws from instead of striking: each tile of `types` counts `tilesWorth` toward
 * `rockDamaged`, and becomes `convertTo` when set (otherwise it is left as it is).
 */
export interface TerrainStrikeSiphon {
    types: readonly TerrainType[];
    tilesWorth: number;
    convertTo?: TerrainType;
}

export type TerrainStrikeEffect =
    | {
        kind: 'damageRock';
        /** Durability damage per intact rock tile. Omit for the shared Earth Core default. */
        amount?: number;
    }
    | {
        kind: 'consumeRock';
        /** Tile radius around the area's first tile to search for the rock to destroy. */
        radiusTiles: number;
    }
    | {
        kind: 'breakRock';
    };

/**
 * Applies `effect` to `tiles` and returns the tiles whose rock was actually struck: intact rock that
 * took damage (`damageRock`), or the one tile destroyed (`consumeRock`). Does nothing without a
 * terrain manager or tiles. `caster` is credited as the source, so Resonance and stone-damaged events
 * attribute the damage to them.
 */
export function strikeTerrain(
    engine: Pick<AbilityEngineContext, 'terrainManager'>,
    caster: Pick<Unit, 'id'>,
    tiles: readonly TileCoord[],
    effect: TerrainStrikeEffect,
): TileCoord[] {
    return strikeTerrainDetailed(engine, caster, tiles, effect).struck;
}

/** Result of a strike. `siphoned` is empty unless a siphon was given. */
export interface TerrainStrikeResult {
    struck: TileCoord[];
    rockDamaged: number;
    broken: TileCoord[];
    /** Siphoned tiles: never damaged (converted when the siphon says so), each counted `tilesWorth` in `rockDamaged`. */
    siphoned: TileCoord[];
}

/**
 * {@link strikeTerrain} that also reports `rockDamaged`: the rock durability actually removed, in tiles'
 * worth of full HP (1 = a full tile's durability). A tile that had less than the hit left only counts
 * what it lost. `consumeRock` counts the destroyed tile's remaining durability. With `siphons`, tiles
 * of a siphon's types are skipped by the effect (never damaged), add its `tilesWorth` each instead, and
 * become its `convertTo` terrain when set. Each tile is read once, before any change this strike makes,
 * so rock broken into gravel here is not also siphoned as gravel.
 */
export function strikeTerrainDetailed(
    engine: Pick<AbilityEngineContext, 'terrainManager'>,
    caster: Pick<Unit, 'id'>,
    tiles: readonly TileCoord[],
    effect: TerrainStrikeEffect,
    siphons: readonly TerrainStrikeSiphon[] = [],
): TerrainStrikeResult {
    const tm = engine.terrainManager;
    if (!tm || tiles.length === 0) return { struck: [], rockDamaged: 0, broken: [], siphoned: [] };

    if (effect.kind === 'consumeRock') {
        const centre = tiles[0]!;
        const destroyed = tm.consumeRockInRadius(centre.col, centre.row, effect.radiusTiles, caster.id);
        if (!destroyed) return { struck: [], rockDamaged: 0, broken: [], siphoned: [] };
        const tile = { col: destroyed.col, row: destroyed.row };
        return {
            struck: [tile],
            rockDamaged: destroyed.maxHealth > 0 ? destroyed.previousHealth / destroyed.maxHealth : 1,
            broken: [{ ...tile }],
            siphoned: [],
        };
    }

    // Pre-check intact rock the caster may affect: damageRock returns null unless a crack tier changes
    // or the rock is destroyed, so its return value cannot say whether a tile was struck. The check is
    // false out of bounds (edge-of-map voids never count) and on gated variants (Brick) without access.
    const struck: TileCoord[] = [];
    const broken: TileCoord[] = [];
    const siphoned: TileCoord[] = [];
    let rockDamaged = 0;
    for (const tile of tiles) {
        const siphon = siphons.length > 0 && tm.isInBounds(tile.col, tile.row)
            ? siphons.find((s) => s.types.includes(tm.getEffectiveTerrainType(tile.col, tile.row)))
            : undefined;
        if (siphon) {
            rockDamaged += siphon.tilesWorth;
            siphoned.push({ col: tile.col, row: tile.row });
            if (siphon.convertTo !== undefined) tm.convertFloorTile(tile.col, tile.row, siphon.convertTo);
            continue;
        }
        if (!tm.canSourceAffectRockAt(tile.col, tile.row, caster.id)) continue;
        const before = tm.getRockHealth(tile.col, tile.row);
        const maxHealth = tm.getRockMaxHealth(tile.col, tile.row);
        if (effect.kind === 'breakRock') tm.destroyRock(tile.col, tile.row, caster.id);
        else tm.damageRock(tile.col, tile.row, effect.amount, caster.id);
        const lost = before - tm.getRockHealth(tile.col, tile.row);
        if (maxHealth > 0) rockDamaged += lost / maxHealth;
        struck.push({ col: tile.col, row: tile.row });
        if (!tm.isIntactRockAt(tile.col, tile.row)) broken.push({ col: tile.col, row: tile.row });
    }
    return { struck, rockDamaged, broken, siphoned };
}

/**
 * What {@link strikeTerrainDetailed} would do to `tiles` right now, without changing anything: the same
 * `struck` / `broken` / `siphoned` tiles and `rockDamaged`. For targeting previews. `consumeRock` is not
 * forecast (it returns an empty result): it picks its rock by a search only the terrain manager runs.
 */
export function previewTerrainStrike(
    engine: Pick<AbilityEngineContext, 'terrainManager'>,
    caster: Pick<Unit, 'id'>,
    tiles: readonly TileCoord[],
    effect: TerrainStrikeEffect,
    siphons: readonly TerrainStrikeSiphon[] = [],
): TerrainStrikeResult {
    const result: TerrainStrikeResult = { struck: [], rockDamaged: 0, broken: [], siphoned: [] };
    const tm = engine.terrainManager;
    if (!tm || tiles.length === 0 || effect.kind === 'consumeRock') return result;
    for (const tile of tiles) {
        const siphon = siphons.length > 0 && tm.isInBounds(tile.col, tile.row)
            ? siphons.find((s) => s.types.includes(tm.getEffectiveTerrainType(tile.col, tile.row)))
            : undefined;
        if (siphon) {
            result.rockDamaged += siphon.tilesWorth;
            result.siphoned.push({ col: tile.col, row: tile.row });
            continue;
        }
        if (!tm.canSourceAffectRockAt(tile.col, tile.row, caster.id)) continue;
        const before = tm.getRockHealth(tile.col, tile.row);
        const maxHealth = tm.getRockMaxHealth(tile.col, tile.row);
        const hit = effect.kind === 'breakRock' ? before : (effect.amount ?? EARTH_CORE_STONE_DAMAGE_PER_INSTANCE);
        const lost = Math.min(before, Math.max(0, hit));
        if (maxHealth > 0) result.rockDamaged += lost / maxHealth;
        result.struck.push({ col: tile.col, row: tile.row });
        if (lost >= before) result.broken.push({ col: tile.col, row: tile.row });
    }
    return result;
}

/**
 * {@link strikeTerrainDetailed} made by a cast: also fires `ON_ROCK_BROKEN` on `ctx.abilityId` once
 * per broken tile, so the ability's `abilityEvents` can reward it. Use this, not `strikeTerrain`,
 * from cast hooks (CastBehaviours, `DashBehaviour.withOnPathTile`).
 */
export function strikeTerrainForCast(
    ctx: Pick<CastBehaviourTickContext, 'engine' | 'caster' | 'abilityId'>,
    tiles: readonly TileCoord[],
    effect: TerrainStrikeEffect,
    siphons: readonly TerrainStrikeSiphon[] = [],
): TerrainStrikeResult {
    const result = strikeTerrainDetailed(ctx.engine, ctx.caster, tiles, effect, siphons);
    if (result.broken.length > 0) {
        triggerAbilityEventFromRockBroken({
            engine: ctx.engine,
            caster: ctx.caster,
            abilityId: ctx.abilityId,
            tiles: result.broken,
        });
    }
    return result;
}

export class TerrainStrikeBehaviour implements CastBehaviour {
    private _resolveTiles: ((ctx: CastBehaviourTickContext) => TileCoord[]) | null = null;
    private _effect: TerrainStrikeEffect = { kind: 'damageRock' };
    private _at: 'start' | 'end' = 'start';
    private _siphons: TerrainStrikeSiphon[] = [];
    private _onStruck: ((ctx: CastBehaviourTickContext, struck: TileCoord[], rockDamaged: number) => void) | null = null;

    /** Strike the tile containing the point `resolver` returns (null skips the strike). */
    atPoint(resolver: (ctx: CastBehaviourTickContext) => { x: number; y: number } | null): this {
        this._resolveTiles = (ctx) => {
            const point = resolver(ctx);
            const tm = ctx.engine.terrainManager;
            if (!point || !tm) return [];
            return [tm.grid.worldToGrid(point.x, point.y)];
        };
        return this;
    }

    /** Strike an explicit tile list. The first tile is the centre for `consumeRock`. */
    atTiles(resolver: (ctx: CastBehaviourTickContext) => readonly TileCoord[]): this {
        this._resolveTiles = (ctx) => [...resolver(ctx)];
        return this;
    }

    /** Every intact rock tile in the area takes `amount` durability damage (default: shared Earth Core damage). */
    damageRock(amount?: number): this {
        this._effect = { kind: 'damageRock', amount };
        return this;
    }

    /** Every intact rock tile in the area breaks outright, whatever its durability. */
    breakRock(): this {
        this._effect = { kind: 'breakRock' };
        return this;
    }

    /** Destroy the single nearest intact rock within `radiusTiles` of the area's first tile. */
    consumeRock(radiusTiles: number): this {
        this._effect = { kind: 'consumeRock', radiusTiles };
        return this;
    }

    /**
     * Tiles of `types` are never damaged by this strike (whatever the caster's access), but each
     * counts as `tilesWorth` of a tile toward `rockDamaged` and is passed to `onStruck`. With
     * `convertTo`, the tile becomes that terrain. Call again to add another siphon.
     */
    siphon(types: readonly TerrainType[], tilesWorth: number, opts?: { convertTo?: TerrainType }): this {
        this._siphons.push({ types, tilesWorth, ...(opts?.convertTo !== undefined ? { convertTo: opts.convertTo } : {}) });
        return this;
    }

    /** `'start'` (default) strikes on the window's first tick, `'end'` on its last. */
    at(when: 'start' | 'end'): this {
        this._at = when;
        return this;
    }

    /**
     * Called once after the strike with the tiles that were struck or siphoned (skipped when there were
     * none), and the rock durability removed in full-tile units, siphon credit included
     * (see {@link strikeTerrainDetailed}).
     */
    onStruck(fn: (ctx: CastBehaviourTickContext, struck: TileCoord[], rockDamaged: number) => void): this {
        this._onStruck = fn;
        return this;
    }

    /**
     * Forecast of this strike on `tiles` (effect and siphons as configured), without changing terrain.
     * See {@link previewTerrainStrike}.
     */
    preview(
        engine: Pick<AbilityEngineContext, 'terrainManager'>,
        caster: Pick<Unit, 'id'>,
        tiles: readonly TileCoord[],
    ): TerrainStrikeResult {
        return previewTerrainStrike(engine, caster, tiles, this._effect, this._siphons);
    }

    onTick(ctx: CastBehaviourTickContext): void {
        if (this._at === 'end' ? !ctx.isLastTick : !ctx.isFirstTick) return;
        const tiles = this._resolveTiles ? this._resolveTiles(ctx) : this.defaultTiles(ctx);
        const { struck, rockDamaged, siphoned } = strikeTerrainForCast(ctx, tiles, this._effect, this._siphons);
        if (struck.length > 0 || siphoned.length > 0) this._onStruck?.(ctx, [...struck, ...siphoned], rockDamaged);
    }

    /** The cast's target point, falling back to the caster's own position. */
    private defaultTiles(ctx: CastBehaviourTickContext): TileCoord[] {
        const tm = ctx.engine.terrainManager;
        if (!tm) return [];
        const point = resolveTargetToPoint(ctx.target, ctx.engine) ?? ctx.caster;
        return [tm.grid.worldToGrid(point.x, point.y)];
    }
}

/** Factory for the `CastBehaviours.TerrainStrike()` entry (the index is wired by the integrator). */
export const terrainStrike = (): TerrainStrikeBehaviour => new TerrainStrikeBehaviour();
