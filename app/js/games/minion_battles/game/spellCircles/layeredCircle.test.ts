import { describe, expect, it } from 'vitest';
import type { Container, Graphics } from 'pixi.js';
import type { IEffectRenderContext } from '../effect_defs/types';
import { effectDrawsUnderUnits } from '../effect_defs';
import { LAYERED_SPELL_CIRCLE_EFFECT_TYPE, layeredCircleLayers, layeredSpellCircleEffectDef } from '../effect_defs/layeredSpellCircle';
import {
    CIRCLE_LAYER_STACKS,
    circleFrame,
    circlePalette,
    circleShapes,
    getCircleLayer,
    mixColor,
    registerCircleLayer,
    sampleStops,
    type CircleFrameInput,
} from './layeredCircle';
import { SPELL_CIRCLE_STYLE_LIGHT, createSpellCircleEffect, getSpellCircleStyle } from './spellCircles';

const PALETTE = circlePalette(0xeab308, 0xfff7d6);
const CHARGING: CircleFrameInput = { time: 1.3, charge: 0.6, linger: 0, intensity: 0.3, radius: 48, casterRadius: 20 };
const frame = (o: Partial<CircleFrameInput> = {}) => circleFrame({ ...CHARGING, ...o });
/** Lantern tendrils are two strips each (a plume and a core). */
const tendrils = (intensity: number) => circleShapes(['lantern'], frame({ intensity }), PALETTE).ground.filter((s) => s.kind === 'strip').length / 2;

describe('layered spell circle model', () => {
    it('blends numbers by intensity and opens over the start of the charge', () => {
        const f = frame({ intensity: 0.25, charge: 0 });
        expect(f.L(0, 8)).toBe(2);
        expect(f.open).toBe(0);
        expect(frame({ charge: 0.3 }).open).toBe(1);
        expect(frame({ intensity: 9 }).I).toBe(1);
        expect(frame({ radius: 124 }).k).toBe(2);
    });

    it('freezes the cast clock once the cast lands', () => {
        expect(frame({ time: 2, castTime: 1.5, linger: 0 }).tc).toBe(2);
        expect(frame({ time: 2, castTime: 1.5, linger: 0.4 }).tc).toBe(1.5);
    });

    it('Last light shows the dark at every intensity, with more of it the stronger the cast', () => {
        for (const I of [0, 0.1, 0.5, 1]) {
            const s = circleShapes(CIRCLE_LAYER_STACKS.lastLight, frame({ intensity: I }), PALETTE);
            expect(s.ground.length, `ground at ${I}`).toBeGreaterThan(0);
            expect(s.glow.length, `glow at ${I}`).toBeGreaterThan(0);
        }
        expect(tendrils(0)).toBe(5);
        expect(tendrils(1)).toBe(12);
        expect(tendrils(0.5)).toBeGreaterThan(tendrils(0.1));
    });

    it('draws nothing before it opens and fades everything out by the end of the linger', () => {
        const empty = (o: Partial<CircleFrameInput>) => {
            const s = circleShapes(CIRCLE_LAYER_STACKS.lastLight, frame(o), PALETTE);
            return s.ground.length + s.glow.length + s.over.length;
        };
        expect(empty({ charge: 0 })).toBe(0);
        expect(empty({ charge: 1, linger: 1 })).toBe(0);
        expect(empty({ charge: 1, linger: 0.2 })).toBeGreaterThan(0);
    });

    it('is deterministic: the same frame gives the same shapes', () => {
        const a = circleShapes(CIRCLE_LAYER_STACKS.lastLight, frame(), PALETTE);
        const b = circleShapes(CIRCLE_LAYER_STACKS.lastLight, frame(), PALETTE);
        expect(b).toEqual(a);
    });

    it('stacks layers in order, skips unknown ids, and takes registered layers', () => {
        const halo = circleShapes(['halo'], frame(), PALETTE);
        expect(circleShapes(['halo', 'nope'], frame(), PALETTE)).toEqual(halo);
        registerCircleLayer({ id: 'test-dot', name: 'Dot', dark: false, draw: () => ({ ground: [], glow: [], over: [{ kind: 'disc', x: 0, y: 0, r: 1, color: 0, alpha: 1 }] }) });
        expect(getCircleLayer('test-dot')).toBeDefined();
        const over = circleShapes(['halo', 'test-dot'], frame(), PALETTE).over;
        expect(over[over.length - 1]).toMatchObject({ kind: 'disc', r: 1 });
    });

    it('samples gradient stops and mixes colours', () => {
        const stops = [
            { at: 0, color: 0x000000, alpha: 0 },
            { at: 1, color: 0xffffff, alpha: 1 },
        ];
        expect(sampleStops(stops, (s) => s.at, 0.5)).toEqual({ color: 0x808080, alpha: 0.5 });
        expect(sampleStops(stops, (s) => s.at, -1)).toEqual({ color: 0, alpha: 0 });
        expect(sampleStops(stops, (s) => s.at, 2)).toEqual({ color: 0xffffff, alpha: 1 });
        expect(mixColor(0xff0000, 0x0000ff, 0)).toBe(0xff0000);
        expect(PALETTE.light).toBe(mixColor(0xfff7d6, 0xffffff, 0.55));
    });
});

describe('Light spell circle style', () => {
    it('paints the Last light stack with the layered painter, under units, in Gold', () => {
        const style = getSpellCircleStyle(SPELL_CIRCLE_STYLE_LIGHT)!;
        expect(style.effectType).toBe(LAYERED_SPELL_CIRCLE_EFFECT_TYPE);
        expect(style.data).toMatchObject({ layers: CIRCLE_LAYER_STACKS.lastLight, primaryColor: 0xeab308, secondaryColor: 0xfff7d6 });
        expect(effectDrawsUnderUnits(LAYERED_SPELL_CIRCLE_EFFECT_TYPE)).toBe(true);
        expect(layeredCircleLayers({})).toEqual(CIRCLE_LAYER_STACKS.lastLight);
        expect(layeredCircleLayers({ layers: ['halo'] })).toEqual(['halo']);
    });

    it('paints its three buckets while charging and clears them once the linger is over', () => {
        const calls: string[][] = [[], [], []];
        const bucket = (i: number) =>
            new Proxy({} as Record<string, unknown>, {
                get: (_t, name: string) => (..._args: unknown[]) => {
                    calls[i]!.push(name);
                    return undefined;
                },
            }) as unknown as Graphics;
        const visual = { alpha: 1, children: [bucket(0), bucket(1), bucket(2)] } as unknown as Container;
        const effect = createSpellCircleEffect({ id: 'c', x: 0, y: 0, radius: 20 }, { style: SPELL_CIRCLE_STYLE_LIGHT, intensity: 0.3 }, { castSeconds: 1, abilityId: '0805' })!;
        effect.renderUpdate(0.7);
        layeredSpellCircleEffectDef.updateVisual(visual, effect, {} as IEffectRenderContext);
        for (const c of calls) expect(c[0]).toBe('clear');
        expect(calls[0]).toContain('poly');
        expect(calls[1]).toContain('fill');
        for (const c of calls) c.length = 0;
        effect.renderUpdate(5);
        layeredSpellCircleEffectDef.updateVisual(visual, effect, {} as IEffectRenderContext);
        for (const c of calls) expect(c).toEqual(['clear']);
    });
});
