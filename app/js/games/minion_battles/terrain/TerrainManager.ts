/**
 * TerrainManager - High-level interface for terrain queries and pathfinding.
 *
 * Wraps a TerrainGrid (bedrock) and the pathfinding NavGrid / PathQuery. Sparse floor tiles from
 * TerrainLayerManager override bedrock for effective terrain reads.
 */

import type { TerrainGrid } from './TerrainGrid';
import {
    baseTerrainOf,
    canUnitAffectTerrain,
    GROUND_RAISE,
    grownTerrainOf,
    lowerWaterLevel,
    raiseGround,
    TerrainType,
    TERRAIN_PROPERTIES,
    type TerrainAccessId,
} from './TerrainType';
import {
    EARTH_CORE_STONE_DAMAGE_PER_INSTANCE,
    EARTH_CORE_STONE_HEALTH,
} from '../card_defs/05_earth_core/earthCoreConstants';
import type { FloorTile, TerrainStoneDamagedTransition, TerrainWaterDrainedTransition } from './FloorTile';
import { hashCell } from './gravelSpeckle';
import type { ResolvedSegmentPlacement } from './segmentRegistry';
import {
    DAMAGE_TIER_NONE,
    getDamageTier,
    getEffectiveTerrain,
    isIntactRock,
    WATER_DESTRUCTIBLE_KIND,
    WATER_TILE_HEALTH,
} from './FloorTile';
import type { ClearedTerrainEffect, TerrainLayerManager } from '../game/TerrainLayerManager';
import { TERRAIN_CLEARS, matchesClearSpec } from '../game/terrainEffects/terrainClearing';
import { NavGrid } from '../pathfinding/NavGrid';
import { PathQuery } from '../pathfinding/PathQuery';

import {
    canTakeDurableTerrain,
    durableFloorTile,
    freshDurableState,
    isDurableTerrain,
    isProjectileWornTerrain,
    type DurableTerrainTransition,
} from './durableTerrain';

export type { TerrainStoneDamagedTransition as TerrainStoneDamagedEvent } from './FloorTile';
export type { DurableTerrainTransition } from './durableTerrain';

/** Water left at or below this counts as drained (absorbs float error from many per-tick fractions). */
const WATER_DRAINED_EPSILON = 1e-9;

/** One tile that grew a tier (`TerrainManager.growTerrain`). */
export interface TerrainGrowth {
    col: number;
    row: number;
    previousTerrainType: TerrainType;
    terrainType: TerrainType;
}

/** One growth burst (`TerrainManager.growTerrainInRadius`); emitted as `terrain_grown` when any tile changed. */
export interface TerrainGrownTransition {
    /** Centre of the burst, world px. */
    worldX: number;
    worldY: number;
    /** Every tier step taken, in order (a tile grown 2 steps appears twice). */
    growths: TerrainGrowth[];
    sourceUnitId: string | null;
}

/** Options for `TerrainManager.growTerrainInRadius`. */
export interface GrowTerrainOptions {
    /** Tiers each chosen tile grows. Default 1. */
    steps?: number;
    /**
     * Fraction (0-1) of tiles in the area that grow, picked by hashing each tile with `seed` (no RNG draw, so the
     * simulation's random stream is untouched). Default 1 (every tile).
     */
    chance?: number;
    /** Varies which tiles a `chance` below 1 picks; pass something that changes per burst (e.g. the game tick). */
    seed?: number;
    sourceUnitId?: string | null;
}

/** Looks up a unit's terrain access grants (`Unit.terrainAccess`) by id; null when the unit is unknown. */
export type TerrainAccessResolver = (unitId: string) => ReadonlySet<TerrainAccessId> | null;

export class TerrainManager {
    readonly grid: TerrainGrid;
    readonly pathQuery: PathQuery;
    private terrainLayers: TerrainLayerManager | null = null;
    private onStoneDamaged?: (event: TerrainStoneDamagedTransition) => void;
    private onWaterDrained?: (event: TerrainWaterDrainedTransition) => void;
    private onTerrainGrown?: (event: TerrainGrownTransition) => void;
    private onTerrainEffectsCleared?: (cleared: ClearedTerrainEffect[]) => void;
    private lastRockDamageSourceUnitId: string | null = null;
    /** Unit id -> terrain access, wired by the engine (see `setTerrainAccessResolver`). */
    private terrainAccessResolver: TerrainAccessResolver = () => null;
    /** Mission-global segment placement rects, for debug/tooling lookups. See `getSegmentIdAt`. */
    segmentPlacements: ResolvedSegmentPlacement[] = [];

    /** NavGrid for pathfinding (lazily created). */
    private _nav: NavGrid | null = null;
    /** Provider for crystal protection map (called during NavGrid rebuild). */
    private crystalProtectionProvider: () => Map<string, number> = () => new Map();
    /** Epoch incremented whenever passability or cost for any cell changes. */
    navEpoch: number = 0;

    constructor(grid: TerrainGrid) {
        this.grid = grid;
        this.pathQuery = new PathQuery(this);
    }

    /** Set the provider function for crystal protection map (called when NavGrid is rebuilt). */
    setCrystalProtectionProvider(fn: () => Map<string, number>): void {
        this.crystalProtectionProvider = fn;
        // Mark the existing NavGrid (if any) as all dirty since the protection map changed.
        if (this._nav) {
            this._nav.markAllDirty();
        }
    }

