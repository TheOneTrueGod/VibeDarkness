import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
    REMEMBERED_LOBBY_SETTINGS_KEY,
    readRememberedLobbySettings,
    rememberLobbySettings,
} from './rememberedLobbySettings';

function installStorage(): Map<string, string> {
    const data = new Map<string, string>();
    vi.stubGlobal('localStorage', {
        getItem: (k: string) => data.get(k) ?? null,
        setItem: (k: string, v: string) => void data.set(k, v),
        removeItem: (k: string) => void data.delete(k),
    });
    return data;
}

describe('rememberedLobbySettings', () => {
    let data: Map<string, string>;
    beforeEach(() => {
        data = installStorage();
    });
    afterEach(() => {
        vi.unstubAllGlobals();
    });

    it('reads nothing when nothing is stored', () => {
        expect(readRememberedLobbySettings()).toEqual({});
    });

    it('remembers a sticky key and reads it back', () => {
        rememberLobbySettings({ activeFrameTimeLock: true });
        expect(readRememberedLobbySettings()).toEqual({ activeFrameTimeLock: true });
        rememberLobbySettings({ activeFrameTimeLock: false });
        expect(readRememberedLobbySettings()).toEqual({ activeFrameTimeLock: false });
    });

    it('does not remember non-sticky keys', () => {
        rememberLobbySettings({ meshOrders: false });
        expect(data.has(REMEMBERED_LOBBY_SETTINGS_KEY)).toBe(false);
        expect(readRememberedLobbySettings()).toEqual({});
    });

    it('ignores corrupt storage and mistyped values', () => {
        data.set(REMEMBERED_LOBBY_SETTINGS_KEY, '{not json');
        expect(readRememberedLobbySettings()).toEqual({});
        data.set(REMEMBERED_LOBBY_SETTINGS_KEY, JSON.stringify({ activeFrameTimeLock: 'yes', meshOrders: false }));
        expect(readRememberedLobbySettings()).toEqual({});
        data.set(REMEMBERED_LOBBY_SETTINGS_KEY, '[1]');
        expect(readRememberedLobbySettings()).toEqual({});
    });

    it('tolerates missing or throwing storage', () => {
        vi.stubGlobal('localStorage', undefined);
        expect(readRememberedLobbySettings()).toEqual({});
        expect(() => rememberLobbySettings({ activeFrameTimeLock: true })).not.toThrow();
        vi.stubGlobal('localStorage', {
            getItem: () => {
                throw new Error('denied');
            },
            setItem: () => {
                throw new Error('denied');
            },
        });
        expect(readRememberedLobbySettings()).toEqual({});
        expect(() => rememberLobbySettings({ activeFrameTimeLock: true })).not.toThrow();
    });
});
