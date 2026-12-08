import { useEffect, useState, useSyncExternalStore } from 'react';
import type { GameEngine } from '../../../game/GameEngine';
import { CombatLogStore, type CombatLogEntry } from '../../../game/combatLog/CombatLogStore';

/** How often the hook re-reads `getEngine()` to follow engine swaps (rewind, ITS rollback, resync). */
export const COMBAT_LOG_ENGINE_POLL_MS = 250;

/**
 * Combat log entries for whichever engine `getEngine` returns. Owns a {@link CombatLogStore} for the component's
 * lifetime, re-attaches it when the engine object changes (polled; engine listeners are not serialized, so a
 * replaced engine needs a new subscription) and detaches it on unmount. Entries survive the engine going null.
 */
export function useCombatLog(
    getEngine: () => GameEngine | null,
    pollMs: number = COMBAT_LOG_ENGINE_POLL_MS,
): readonly CombatLogEntry[] {
    const [store] = useState(() => new CombatLogStore());

    useEffect(() => {
        const sync = () => {
            const engine = getEngine();
            if (engine) store.attach(engine);
        };
        sync();
        const id = window.setInterval(sync, pollMs);
        return () => {
            window.clearInterval(id);
            // Detach (not dispose) so a StrictMode re-run of this effect can attach again.
            store.attach(null);
        };
    }, [getEngine, pollMs, store]);

    return useSyncExternalStore(store.subscribe, store.getSnapshot, store.getSnapshot);
}
