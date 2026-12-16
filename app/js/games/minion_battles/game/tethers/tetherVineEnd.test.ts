/**
 * Stem vine drawn to a stalk tip: `tetherVinePoints` with an `end` curves in lined up with the stalk, without one it
 * is the old straight swaying line; `stalkVineEnd` is the join maths `TetherRenderer` uses.
 */
import { describe, expect, it } from 'vitest';
// Loads the full unit/ability registry first: importing TetherRenderer cold trips a registration import cycle.
import '../../testing/harness/buildTinyBattleEngine';
import { TETHER_SEGMENTS, TETHER_SWAY_AMPLITUDE, tetherSwayPhase, tetherVinePoints } from './tether';
import { stalkVineEnd } from '../GameRenderer/renderers/TetherRenderer';

const SEG = { ax: 0, ay: 0, bx: 200, by: 0, childId: 'snap_1' };

/** The straight vine as drawn before `end` existed (the pinned reference for the no-`end` path). */
function straightVine(seg: typeof SEG, timeSec: number, segments: number): { x: number; y: number }[] {
    const dx = seg.bx - seg.ax;
    const dy = seg.by - seg.ay;
    const len = Math.hypot(dx, dy) || 1;
    const waves = Math.max(1, Math.min(4, len / 90));
    const phase = tetherSwayPhase(seg.childId);
    const out: { x: number; y: number }[] = [];
    for (let i = 0; i <= segments; i++) {
        const t = i / segments;
        const offset = Math.sin(t * Math.PI * 2 * waves - timeSec * 2.4 + phase) * TETHER_SWAY_AMPLITUDE * Math.sin(Math.PI * t);
        out.push({ x: seg.ax + dx * t + (-dy / len) * offset, y: seg.ay + dy * t + (dx / len) * offset });
    }
    return out;
}

describe('tetherVinePoints with an end', () => {
    // The stalk points down the screen (+y) out of the head, so the vine must arrive heading up (-y).
    const END = { dirX: 0, dirY: 1, leadPx: 60 };

    it('starts at the parent end and finishes at the stalk tip', () => {
        for (const time of [0, 0.7, 3.1]) {
            const pts = tetherVinePoints(SEG, time, TETHER_SEGMENTS, END);
            expect(pts).toHaveLength(TETHER_SEGMENTS + 1);
            expect(pts[0]!.x).toBeCloseTo(SEG.ax, 6);
            expect(pts[0]!.y).toBeCloseTo(SEG.ay, 6);
            expect(pts[TETHER_SEGMENTS]!.x).toBeCloseTo(SEG.bx, 6);
            expect(pts[TETHER_SEGMENTS]!.y).toBeCloseTo(SEG.by, 6);
        }
    });

    it('comes into the stalk tip along -dir', () => {
        const segments = 48;
        for (const time of [0, 0.4, 1.3, 2.2]) {
            const pts = tetherVinePoints(SEG, time, segments, END);
            const a = pts[segments - 1]!;
            const b = pts[segments]!;
            const len = Math.hypot(b.x - a.x, b.y - a.y);
            const along = ((b.x - a.x) * -END.dirX + (b.y - a.y) * -END.dirY) / len;
            expect(along).toBeGreaterThan(0.98);
        }
    });

    it('bends away from the straight line toward the stalk side', () => {
        const pts = tetherVinePoints(SEG, 0, 24, END);
        // c2 sits below the child (+y), so the middle-to-late curve sags to +y well past the sway amplitude.
        const sag = Math.max(...pts.map((p) => p.y));
        expect(sag).toBeGreaterThan(TETHER_SWAY_AMPLITUDE);
    });
});

describe('tetherVinePoints without an end', () => {
    it('is the straight swaying line, unchanged', () => {
        for (const time of [0, 0.5, 2.75]) {
            const got = tetherVinePoints(SEG, time);
            const want = straightVine(SEG, time, TETHER_SEGMENTS);
            expect(got).toHaveLength(want.length);
            got.forEach((p, i) => {
                expect(p.x).toBeCloseTo(want[i]!.x, 9);
                expect(p.y).toBeCloseTo(want[i]!.y, 9);
            });
            expect(tetherVinePoints(SEG, time, TETHER_SEGMENTS, undefined)).toEqual(got);
        }
    });
});

describe('stalkVineEnd', () => {
    const child = { x: 100, y: 100, radius: 22 };

    it('ends the vine stemJoin art units behind the head and leads out along the stalk', () => {
        const aim = 0; // facing +x, so the stalk points -x
        const got = stalkVineEnd({ ax: 100, ay: 300 }, child, 16, aim)!;
        expect(got.x).toBeCloseTo(84, 6);
        expect(got.y).toBeCloseTo(100, 6);
        expect(got.end.dirX).toBeCloseTo(-1, 6);
        expect(got.end.dirY).toBeCloseTo(0, 6);
        // Lead: 40% of the vine's length, capped at three radii.
        const len = Math.hypot(84 - 100, 100 - 300);
        expect(got.end.leadPx).toBeCloseTo(Math.min(len * 0.4, 66), 6);
    });

    it('scales the join with the unit radius and is null without a stalk or an aim', () => {
        const big = stalkVineEnd({ ax: 0, ay: 0 }, { x: 0, y: 0, radius: 44 }, 16, Math.PI / 2)!;
        expect(big.y).toBeCloseTo(-32, 6);
        expect(stalkVineEnd({ ax: 0, ay: 0 }, child, undefined, 0)).toBeNull();
        expect(stalkVineEnd({ ax: 0, ay: 0 }, child, 16, null)).toBeNull();
    });
});
