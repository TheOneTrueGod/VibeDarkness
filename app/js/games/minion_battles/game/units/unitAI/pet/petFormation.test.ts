import { describe, expect, it } from 'vitest';
import { resolveFormationSlot } from './petFormation';
import type { PetFollowFormation } from '../../pet_defs/petDef';

const ARC: PetFollowFormation = { kind: 'trailingArc', distance: 50, arcDegrees: 90, slotTolerance: 10 };

describe('trailingArc pet formation', () => {
    it('puts a lone pet straight behind the way the owner last walked', () => {
        const slot = resolveFormationSlot({ x: 100, y: 100, lastMoveHeading: { x: 1, y: 0 } }, ARC, 0, 1);
        expect(slot.x).toBeCloseTo(50);
        expect(slot.y).toBeCloseTo(100);
    });

    it('fans three pets evenly over the arc behind, all at the formation distance', () => {
        const owner = { x: 0, y: 0, lastMoveHeading: { x: 0, y: 1 } };
        const slots = [0, 1, 2].map((i) => resolveFormationSlot(owner, ARC, i, 3));
        for (const s of slots) {
            expect(Math.hypot(s.x, s.y)).toBeCloseTo(ARC.distance);
            // Walking down the screen: every slot is above (behind) the owner.
            expect(s.y).toBeLessThan(0);
        }
        // Middle slot straight behind; the outer two mirror each other 45 degrees either side.
        expect(slots[1]!.x).toBeCloseTo(0);
        expect(slots[0]!.x).toBeCloseTo(-slots[2]!.x);
        expect(Math.abs(slots[0]!.x)).toBeCloseTo(ARC.distance * Math.sin(Math.PI / 4));
    });

    it('trails below an owner that has never walked', () => {
        const slot = resolveFormationSlot({ x: 0, y: 0, lastMoveHeading: null }, ARC, 0, 1);
        expect(slot.y).toBeCloseTo(ARC.distance);
    });
});
