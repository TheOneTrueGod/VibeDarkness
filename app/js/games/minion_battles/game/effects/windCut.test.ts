import { describe, expect, it } from 'vitest';
import {
    WIND_CUT_EFFECT_TYPE,
    WIND_CUT_FADE_SEC,
    WIND_CUT_PRESETS,
    WIND_SCATTER_EFFECT_TYPE,
    createWindCut,
    createWindCutBreeze,
    createWindScatter,
    windCutColors,
    WIND_CUT_ARC_OUTER_BIAS,
    windCutOuterRadius,
    windCutHeadAngle,
    windCutPose,
    windCutTailAngle,
    windCutTotalSec,
    type WindCutSpec,
} from './windCut';
import { BREEZE_LINE_EFFECT_TYPE } from './breezeLines';
import { moteRng } from './motes';
import { effectDefRegistry } from '../effect_defs/index';

const colors = windCutColors();

function spec(preset: ReturnType<typeof WIND_CUT_PRESETS.galeArc>): WindCutSpec {
    return { ...preset, facing: 0, colors };
}

describe('windCutPose', () => {
    it('moves an arc head from fromDeg to toDeg over the duration', () => {
        const s = spec(WIND_CUT_PRESETS.galeArc(46, 150));
        const start = windCutPose(s, 0);
        const end = windCutPose(s, s.durationSec);
        expect(start.headDeg).toBeCloseTo(-75);
        expect(end.headDeg).toBeCloseTo(75);
        const mid = windCutPose(s, s.durationSec / 2).headDeg;
        expect(mid).toBeGreaterThan(-75);
        expect(mid).toBeLessThan(75);
    });

    it('runs a mirrored Gale arc the other way', () => {
        const s = spec(WIND_CUT_PRESETS.galeArc(46, 150, true));
        expect(windCutPose(s, 0).headDeg).toBeCloseTo(75);
        expect(windCutPose(s, s.durationSec).headDeg).toBeCloseTo(-75);
    });

    it('covers 360 degrees per turn for a spin', () => {
        const one = spec(WIND_CUT_PRESETS.cycloneSpin(48));
        expect(Math.abs(windCutPose(one, one.durationSec).headDeg - windCutPose(one, 0).headDeg)).toBeCloseTo(360);
        const two: WindCutSpec = { ...one, sweep: { kind: 'spin', fromDeg: 0, turns: 2 } };
        expect(Math.abs(windCutPose(two, two.durationSec).headDeg - windCutPose(two, 0).headDeg)).toBeCloseTo(720);
    });

    it('fades to nothing after the duration plus the fade and scar', () => {
        const arc = spec(WIND_CUT_PRESETS.galeArc(46));
        expect(windCutPose(arc, arc.durationSec).alpha).toBe(1);
        expect(windCutPose(arc, arc.durationSec + WIND_CUT_FADE_SEC).alpha).toBeCloseTo(0);
        expect(windCutPose(arc, windCutTotalSec(arc) + 0.01).alpha).toBe(0);

        const stroke = spec(WIND_CUT_PRESETS.crossCut(40)[0]);
        expect(windCutPose(stroke, stroke.durationSec + 0.1).scarAlpha).toBeGreaterThan(0);
        const end = stroke.durationSec + (stroke.scarSec ?? 0) + 0.01;
        expect(windCutPose(stroke, end).alpha).toBe(0);
        expect(windCutPose(stroke, end).scarAlpha).toBe(0);
    });

    it('measures the outside of a spin as the centreline plus the outward share of the width', () => {
        const s = spec(WIND_CUT_PRESETS.cycloneSpin(48));
        expect(windCutOuterRadius(s)).toBeCloseTo(s.radiusPx + s.widthPx * WIND_CUT_ARC_OUTER_BIAS);
    });

    it('keeps the tail at or behind the head', () => {
        const s = spec(WIND_CUT_PRESETS.cycloneSpin(48, 2));
        for (let t = 0; t <= s.durationSec; t += 0.05) {
            expect(windCutTailAngle(s, t)).toBeLessThanOrEqual(windCutHeadAngle(s, t) + 1e-9);
        }
    });

    it('never has the tail ahead of the head', () => {
        const s = spec(WIND_CUT_PRESETS.cycloneSpin(48));
        for (let t = 0; t <= 0.7; t += 0.02) {
            const p = windCutPose(s, t);
            expect(p.tailU).toBeLessThanOrEqual(p.headU + 1e-9);
        }
    });
});

describe('wind cut effects', () => {
    it('builds a cut effect that lasts the whole sweep and fade, with a follow id', () => {
        const s = spec(WIND_CUT_PRESETS.galeArc(46));
        const fx = createWindCut(10, 20, s, { followUnitId: 'u1' });
        expect(fx.effectType).toBe(WIND_CUT_EFFECT_TYPE);
        expect(fx.duration).toBeCloseTo(windCutTotalSec(s));
        expect(fx.effectData.followUnitId).toBe('u1');
    });

    it('delays the second stroke of a Cross cut', () => {
        const [a, b] = WIND_CUT_PRESETS.crossCut(40);
        expect(createWindCut(0, 0, spec(a)).delay).toBeUndefined();
        expect(createWindCut(0, 0, spec(b)).delay).toBeGreaterThan(0);
    });

    it('sheds breeze lines timed to the head', () => {
        const s = spec(WIND_CUT_PRESETS.galeArc(46));
        const lines = createWindCutBreeze(0, 0, s, moteRng(1), 6);
        expect(lines).toHaveLength(6);
        expect(lines.every((l) => l.effectType === BREEZE_LINE_EFFECT_TYPE)).toBe(true);
        expect(lines[5].delay ?? 0).toBeGreaterThan(lines[0].delay ?? 0);
    });

    it('builds a deterministic blade scatter', () => {
        const a = createWindScatter(100, 50, 0.5, colors);
        const b = createWindScatter(100, 50, 0.5, colors);
        expect(a.effectType).toBe(WIND_SCATTER_EFFECT_TYPE);
        expect(a.effectData).toEqual(b.effectData);
        expect((a.effectData.pieces as unknown[]).length).toBe(10);
    });

    it('registers painters for WindCut, WindScatter and BreezeLine', () => {
        expect(effectDefRegistry[WIND_CUT_EFFECT_TYPE]).toBeDefined();
        expect(effectDefRegistry[WIND_SCATTER_EFFECT_TYPE]).toBeDefined();
        expect(effectDefRegistry[BREEZE_LINE_EFFECT_TYPE]).toBeDefined();
    });
});
