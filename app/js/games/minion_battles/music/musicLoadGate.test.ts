import { describe, expect, it } from 'vitest';
import { whenEssentialAssetsLoaded, type MusicLoadGateWindow } from './musicLoadGate';

function fakeWindow(readyState: DocumentReadyState): {
    win: MusicLoadGateWindow;
    fireLoad: () => void;
    fireIdle: () => void;
} {
    let onLoad: (() => void) | null = null;
    let onIdle: (() => void) | null = null;
    const win: MusicLoadGateWindow = {
        document: { readyState },
        addEventListener: (_type, listener) => {
            onLoad = listener;
        },
        setTimeout: () => undefined,
        requestIdleCallback: (callback) => {
            onIdle = callback;
        },
    };
    return { win, fireLoad: () => onLoad?.(), fireIdle: () => onIdle?.() };
}

async function settled(promise: Promise<void>): Promise<boolean> {
    let done = false;
    void promise.then(() => {
        done = true;
    });
    await Promise.resolve();
    await Promise.resolve();
    return done;
}

describe('whenEssentialAssetsLoaded', () => {
    it('waits for page load and then browser idle', async () => {
        const { win, fireLoad, fireIdle } = fakeWindow('loading');
        const gate = whenEssentialAssetsLoaded(win);
        expect(await settled(gate)).toBe(false);
        fireLoad();
        expect(await settled(gate)).toBe(false);
        fireIdle();
        expect(await settled(gate)).toBe(true);
    });

    it('only waits for idle when the page has already loaded', async () => {
        const { win, fireIdle } = fakeWindow('complete');
        const gate = whenEssentialAssetsLoaded(win);
        expect(await settled(gate)).toBe(false);
        fireIdle();
        expect(await settled(gate)).toBe(true);
    });
});
