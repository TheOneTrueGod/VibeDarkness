/**
 * Light queries and the light-tile grid driver for `GameEngine`, moved out of the class as a pure move.
 * The grid itself stays on `GameState.lightTileGrid` (serialized there); this class only reads and writes it.
 * `GameEngine` keeps the public methods as one-line delegates.
 */

import { computeLightChannelGrid, type LightSource as GridLightInput } from '../LightGrid';
import { LightTileGrid } from '../lightTileGrid/LightTileGrid';
import type { AILightSource } from '../units/unitAI';
import type { GameEngine } from '../GameEngine';
import { LIGHT_TYPES, type LightType } from './lightTypes';
import { LightOcclusionCache } from './lightOcclusion';
import type { TerrainManager } from '../../terrain/TerrainManager';

export class LightingSystem {
    /** Engine-scoped wall-occlusion masks (derived from terrain, never serialized). */
    private occlusion: LightOcclusionCache | null = null;
    private occlusionTerrain: TerrainManager | null = null;
    private occlusionGrid: TerrainManager['grid'] | null = null;
    private occlusionEpoch = -1;

    constructor(private readonly engine: GameEngine) {}

    /**
     * The occlusion cache for the current terrain, so walls block light. Built lazily from
     * `terrainManager.blocksLightAt`; recreated when the terrain manager or its grid changes and
     * invalidated when `terrainManager.navEpoch` moves (rock created or destroyed).
     * Undefined when there is no terrain grid.
     */
    getLightOcclusion(): LightOcclusionCache | undefined {
        const terrain = this.engine.terrainManager;
        const grid = terrain?.grid;
        if (!terrain || !grid) return undefined;
        if (
            !this.occlusion ||
            this.occlusionTerrain !== terrain ||
            this.occlusionGrid !== grid ||
            this.occlusion.width !== grid.width ||
            this.occlusion.height !== grid.height
        ) {
            this.occlusion = new LightOcclusionCache(
                grid.width,
                grid.height,
                (col, row) => terrain.blocksLightAt(col, row),
                {
                    darknessAt: (col, row) => this.engine.state.tileDarkness?.get(col, row) ?? 0,
                    darknessEpoch: () => this.engine.state.tileDarkness?.epoch ?? 0,
                    hasDarkness: () => !(this.engine.state.tileDarkness?.isEmpty() ?? true),
                },
            );
            this.occlusionTerrain = terrain;
            this.occlusionGrid = grid;
            this.occlusionEpoch = terrain.navEpoch;
        } else if (this.occlusionEpoch !== terrain.navEpoch) {
            this.occlusion.invalidate();
            this.occlusionEpoch = terrain.navEpoch;
        }
        return this.occlusion;
    }

    getLightLevelAt(x: number, y: number): number | null {
        const grid = this.engine.state.lightTileGrid;
        if (!grid || !this.engine.lightLevelEnabled || !this.engine.terrainManager?.grid) return null;
        const { col, row } = this.engine.terrainManager.grid.worldToGrid(x, y);
        const r = Math.max(0, Math.min(grid.gridHeight - 1, row));
        const c = Math.max(0, Math.min(grid.gridWidth - 1, col));
        return grid.getVisibility(r, c, this.ambientAt(c, r));
    }

    getLightAt(col: number, row: number): number | null {
        if (!this.engine.state.lightLevelEnabled) return null;
        const grid = this.engine.state.lightTileGrid;
        if (!grid) return this.engine.state.globalLightLevel;
        if (row < 0 || row >= grid.gridHeight || col < 0 || col >= grid.gridWidth) return null;
        return grid.getVisibility(row, col, this.ambientAt(col, row));
    }

    /** Ambient light at a tile: the global level dimmed by the tile's own darkness (never below 0). */
    private ambientAt(col: number, row: number): number {
        const ambient = this.engine.globalLightLevel;
        if (ambient <= 0) return ambient;
        return Math.max(0, ambient - (this.engine.state.tileDarkness?.get(col, row) ?? 0));
    }

    getLightIntensity(col: number, row: number, type: LightType): number | null {
        if (!this.engine.state.lightLevelEnabled) return null;
        const grid = this.engine.state.lightTileGrid;
        if (!grid) return type === 'FireLight' ? this.engine.state.globalLightLevel : 0;
        if (row < 0 || row >= grid.gridHeight || col < 0 || col >= grid.gridWidth) return null;
        return grid.getChannel(row, col, type);
    }

