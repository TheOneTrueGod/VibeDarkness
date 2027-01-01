import { Container, Sprite } from 'pixi.js';
import { CELL_SIZE } from '../../../terrain/TerrainGrid';
import { doodadAlphaAt, getDoodadDef } from '../../doodads/doodadDefs';
import { doodadFootprintSize, type Doodad } from '../../managers/DoodadManager';
import type { AssetRegistry } from '../AssetRegistry';

/** Just above the terrain (0) and crystal auras (2), under the darkness overlay (5) and special tiles (6). */
const Z_DOODADS = 3;

/** Map doodads: one sprite per doodad, stretched over its cells; removed as the doodad goes. */
export class DoodadRenderer {
    /** Sorted: a sprite is made once its picture has loaded, and has to end up in its place in the list all the same. */
    private container = new Container({ sortableChildren: true });
    private sprites = new Map<string, Sprite>();

    constructor(gameContainer: Container, private readonly assets: AssetRegistry) {
        this.container.zIndex = Z_DOODADS;
        this.container.eventMode = 'none';
        gameContainer.addChild(this.container);
    }

    setLayerVisible(visible: boolean): void {
        this.container.visible = visible;
    }

    render(doodads: readonly Doodad[]): void {
        const live = new Set<string>();
        const nowSeconds = performance.now() / 1000;
        for (const [order, d] of doodads.entries()) {
            live.add(d.id);
            const def = getDoodadDef(d.defId);
            const drawn = this.sprites.get(d.id);
            if (drawn) {
                if (drawn.zIndex !== order) drawn.zIndex = order;
                if (def?.pulseSeconds) drawn.alpha = doodadAlphaAt(def, nowSeconds);
                continue;
            }
            const texture = this.assets.getDoodadTexture(d.defId);
            if (!def || !texture) continue; // Texture still loading: try again next frame.
            const sprite = new Sprite(texture);
            // Rotate about the middle of the (rotated) footprint, then apply the fractional offset.
            const size = doodadFootprintSize(d, def);
            sprite.anchor.set(0.5);
            sprite.x = (d.col + size.cols / 2 + (d.offset?.cols ?? 0)) * CELL_SIZE;
            sprite.y = (d.row + size.rows / 2 + (d.offset?.rows ?? 0)) * CELL_SIZE;
            sprite.rotation = ((d.rotation ?? 0) * Math.PI) / 180;
            sprite.width = def.cols * CELL_SIZE;
            sprite.height = def.rows * CELL_SIZE;
            sprite.alpha = doodadAlphaAt(def, nowSeconds);
            sprite.zIndex = order;
            this.sprites.set(d.id, sprite);
            this.container.addChild(sprite);
        }
        for (const [id, sprite] of this.sprites) {
            if (live.has(id)) continue;
            sprite.destroy();
            this.sprites.delete(id);
        }
    }

    destroy(): void {
        for (const sprite of this.sprites.values()) sprite.destroy();
        this.sprites.clear();
        this.container.destroy();
    }
}
