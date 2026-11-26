import { describe, expect, it } from 'vitest';
import { VORTEX_HEAVY, VORTEX_LIGHT, vortexFrame, vortexPresetAt, type VortexPreset } from './gravityVortex';

/** Every particle at many moments, with how far from the centre it is. */
function sample(p: VortexPreset, radius = 48, casterRadius = 20) {
    const out: { d: number; tone: string; size: number; alpha: number; hole: number }[] = [];
    for (let t = 0; t < 30; t += 0.05) {
        const f = vortexFrame(p, t, radius, casterRadius);
        for (const q of f.particles) out.push({ d: Math.hypot(q.x, q.y), tone: q.tone, size: q.size, alpha: q.alpha, hole: f.holeRadius });
    }
    return out;
}

const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;

describe('gravity vortex model', () => {
    it('intensity blends from the light look (0) to the heavy look (1), clamped', () => {
        expect(vortexPresetAt(0)).toEqual(VORTEX_LIGHT);
        expect(vortexPresetAt(1)).toEqual(VORTEX_HEAVY);
        expect(vortexPresetAt(-3)).toEqual(VORTEX_LIGHT);
        expect(vortexPresetAt(9)).toEqual(VORTEX_HEAVY);
        const mid = vortexPresetAt(0.5);
        expect(mid.particleCount).toBe(Math.round((VORTEX_LIGHT.particleCount + VORTEX_HEAVY.particleCount) / 2));
        expect(mid.sizeMax).toBeCloseTo((VORTEX_LIGHT.sizeMax + VORTEX_HEAVY.sizeMax) / 2);
    });

    it('sizes the hole to 90% of the caster body, whatever the circle radius', () => {
        expect(vortexFrame(VORTEX_LIGHT, 0, 48, 20).holeRadius).toBeCloseTo(18);
        expect(vortexFrame(VORTEX_HEAVY, 0, 80, 30).holeRadius).toBeCloseTo(27);
    });

    it('particles only move inward between respawns, and shrink as they near the hole', () => {
        const p = VORTEX_HEAVY;
        const f0 = vortexFrame(p, 3, 48, 20);
        const f1 = vortexFrame(p, 3.02, 48, 20);
        f0.particles.forEach((q, i) => {
            const r = f1.particles[i]!;
            const d0 = Math.hypot(q.x, q.y);
            const d1 = Math.hypot(r.x, r.y);
            // Same particle unless it has just respawned out at the rim.
            if (d1 < 48 * p.spawnMin * 0.98) expect(d1).toBeLessThanOrEqual(d0 + 1e-6);
        });
        const visible = sample(p).filter((s) => s.alpha > 0.5);
        const outer = visible.filter((s) => s.d > 40).map((s) => s.size);
        const inner = visible.filter((s) => s.d < 26).map((s) => s.size);
        expect(mean(inner)).toBeLessThan(mean(outer) * 0.75);
    });

    it('about a fifth start secondary at the rim, and about a fifth stay primary all the way in', () => {
        const all = sample(VORTEX_HEAVY);
        const rim = all.filter((s) => s.d > 48 * 0.95);
        const rimSecondary = rim.filter((s) => s.tone === 'secondary').length / rim.length;
        expect(rimSecondary).toBeGreaterThan(0.1);
        expect(rimSecondary).toBeLessThan(0.32);
        const nearHole = all.filter((s) => s.d < s.hole + 6);
        const steady = nearHole.filter((s) => s.tone === 'primary').length / nearHole.length;
        expect(steady).toBeGreaterThan(0.1);
        expect(steady).toBeLessThan(0.32);
    });
});