    /** Lazily create and return the NavGrid, ensuring it's up-to-date. */
    get nav(): NavGrid {
        if (!this._nav) {
            this._nav = new NavGrid(this, () => this.crystalProtectionProvider());
        }
        this._nav.flush();
        return this._nav;
    }

    /** Bump navEpoch and mark the NavGrid dirty for a specific cell (or all cells if not given). */
    notifyNavChanged(col?: number, row?: number): void {
        this.navEpoch++;
        if (!this._nav) return;

        if (col !== undefined && row !== undefined) {
            this._nav.markDirty(col, row);
        } else {
            this._nav.markAllDirty();
        }
    }

    /** Mark NavGrid dirty without bumping the epoch (used for checkpoint restore). */
    markNavDirty(): void {
        if (this._nav) {
            this._nav.markAllDirty();
        }
    }

    /** Which registered map segment (if any) a grid cell belongs to. Debug/tooling use only. */
    getSegmentIdAt(col: number, row: number): string | null {
        const placement = this.segmentPlacements.find(
            (p) => col >= p.originCol && col < p.originCol + p.width && row >= p.originRow && row < p.originRow + p.height,
        );
        return placement?.id ?? null;
    }

    /** Attach the TerrainLayerManager so floor tiles affect passability and rock queries. */
    setTerrainLayers(layers: TerrainLayerManager): void {
        this.terrainLayers = layers;
        layers.setTerrainTypeResolver((col, row) => this.getEffectiveTerrainType(col, row));
        // Invalidate NavGrid since terrain layers have changed.
        if (this._nav) {
            this._nav.markAllDirty();
        }
    }

    /**
     * Wire the unit-id -> terrain-access lookup used by the gated mutation APIs (`damageRock`,
     * `destroyRock`, `consumeRockInRadius`, `createOrMarkRock`). The engine wires it whenever its
     * terrain manager is set; without it, every source counts as having no access.
     */
    setTerrainAccessResolver(resolver: TerrainAccessResolver): void {
        this.terrainAccessResolver = resolver;
    }

    /** Terrain access of a unit (empty or unknown units resolve to null / an empty set). */
    getUnitTerrainAccess(unitId: string | null | undefined): ReadonlySet<TerrainAccessId> | null {
        return unitId ? this.terrainAccessResolver(unitId) : null;
    }

    /**
     * True when `sourceUnitId` may mutate or draw on the terrain at (col, row) (`canUnitAffectTerrain`).
     * Ungated terrain always passes; gated terrain (Brick) needs a source unit holding the access, so a
     * mutation with no source is refused there.
     */
    canSourceAffectTerrainAt(col: number, row: number, sourceUnitId: string | null | undefined): boolean {
        return this.canSourceAffectType(this.getEffectiveTerrainType(col, row), sourceUnitId);
    }

    /** True when (col, row) is intact rock (variants included) that `sourceUnitId` may damage or use. */
    canSourceAffectRockAt(col: number, row: number, sourceUnitId: string | null | undefined): boolean {
        return this.isIntactRockAt(col, row) && this.canSourceAffectTerrainAt(col, row, sourceUnitId);
    }

    private canSourceAffectType(type: TerrainType, sourceUnitId: string | null | undefined): boolean {
        if (TERRAIN_PROPERTIES[type].access === undefined) return true;
        return canUnitAffectTerrain(type, this.getUnitTerrainAccess(sourceUnitId));
    }

    // -------------------------------------------------------------------------
    // Effective terrain (bedrock + floor layer)
    // -------------------------------------------------------------------------

    getFloorTile(col: number, row: number): FloorTile | null {
        return this.terrainLayers?.getFloorTile(col, row) ?? null;
    }

    getEffectiveTerrainType(col: number, row: number): TerrainType {
        const floor = this.getFloorTile(col, row);
        return getEffectiveTerrain(floor, this.grid.get(col, row));
    }

    getEffectiveTerrainAt(worldX: number, worldY: number): TerrainType {
        const { col, row } = this.grid.worldToGrid(worldX, worldY);
        return this.getEffectiveTerrainType(col, row);
    }

    private isCellPassableWithFloor(col: number, row: number): boolean {
        return TERRAIN_PROPERTIES[this.getEffectiveTerrainType(col, row)].passable;
    }

    /** Get the terrain type at a world position (respects floor layer). */
    getTerrainAt(worldX: number, worldY: number): TerrainType {
        return this.getEffectiveTerrainAt(worldX, worldY);
    }

    /** Check if a world position is passable for unit movement (respects floor layer). */
    isPassable(worldX: number, worldY: number): boolean {
        const { col, row } = this.grid.worldToGrid(worldX, worldY);
        return this.isCellPassableWithFloor(col, row);
    }

    /** Check if forced movement (knockback, lift) can carry a unit onto a world position (respects floor layer). */
    isForcedMovementPassable(worldX: number, worldY: number): boolean {
        const { col, row } = this.grid.worldToGrid(worldX, worldY);
        return TERRAIN_PROPERTIES[this.getEffectiveTerrainType(col, row)].forcedMovementPassable;
    }

    /** Get the speed multiplier at a world position (uses effective terrain). */
    getSpeedMultiplier(worldX: number, worldY: number): number {
        const { col, row } = this.grid.worldToGrid(worldX, worldY);
        return TERRAIN_PROPERTIES[this.getEffectiveTerrainType(col, row)].speedMultiplier;
    }

