import { describe, expect, it } from 'vitest';
import { spotBeside } from './standBeside';

const TARGET = { x: 500, y: 500 };
const BODY = { x: 100, y: 500, radius: 30 };
const terrain = (isWall: (x: number, y: number) => boolean) => ({ isPassable: (x: number, y: number) => !isWall(x, y) });
const far = ({ x, y }: { x: number; y: number }): number => Math.hypot(x - TARGET.x, y - TARGET.y);

describe('spotBeside', () => {
    it('is on the side the body comes from', () => {
        for (const ground of [null, terrain(() => false)]) {
            const spot = spotBeside(ground, BODY, TARGET, 90);
            expect(spot.x).toBeCloseTo(410);
            expect(spot.y).toBeCloseTo(500);
        }
    });

    it('goes round to open floor, with room for the whole body', () => {
        const spot = spotBeside(terrain((x) => x < 430), BODY, TARGET, 90);
        expect(far(spot)).toBeCloseTo(90);
        expect(spot.x - BODY.radius).toBeGreaterThanOrEqual(430);
    });

    it('has no wall between it and the target', () => {
        // Thin enough to stand behind.
        const spot = spotBeside(terrain((x) => x > 455 && x < 465), { ...BODY, radius: 10 }, TARGET, 90);
        expect(spot.x).toBeGreaterThan(465);
    });

    it('is on that side all the same when there is room nowhere', () => {
        expect(spotBeside(terrain(() => true), BODY, TARGET, 90).x).toBeCloseTo(410);
    });
});
