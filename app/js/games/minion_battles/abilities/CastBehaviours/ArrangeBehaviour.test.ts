import { describe, expect, it } from 'vitest';
import type { CastBehaviourRenderContext } from '../castBehaviourTypes';
import { Arrange, type ArrangeConfig, type ArrangePayload } from './ArrangeBehaviour';

const payload: ArrangePayload = {
    moves: [
        { unitId: 'a', fromX: 0, fromY: 0, toX: 100, toY: 0 },
        { unitId: 'b', fromX: 0, fromY: 50, toX: 100, toY: 50, released: true },
    ],
};

const offsetsAt = (hop: ArrangeConfig['hop'], windowProgress: number) =>
    Arrange({ units: () => [], slots: () => [], easing: (t) => t, hop }).getUnitRenderOffsets({
        behaviourPayload: payload,
        windowProgress,
    } as unknown as CastBehaviourRenderContext);

describe('Arrange hop', () => {
    it('raises each moving unit along the arc and sets it down at the end, leaving released units alone', () => {
        const hop = { heightPx: 40, profile: 'arc' } as const;
        expect(offsetsAt(hop, 0.5)).toEqual([{ unitId: 'a', x: 0, y: -40 }]);
        expect(offsetsAt(hop, 0.25)![0]!.y).toBeCloseTo(-30);
        expect(offsetsAt(hop, 1)![0]!.y).toBeCloseTo(0);
    });

    it('keeps units on the ground without a hop', () => {
        expect(offsetsAt(undefined, 0.5)).toBeNull();
    });
});
