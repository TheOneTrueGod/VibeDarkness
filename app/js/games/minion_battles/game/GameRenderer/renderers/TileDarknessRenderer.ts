import { Container, Graphics } from 'pixi.js';
import { CELL_SIZE } from '../../../terrain/TerrainGrid';
import type { GameEngine } from '../../GameEngine';
import type { PitchDarkField } from '../../lighting/pitchDark';
import type { SerializedTileDarknessEntry } from '../../lighting/tileDarkness';
import { drawTileDarknessPuffs, tileDarknessSeed } from './tileDarknessPuffs';

/**
 * Above the floor and terrain, below the units and below the darkness overlay (z 5, drawn after this at the
 * same level), so the puffs read as part of the ground.
 */
const Z_TILE_DARKNESS = 4.5;

// ---- The look of pitch dark floor (`engine.state.pitchDark`) ----
const PITCH_DARK_COLOR = 0x07040f;
const PITCH_DARK_ALPHA = 0.94;
/** Puffs (as many as a tile with this much Darkness has) on every side where the dark meets other floor. */
const PITCH_DARK_RIM_PUFFS = 1;
/** World seconds over which a pitch dark cell thins before it ends. */
const PITCH_DARK_THINS_SEC = 1;
const SIDES = [[1, 0], [-1, 0], [0, 1], [0, -1]] as const;

/** World-space rectangle, in px, that is currently on screen. */
export interface PuffViewBounds {
    minX: number;
    minY: number;
    maxX: number;
    maxY: number;
}

/** Whether a tile with its centre here is (partly) on screen; one tile of margin for what drifts out of it. */
function isOnScreen(cx: number, cy: number, view: PuffViewBounds | undefined): boolean {
    if (!view) return true;
    const margin = CELL_SIZE;
    return cx >= view.minX - margin && cx <= view.maxX + margin && cy >= view.minY - margin && cy <= view.maxY + margin;
}

/** The middles of the sides of a dark cell that border on floor that is not dark. */
function rimOf(field: PitchDarkField, col: number, row: number): PitchDarkCell['rim'] {
    return SIDES.filter(([dc, dr]) => !field.isDark(col + dc, row + dr)).map(([dc, dr]) => ({
        x: (col + 0.5 + dc / 2) * CELL_SIZE,
        y: (row + 0.5 + dr / 2) * CELL_SIZE,
        seed: tileDarknessSeed(col * 2 + dc, row * 2 + dr),
    }));
}

/** A pitch dark cell and the middles of its sides that are the rim of the dark. */
interface PitchDarkCell {
    /** The field's own entry: `until` moves on when the cell is darkened again. */
    readonly timed: { readonly col: number; readonly row: number; readonly until: number };
    readonly rim: ReadonlyArray<{ x: number; y: number; seed: number }>;
}

/**
 * Draws dark puffs on every tile with Darkness (`engine.state.tileDarkness`), and near-black floor with puffs along
 * its rim where it is pitch dark for a while (`engine.state.pitchDark`; what is behind the dark edge is not drawn
 * here). Dark that is lifted for now (`game/lighting/liftedDark.ts`) is not drawn. Reads game state only; the puffs' motion is wall-clock and never feeds back into the simulation. The lists
 * are rebuilt when their field's `epoch` changes; the Graphics is redrawn each frame for tiles on screen (the puffs
 * drift).
 */
export class TileDarknessRenderer {
    private readonly container = new Container();
    private readonly graphics = new Graphics();
    private tiles: Array<SerializedTileDarknessEntry & { seed: number }> = [];
    private builtForEpoch = -1;
    private builtForField: unknown = null;
    private pitchDarkCells: PitchDarkCell[] = [];
    private pitchDarkEpoch = -1;
    private pitchDarkField: PitchDarkField | null = null;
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
        this.graphics.clear();
        this.drawPitchDark(engine, view);
        if (field.isEmpty()) {
            if (this.tiles.length > 0) this.tiles = [];
            this.builtForEpoch = field.epoch;
            this.builtForField = field;
            return;
        }
        if (field !== this.builtForField || field.epoch !== this.builtForEpoch) {
            this.builtForField = field;
            this.builtForEpoch = field.epoch;
            this.tiles = field.shownEntries().map((e) => ({ ...e, seed: tileDarknessSeed(e.col, e.row) }));
        }

        for (const tile of this.tiles) {
            const cx = tile.col * CELL_SIZE + CELL_SIZE / 2;
            const cy = tile.row * CELL_SIZE + CELL_SIZE / 2;
            if (!isOnScreen(cx, cy, view)) continue;
            drawTileDarknessPuffs(this.graphics, cx, cy, tile.amount, this.wallTimeSec, tile.seed);
        }
    }

    private drawPitchDark(engine: GameEngine, view?: PuffViewBounds): void {
        const field = engine.state.pitchDark;
        if (field !== this.pitchDarkField || field.epoch !== this.pitchDarkEpoch) {
            this.pitchDarkField = field;
            this.pitchDarkEpoch = field.epoch;
            this.pitchDarkCells = field.timedCells().map((timed) => ({ timed, rim: rimOf(field, timed.col, timed.row) }));
        }
        if (this.pitchDarkCells.length === 0) return;

        const g = this.graphics;
        const shown: Array<{ cell: PitchDarkCell; strength: number }> = [];
        for (const cell of this.pitchDarkCells) {
            const { col, row, until } = cell.timed;
            const strength = Math.min(1, (until - engine.gameTime) / PITCH_DARK_THINS_SEC);
            if (strength <= 0 || !isOnScreen((col + 0.5) * CELL_SIZE, (row + 0.5) * CELL_SIZE, view)) continue;
            g.rect(col * CELL_SIZE, row * CELL_SIZE, CELL_SIZE, CELL_SIZE);
            g.fill({ color: PITCH_DARK_COLOR, alpha: PITCH_DARK_ALPHA * strength });
            shown.push({ cell, strength });
        }
        // After all of the floor, so no cell covers its neighbour's puffs.
        for (const { cell, strength } of shown) {
            for (const { x, y, seed } of cell.rim) {
                drawTileDarknessPuffs(g, x, y, PITCH_DARK_RIM_PUFFS * strength, this.wallTimeSec, seed);
            }
        }
    }

    destroy(): void {
        this.container.destroy({ children: true });
    }
}
