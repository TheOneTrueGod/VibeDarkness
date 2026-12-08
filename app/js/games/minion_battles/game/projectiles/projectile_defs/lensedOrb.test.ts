import { describe, expect, it } from 'vitest';
import { LENSED_ORB_LOOK, lensedOrbFrame, type LensedOrbInput } from './lensedOrb';

const base: LensedOrbInput = { worldX: 300, worldY: 200, radius: 40, pullRadius: 80, time: 0.7, pulseAge: null };

describe('lensedOrbFrame', () => {
    it('keeps every speck between the Einstein ring and the pull edge', () => {
        for (const radius of [40, 30, 20]) {
            const f = lensedOrbFrame(LENSED_ORB_LOOK, { ...base, radius, pullRadius: radius + 40 });
            expect(f.specks.length).toBeGreaterThan(0);
            for (const s of f.specks) {
                const d = Math.hypot(s.x, s.y);
                expect(d).toBeLessThanOrEqual(radius + 40 + 1e-9);
                expect(d).toBeGreaterThanOrEqual(f.einsteinRadius - 1e-9);
            }
        }
    });

    it('draws the same specks at the same world spot (they are fixed to the world)', () => {
        const a = lensedOrbFrame(LENSED_ORB_LOOK, base);
        const b = lensedOrbFrame(LENSED_ORB_LOOK, { ...base, time: 3 });
        expect(b.specks).toEqual(a.specks);
        const moved = lensedOrbFrame(LENSED_ORB_LOOK, { ...base, worldX: base.worldX + 7 });
        expect(moved.specks).not.toEqual(a.specks);
    });

    it('shows fewer specks in a smaller pull radius', () => {
        const wide = lensedOrbFrame(LENSED_ORB_LOOK, { ...base, radius: 16.8, pullRadius: 56.8 });
        const narrow = lensedOrbFrame(LENSED_ORB_LOOK, { ...base, radius: 16.8, pullRadius: 36.8 });
        expect(narrow.specks.length).toBeLessThan(wide.specks.length);
    });

    it('sizes the core and ring from the hit radius', () => {
        const f = lensedOrbFrame(LENSED_ORB_LOOK, base);
        expect(f.holeRadius).toBeCloseTo(40 * LENSED_ORB_LOOK.holeShare);
        expect(f.einsteinRadius).toBeCloseTo(40 * LENSED_ORB_LOOK.einsteinShare);
        expect(f.haloRadius).toBeCloseTo(40 * LENSED_ORB_LOOK.haloShare);
    });

    it('drops a tug pulse ring from the pull edge into the core, then clears it', () => {
        expect(lensedOrbFrame(LENSED_ORB_LOOK, base).pulse).toBeNull();
        const start = lensedOrbFrame(LENSED_ORB_LOOK, { ...base, pulseAge: 0 }).pulse;
        const mid = lensedOrbFrame(LENSED_ORB_LOOK, { ...base, pulseAge: LENSED_ORB_LOOK.pulseSeconds / 2 }).pulse;
        expect(start?.radius).toBeCloseTo(80);
        expect(mid!.radius).toBeLessThan(80);
        expect(mid!.radius).toBeGreaterThan(40 * LENSED_ORB_LOOK.holeShare);
        expect(mid!.alpha).toBeLessThan(start!.alpha);
        expect(lensedOrbFrame(LENSED_ORB_LOOK, { ...base, pulseAge: LENSED_ORB_LOOK.pulseSeconds + 0.01 }).pulse).toBeNull();
    });

    it('fades specks in place with speckFade (the linger after the orb vanishes)', () => {
        const full = lensedOrbFrame(LENSED_ORB_LOOK, base);
        const half = lensedOrbFrame(LENSED_ORB_LOOK, { ...base, speckFade: 0.5 });
        expect(half.specks.map((s) => [s.x, s.y])).toEqual(full.specks.map((s) => [s.x, s.y]));
        half.specks.forEach((s, i) => expect(s.alpha).toBeCloseTo(full.specks[i].alpha * 0.5));
        expect(lensedOrbFrame(LENSED_ORB_LOOK, { ...base, speckFade: 0 }).specks).toHaveLength(0);
    });
});
