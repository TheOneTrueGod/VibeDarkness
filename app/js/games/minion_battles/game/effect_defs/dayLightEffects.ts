/**
 * Victim sear puff when DayLight damages a dark creature.
 */

import { Container, Graphics } from 'pixi.js';
import type { Effect } from '../effects/Effect';
import type { IEffectDef } from './types';
import { drawRingBursts, type RingPulseSpec } from './helpers';
import { DAYLIGHT_DAMAGE_NUMBER_COLOR } from '../lighting/dayLightVfx';

export const DAYLIGHT_SEAR_EFFECT_TYPE = 'DayLightSear';

const SEAR_CORE = 0xfff4a3;
const SEAR_RING_INNER = 0xfff8c8;

export const daylightSearEffectDef: IEffectDef = {
    createVisual(_effect: Effect): Container {
        return new Graphics();
    },
    updateVisual(visual: Container, effect: Effect): void {
        const g = visual as Graphics;
        g.clear();
        const p = effect.progress;
        const fade = p < 0.2 ? p / 0.2 : p > 0.65 ? Math.max(0, (1 - p) / 0.35) : 1;
        const base = effect.effectRadius ?? 14;
        const radius = base * (0.7 + p * 0.9);
        g.circle(0, 0, radius * 1.15);
        g.fill({ color: SEAR_CORE, alpha: fade * 0.22 });
        const rings: RingPulseSpec[] = [
            { delay: 0, startRadius: radius * 0.35, endRadius: radius * 1.05, width: 1.5, opacityMul: 1 },
            { delay: 0.12, startRadius: radius * 0.25, endRadius: radius * 0.85, width: 1, opacityMul: 0.55 },
        ];
        drawRingBursts(g, p, [DAYLIGHT_DAMAGE_NUMBER_COLOR, SEAR_RING_INNER], rings, (ep, ring) =>
            fade * 0.55 * ring.opacityMul * (1 - ep * 0.9),
        );
    },
};

export const LIGHT_WAVE_EFFECT_TYPE = 'LightWave';

/** Pale crystal light (default wave colour). */
const LIGHT_WAVE_DEFAULT_COLOR = 0xe0f2fe;
const LIGHT_WAVE_CORE = 0xffffff;

/** `effectData` for {@link LIGHT_WAVE_EFFECT_TYPE}. */
export interface LightWaveEffectData {
    /** Radius (px) the wave front reaches at the end of the effect. It grows linearly with progress. */
    maxRadius: number;
    color?: number;
}

/**
 * A wave of light released from a point: a bright front ring grows linearly from 0 to `maxRadius`
 * over the effect's duration (so it lines up with a sim front moving at the same rate), trailing a
 * soft wash that fades as it goes. Used by the `lightWave` trigger action.
 */
export const lightWaveEffectDef: IEffectDef = {
    createVisual(_effect: Effect): Container {
        return new Graphics();
    },
    updateVisual(visual: Container, effect: Effect): void {
        const g = visual as Graphics;
        g.clear();
        const p = effect.progress;
        const data = (effect.effectData ?? {}) as Partial<LightWaveEffectData>;
        const maxRadius = data.maxRadius ?? 200;
        const color = data.color ?? LIGHT_WAVE_DEFAULT_COLOR;
        const radius = Math.max(1, p * maxRadius);
        const fade = p > 0.8 ? Math.max(0, (1 - p) / 0.2) : 1;
        g.circle(0, 0, radius);
        g.fill({ color, alpha: 0.18 * (1 - p) });
        g.circle(0, 0, radius);
        g.stroke({ color, width: 10, alpha: 0.35 * fade });
        g.circle(0, 0, radius);
        g.stroke({ color: LIGHT_WAVE_CORE, width: 3, alpha: 0.9 * fade });
        // A bright flash at the source as the wave leaves it.
        if (p < 0.25) {
            g.circle(0, 0, 18 * (1 - p / 0.25) + 6);
            g.fill({ color: LIGHT_WAVE_CORE, alpha: 0.7 * (1 - p / 0.25) });
        }
    },
};
