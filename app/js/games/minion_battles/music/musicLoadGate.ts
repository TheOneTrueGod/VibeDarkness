import { MUSIC_LOAD_GATE_IDLE_TIMEOUT_MS } from './musicConstants';

/** The slice of `window` the gate needs (lets tests pass a fake). */
export interface MusicLoadGateWindow {
    document: { readyState: DocumentReadyState };
    addEventListener(type: 'load', listener: () => void, options?: AddEventListenerOptions): void;
    setTimeout(handler: () => void, timeoutMs: number): unknown;
    requestIdleCallback?: (callback: () => void, options?: { timeout: number }) => unknown;
}

function browserWindow(): MusicLoadGateWindow | undefined {
    return typeof window === 'undefined' ? undefined : (window as unknown as MusicLoadGateWindow);
}

/**
 * Resolves once the page has finished loading (`window` `load`) and the browser has gone idle,
 * so music never competes with the scripts, styles and images the game needs to start.
 * Resolves at once outside a browser.
 */
export function whenEssentialAssetsLoaded(win: MusicLoadGateWindow | undefined = browserWindow()): Promise<void> {
    if (!win) return Promise.resolve();
    const pageLoaded =
        win.document.readyState === 'complete'
            ? Promise.resolve()
            : new Promise<void>((resolve) => win.addEventListener('load', () => resolve(), { once: true }));
    return pageLoaded.then(
        () =>
            new Promise<void>((resolve) => {
                if (typeof win.requestIdleCallback === 'function') {
                    win.requestIdleCallback(() => resolve(), { timeout: MUSIC_LOAD_GATE_IDLE_TIMEOUT_MS });
                } else {
                    win.setTimeout(resolve, 0);
                }
            }),
    );
}
