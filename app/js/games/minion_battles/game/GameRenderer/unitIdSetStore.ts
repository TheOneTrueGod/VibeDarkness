/**
 * A set of unit ids the renderer publishes to React, in `useSyncExternalStore` shape. It can be set every
 * frame: the snapshot keeps its identity and listeners stay quiet until the ids really change. View state
 * only, never serialized or synced.
 */
export interface UnitIdSetStore {
    get(): ReadonlySet<string>;
    /** Publish the current ids. They are copied, so a live set may be passed. */
    set(ids: ReadonlySet<string>): void;
    subscribe(onStoreChange: () => void): () => void;
}

function sameIds(a: ReadonlySet<string>, b: ReadonlySet<string>): boolean {
    if (a.size !== b.size) return false;
    for (const id of a) if (!b.has(id)) return false;
    return true;
}

export function createUnitIdSetStore(): UnitIdSetStore {
    let current: ReadonlySet<string> = new Set();
    const listeners = new Set<() => void>();
    return {
        get: () => current,
        set(ids) {
            if (sameIds(current, ids)) return;
            current = new Set(ids);
            listeners.forEach((listener) => listener());
        },
        subscribe(onStoreChange) {
            listeners.add(onStoreChange);
            return () => {
                listeners.delete(onStoreChange);
            };
        },
    };
}
