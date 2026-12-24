/**
 * `engine.tickPacer`: who may run the next tick, and how fast frame time reaches the loop. Null (turn-based) is
 * the plain loop.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
    buildTinyBattleEngine,
    spawnTinyPlayerUnit,
    TINY_BATTLE_PLAYER_ID,
} from '../testing/harness/buildTinyBattleEngine';
import type { GameEngine } from './GameEngine';
import { resetGameObjectIdCounter } from './GameObject';
import type { TickPacer } from './tickPacer';

type RafCallback = (ts: number) => void;

class FakePacer implements TickPacer {
    /** Every question the loop asked, with the engine's tick at that moment. */
    readonly asked: { nextTick: number; engineTick: number }[] = [];
    /** Last tick that may run. */
    lastAllowedTick = Number.POSITIVE_INFINITY;
    scale = 1;
    halted = false;

    constructor(private readonly engine: GameEngine) {}

    beforeTick(nextTick: number): boolean {
        this.asked.push({ nextTick, engineTick: this.engine.gameTick });
        return nextTick <= this.lastAllowedTick;
    }

    timeScale(): number {
        return this.scale;
    }

    isHalted(): boolean {
        return this.halted;
    }
}

describe('engine tick pacer', () => {
    let pendingRaf: Map<number, RafCallback>;
    let nextRafId: number;
    let engine: GameEngine;

    beforeEach(() => {
        vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'Date', 'performance'] });
        pendingRaf = new Map();
        nextRafId = 1;
        vi.stubGlobal('requestAnimationFrame', (cb: RafCallback) => {
            const id = nextRafId++;
            pendingRaf.set(id, cb);
            return id;
        });
        vi.stubGlobal('cancelAnimationFrame', (id: number) => {
            pendingRaf.delete(id);
        });

        resetGameObjectIdCounter(1);
        engine = buildTinyBattleEngine({ gridW: 12, gridH: 12, localPlayerId: TINY_BATTLE_PLAYER_ID });
        spawnTinyPlayerUnit(engine, { playerId: TINY_BATTLE_PLAYER_ID, x: 100, y: 100, abilities: [] });
        engine.isPaused = false;
        // No order pause forms, so only the pacer can hold the loop.
        vi.spyOn(engine, 'isUnitOrderPauseHeld').mockReturnValue(true);
    });

    afterEach(() => {
        engine.destroy();
        vi.restoreAllMocks();
        vi.useRealTimers();
        vi.unstubAllGlobals();
    });

    function usePacer(): FakePacer {
        const pacer = new FakePacer(engine);
        engine.tickPacer = pacer;
        return pacer;
    }

    /** One animation frame `ms` after the last one. Frame lengths here sit between whole ticks (16.67 ms). */
    function frame(ms: number): void {
        vi.advanceTimersByTime(ms);
        const [[id, cb]] = [...pendingRaf.entries()];
        pendingRaf.delete(id);
        cb(performance.now());
    }

    it('without a pacer a frame runs every tick it has time for', () => {
        expect(engine.tickPacer).toBeNull();
        engine.start();
        frame(90);
        expect(engine.gameTick).toBe(5);
    });

    it('is asked for each tick, in order, right before that tick runs', () => {
        const pacer = usePacer();
        engine.start();
        frame(90);
        expect(engine.gameTick).toBe(5);
        expect(pacer.asked).toEqual([1, 2, 3, 4, 5].map((nextTick) => ({ nextTick, engineTick: nextTick - 1 })));
    });

    it('a refusal ends the frame, and the time spent waiting is not caught up later', () => {
        const pacer = usePacer();
        pacer.lastAllowedTick = 2;
        engine.start();
        frame(90);
        expect(engine.gameTick).toBe(2);
        expect(pacer.asked.map((a) => a.nextTick)).toEqual([1, 2, 3]);
        frame(90);
        expect(engine.gameTick).toBe(2);
        expect(pacer.asked.map((a) => a.nextTick)).toEqual([1, 2, 3, 3]);

        pacer.lastAllowedTick = Number.POSITIVE_INFINITY;
        frame(10);
        expect(engine.gameTick).toBe(2);
        frame(10);
        expect(engine.gameTick).toBe(3);
    });

    it('timeScale speeds up or slows down the ticks, not the drawing', () => {
        const pacer = usePacer();
        const renderTick = vi.spyOn(engine, 'doRenderTick');
        engine.start();
        pacer.scale = 3;
        frame(55);
        expect(engine.gameTick).toBe(9);
        expect(renderTick.mock.calls[0]![0]).toBeCloseTo(0.055, 9);

        engine.clearDeferredOrderPauseAndAccumulator();
        pacer.scale = 0.5;
        frame(90);
        expect(engine.gameTick).toBe(9 + 2);
        expect(renderTick.mock.calls[1]![0]).toBeCloseTo(0.09, 9);
    });

    it('a halted pacer counts as a halted simulation', () => {
        const pacer = usePacer();
        expect(engine.isSimulationHalted).toBe(false);
        pacer.halted = true;
        expect(engine.isSimulationHalted).toBe(true);
        engine.tickPacer = null;
        expect(engine.isSimulationHalted).toBe(false);
    });

    it('stepSimulationFixedTicks ignores it', () => {
        const pacer = usePacer();
        pacer.lastAllowedTick = 0;
        engine.stepSimulationFixedTicks(3);
        expect(engine.gameTick).toBe(3);
        expect(pacer.asked).toEqual([]);
    });

    it('is not saved', () => {
        const before = JSON.stringify(engine.toJSON());
        usePacer();
        expect(JSON.stringify(engine.toJSON())).toBe(before);
    });
});
