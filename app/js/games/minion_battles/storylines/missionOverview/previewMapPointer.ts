/**
 * Pointer edits on the Mission Overview map: pick a token, move it, or toggle a crystal's light.
 * The preview engine is not ticked, so these write positions and light directly and refresh
 * perception plus the instant light grid.
 */
import type { GameEngine } from '../../game/GameEngine';
import type { SpecialTile } from '../../game/specialTiles/SpecialTile';
import type { Unit } from '../../game/units/Unit';
import { invalidateTeamPerception } from '../../game/visibility/teamPerception';
import {
    WALL_CRYSTAL_LIGHT_AMOUNT,
    WALL_CRYSTAL_LIGHT_RADIUS,
} from '../specialTileDefs';
import {
    CRYSTAL_TILE_DEFAULTS,
    DARK_CRYSTAL_TILE_DEFAULTS,
} from '../WorldOfDarkness/MapSegments/50_50_crystal_cave';

const CRYSTAL_DEF_IDS = new Set(['Crystal', 'WallCrystal', 'CourtCrystal', 'DarkCrystal']);

export interface PreviewMapClickResult {
    /** Selection after the click. Unchanged when the click lights a crystal or misses. */
    selectedUnitId: string | null;
    /** True when crystal light or a moved follower changed the light grid. */
    changedLight: boolean;
    /**
     * Map name and that map's own tile, when the click is open ground.
     * A segment uses its id and segment-local col/row. A mission with no segment uses `mapName`
     * and the mission grid.
     */
    groundLabel: string | null;
}

function defaultCrystalLight(defId: string): NonNullable<SpecialTile['emitsLight']> {
    if (defId === 'DarkCrystal') return { ...DARK_CRYSTAL_TILE_DEFAULTS.emitsLight! };
    if (defId === 'WallCrystal') {
        return {
            lightAmount: WALL_CRYSTAL_LIGHT_AMOUNT,
            radius: WALL_CRYSTAL_LIGHT_RADIUS,
            lightType: 'FireLight',
        };
    }
    return { ...CRYSTAL_TILE_DEFAULTS.emitsLight! };
}

function unitAt(units: readonly Unit[], x: number, y: number): Unit | null {
    let best: Unit | null = null;
    let bestDist = Infinity;
    for (const unit of units) {
        if (!unit.active || !unit.isAlive()) continue;
        const dist = Math.hypot(unit.x - x, unit.y - y);
        if (dist <= unit.radius && dist < bestDist) {
            best = unit;
            bestDist = dist;
        }
    }
    return best;
}

function crystalAt(engine: GameEngine, x: number, y: number): SpecialTile | null {
    const grid = engine.terrainManager?.grid;
    if (!grid) return null;
    const { col, row } = grid.worldToGrid(x, y);
    for (const tile of engine.specialTiles) {
        if (tile.hp <= 0 || tile.col !== col || tile.row !== row) continue;
        if (CRYSTAL_DEF_IDS.has(tile.defId)) return tile;
    }
    return null;
}

/** Map name plus that map's col/row for an on-map click. Null when the point is off the grid. */
export function openGroundLabel(engine: GameEngine, world: { x: number; y: number }, mapName: string): string | null {
    const terrain = engine.terrainManager;
    const grid = terrain?.grid;
    if (!grid) return null;
    const { col, row } = grid.worldToGrid(world.x, world.y);
    if (col < 0 || row < 0 || col >= grid.width || row >= grid.height) return null;
    const placement = terrain.segmentPlacements.find(
        (p) => col >= p.originCol && col < p.originCol + p.width && row >= p.originRow && row < p.originRow + p.height,
    );
    if (placement) {
        return `${placement.id} col ${col - placement.originCol}, row ${row - placement.originRow}`;
    }
    return `${mapName} col ${col}, row ${row}`;
}

function refreshLight(engine: GameEngine): void {
    invalidateTeamPerception(engine);
    engine.applyInstantLightingPass();
}

function crystalIsLit(tile: SpecialTile): boolean {
    return tile.dormant !== true && (tile.emitsLight?.lightAmount ?? 0) > 0;
}

/**
 * Toggle a crystal's light. A lit crystal goes dormant (its `emitsLight` is kept for the next click).
 * A dark one wakes and receives its usual light if it has none.
 */
export function togglePreviewCrystalLight(engine: GameEngine, tile: SpecialTile): boolean {
    if (tile.hp <= 0 || !CRYSTAL_DEF_IDS.has(tile.defId)) return false;
    if (crystalIsLit(tile)) {
        tile.dormant = true;
        tile.activationProgress = 0;
        refreshLight(engine);
        return true;
    }
    tile.dormant = false;
    tile.activationProgress = undefined;
    if (tile.emitsLight == null || tile.emitsLight.lightAmount <= 0) {
        tile.emitsLight = defaultCrystalLight(tile.defId);
    }
    refreshLight(engine);
    return true;
}

/** Place `unit` at the world point, clamped to the map, and pull any light that follows it. */
export function movePreviewUnit(engine: GameEngine, unit: Unit, x: number, y: number): void {
    const grid = engine.terrainManager?.grid;
    if (grid) {
        unit.x = Math.min(Math.max(0, x), grid.worldWidth);
        unit.y = Math.min(Math.max(0, y), grid.worldHeight);
    } else {
        unit.x = x;
        unit.y = y;
    }
    for (const source of engine.lightSources) {
        if (source.followUnitId === unit.id && source.active) {
            source.x = unit.x;
            source.y = unit.y;
        }
    }
    refreshLight(engine);
}

/**
 * Left click on the preview map.
 * A token selects, or clears the selection when it is already selected. A crystal toggles its light.
 * Open ground copies its map name and tile, and moves the selected token there.
 */
export function applyPreviewMapClick(
    engine: GameEngine,
    world: { x: number; y: number },
    selectedUnitId: string | null,
    mapName: string,
): PreviewMapClickResult {
    const token = unitAt(engine.units, world.x, world.y);
    if (token) {
        return { selectedUnitId: token.id === selectedUnitId ? null : token.id, changedLight: false, groundLabel: null };
    }

    const crystal = crystalAt(engine, world.x, world.y);
    if (crystal) {
        return { selectedUnitId, changedLight: togglePreviewCrystalLight(engine, crystal), groundLabel: null };
    }

    const groundLabel = openGroundLabel(engine, world, mapName);
    const selected = selectedUnitId ? engine.getUnit(selectedUnitId) : undefined;
    if (selected && selected.active && selected.isAlive()) {
        movePreviewUnit(engine, selected, world.x, world.y);
        return { selectedUnitId, changedLight: true, groundLabel };
    }
    return { selectedUnitId, changedLight: false, groundLabel };
}
