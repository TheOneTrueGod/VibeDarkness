import { describe, expect, it } from 'vitest';
import { spotBeyond, type BeyondSpec } from './spotBeyond';
import type { Point } from './strikeShapes';

const SPEC: BeyondSpec = { nearPx: 120, farPx: 240, roomPx: 15, apartPx: 100 };
const FROM = { x: 0, y: 500 };
const TARGET = { x: 300, y: 500 };
const WANT = { turn: 0, distancePx: 200 };
const open = (isOpen: (x: number, y: number) => boolean) => ({ isPassable: isOpen });
const apart = (a: Point, b: Point): number => Math.hypot(a.x - b.x, a.y - b.y);

describe('spotBeyond', () => {
    it('is behind the target, turned as wanted', () => {
        expect(spotBeyond(null, FROM, TARGET, WANT, SPEC)).toEqual({ x: 500, y: 500 });
        const turned = spotBeyond(null, FROM, TARGET, { ...WANT, turn: Math.PI / 2 }, SPEC);
        expect(turned.x).toBeCloseTo(300);
        expect(turned.y).toBeCloseTo(700);
    });

    it('comes nearer before it goes to another side', () => {
        const spot = spotBeyond(open((x) => x < 460), FROM, TARGET, WANT, SPEC);
        expect(spot.y).toBe(500);
        expect(spot.x).toBeLessThan(460);
        expect(apart(spot, TARGET)).toBeGreaterThanOrEqual(SPEC.nearPx);
    });

    it('goes round a target with its back to a wall, and never behind that wall', () => {
        for (const wallTo of [360, Infinity]) {
            const spot = spotBeyond(open((x) => x < 330 || x > wallTo), FROM, TARGET, WANT, SPEC);
            expect(spot.x).toBeLessThan(330);
            expect(apart(spot, TARGET)).toBeCloseTo(200);
        }
    });

    it('keeps away from the others, if it can', () => {
        const first = spotBeyond(null, FROM, TARGET, WANT, SPEC);
        const second = spotBeyond(null, FROM, TARGET, WANT, SPEC, [first]);
        expect(apart(first, second)).toBeGreaterThanOrEqual(SPEC.apartPx);
        // One open spot only.
        const only = spotBeyond(open((x, y) => Math.abs(y - 500) < 16 && x < 440 && x > 280), FROM, TARGET, WANT, SPEC, [{ x: 420, y: 500 }]);
        expect(only).toEqual({ x: 420, y: 500 });
    });
});
