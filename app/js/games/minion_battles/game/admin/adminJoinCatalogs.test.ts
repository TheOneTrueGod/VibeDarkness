import { describe, expect, it } from 'vitest';
import { buildAdminCharacterSnapshot } from './adminCharacterSnapshot';
import { getAdminSummonCatalog } from './adminSummonCatalog';
import { getEnemyUnitDefIds } from '../units/unit_defs/unitDef';

describe('buildAdminCharacterSnapshot', () => {
    it('copies fields without sharing references', () => {
        const data = {
            id: 'c1',
            name: 'Hero',
            portraitId: 'p1',
            equipment: ['sword', 'shield'],
            researchTrees: { core: ['a', 'b'] },
            researchNodeLevels: { core: { a: 2 } },
        };
        const snap = buildAdminCharacterSnapshot(data, ['reactions']);
        expect(snap).toEqual({
            characterId: 'c1',
            name: 'Hero',
            portraitId: 'p1',
            equippedItemIds: ['sword', 'shield'],
            researchTrees: { core: ['a', 'b'] },
            researchNodeLevels: { core: { a: 2 } },
            knowledgeKeys: ['reactions'],
        });
        expect(snap.equippedItemIds).not.toBe(data.equipment);
        expect(snap.researchTrees.core).not.toBe(data.researchTrees.core);
        expect(snap.researchNodeLevels!.core).not.toBe(data.researchNodeLevels.core);
    });

    it('fills defaults', () => {
        const snap = buildAdminCharacterSnapshot({ id: 'c2', portraitId: 'p', equipment: [] });
        expect(snap.name).toBe('Admin');
        expect(snap.researchTrees).toEqual({});
        expect(snap.researchNodeLevels).toBeUndefined();
        expect(snap.knowledgeKeys).toBeUndefined();
    });
});

describe('getAdminSummonCatalog', () => {
    it('lists only known enemy defs, bosses first', () => {
        const catalog = getAdminSummonCatalog();
        const known = new Set<string>(getEnemyUnitDefIds());
        expect(catalog.length).toBeGreaterThan(0);
        expect(catalog.every((e) => known.has(e.characterId))).toBe(true);
        expect(catalog[0].isBoss).toBe(true);
        const firstNonBoss = catalog.findIndex((e) => !e.isBoss);
        if (firstNonBoss >= 0) expect(catalog.slice(firstNonBoss).some((e) => e.isBoss)).toBe(false);
    });
});
