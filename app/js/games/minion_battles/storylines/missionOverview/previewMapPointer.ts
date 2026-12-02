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

const CRYSTAL_DEF_IDS = new Set(['Crystal', 'WallCrystal', 'DarkCrystal']);

export interface PreviewMapClickResult {
    /** Selection after the click. Unchanged when the click lights a crystal or misses. */
    selectedUnitId: string | null;
    /** True when crystal light or a moved follower changed the light grid. */
    changedLight: boolean;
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
 * A token selects (it does not move). A crystal toggles its light. Empty ground moves the selected token.
 */
export function applyPreviewMapClick(
    engine: GameEngine,
    world: { x: number; y: number },
    selectedUnitId: string | null,
): PreviewMapClickResult {
    const token = unitAt(engine.units, world.x, world.y);
    if (token) return { selectedUnitId: token.id, changedLight: false };

    const crystal = crystalAt(engine, world.x, world.y);
    if (crystal) {
        return { selectedUnitId, changedLight: togglePreviewCrystalLight(engine, crystal) };
    }

    const selected = selectedUnitId ? engine.getUnit(selectedUnitId) : undefined;
    if (selected && selected.active && selected.isAlive()) {
        movePreviewUnit(engine, selected, world.x, world.y);
        return { selectedUnitId, changedLight: true };
    }
    return { selectedUnitId, changedLight: false };
}
