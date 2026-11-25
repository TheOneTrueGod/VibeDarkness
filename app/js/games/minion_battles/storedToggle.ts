/**
 * A per-player boolean setting kept in this browser's localStorage, with change subscription
 * (`useSyncExternalStore`-shaped) and cross-tab sync. Also works where there is no localStorage
 * (node tests): the in-memory value is used.
 *
 * Storage: the key is present (value `'1'`) only while the setting differs from its default, so a
 * cleared storage always means "default".
 */

const FLAGS_CHANGED_EVENT = 'vd-debug-flags-changed';

export interface StoredToggle {
    get(): boolean;
    set(value: boolean): void;
    subscribe(onStoreChange: () => void): () => void;
}

export function createStoredToggle(storageKey: string, defaultValue: boolean): StoredToggle {
    const read = (): boolean => {
        try {
            return globalThis.localStorage?.getItem(storageKey) === '1' ? !defaultValue : defaultValue;
        } catch {
            return defaultValue;
        }
    };
    let value = read();
    const listeners = new Set<() => void>();

    return {
        get: () => value,
        set(next: boolean) {
            value = next;
            try {
                if (next === defaultValue) globalThis.localStorage?.removeItem(storageKey);
                else globalThis.localStorage?.setItem(storageKey, '1');
            } catch {
                /* ignore */
            }
            listeners.forEach((listener) => listener());
            if (typeof window !== 'undefined') window.dispatchEvent(new Event(FLAGS_CHANGED_EVENT));
        },
        subscribe(onStoreChange: () => void) {
            listeners.add(onStoreChange);
            // Another tab changed the stored value.
            const onStorage = (e: StorageEvent) => {
                if (e.key !== storageKey) return;
                value = read();
                onStoreChange();
            };
            if (typeof window !== 'undefined') window.addEventListener('storage', onStorage);
            return () => {
                listeners.delete(onStoreChange);
                if (typeof window !== 'undefined') window.removeEventListener('storage', onStorage);
            };
        },
    };
}
