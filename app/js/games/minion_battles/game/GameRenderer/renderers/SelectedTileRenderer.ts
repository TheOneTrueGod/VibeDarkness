import { Container, Graphics } from 'pixi.js';
import { CELL_SIZE } from '../../../terrain/TerrainGrid';
import type { TileCoord } from '../../../abilities/tileAreaHelpers';

/** Above terrain, darkness (5) and special tiles (6); below move targets (7) and units (10). */
const Z_SELECTED_TILE = 6.5;

/** Thin bright border with a faint fill: marks the inspected tile without hiding its terrain. */
const SELECTED_TILE_STYLE = { color: 0xfde68a, lineWidth: 2, fillAlpha: 0.12, strokeAlpha: 0.9 };

/** Highlights the tile the player clicked to inspect (terrain-details panel). Redraws only on change. */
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
        const { color, lineWidth, fillAlpha, strokeAlpha } = SELECTED_TILE_STYLE;
        const inset = lineWidth / 2;
        this.graphics
            .rect(tile.col * CELL_SIZE, tile.row * CELL_SIZE, CELL_SIZE, CELL_SIZE)
            .fill({ color, alpha: fillAlpha })
            .rect(tile.col * CELL_SIZE + inset, tile.row * CELL_SIZE + inset, CELL_SIZE - lineWidth, CELL_SIZE - lineWidth)
            .stroke({ color, width: lineWidth, alpha: strokeAlpha });
    }

    destroy(): void {
        this.gameContainer.removeChild(this.container);
        this.container.destroy({ children: true });
    }
}
