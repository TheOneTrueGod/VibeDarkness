import { describe, expect, it } from 'vitest';
import { ALL_PLAYER_ITEMS, CORE_ITEM_IDS, getItemDef } from '../../../character_defs/items';
import { coreFrameGlow } from './coreFrame';

const CORE_IDS = ALL_PLAYER_ITEMS.filter((id) => getItemDef(id)!.slots.includes('core'));
const basic = coreFrameGlow([CORE_ITEM_IDS.BasicCore]);

describe('coreFrameGlow', () => {
    it('resolves every core item to a glow of its own, apart from the plain Basic one', () => {
        for (const id of CORE_IDS) {
            const { strength, ...colours } = coreFrameGlow([id]);
            for (const colour of Object.values(colours)) expect(colour).toMatch(/^#[0-9a-f]{6}$/);
            expect(strength).toBeGreaterThan(0);
            if (id !== CORE_ITEM_IDS.BasicCore) expect(coreFrameGlow([id])).not.toEqual(basic);
        }
    });

    it('finds the core among the other equipped items', () => {
        const other = ALL_PLAYER_ITEMS.find((id) => !CORE_IDS.includes(id))!;
        expect(coreFrameGlow([other, CORE_ITEM_IDS.StormCore])).toEqual(coreFrameGlow([CORE_ITEM_IDS.StormCore]));
    });

    it('falls back to the Basic look without a core', () => {
        expect(coreFrameGlow([])).toEqual(basic);
    });
});