    /** Check if a projectile can pass through a world position (uses effective terrain). */
    isProjectilePassable(worldX: number, worldY: number): boolean {
        const { col, row } = this.grid.worldToGrid(worldX, worldY);
        return TERRAIN_PROPERTIES[this.getEffectiveTerrainType(col, row)].projectilePassable;
    }

    /**
     * Terrain a projectile sees at a world position, using effective terrain (floor layer included).
     * Outside the grid is reported as Impassable, not as the Rock fallback of `grid.get`, so a
     * projectile cannot "stonephase" its way off the edge of the map.
     */
    getProjectileTerrainAt(worldX: number, worldY: number): TerrainType {
        const { col, row } = this.grid.worldToGrid(worldX, worldY);
        if (!this.isInBounds(col, row)) return TerrainType.Impassable;
        return this.getEffectiveTerrainType(col, row);
    }

    /** True if a projectile is stopped at this world position unless a travel modifier traverses it. */
    isProjectileObstructedAt(worldX: number, worldY: number): boolean {
        return TERRAIN_PROPERTIES[this.getProjectileTerrainAt(worldX, worldY)].blocksProjectiles;
    }

    /**
     * True if the tile stops sight lines (`TerrainProperties.blocksVision`, effective terrain, so
     * runtime rock blocks and destroyed rock stops blocking). Out-of-bounds counts as blocking.
     * Trace lines with `isTileLineClear` from `./tileLine`.
     */
    blocksVisionAt(col: number, row: number): boolean {
        if (!this.isInBounds(col, row)) return true;
        return TERRAIN_PROPERTIES[this.getEffectiveTerrainType(col, row)].blocksVision;
    }

    /**
     * True if the tile stops light reaching tiles behind it (`TerrainProperties.blocksLight`,
     * effective terrain). Out-of-bounds counts as blocking.
     */
    blocksLightAt(col: number, row: number): boolean {
        if (!this.isInBounds(col, row)) return true;
        return TERRAIN_PROPERTIES[this.getEffectiveTerrainType(col, row)].blocksLight;
    }

    getGridSize(): { width: number; height: number; cellSize: number } {
        return { width: this.grid.width, height: this.grid.height, cellSize: this.grid.cellSize };
    }

    findGridPath(fromCol: number, fromRow: number, toCol: number, toRow: number): { col: number; row: number }[] | null {
        return this.pathQuery.findCellPath(fromCol, fromRow, toCol, toRow, 'default', 0);
    }

    clearPathCache(): void {
        this.pathQuery.clearCache();
        // Also bump navEpoch and mark the NavGrid as needing rebuild.
        // This is a compatibility entry point for tests that mutate grid.set directly.
        this.notifyNavChanged();
    }

    // -------------------------------------------------------------------------
    // Rock / stone system — floor tile layer
    // -------------------------------------------------------------------------

    private implicitRockHealth(col: number, row: number): number {
        const floor = this.getFloorTile(col, row);
        if (floor?.destructible) return floor.destructible.health;
        if (
            baseTerrainOf(this.grid.get(col, row)) === TerrainType.Rock
            && baseTerrainOf(this.getEffectiveTerrainType(col, row)) === TerrainType.Rock
        ) {
            return EARTH_CORE_STONE_HEALTH;
        }
        return 0;
    }

    /**
     * Raise rock on a tile (the single entry for rock-creating abilities). On water the rock raises
     * the ground by `GROUND_RAISE.rock` water levels instead (`raiseGround`) and null is returned.
     * On intact rock it re-marks the tile at full `maxHealth`, keeping a variant's type (Brick stays
     * Brick); gated variants are left alone (null) unless `sourceUnitId` holds their access.
     */
    createOrMarkRock(
        col: number,
        row: number,
        maxHealth: number = EARTH_CORE_STONE_HEALTH,
        sourceUnitId?: string | null,
    ): FloorTile | null {
        if (!this.terrainLayers) return null;
        if (col < 0 || col >= this.grid.width || row < 0 || row >= this.grid.height) return null;

        // Check if effective passability actually changes.
        const previousEffective = this.getEffectiveTerrainType(col, row);
        if (TERRAIN_PROPERTIES[previousEffective].unalterable) return null;
        // Rock dropped into water raises the ground (deep -> shallow, water/shallow -> gravel).
        const raised = raiseGround(previousEffective, GROUND_RAISE.rock);
        if (raised !== null) {
            this.writeFloorTile(col, row, { terrainType: raised });
            this.scourGroundEffects(col, row);
            this.notifyNavChanged(col, row);
            return null;
        }
        if (baseTerrainOf(previousEffective) === TerrainType.Rock) {
            // Already a rock (or a Rock variant), no change in passability.
            if (!this.canSourceAffectType(previousEffective, sourceUnitId)) return null;
            const tile: FloorTile = {
                terrainType: previousEffective,
                destructible: { health: maxHealth, maxHealth, kind: 'rock' },
            };
            this.writeFloorTile(col, row, tile);
            this.scourGroundEffects(col, row);
            return { ...tile, destructible: { ...tile.destructible! } };
        }

        const tile: FloorTile = {
            terrainType: TerrainType.Rock,
            destructible: { health: maxHealth, maxHealth, kind: 'rock' },
        };
        this.writeFloorTile(col, row, tile);
        this.scourGroundEffects(col, row);

        // Effective passability changed from passable to impassable.
        this.notifyNavChanged(col, row);
        return { ...tile, destructible: { ...tile.destructible! } };
    }

