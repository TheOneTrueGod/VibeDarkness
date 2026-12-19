import { describe, expect, it } from 'vitest';
import { Unit } from '../../units/Unit';
import { petStateOf } from '../../units/components/petComponent';
import { computeUnitZIndex } from './unitDrawLayers';

function mk(id: string): Unit {
    return new Unit({ id, x: 0, y: 0, hp: 10, maxHp: 10, speed: 100, teamId: 'player', ownerId: 'p1', characterId: 'hero', name: id });
}

describe('computeUnitZIndex', () => {
    it('draws a pet above a player unit, and a raised player above a resting pet', () => {
        const player = mk('p');
        const pet = mk('pet');
        petStateOf(pet).ownerUnitId = player.id;
        const flat = { raised: false, drawnAboveGrabPartner: false };
        expect(computeUnitZIndex(pet, flat)).toBeGreaterThan(computeUnitZIndex(player, flat));
        expect(computeUnitZIndex(player, { ...flat, raised: true })).toBeGreaterThan(computeUnitZIndex(pet, flat));
    });
});
