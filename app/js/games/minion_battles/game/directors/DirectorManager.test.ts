import { describe, expect, it } from 'vitest';
import { GameEngine } from '../GameEngine';
import { resetGameObjectIdCounter } from '../GameObject';
import { defineDirectorType, type DirectorConfigBase } from './directorTypes';

interface CounterConfig extends DirectorConfigBase {
    type: 'testCounter';
    stopAt: number;
}

interface CounterState {
    ticks: number;
    stopAt: number;
    createdAt: number;
}

const TEST_COUNTER = defineDirectorType<CounterConfig, CounterState>({
    id: 'testCounter',
    create: (config, ctx) => ({ ticks: 0, stopAt: config.stopAt, createdAt: ctx.gameTime }),
    tick(state) {
        state.ticks++;
        return state.ticks >= state.stopAt ? 'finished' : undefined;
    },
    toJSON: (s) => ({ ticks: s.ticks, stopAt: s.stopAt, createdAt: s.createdAt }),
    fromJSON: (d) => ({ ticks: Number(d.ticks), stopAt: Number(d.stopAt), createdAt: Number(d.createdAt) }),
});

function makeEngine(): GameEngine {
    resetGameObjectIdCounter(1);
    const engine = new GameEngine();
    engine.prepareForNewGame({ localPlayerId: 'p1', randomSeed: 1 });
    return engine;
}

describe('DirectorManager', () => {
    it('ticks a director until it finishes, then keeps it without ticking it', () => {
        const engine = makeEngine();
        engine.directorManager.add({ type: 'testCounter', id: 'c1', stopAt: 2 } as CounterConfig);
        engine.directorManager.tick(0.1);
        engine.directorManager.tick(0.1);
        engine.directorManager.tick(0.1);
        const inst = engine.directorManager.get('c1')!;
        expect(inst.finished).toBe(true);
        expect(engine.directorManager.getState('c1', TEST_COUNTER)?.ticks).toBe(2);
    });

    it('rejects an unknown type and a duplicate id', () => {
        const engine = makeEngine();
        expect(() => engine.directorManager.add({ type: 'nope', id: 'x' })).toThrow(/Unknown director type/);
        engine.directorManager.add({ type: 'testCounter', id: 'c1', stopAt: 5 } as CounterConfig);
        expect(() => engine.directorManager.add({ type: 'testCounter', id: 'c1', stopAt: 5 } as CounterConfig)).toThrow(
            /already in use/,
        );
    });

    it('omits the checkpoint key when there are no directors', () => {
        const engine = makeEngine();
        const json = engine.toJSON();
        expect('directors' in json).toBe(false);
        const restored = GameEngine.fromJSON(json, 'p1', null, { inferMissingOrderPause: false });
        expect(restored.directorManager.size).toBe(0);
    });

    it('round-trips through the engine checkpoint', () => {
        const engine = makeEngine();
        engine.directorManager.add({ type: 'testCounter', id: 'a', stopAt: 1 } as CounterConfig);
        engine.directorManager.add({ type: 'testCounter', id: 'b', stopAt: 10 } as CounterConfig);
        engine.directorManager.tick(0.1);
        engine.directorManager.tick(0.1);

        const json = JSON.parse(JSON.stringify(engine.toJSON()));
        expect(json.directors).toEqual([
            { type: 'testCounter', id: 'a', finished: true, state: { ticks: 1, stopAt: 1, createdAt: 0 } },
            { type: 'testCounter', id: 'b', state: { ticks: 2, stopAt: 10, createdAt: 0 } },
        ]);

        const restored = GameEngine.fromJSON(json, 'p1', null, { inferMissingOrderPause: false });
        expect(restored.directorManager.toJSON()).toEqual(json.directors);
        expect(restored.directorManager.get('a')?.finished).toBe(true);
        restored.directorManager.tick(0.1);
        expect(restored.directorManager.getState('b', TEST_COUNTER)?.ticks).toBe(3);
        expect(restored.directorManager.getState('a', TEST_COUNTER)?.ticks).toBe(1);
    });

    it('keeps a director of an unknown type as-is through a round trip', () => {
        const engine = makeEngine();
        engine.directorManager.restoreFromJSON([{ type: 'fromTheFuture', id: 'f', state: { beat: 3 } }]);
        engine.directorManager.tick(0.1);
        expect(engine.directorManager.toJSON()).toEqual([{ type: 'fromTheFuture', id: 'f', state: { beat: 3 } }]);
    });
});