    /**
     * Every floor write goes through here: sets the tile, then wipes ground effects that cannot exist
     * on the new terrain (thorns under fresh rock or water; see `TerrainEffectDef.blockedOn`).
     */
    private writeFloorTile(col: number, row: number, tile: FloorTile): void {
        if (!this.terrainLayers) return;
        this.terrainLayers.setFloorTile(col, row, tile);
        const cleared = this.terrainLayers.clearBlockedEffects(col, row, this.getEffectiveTerrainType(col, row));
        if (cleared.length > 0) this.onTerrainEffectsCleared?.(cleared);
    }

    /** Rock rule: raising rock on a tile clears that tile's ground effects. */
    private scourGroundEffects(col: number, row: number): void {
        if (!this.terrainLayers) return;
        const cleared = this.terrainLayers.clearCells([{ col, row }], (record) =>
            matchesClearSpec(record, TERRAIN_CLEARS.scour),
        );
        if (cleared.length > 0) this.onTerrainEffectsCleared?.(cleared);
    }

    setTerrainEffectsClearedEmitter(emitter: ((cleared: ClearedTerrainEffect[]) => void) | undefined): void {
        this.onTerrainEffectsCleared = emitter;
    }

    /**
     * Chip `damage` durability off the intact rock at (col, row); at 0 it breaks into Gravel. Returns
     * the transition when the crack tier changes or the rock breaks, else null. Gated variants (Brick)
     * take no damage (null) unless `sourceUnitId` holds their access; no source is refused there.
     */
    damageRock(
        col: number,
        row: number,
        damage: number = EARTH_CORE_STONE_DAMAGE_PER_INSTANCE,
        sourceUnitId?: string | null,
    ): TerrainStoneDamagedTransition | null {
        if (!this.terrainLayers) return null;

        const bedrock = this.grid.get(col, row);
        const previousFloor = this.getFloorTile(col, row);
        const previousEffective = getEffectiveTerrain(previousFloor, bedrock);
        if (!isIntactRock(previousEffective, previousFloor?.destructible)) return null;
        // Gated variants (Brick) are indestructible to sources without access, and to no source at all.
        if (!this.canSourceAffectType(previousEffective, sourceUnitId)) return null;

        const previousHealth = this.implicitRockHealth(col, row);
        const maxHealth = previousFloor?.destructible?.maxHealth ?? EARTH_CORE_STONE_HEALTH;
        const previousTier = getDamageTier(previousFloor?.destructible ?? { health: previousHealth, maxHealth, kind: 'rock' });
        const previousTerrainType = previousEffective;

        if (sourceUnitId !== undefined) {
            this.lastRockDamageSourceUnitId = sourceUnitId;
        }

        const floor = this.terrainLayers.ensureFloorFromBedrock(col, row, this.grid, maxHealth);
        if (!floor.destructible) return null;

        const nextHealth = Math.max(0, floor.destructible.health - Math.max(0, damage));
        floor.destructible.health = nextHealth;

        // Damaged rock keeps its type (Brick stays Brick) until it breaks into Gravel.
        let nextTerrainType = previousEffective;
        if (nextHealth <= 0) {
            nextTerrainType = TerrainType.Gravel;
            floor.terrainType = TerrainType.Gravel;
            floor.destructible = undefined;
        }

        this.writeFloorTile(col, row, floor);

        // Bump navEpoch only if effective passability changed (rock destroyed).
        const destroyed = nextTerrainType === TerrainType.Gravel;
        if (destroyed) {
            this.notifyNavChanged(col, row);
        }

        const nextTier = nextHealth <= 0 ? DAMAGE_TIER_NONE : getDamageTier(floor.destructible);
        const tierChanged = nextTier !== previousTier;

        if (!destroyed && !tierChanged) return null;

        return this.emitStoneDamaged({
            col,
            row,
            previousHealth,
            health: nextHealth,
            maxHealth,
            previousTerrainType,
            terrainType: nextTerrainType,
            tier: nextTier,
            sourceUnitId: sourceUnitId ?? this.lastRockDamageSourceUnitId,
        });
    }

    /** Current durability of the intact rock at (col, row), or 0 when none. */
    getRockHealth(col: number, row: number): number {
        return this.isIntactRockAt(col, row) ? this.implicitRockHealth(col, row) : 0;
    }

    /** Max durability of the intact rock at (col, row) (bedrock: `EARTH_CORE_STONE_HEALTH`), or 0 when none. */
    getRockMaxHealth(col: number, row: number): number {
        if (!this.isIntactRockAt(col, row)) return 0;
        return this.getFloorTile(col, row)?.destructible?.maxHealth ?? EARTH_CORE_STONE_HEALTH;
    }

    /**
     * Chip an intact rock so it breaks after `hitsToBreak` such hits from full durability, whatever its max
     * health (damage per hit = ceil(maxHealth / hitsToBreak)). No-op off-grid, on anything but intact rock,
     * and on gated variants the source may not affect (see `damageRock`).
     */
    damageRockByHits(
        col: number,
        row: number,
        hitsToBreak: number,
        sourceUnitId?: string | null,
    ): TerrainStoneDamagedTransition | null {
        const maxHealth = this.getRockMaxHealth(col, row);
        if (maxHealth <= 0 || hitsToBreak <= 0) return null;
        return this.damageRock(col, row, Math.ceil(maxHealth / hitsToBreak), sourceUnitId);
    }

