import { describe, expect, it } from 'vitest';
import { Unit } from './Unit';
import { EventBus } from '../EventBus';
import type { TeamId } from '../teams';

function makeUnit(): Unit {
    return new Unit({
        id: 'u1', x: 0, y: 0, hp: 10, maxHp: 10, speed: 100,
        teamId: 'player' as TeamId, ownerId: 'p1', characterId: 'player', name: 'u1',
    });
}

function roundTrip(data: Record<string, unknown>): Unit {
    return Unit.fromJSON(JSON.parse(JSON.stringify(data)) as Record<string, unknown>, new EventBus(), 0);
}

describe('unit ability sources serialization', () => {
    it('survives a toJSON / fromJSON round trip', () => {
        const unit = makeUnit();
        unit.abilitySources = [
            { abilityId: '0103', slot: 'weapon', itemId: '002' },
            { abilityId: '0112', slot: 'weapon', itemId: null },
            { abilityId: '0601', slot: 'utility', itemId: '005' },
        ];
        unit.equippedItemIds = ['004', '002', '005'];
        const restored = roundTrip(unit.toJSON(0));
        expect(restored.abilitySources).toEqual(unit.abilitySources);
        expect(restored.equippedItemIds).toEqual(unit.equippedItemIds);
    });

    it('omits empty fields and loads a save without them as empty', () => {
        const json = makeUnit().toJSON(0);
        expect(json).not.toHaveProperty('abilitySources');
        expect(json).not.toHaveProperty('equippedItemIds');
        const restored = roundTrip(json);
        expect(restored.abilitySources).toEqual([]);
        expect(restored.equippedItemIds).toEqual([]);
    });

    it('drops malformed entries', () => {
        const restored = roundTrip({
            ...makeUnit().toJSON(0),
            abilitySources: [
                null,
                { abilityId: '0103', slot: 'core', itemId: '002' },
                { slot: 'weapon', itemId: '002' },
                { abilityId: '0103', slot: 'weapon', itemId: 2 },
                { abilityId: '0103', slot: 'weapon', itemId: '002' },
            ],
            equippedItemIds: ['004', 7],
        });
        expect(restored.abilitySources).toEqual([{ abilityId: '0103', slot: 'weapon', itemId: '002' }]);
        expect(restored.equippedItemIds).toEqual(['004']);
    });
});
