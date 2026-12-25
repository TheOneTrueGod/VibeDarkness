import { describe, expect, it } from 'vitest';
import { clipToRect, isInStrikeShape, strikeShapeAt, strikeShapeCentre, strikeShapeOutline, strikeShapesTouch, type StrikeShape } from './strikeShapes';
import { sliceAt, sliceShape } from '../game/arenas/areaSections';

/** Even-odd point in polygon, to compare the drawn outline with the hit test. */
function insidePolygon(points: { x: number; y: number }[], x: number, y: number): boolean {
    let inside = false;
    for (let i = 0, j = points.length - 1; i < points.length; j = i++) {
        const a = points[i]!;
        const b = points[j]!;
        if (a.y > y !== b.y > y && x < ((b.x - a.x) * (y - a.y)) / (b.y - a.y) + a.x) inside = !inside;
    }
    return inside;
}

const SHAPES: Record<string, StrikeShape> = {
    circle: { kind: 'circle', x: 200, y: 200, r: 70 },
    ring: { kind: 'ring', x: 200, y: 200, r0: 60, r1: 150 },
    lane: { kind: 'lane', x0: 60, y0: 90, x1: 330, y1: 280, width: 80 },
    sector: { kind: 'sector', x: 200, y: 200, r0: 50, r1: 160, from: 2.6, to: 4.4 },
    wedge: { kind: 'sector', x: 200, y: 200, r0: 0, r1: 160, from: -0.5, to: 1.6 },
};

describe('strike shapes', () => {
    it.each(Object.entries(SHAPES))('draws a %s where it hits', (_name, shape) => {
        const outline = strikeShapeOutline(shape);
        let compared = 0;
        for (let x = 3; x < 400; x += 11) {
            for (let y = 3; y < 400; y += 11) {
                // Points within a few px of the edge are left out: an arc is drawn as short straight lines.
                if (isInStrikeShape(shape, x, y, 3) !== isInStrikeShape(shape, x, y, -3)) continue;
                expect(insidePolygon(outline, x, y), `${x},${y}`).toBe(isInStrikeShape(shape, x, y));
                compared++;
            }
        }
        expect(compared).toBeGreaterThan(700);
    });

    it('counts a body that only reaches over the edge, scaled by bodyShare', () => {
        const unit = { x: 285, y: 200, radius: 20 };
        expect(strikeShapesTouch([SHAPES.circle!], unit)).toBe(true);
        expect(strikeShapesTouch([SHAPES.circle!], unit, 0.5)).toBe(false);
    });

    it('reaches a body over the straight edge of a slice, but not over its missing middle', () => {
        const slice: StrikeShape = { kind: 'sector', x: 0, y: 0, r0: 50, r1: 150, from: 0, to: 1 };
        expect(isInStrikeShape(slice, 100, -10, 12)).toBe(true);
        expect(isInStrikeShape(slice, 100, -20, 12)).toBe(false);
        expect(isInStrikeShape(slice, 20, 5, 12)).toBe(false);
    });

    it('fills in from nothing to the whole shape', () => {
        for (const shape of Object.values(SHAPES)) expect(strikeShapeAt(shape, 1)).toEqual(shape);
        const half = strikeShapeAt(SHAPES.ring!, 0.5);
        expect(isInStrikeShape(half, 200 + 80, 200)).toBe(true);
        expect(isInStrikeShape(half, 200 + 130, 200)).toBe(false);
    });

    it('trims an outline to a rectangle', () => {
        const rect = { x: 180, y: 0, w: 400, h: 400 };
        const trimmed = clipToRect(strikeShapeOutline(SHAPES.circle!), rect);
        expect(Math.min(...trimmed.map((p) => p.x))).toBeCloseTo(180);
        expect(insidePolygon(trimmed, 230, 200)).toBe(true);
        expect(insidePolygon(trimmed, 150, 200)).toBe(false);
    });
});

describe('area sections', () => {
    it('finds the slice a point is in, and its shape holds that point', () => {
        const sections = { slices: 3, turn: -Math.PI / 2 };
        const centre = { x: 400, y: 400 };
        for (let slice = 0; slice < 3; slice++) {
            const shape = sliceShape(sections, centre, slice, 0, 300);
            const middle = strikeShapeCentre(shape);
            expect(sliceAt(sections, centre, middle.x, middle.y)).toBe(slice);
            for (let other = 0; other < 3; other++) {
                expect(isInStrikeShape(sliceShape(sections, centre, other, 0, 300), middle.x, middle.y)).toBe(other === slice);
            }
        }
    });
});