    consumeRockInRadius(
        centerCol: number,
        centerRow: number,
        radius: number,
        sourceUnitId?: string | null,
    ): TerrainStoneDamagedTransition | null {
        if (!this.terrainLayers) return null;

        interface Candidate {
            col: number;
            row: number;
            preference: number;
        }

        const candidates: Candidate[] = [];
        const radiusSq = Math.max(0, radius) * Math.max(0, radius);
        for (let row = 0; row < this.grid.height; row++) {
            for (let col = 0; col < this.grid.width; col++) {
                const effective = this.getEffectiveTerrainType(col, row);
                const floor = this.getFloorTile(col, row);
                if (!isIntactRock(effective, floor?.destructible)) continue;
                if (!this.canSourceAffectType(effective, sourceUnitId)) continue;
                const dx = col - centerCol;
                const dy = row - centerRow;
                if (dx * dx + dy * dy > radiusSq) continue;
                const preference = this.terrainLayers.hasFloorTile(col, row) ? 0 : 1;
                candidates.push({ col, row, preference });
            }
        }

        if (candidates.length === 0) return null;

        candidates.sort((a, b) => {
            if (a.preference !== b.preference) return a.preference - b.preference;
            const da = (a.col - centerCol) ** 2 + (a.row - centerRow) ** 2;
            const db = (b.col - centerCol) ** 2 + (b.row - centerRow) ** 2;
            if (da !== db) return da - db;
            if (a.row !== b.row) return a.row - b.row;
            return a.col - b.col;
        });

        const selected = candidates[0]!;
        return this.destroyRock(selected.col, selected.row, sourceUnitId);
    }

    /** True when (col, row) is inside the grid. Out-of-bounds cells read as Rock from `grid.get`, so check first. */
    isInBounds(col: number, row: number): boolean {
        return col >= 0 && row >= 0 && col < this.grid.width && row < this.grid.height;
    }

    /** True when (col, row) is in bounds and its effective terrain is intact rock (see `isIntactRock`). */
    isIntactRockAt(col: number, row: number): boolean {
        if (!this.isInBounds(col, row)) return false;
        return isIntactRock(this.getEffectiveTerrainType(col, row), this.getFloorTile(col, row)?.destructible);
    }

    /**
     * Destroy one intact rock tile (bedrock or player-made) and leave Rubble behind. Gated variants
     * (Brick) are refused (null) unless `sourceUnitId` holds their access. Emits the same
     * stone-damaged transition a destroying `damageRock` emits (health 0, tier DAMAGE_TIER_NONE).
     * Returns null when the tile is not intact rock, so callers can treat it as a no-op.
     */
    destroyRock(col: number, row: number, sourceUnitId?: string | null): TerrainStoneDamagedTransition | null {
        if (!this.terrainLayers) return null;
        if (!this.canSourceAffectRockAt(col, row, sourceUnitId)) return null;

        const previousFloor = this.getFloorTile(col, row);
        const previousHealth = this.implicitRockHealth(col, row);
        const maxHealth = previousFloor?.destructible?.maxHealth ?? EARTH_CORE_STONE_HEALTH;
        const previousTerrainType = this.getEffectiveTerrainType(col, row);

        if (sourceUnitId !== undefined) {
            this.lastRockDamageSourceUnitId = sourceUnitId;
        }

        this.writeFloorTile(col, row, { terrainType: TerrainType.Gravel });

        // Destroyed rock changes effective passability, so bump navEpoch and mark the cell dirty.
        this.notifyNavChanged(col, row);

        return this.emitStoneDamaged({
            col,
            row,
            previousHealth,
            health: 0,
            maxHealth,
            previousTerrainType,
            terrainType: TerrainType.Gravel,
            tier: DAMAGE_TIER_NONE,
            sourceUnitId: sourceUnitId ?? this.lastRockDamageSourceUnitId,
        });
    }

    /**
     * Lay Rubble (gravel) on open ground, the same floor tile a destroyed rock leaves behind. On water it
     * raises the ground by `GROUND_RAISE.gravel` water levels instead (deep -> water -> shallow -> gravel).
     * Rock and Impassable tiles are left alone (this never breaks rock), as are tiles that are already
     * Rubble. Returns true when the tile changed.
     */
    createRubble(col: number, row: number): boolean {
        if (!this.terrainLayers) return false;
        if (!this.isInBounds(col, row)) return false;
        const current = this.getEffectiveTerrainType(col, row);
        const raised = raiseGround(current, GROUND_RAISE.gravel);
        if (raised === null && (current === TerrainType.Gravel || !TERRAIN_PROPERTIES[current].passable)) return false;

        this.writeFloorTile(col, row, { terrainType: raised ?? TerrainType.Gravel });
        // The effective terrain type changed (movement cost, and the terrain sprite repaints on navEpoch).
        this.notifyNavChanged(col, row);
        return true;
    }

    /**
     * Turn a passable floor tile into `terrainType` (e.g. Gather Stone scraping gravel down to dirt).
     * Impassable tiles (rock, walls) are left alone; use the rock methods for those. Returns true
     * when the tile changed.
     */
    convertFloorTile(col: number, row: number, terrainType: TerrainType): boolean {
        if (!this.terrainLayers) return false;
        if (!this.isInBounds(col, row)) return false;
        const current = this.getEffectiveTerrainType(col, row);
        if (current === terrainType || !TERRAIN_PROPERTIES[current].passable) return false;
        this.writeFloorTile(col, row, { terrainType });
        this.notifyNavChanged(col, row);
        return true;
    }

