/**
 * Tick time and tick-counted delays follow the base pace; at 1 tick time is exactly `gameTick * FIXED_DT`.
 */
import { describe, expect, it } from 'vitest';
import { HitPauseBuff, hitPauseTicks } from '../../buffs/hitPause';
import { buildTinyBattleEngine } from '../../testing/harness/buildTinyBattleEngine';
import type { EngineContext } from '../EngineContext';
import { FIXED_DT } from '../gameConstants';
import type { Unit } from '../units/Unit';
import { TimeManager } from './TimeManager';

const HALF = 0.5;
const PAUSE_TICKS = 4;
const CHANGE_TICK = 600;

describe('TimeManager.tickTimeAt', () => {
    it('is exactly gameTick * FIXED_DT while the pace has always been 1, and saves nothing', () => {
        const tm = new TimeManager();
        tm.setBasePace(1);
        tm.setBasePace(1, CHANGE_TICK);
        for (const tick of [0, 1, 7, CHANGE_TICK, 123456]) expect(tm.tickTimeAt(tick)).toBe(tick * FIXED_DT);
        expect(tm.isDefault()).toBe(true);
        expect(tm.toJSON()).not.toHaveProperty('tickAnchor');
    });

    it('runs at the starting pace of a battle, and forgets it when a new one starts at 1', () => {
        const tm = new TimeManager();
        tm.setBasePace(HALF);
        expect(tm.tickTimeAt(CHANGE_TICK)).toBeCloseTo(CHANGE_TICK * FIXED_DT * HALF);
        tm.setBasePace(1);
        expect(tm.tickTimeAt(CHANGE_TICK)).toBe(CHANGE_TICK * FIXED_DT);
        expect(tm.isDefault()).toBe(true);
    });

    it('does not jump when the pace changes mid battle, and round-trips', () => {
        const tm = new TimeManager();
        tm.setBasePace(HALF, CHANGE_TICK);
        const atChange = CHANGE_TICK * FIXED_DT;
        expect(tm.tickTimeAt(CHANGE_TICK)).toBe(atChange);
        expect(tm.tickTimeAt(CHANGE_TICK + 60)).toBeCloseTo(atChange + 60 * FIXED_DT * HALF);

        tm.setBasePace(1, CHANGE_TICK + 60);
        expect(tm.tickTimeAt(CHANGE_TICK + 60)).toBeCloseTo(atChange + 60 * FIXED_DT * HALF);
        expect(tm.isDefault()).toBe(false);

        const restored = TimeManager.fromJSON(JSON.parse(JSON.stringify(tm.toJSON())));
        expect(restored.tickTimeAt(CHANGE_TICK + 120)).toBe(tm.tickTimeAt(CHANGE_TICK + 120));
    });

    it('is what engine.tickTime reads', () => {
        const engine = buildTinyBattleEngine({ gridW: 8, gridH: 8, localPlayerId: 'p1', battleRules: { basePace: HALF } });
        engine.gameTick = CHANGE_TICK;
        expect(engine.tickTime).toBeCloseTo(CHANGE_TICK * FIXED_DT * HALF);
    });
});

describe('hit pauses and base pace', () => {
    it('counts twice the ticks at half speed', () => {
        expect(hitPauseTicks(PAUSE_TICKS * FIXED_DT, 1, HALF)).toBe(PAUSE_TICKS / HALF);
    });

    it('stretches a unit pause once, and keeps the stretch through a save', () => {
        const timeManager = new TimeManager();
        timeManager.setBasePace(HALF);
        const engine = { gameTime: 1, timeManager } as unknown as EngineContext;
        const buff = new HitPauseBuff('hit_stun', PAUSE_TICKS);
        buff.onGameTick({} as Unit, engine);
        expect(buff.ticksRemaining).toBe(PAUSE_TICKS / HALF - 1);
        const restored = HitPauseBuff.fromJSON(buff.toJSON());
        restored.onGameTick({} as Unit, engine);
        expect(restored.ticksRemaining).toBe(PAUSE_TICKS / HALF - 2);
    });
});
