import { Container, Texture } from 'pixi.js';
import { expect, it } from 'vitest';
import type { Doodad } from '../../managers/DoodadManager';
import type { AssetRegistry } from '../AssetRegistry';
import { DoodadRenderer } from './DoodadRenderer';

it('draws doodads in the order they are placed, whichever picture loads first', () => {
    const loaded = new Set<string>();
    const world = new Container();
    const renderer = new DoodadRenderer(world, {
        getDoodadTexture: (id: string) => (loaded.has(id) ? Texture.WHITE : null),
    } as unknown as AssetRegistry);
    const placed = [
        { id: 'floor', defId: 'CourtFloor', col: 0, row: 0 },
        { id: 'throne', defId: 'DarkThrone', col: 8, row: 0 },
    ] as Doodad[];
    loaded.add('DarkThrone');
    renderer.render(placed);
    loaded.add('CourtFloor');
    renderer.render(placed);
    const layer = world.children[0]!;
    layer.sortChildren();
    // The floor is the wider one.
    expect(layer.children.map((sprite) => sprite.width)).toEqual([20 * 40, 4 * 40]);
    renderer.destroy();
});