    /**
     * Scripted counterpart of `convertFloorTile` that also repaints blocked ground (opening Sealed Floor, or
     * turning a wall into floor). Refuses off-grid cells and `Impassable` void. Stored on the floor layer, so it is
     * saved in checkpoints. Returns true when the tile changed.
     */
    replaceFloorTile(col: number, row: number, terrainType: TerrainType): boolean {
        if (!this.terrainLayers) return false;
        if (!this.isInBounds(col, row)) return false;
        const current = this.getEffectiveTerrainType(col, row);
        if (current === terrainType || current === TerrainType.Impassable) return false;
        this.writeFloorTile(col, row, { terrainType });
        this.notifyNavChanged(col, row);
        return true;
    }

    // -------------------------------------------------------------------------
    // Water draining — floor tile layer
    // -------------------------------------------------------------------------

    /**
     * Drain `fraction` of one water level from a water tile (the counterpart of `damageRock`). The
     * tile's remaining water is a lazily created `destructible` of kind `WATER_DESTRUCTIBLE_KIND`
     * (health `WATER_TILE_HEALTH`). When it reaches 0 the tile drops one level through
     * `lowerWaterLevel` (deep -> water -> shallow -> dirt), its water resets to full (dry ground has
     * none), pathfinding is told, and the `terrain_water_drained` emitter fires. A drain drops at most
     * one level; any excess is discarded. Returns the transition, or null when nothing was drained
     * (off-grid, not water, or `fraction <= 0`).
     */
    drainWater(
        col: number,
        row: number,
        fraction: number,
        sourceUnitId?: string | null,
    ): TerrainWaterDrainedTransition | null {
        if (!this.terrainLayers) return null;
        if (!this.isInBounds(col, row) || !(fraction > 0)) return null;

        const previousTerrainType = this.getEffectiveTerrainType(col, row);
        const lowered = lowerWaterLevel(previousTerrainType);
        if (lowered === null) return null;

        const previousFloor = this.getFloorTile(col, row);
        const water = previousFloor?.destructible?.kind === WATER_DESTRUCTIBLE_KIND ? previousFloor.destructible : undefined;
        const maxHealth = water?.maxHealth ?? WATER_TILE_HEALTH;
        const previousHealth = water?.health ?? maxHealth;
        const remaining = previousHealth - fraction;

        const levelDropped = remaining <= WATER_DRAINED_EPSILON;
        const terrainType = levelDropped ? lowered : previousTerrainType;
        const stillWater = lowerWaterLevel(terrainType) !== null;
        const health = !stillWater ? 0 : levelDropped ? maxHealth : remaining;

        const tile: FloorTile = stillWater
            ? { terrainType, destructible: { health, maxHealth, kind: WATER_DESTRUCTIBLE_KIND } }
            : { terrainType };
        this.writeFloorTile(col, row, tile);

        const world = this.grid.gridToWorld(col, row);
        const event: TerrainWaterDrainedTransition = {
            col,
            row,
            worldX: world.x,
            worldY: world.y,
            previousHealth,
            health,
            maxHealth,
            previousTerrainType,
            terrainType,
            levelDropped,
            sourceUnitId: sourceUnitId ?? null,
        };
        if (levelDropped) {
            // Same as a rock change: passability / cost changed and the terrain sprite repaints on navEpoch.
            this.notifyNavChanged(col, row);
            this.onWaterDrained?.(event);
        }
        return event;
    }

    // -------------------------------------------------------------------------
    // Growth — the `growsInto` chain (water drains, rock crumbles, ground greens, grass blooms)
    // -------------------------------------------------------------------------

    /**
     * Grow the tile one tier along `TerrainProperties.growsInto`: deep water -> water -> shallow -> dirt -> grass
     * -> thick grass -> flowers, and rock -> gravel -> dirt. Rock crumbles through `destroyRock` and water drains
     * through `drainWater`, so their own events (`terrain_stone_damaged`, `terrain_water_drained`) still fire and
     * gated variants (Brick) are refused without access. Returns the step taken, or null when nothing grew
     * (off-grid, top of the chain, `growsWhenSurroundedBy` not met, refused).
     */
    growTerrain(col: number, row: number, sourceUnitId?: string | null): TerrainGrowth | null {
        if (!this.terrainLayers || !this.isInBounds(col, row)) return null;
        const previousTerrainType = this.getEffectiveTerrainType(col, row);
        const grown = grownTerrainOf(previousTerrainType);
        if (grown === null || !this.canSourceAffectTerrainAt(col, row, sourceUnitId)) return null;
        const surroundedBy = TERRAIN_PROPERTIES[previousTerrainType].growsWhenSurroundedBy;
        if (surroundedBy !== undefined && !this.isSurroundedBy(col, row, surroundedBy)) return null;

        if (this.isIntactRockAt(col, row)) {
            if (!this.destroyRock(col, row, sourceUnitId)) return null;
        } else if (lowerWaterLevel(previousTerrainType) !== null) {
            // A full level's worth always drops exactly one level, even on a part-drained tile.
            if (!this.drainWater(col, row, WATER_TILE_HEALTH, sourceUnitId)?.levelDropped) return null;
        } else {
            this.writeFloorTile(col, row, { terrainType: grown });
            // Movement cost changes along the chain, and the terrain sprite repaints on navEpoch.
            this.notifyNavChanged(col, row);
        }
        return { col, row, previousTerrainType, terrainType: this.getEffectiveTerrainType(col, row) };
    }