    getDominantLightType(col: number, row: number): LightType | null {
        if (!this.engine.state.lightLevelEnabled) return null;
        const grid = this.engine.state.lightTileGrid;
        if (!grid) return null;
        if (row < 0 || row >= grid.gridHeight || col < 0 || col >= grid.gridWidth) return null;
        return grid.getDominantType(row, col);
    }

    initLightGrid(): void {
        if (!this.engine.terrainManager?.grid) return;
        const { width, height } = this.engine.terrainManager.grid;
        const tileGrid = LightTileGrid.create(width, height);
        const target = computeLightChannelGrid(
            this.engine.globalLightLevel,
            width,
            height,
            this.getAllLightSources(),
            this.getLightOcclusion(),
        );
        for (let row = 0; row < height; row++) {
            for (let col = 0; col < width; col++) {
                for (const type of LIGHT_TYPES) {
                    tileGrid.setChannel(row, col, type, target.channels[type][row]![col]!);
                }
                tileGrid.setVoid(row, col, target.voidDarkness[row]![col]!);
            }
        }
        this.engine.state.lightTileGrid = tileGrid;
    }

    runLightGameTick(): void {
        const grid = this.engine.state.lightTileGrid;
        if (!grid || !this.engine.terrainManager?.grid) return;
        const { width, height } = this.engine.terrainManager.grid;
        const target = computeLightChannelGrid(
            this.engine.globalLightLevel,
            width,
            height,
            this.getAllLightSources(),
            this.getLightOcclusion(),
        );
        const animateToward = (cur: number, rawTgt: number): number => {
            // Round target to integer — fractional emission/radius produces float targets
            // which would cause cur to oscillate between floor(tgt) and ceil(tgt) forever.
            const tgt = Math.round(rawTgt);
            // Proportional step: moves 10% of the remaining delta each tick.
            // Snap to target when the step is negligible to avoid asymptotic drift
            // (important for integer threshold checks like corruption at light <= 0).
            const delta = tgt - cur;
            const step = 0.1 * delta;
            if (Math.abs(step) < 0.01) return tgt;
            if (delta !== 0) return cur + step;
            return cur;
        };
        for (let row = 0; row < height; row++) {
            for (let col = 0; col < width; col++) {
                for (const type of LIGHT_TYPES) {
                    const cur = grid.getChannel(row, col, type);
                    grid.setChannel(row, col, type, animateToward(cur, target.channels[type][row]![col]!));
                }
                const curVoid = grid.getVoid(row, col);
                grid.setVoid(row, col, animateToward(curVoid, target.voidDarkness[row]![col]!));
            }
        }
    }

    getAllLightSources(): GridLightInput[] {
        return [
            ...this.engine.state.specialTileManager.buildLightSourcesFromSpecialTiles(),
            ...this.engine.state.lightSourceManager.buildGridLightInputs(),
        ];
    }

    /** Light sources with id for AI (FindLight state). */
    getLightSourcesForAI(): AILightSource[] {
        const out: AILightSource[] = [];
        for (const tile of this.engine.specialTiles) {
            if (tile.hp <= 0 || tile.dormant) continue;
            const light = tile.emitsLight;
            if (light != null && tile.maxHp > 0) {
                const scale = 0.5 + 0.5 * (tile.hp / tile.maxHp);
                out.push({
                    id: tile.id,
                    col: tile.col,
                    row: tile.row,
                    emission: light.lightAmount * scale,
                    radius: light.radius,
                });
            }
        }
        const grid = this.engine.terrainManager?.grid;
        for (const ls of this.engine.state.lightSourceManager.lightSources) {
            if (!ls.active || ls.lightAmount <= 0 || ls.radius <= 0) continue;
            const col = grid ? grid.worldToGrid(ls.x, ls.y).col : 0;
            const row = grid ? grid.worldToGrid(ls.x, ls.y).row : 0;
            out.push({ id: ls.id, col, row, emission: ls.lightAmount, radius: ls.radius });
        }
        return out;
    }

    applyInstantLightingPass(): void {
        if (!this.engine.lightLevelEnabled || !this.engine.terrainManager?.grid) return;
        this.initLightGrid();
    }
}
