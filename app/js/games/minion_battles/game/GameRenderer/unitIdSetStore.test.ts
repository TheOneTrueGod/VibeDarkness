import { describe, expect, it, vi } from 'vitest';
import { createUnitIdSetStore } from './unitIdSetStore';

describe('createUnitIdSetStore', () => {
    it('notifies only when the ids change, and keeps the same snapshot otherwise', () => {
        const store = createUnitIdSetStore();
        const listener = vi.fn();
        store.subscribe(listener);

        store.set(new Set());
        expect(listener).not.toHaveBeenCalled();

        store.set(new Set(['a', 'b']));
        const snapshot = store.get();
        store.set(new Set(['b', 'a']));
        expect(store.get()).toBe(snapshot);
        expect(listener).toHaveBeenCalledTimes(1);

        // Same size, different member.
        store.set(new Set(['a', 'c']));
        expect([...store.get()]).toEqual(['a', 'c']);
        expect(listener).toHaveBeenCalledTimes(2);
    });

    it('copies the set, so a live set can be cleared and refilled by its owner', () => {
        const store = createUnitIdSetStore();
        const live = new Set(['a']);
        store.set(live);
        live.clear();
        expect([...store.get()]).toEqual(['a']);
        store.set(live);
        expect(store.get().size).toBe(0);
    });

    it('stops notifying after unsubscribe', () => {
        const store = createUnitIdSetStore();
        const listener = vi.fn();
        store.subscribe(listener)();
        store.set(new Set(['a']));
        expect(listener).not.toHaveBeenCalled();
    });
});