    /**
     * The growth entry point: grow every tile whose centre is within `radiusPx` of (x, y) (always the tile under
     * the point itself) by `steps` tiers, or the `chance` share of them. Emits one `terrain_grown` when any tile
     * changed and returns the burst (empty `growths` when nothing did).
     */
    growTerrainInRadius(x: number, y: number, radiusPx: number, options: GrowTerrainOptions = {}): TerrainGrownTransition {
        const sourceUnitId = options.sourceUnitId ?? null;
        const burst: TerrainGrownTransition = { worldX: x, worldY: y, growths: [], sourceUnitId };
        if (!this.terrainLayers) return burst;
        const steps = Math.max(0, Math.round(options.steps ?? 1));
        const chance = options.chance ?? 1;
        const seed = options.seed ?? 0;
        for (const { col, row } of this.tilesInRadius(x, y, radiusPx)) {
            if (chance < 1 && (hashCell(col, row, seed) % 10000) / 10000 >= chance) continue;
            for (let i = 0; i < steps; i++) {
                const growth = this.growTerrain(col, row, sourceUnitId);
                if (!growth) break;
                burst.growths.push(growth);
            }
        }
        if (burst.growths.length > 0) this.onTerrainGrown?.(burst);
        return burst;
    }

    /** True when all 8 neighbours of (col, row) are on the grid and behave as `base` (`baseTerrainOf`). */
    private isSurroundedBy(col: number, row: number, base: TerrainType): boolean {
        for (let dr = -1; dr <= 1; dr++) {
            for (let dc = -1; dc <= 1; dc++) {
                if (dc === 0 && dr === 0) continue;
                const c = col + dc;
                const r = row + dr;
                if (!this.isInBounds(c, r) || baseTerrainOf(this.getEffectiveTerrainType(c, r)) !== base) return false;
            }
        }
        return true;
    }

    /** In-bounds tiles whose centre is within `radiusPx` of (x, y), plus the tile under the point. Row-major. */
    private tilesInRadius(x: number, y: number, radiusPx: number): { col: number; row: number }[] {
        const cs = this.grid.cellSize;
        const c0 = Math.floor(x / cs);
        const r0 = Math.floor(y / cs);
        const span = Math.ceil(Math.max(0, radiusPx) / cs) + 1;
        const out: { col: number; row: number }[] = [];
        for (let row = r0 - span; row <= r0 + span; row++) {
            for (let col = c0 - span; col <= c0 + span; col++) {
                if (!this.isInBounds(col, row)) continue;
                const inside = Math.hypot((col + 0.5) * cs - x, (row + 0.5) * cs - y) <= radiusPx + 1e-9;
                if (inside || (col === c0 && row === r0)) out.push({ col, row });
            }
        }
        return out;
    }

    setTerrainGrownEmitter(emitter: ((event: TerrainGrownTransition) => void) | undefined): void {
        this.onTerrainGrown = emitter;
    }

    // -------------------------------------------------------------------------
    // Durable terrain (Briar, Tangle) — floor tile layer. See `durableTerrain.ts`.
    // -------------------------------------------------------------------------

    /**
     * Lay `type` (a terrain with `durability` or `projectileWear`) on each tile at full health. Skips
     * off-grid tiles and tiles `canTakeDurableTerrain` refuses (rock, water, existing Briar), clears
     * nothing else, and tells pathfinding once per changed tile. Returns the tiles that changed.
     */
    placeDurableTerrain(type: TerrainType, tiles: Iterable<{ col: number; row: number }>): { col: number; row: number }[] {
        const placed: { col: number; row: number }[] = [];
        if (!this.terrainLayers) return placed;
        for (const { col, row } of tiles) {
            if (!this.isInBounds(col, row)) continue;
            if (!canTakeDurableTerrain(this.getEffectiveTerrainType(col, row), type)) continue;
            this.writeFloorTile(col, row, durableFloorTile(type));
            this.notifyNavChanged(col, row);
            placed.push({ col, row });
        }
        return placed;
    }

    /**
     * Turn each tile into plain `type` ground (no health, no wear), e.g. a burrowing boss raising dry land in a pond or
     * laying a shallow ford. With `onlyOn`, tiles whose current effective terrain is not listed are left alone.
     * Skips off-grid tiles and tiles already `type`; tells pathfinding (and so lighting and the terrain repaint) once
     * per changed tile. Returns the tiles that changed.
     */
    reshapeTerrain(
        type: TerrainType,
        tiles: Iterable<{ col: number; row: number }>,
        options: { onlyOn?: readonly TerrainType[] } = {},
    ): { col: number; row: number }[] {
        const changed: { col: number; row: number }[] = [];
        if (!this.terrainLayers) return changed;
        for (const { col, row } of tiles) {
            if (!this.isInBounds(col, row)) continue;
            const current = this.getEffectiveTerrainType(col, row);
            if (current === type || TERRAIN_PROPERTIES[current].unalterable) continue;
            if (options.onlyOn && !options.onlyOn.includes(current)) continue;
            this.writeFloorTile(col, row, { terrainType: type });
            this.notifyNavChanged(col, row);
            changed.push({ col, row });
        }
        return changed;
    }

    /**
     * Place Briar on these tiles (the entry point for "this vine died, leave Briar along its tiles").
     * Returns the tiles that actually became Briar.
     */
    placeBriar(tiles: Iterable<{ col: number; row: number }>): { col: number; row: number }[] {
        return this.placeDurableTerrain(TerrainType.Briar, tiles);
    }

