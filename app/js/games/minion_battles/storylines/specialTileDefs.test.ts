import { describe, expect, it } from 'vitest';
import { getSpecialTileDef, isSpecialTileHiddenInFog, type SpecialTileDef } from './specialTileDefs';

describe('isSpecialTileHiddenInFog', () => {
    it('keeps crystals drawn on unseen tiles', () => {
        for (const id of ['Crystal', 'DarkCrystal', 'WallCrystal', 'CorruptedCrystal']) {
            expect(isSpecialTileHiddenInFog(getSpecialTileDef(id)), id).toBe(false);
        }
    });

    it('hides a def with no fog flag that is not a visible-in-darkness landmark', () => {
        const def = { id: 'Campfire', image: '' } as SpecialTileDef;
        expect(isSpecialTileHiddenInFog(def)).toBe(true);
    });

    it('lets hiddenInFog override the landmark default', () => {
        const def = { id: 'WallCrystal', image: '', visibleInDarkness: true, hiddenInFog: true } as SpecialTileDef;
        expect(isSpecialTileHiddenInFog(def)).toBe(true);
    });
});
