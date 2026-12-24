import { describe, expect, it } from 'vitest';
import {
    DEFAULT_LOBBY_SETTING_VALUES,
    LOBBY_SETTING_DEFS,
    newestLobbySettings,
    parseLobbySettingsSnapshot,
    type LobbySettingsSnapshot,
} from './lobbySettings';

const snap = (lobbyId: string, revision: number, meshOrders: boolean): LobbySettingsSnapshot => ({
    lobbyId,
    revision,
    values: { ...DEFAULT_LOBBY_SETTING_VALUES, meshOrders },
});

describe('parseLobbySettingsSnapshot', () => {
    it('parses a valid snapshot', () => {
        expect(parseLobbySettingsSnapshot({ lobbyId: 'a', revision: 3, values: { meshOrders: false } })).toEqual(
            snap('a', 3, false),
        );
    });
    it('defaults a missing value', () => {
        expect(parseLobbySettingsSnapshot({ lobbyId: 'a', revision: 0, values: {} })?.values).toEqual(
            DEFAULT_LOBBY_SETTING_VALUES,
        );
    });
    it('Active Frame Time Lock defaults to off, is parsed when present, and is sticky', () => {
        expect(DEFAULT_LOBBY_SETTING_VALUES.activeFrameTimeLock).toBe(false);
        expect(
            parseLobbySettingsSnapshot({ lobbyId: 'a', revision: 1, values: { activeFrameTimeLock: true } })?.values
                .activeFrameTimeLock,
        ).toBe(true);
        expect(LOBBY_SETTING_DEFS.find((d) => d.key === 'activeFrameTimeLock')).toMatchObject({ sticky: true });
    });
    it('defaults a mistyped value', () => {
        expect(
            parseLobbySettingsSnapshot({ lobbyId: 'a', revision: 1, values: { meshOrders: 'no' } })?.values.meshOrders,
        ).toBe(false);
    });
    it('drops unknown keys', () => {
        const parsed = parseLobbySettingsSnapshot({ lobbyId: 'a', revision: 1, values: { meshOrders: false, other: 1 } });
        expect(parsed?.values).toEqual(DEFAULT_LOBBY_SETTING_VALUES);
    });
    it('accepts a choice value only when it is one of the options', () => {
        const speed = (v: unknown) =>
            parseLobbySettingsSnapshot({ lobbyId: 'a', revision: 1, values: { realTimeSpeedPercent: v } })?.values
                .realTimeSpeedPercent;
        expect(speed(75)).toBe(75);
        for (const bad of [60, '75', true, null]) {
            expect(speed(bad)).toBe(DEFAULT_LOBBY_SETTING_VALUES.realTimeSpeedPercent);
        }
    });
    it('returns null for malformed input', () => {
        expect(parseLobbySettingsSnapshot(null)).toBeNull();
        expect(parseLobbySettingsSnapshot('x')).toBeNull();
        expect(parseLobbySettingsSnapshot({ revision: 1, values: {} })).toBeNull();
        expect(parseLobbySettingsSnapshot({ lobbyId: 'a', values: {} })).toBeNull();
        expect(parseLobbySettingsSnapshot({ lobbyId: 'a', revision: 1 })).toBeNull();
        expect(parseLobbySettingsSnapshot({ lobbyId: 'a', revision: 1, values: [] })).toBeNull();
    });
});

describe('newestLobbySettings', () => {
    it('picks the highest revision', () => {
        expect(newestLobbySettings('a', snap('a', 1, true), snap('a', 4, false), snap('a', 2, true))?.revision).toBe(4);
    });
    it('ignores other lobbies and nulls', () => {
        expect(newestLobbySettings('a', snap('b', 9, false), null, undefined, snap('a', 1, true))?.revision).toBe(1);
    });
    it('returns null when nothing matches', () => {
        expect(newestLobbySettings('a', null, snap('b', 1, true))).toBeNull();
        expect(newestLobbySettings('a')).toBeNull();
    });
    it('first candidate wins a tie', () => {
        const first = snap('a', 2, false);
        expect(newestLobbySettings('a', first, snap('a', 2, true))).toBe(first);
    });
});
