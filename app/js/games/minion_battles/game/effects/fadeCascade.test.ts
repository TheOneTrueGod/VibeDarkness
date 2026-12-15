import { describe, expect, it } from 'vitest';
import type { Effect } from './Effect';
import { bandAcrossSwing, spawnArcCascade, spawnBandCascade, type FadeCascadeStyle } from './fadeCascade';
import { ARC_SEGMENT_EFFECT_TYPE } from '../effect_defs/arcSegmentEffects';
import { POLYGON_FADE_EFFECT_TYPE } from '../effect_defs/polygonFadeEffects';
import { perpendicularSwingHitbox } from '../../hitboxes';

const STYLE: FadeCascadeStyle = {
    segments: 4,
    sweepSeconds: 0.06,
    segmentLifetime: 0.1,
    visual: { colorFrom: 0x112233, colorTo: 0x445566 },
};

function collect(spawn: (engine: { addEffect(e: Effect): void }) => void): Effect[] {
    const effects: Effect[] = [];
    spawn({ addEffect: (e) => effects.push(e) });
    return effects;
}

function expectStaggered(effects: Effect[]): void {
    const delays = effects.map((e) => e.delay ?? 0);
    expect(delays[0]).toBe(0);
    expect(delays[delays.length - 1]).toBeCloseTo(STYLE.sweepSeconds);
    for (let i = 1; i < delays.length; i++) expect(delays[i]!).toBeGreaterThan(delays[i - 1]!);
    expect(effects.every((e) => e.duration === STYLE.segmentLifetime)).toBe(true);
}

/** World-space corners of a band section. */
function corners(effect: Effect): { x: number; y: number }[] {
    const pts = effect.effectData.points as number[];
    const out: { x: number; y: number }[] = [];
    for (let i = 0; i < pts.length; i += 2) out.push({ x: effect.x + pts[i]!, y: effect.y + pts[i + 1]! });
    return out;
}

describe('spawnArcCascade', () => {
    it('lays adjoining staggered segments across the whole arc', () => {
        const effects = collect((engine) => spawnArcCascade(
            engine, { x: 0, y: 0, innerRadius: 10, outerRadius: 40, startAngle: 1, sweepAngle: -1 }, STYLE,
        ));
        expect(effects).toHaveLength(STYLE.segments);
        expect(effects.every((e) => e.effectType === ARC_SEGMENT_EFFECT_TYPE)).toBe(true);
        const sweeps = effects.map((e) => e.effectData.sweepAngle as number);
        expect(sweeps.reduce((a, b) => a + b, 0)).toBeCloseTo(-1);
        expectStaggered(effects);
    });
});

describe('spawnBandCascade', () => {
    it('fills a swing\'s hitbox bar, left end to right end, in staggered sections that stay inside it', () => {
        const hitbox = perpendicularSwingHitbox(30, 60, 14, 3);
        const caster = { x: 100, y: 100 };
        // Aim straight down the screen: the bar lies across it.
        const ep = hitbox.getEndpoints(caster, 100, 300);
        const effects = collect((engine) => spawnBandCascade(engine, bandAcrossSwing(ep, hitbox.thickness), STYLE));
        expect(effects).toHaveLength(STYLE.segments);
        expect(effects.every((e) => e.effectType === POLYGON_FADE_EFFECT_TYPE)).toBe(true);
        expectStaggered(effects);

        // Bar runs along x (aim is along y): every corner is within the bar's length and thickness.
        const minX = Math.min(ep.leftX, ep.rightX);
        const maxX = Math.max(ep.leftX, ep.rightX);
        for (const effect of effects) {
            for (const p of corners(effect)) {
                expect(p.x).toBeGreaterThanOrEqual(minX - 1e-6);
                expect(p.x).toBeLessThanOrEqual(maxX + 1e-6);
                expect(Math.abs(p.y - ep.centerY)).toBeLessThanOrEqual(hitbox.thickness / 2 + 1e-6);
            }
        }
        // First section starts at the left end; sections march toward the right end.
        const distFromLeft = effects.map((e) => Math.hypot(e.x - ep.leftX, e.y - ep.leftY));
        for (let i = 1; i < distFromLeft.length; i++) expect(distFromLeft[i]!).toBeGreaterThan(distFromLeft[i - 1]!);
    });
});
