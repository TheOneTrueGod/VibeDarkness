/**
 * Base pace on visuals: wall-time effects and emitters follow the speed of the battle, and `'world'` / `'owner'`
 * (which already include it) do not apply it twice.
 */
import { describe, expect, it } from 'vitest';
import type { EngineContext } from '../EngineContext';
import { FIXED_DT } from '../gameConstants';
import { TimeManager } from '../time/TimeManager';
import { ContinuousEmitter, IntervalEmitter } from './EffectEmitter';
import { EffectEmitterManager } from './EffectEmitterManager';
import { resolveTimeDomainRate } from './timeDomain';

const HALF = 0.5;
const FRAMES = 60;

function engineAt(basePace: number): EngineContext {
    const timeManager = new TimeManager();
    timeManager.setBasePace(basePace);
    timeManager.resolveWorldPace([], 1);
    return { timeManager, worldPace: timeManager.worldPace, terrainManager: null, getUnit: () => undefined } as unknown as EngineContext;
}

describe('resolveTimeDomainRate and base pace', () => {
    it('is 1 at normal speed and the base pace in a slowed battle, once', () => {
        for (const domain of [undefined, 'wall', 'world', 'owner'] as const) {
            expect(resolveTimeDomainRate(domain, 'u1', engineAt(1))).toBe(1);
            expect(resolveTimeDomainRate(domain, 'u1', engineAt(HALF))).toBe(HALF);
        }
    });
});

describe('wall-time emitters at half speed', () => {
    function continuousEmits(basePace: number, halted: boolean): number {
        let emits = 0;
        const manager = new EffectEmitterManager();
        manager.addEmitter(new ContinuousEmitter({
            x: 0, y: 0, pauseBehaviour: 'continue', factory: () => { emits++; return []; },
        }));
        const engine = engineAt(basePace);
        for (let i = 0; i < FRAMES; i++) manager.renderUpdate(FIXED_DT, new Map(), halted, engine);
        return emits;
    }

    it('emits half as often per render frame, halted or not', () => {
        expect(continuousEmits(1, false)).toBe(FRAMES);
        expect(continuousEmits(HALF, false)).toBe(FRAMES * HALF);
        expect(continuousEmits(HALF, true)).toBe(FRAMES * HALF);
    });

    it('ages a game-tick emitter at the base pace', () => {
        const manager = new EffectEmitterManager();
        const emitter = new IntervalEmitter({ x: 0, y: 0, intervalSeconds: 1, factory: () => [] });
        manager.addEmitter(emitter);
        manager.update(FIXED_DT, engineAt(HALF));
        expect(emitter.elapsed).toBe(FIXED_DT * HALF);
    });
});
