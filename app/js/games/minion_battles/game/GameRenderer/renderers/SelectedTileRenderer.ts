import { Container, Graphics } from 'pixi.js';
import { CELL_SIZE } from '../../../terrain/TerrainGrid';
import type { TileCoord } from '../../../abilities/tileAreaHelpers';

/** Above terrain, darkness (5) and special tiles (6); below move targets (7) and units (10). */
const Z_SELECTED_TILE = 6.5;

/**
 * Tactics-style target brackets: four bright L-shaped corners with no line between them, each over
 * a dark outline so they read on any terrain. `armFraction` is each arm's length as a share of the cell.
 */
const SELECTED_TILE_STYLE = {
    color: 0xfde68a,
    lineWidth: 3,
    armFraction: 0.3,
    outlineColor: 0x000000,
    outlineWidth: 5,
    outlineAlpha: 0.55,
};

/** Brackets the tile the player clicked to inspect (terrain-details panel). Redraws only on change. */
export class SelectedTileRenderer {
    private readonly container: Container = new Container();
    private readonly graphics: Graphics = new Graphics();
    private drawnKey: string | null = null;

    constructor(private readonly gameContainer: Container) {
        this.container.zIndex = Z_SELECTED_TILE;
        this.container.addChild(this.graphics);
        this.gameContainer.addChild(this.container);
    }

    render(tile: TileCoord | null): void {
        const key = tile ? `${tile.col},${tile.row}` : null;
        if (key === this.drawnKey) return;
        this.drawnKey = key;
        this.graphics.clear();
        if (!tile) return;
        const { color, lineWidth, armFraction, outlineColor, outlineWidth, outlineAlpha } = SELECTED_TILE_STYLE;
        const inset = outlineWidth / 2;
        const left = tile.col * CELL_SIZE + inset;
        const top = tile.row * CELL_SIZE + inset;
        const right = (tile.col + 1) * CELL_SIZE - inset;
        const bottom = (tile.row + 1) * CELL_SIZE - inset;
        const arm = CELL_SIZE * armFraction;
        // Each corner: arm along the edge, the corner point, arm down the side.
        const corners: Array<[number, number, number, number]> = [
            [left, top, 1, 1],
            [right, top, -1, 1],
            [left, bottom, 1, -1],
            [right, bottom, -1, -1],
        ];
        const traceCorners = (): void => {
            for (const [x, y, dx, dy] of corners) {
                this.graphics.moveTo(x + dx * arm, y).lineTo(x, y).lineTo(x, y + dy * arm);
            }
        };
        traceCorners();
        this.graphics.stroke({ color: outlineColor, width: outlineWidth, alpha: outlineAlpha, cap: 'square', join: 'miter' });
        traceCorners();
        this.graphics.stroke({ color, width: lineWidth, cap: 'square', join: 'miter' });
    }

    destroy(): void {
        this.gameContainer.removeChild(this.container);
        this.container.destroy({ children: true });
    }
}
