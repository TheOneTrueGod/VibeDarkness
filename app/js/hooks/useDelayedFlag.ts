import { useEffect, useState } from 'react';

/**
 * True once `active` has stayed true for `delayMs`; false again as soon as `active` turns false.
 * Use it to hold back a status message that would otherwise flash for a moment on a quick load.
 */
export function useDelayedFlag(active: boolean, delayMs: number): boolean {
    const [elapsed, setElapsed] = useState(false);
    useEffect(() => {
        if (!active) {
            setElapsed(false);
            return;
        }
        const id = window.setTimeout(() => setElapsed(true), delayMs);
        return () => window.clearTimeout(id);
    }, [active, delayMs]);
    return active && elapsed;
}
