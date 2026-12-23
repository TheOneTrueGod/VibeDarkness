import { describe, expect, it } from 'vitest';
import type { EngineContext } from '../EngineContext';
import { convergingCopyPose, createConvergingCopies, type ConvergingCopiesData } from './convergingCopies';
import { EffectManager } from './EffectManager';

const SECONDS = 0.2;
const make = () => createConvergingCopies({ x: 0, y: 0, seconds: SECONDS, sprite: 'court_crystal', unitRadius: 12 });

describe('converging copies', () => {
    it('close in on the spot from all round it, and rest there', () => {
        const data = make().effectData as unknown as ConvergingCopiesData;
        const radiusAt = (t: number) => {
            const { x, y } = convergingCopyPose(data, 1, t);
            return Math.hypot(x, y);
        };
        expect(radiusAt(0)).toBeCloseTo(data.startRadiusPx);
        expect(radiusAt(SECONDS / 2)).toBeLessThan(radiusAt(SECONDS / 4));
        for (let i = 0; i < data.copies; i++) {
            expect(convergingCopyPose(data, i, SECONDS)).toEqual({ x: 0, y: 0, alpha: 1 });
        }
    });

    it('finish at a pause plane, then wait on the spot for the rest of their game time', () => {
        const manager = new EffectManager({ worldPace: 1, getUnit: () => undefined } as unknown as EngineContext);
        const effect = make();
        manager.addEffect(effect);
        manager.renderUpdate(0.05);
        for (let i = 0; i < 20; i++) manager.renderUpdate(0.05, true);
        expect(manager.effects).toContain(effect);
        expect(effect.elapsed).toBeCloseTo(0.05);
        expect(effect.settleSeconds).toBeGreaterThan(SECONDS);

        manager.renderUpdate(0.1);
        expect(manager.effects).toContain(effect);
        manager.renderUpdate(0.1);
        expect(manager.effects).not.toContain(effect);
    });
});