    /** Current health of the durable terrain at (col, row) (Briar), or 0 when the tile has none. */
    getDurableTerrainHealth(col: number, row: number): number {
        if (!this.isInBounds(col, row) || !isDurableTerrain(this.getEffectiveTerrainType(col, row))) return 0;
        return this.getFloorTile(col, row)?.destructible?.health ?? 0;
    }

    /** Projectile hits left before the worn terrain at (col, row) (Tangle) becomes its `becomes` type; 0 when none. */
    getTerrainWearRemaining(col: number, row: number): number {
        if (!this.isInBounds(col, row) || !isProjectileWornTerrain(this.getEffectiveTerrainType(col, row))) return 0;
        return this.getFloorTile(col, row)?.destructible?.health ?? 0;
    }

    /**
     * Chip `damage` off the durable terrain at (col, row) (Briar). At 0 the tile becomes the def's
     * `becomes` type (Tangle) at full health / unworn and pathfinding is told. Null when the tile is
     * not durable or `damage <= 0`.
     */
    damageDurableTerrain(
        col: number,
        row: number,
        damage: number,
        sourceUnitId?: string | null,
    ): DurableTerrainTransition | null {
        if (!this.terrainLayers || !this.isInBounds(col, row) || !(damage > 0)) return null;
        const previousTerrainType = this.getEffectiveTerrainType(col, row);
        const durability = TERRAIN_PROPERTIES[previousTerrainType].durability;
        if (!durability) return null;
        const previous = this.getFloorTile(col, row)?.destructible;
        const maxHealth = previous?.maxHealth ?? durability.maxHealth;
        const previousHealth = previous?.health ?? maxHealth;
        const health = Math.max(0, previousHealth - damage);
        return this.writeDurableChange(col, row, previousTerrainType, previousHealth, health, maxHealth, durability.becomes, sourceUnitId);
    }

    /** Like `damageDurableTerrain`, but breaks the tile after `hitsToBreak` hits from full health. */
    damageDurableTerrainByHits(
        col: number,
        row: number,
        hitsToBreak: number,
        sourceUnitId?: string | null,
    ): DurableTerrainTransition | null {
        if (!this.isInBounds(col, row) || hitsToBreak <= 0) return null;
        const durability = TERRAIN_PROPERTIES[this.getEffectiveTerrainType(col, row)].durability;
        if (!durability) return null;
        const maxHealth = this.getFloorTile(col, row)?.destructible?.maxHealth ?? durability.maxHealth;
        return this.damageDurableTerrain(col, row, Math.ceil(maxHealth / hitsToBreak), sourceUnitId);
    }

    /**
     * Count one stopped projectile against the worn terrain at (col, row) (Tangle). After the def's
     * `hits` it becomes the `becomes` type (Grass). Null when the tile is not projectile-worn.
     */
    wearTerrainByProjectile(col: number, row: number, sourceUnitId?: string | null): DurableTerrainTransition | null {
        if (!this.terrainLayers || !this.isInBounds(col, row)) return null;
        const previousTerrainType = this.getEffectiveTerrainType(col, row);
        const wear = TERRAIN_PROPERTIES[previousTerrainType].projectileWear;
        if (!wear) return null;
        const previous = this.getFloorTile(col, row)?.destructible;
        const maxHealth = previous?.maxHealth ?? wear.hits;
        const previousHealth = previous?.health ?? maxHealth;
        return this.writeDurableChange(col, row, previousTerrainType, previousHealth, Math.max(0, previousHealth - 1), maxHealth, wear.becomes, sourceUnitId);
    }

    private writeDurableChange(
        col: number,
        row: number,
        previousTerrainType: TerrainType,
        previousHealth: number,
        health: number,
        maxHealth: number,
        becomes: TerrainType,
        sourceUnitId: string | null | undefined,
    ): DurableTerrainTransition {
        const typeChanged = health <= 0;
        if (typeChanged) {
            // `becomes` keeps its own fresh state (Tangle starts unworn; Grass has none).
            this.writeFloorTile(col, row, durableFloorTile(becomes));
            this.notifyNavChanged(col, row);
        } else {
            const floor = this.getFloorTile(col, row);
            this.writeFloorTile(col, row, {
                terrainType: previousTerrainType,
                destructible: { health, maxHealth, kind: floor?.destructible?.kind ?? freshDurableState(previousTerrainType)!.kind },
            });
        }
        return {
            col,
            row,
            previousHealth,
            health: typeChanged ? 0 : health,
            maxHealth,
            previousTerrainType,
            terrainType: typeChanged ? becomes : previousTerrainType,
            typeChanged,
            sourceUnitId: sourceUnitId ?? null,
        };
    }

    setWaterDrainedEmitter(emitter: ((event: TerrainWaterDrainedTransition) => void) | undefined): void {
        this.onWaterDrained = emitter;
    }

    setStoneDamagedEmitter(emitter: ((event: TerrainStoneDamagedTransition) => void) | undefined): void {
        this.onStoneDamaged = emitter;
    }

    private emitStoneDamaged(partial: Omit<TerrainStoneDamagedTransition, 'worldX' | 'worldY'>): TerrainStoneDamagedTransition {
        const world = this.grid.gridToWorld(partial.col, partial.row);
        const event: TerrainStoneDamagedTransition = { ...partial, worldX: world.x, worldY: world.y };
        this.onStoneDamaged?.(event);
        return event;
    }
}
