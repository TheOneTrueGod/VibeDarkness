import { Container, Graphics } from 'pixi.js';
import { CELL_SIZE } from '../../../terrain/TerrainGrid';
import type { GameEngine } from '../../GameEngine';
import type { SerializedTileDarknessEntry } from '../../lighting/tileDarkness';
import { drawTileDarknessPuffs, tileDarknessSeed } from './tileDarknessPuffs';

/**
 * Above the floor and terrain, below the units and below the darkness overlay (z 5, drawn after this at the
 * same level), so the puffs read as part of the ground.
 */
const Z_TILE_DARKNESS = 4.5;

/** World-space rectangle, in px, that is currently on screen. */
export interface PuffViewBounds {
    minX: number;
    minY: number;
    maxX: number;
    maxY: number;
}

/**
 * Draws dark puffs on every tile with Darkness (`engine.state.tileDarkness`). Reads game state only;
 * the puffs' motion is wall-clock and never feeds back into the simulation. The tile list is rebuilt when
 * the field's `epoch` changes; the Graphics is redrawn each frame for tiles on screen (the puffs drift).
 */
export class TileDarknessRenderer {
    private readonly container = new Container();
    private readonly graphics = new Graphics();
    private tiles: Array<SerializedTileDarknessEntry & { seed: number }> = [];
    private builtForEpoch = -1;
    private builtForField: unknown = null;
    private wallTimeSec = 0;

    constructor(private readonly gameContainer: Container) {
        this.container.zIndex = Z_TILE_DARKNESS;
        this.container.addChild(this.graphics);
        this.gameContainer.addChild(this.container);
    }

    setLayerVisible(visible: boolean): void {
        this.container.visible = visible;
    }

    /** `realDt` is wall-clock seconds since the last frame (runs while paused). `view` culls off-screen tiles. */
    render(engine: GameEngine, realDt = 0, view?: PuffViewBounds): void {
        const field = engine.state.tileDarkness;
        this.wallTimeSec += realDt;
        if (field.isEmpty()) {
            if (this.tiles.length > 0) this.tiles = [];
            this.builtForEpoch = field.epoch;
            this.builtForField = field;
            this.graphics.clear();
            return;
        }
        if (field !== this.builtForField || field.epoch !== this.builtForEpoch) {
            this.builtForField = field;
            this.builtForEpoch = field.epoch;
            this.tiles = field.entries().map((e) => ({ ...e, seed: tileDarknessSeed(e.col, e.row) }));
        }

        const g = this.graphics;
        g.clear();
        const margin = CELL_SIZE;
        for (const tile of this.tiles) {
            const cx = tile.col * CELL_SIZE + CELL_SIZE / 2;
            const cy = tile.row * CELL_SIZE + CELL_SIZE / 2;
            if (view && (cx < view.minX - margin || cx > view.maxX + margin || cy < view.minY - margin || cy > view.maxY + margin)) {
                continue;
            }
            drawTileDarknessPuffs(g, cx, cy, tile.amount, this.wallTimeSec, tile.seed);
        }
    }

    destroy(): void {
        this.container.destroy({ children: true });
    }
}
