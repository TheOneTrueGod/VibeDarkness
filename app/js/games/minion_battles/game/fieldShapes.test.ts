import { describe, expect, it } from 'vitest';
import { fieldShapeContains, fieldShapeNudge, rectFieldFromBackEdge, type FieldShape } from './fieldShapes';

const UP = { x: 0, y: -1 };

/** Compares a nudge vector by value (`toEqual` tells 0 from -0). */
function expectVec(actual: { x: number; y: number } | null, x: number, y: number): void {
    expect(actual).not.toBeNull();
    expect(actual!.x).toBeCloseTo(x);
    expect(actual!.y).toBeCloseTo(y);
}

describe('fieldShapes', () => {
    it('rectFieldFromBackEdge centres a base-length rectangle on the anchor and grows longer ones forward', () => {
        const base = rectFieldFromBackEdge({ x: 0, y: 0 }, UP, 100, 100, 60);
        expect(base.centerX).toBeCloseTo(0);
        expect(base.centerY).toBeCloseTo(0);

        const long = rectFieldFromBackEdge({ x: 0, y: 0 }, UP, 100, 200, 60);
        // Back edge stays at y = +50; the front moves from -50 to -150.
        expect(fieldShapeContains(long, 0, 49)).toBe(true);
        expect(fieldShapeContains(long, 0, 51)).toBe(false);
        expect(fieldShapeContains(long, 0, -149)).toBe(true);
        expect(fieldShapeContains(long, 31, 0)).toBe(false);
    });

    it('awayFromAxis pushes sideways from a rectangle length axis, on-axis units to the +across side', () => {
        const rect = rectFieldFromBackEdge({ x: 0, y: 0 }, UP, 100, 100, 100);
        // Facing up (0, -1): +across is (-dirY, dirX) = (1, 0).
        expectVec(fieldShapeNudge(rect, 'awayFromAxis', -10, 20, 20), -20, 0);
        expectVec(fieldShapeNudge(rect, 'awayFromAxis', 10, -20, 20), 20, 0);
        expectVec(fieldShapeNudge(rect, 'awayFromAxis', 0, 5, 20), 20, 0);
    });

    it('towardCentre stops at the centre and awayFromCentre pushes out of a circle', () => {
        const circle: FieldShape = { kind: 'circle', x: 0, y: 0, radius: 50 };
        expectVec(fieldShapeNudge(circle, 'towardCentre', 10, 0, 28), -10, -0);
        expect(fieldShapeNudge(circle, 'towardCentre', 0, 0, 28)).toBeNull();
        expectVec(fieldShapeNudge(circle, 'awayFromCentre', 0, 10, 14), 0, 14);
        // A circle has no axis: awayFromAxis falls back to away from the centre.
        expectVec(fieldShapeNudge(circle, 'awayFromAxis', 0, 10, 14), 0, 14);
        expect(fieldShapeContains(circle, 30, 40)).toBe(true);
        expect(fieldShapeContains(circle, 31, 40)).toBe(false);
    });
});
