import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, it, expect, vi } from 'vitest';
import { DEFAULT_LOBBY_SETTING_VALUES, type LobbySettingsSnapshot } from '../lobbySettings/lobbySettings';

const hoisted = vi.hoisted(() => ({ gameState: null as unknown }));

vi.mock('./GameSyncContext', () => ({ useGameSync: () => ({ gameState: hoisted.gameState }) }));
vi.mock('./WebRtcMeshContext', () => ({ useWebRtcMeshOptional: () => null }));
vi.mock('./ToastContext', () => ({ useToast: () => ({ showToast: vi.fn() }) }));

import {
    LobbySettingsProvider,
    acceptHostSnapshot,
    saveLobbySettingsPatch,
    useLobbySettingsOptional,
} from './LobbySettingsContext';

const snap = (revision: number, meshOrders: boolean, lobbyId = 'L1'): LobbySettingsSnapshot => ({
    lobbyId,
    revision,
    values: { ...DEFAULT_LOBBY_SETTING_VALUES, meshOrders },
});

function Probe() {
    const c = useLobbySettingsOptional();
    return <span>{`${c?.values.meshOrders}|${c?.canEdit}`}</span>;
}

function render(gameState: unknown, playerId: string, hostId: string | null) {
    hoisted.gameState = gameState;
    return renderToStaticMarkup(
        <LobbySettingsProvider lobbyId="L1" playerId={playerId} hostPlayerId={hostId} lobbyClient={{} as never}>
            <Probe />
        </LobbySettingsProvider>,
    );
}

describe('LobbySettingsProvider (initial render; the React test environment has no DOM for effects)', () => {
    it('defaults to meshOrders off with no snapshot', () => {
        expect(render(null, 'g', 'h')).toContain('false|false');
    });

    it('reads the snapshot from game state', () => {
        expect(render({ lobbySettings: snap(1, false) }, 'g', 'h')).toContain('false|false');
    });

    it('ignores a game-state snapshot for another lobby', () => {
        expect(render({ lobbySettings: snap(9, true, 'OTHER') }, 'g', 'h')).toContain('false|');
    });

    it('only the host can edit', () => {
        expect(render(null, 'h', 'h')).toContain('|true');
        expect(render(null, 'g', 'h')).toContain('|false');
        expect(render(null, 'h', null)).toContain('|false');
    });
});

describe('acceptHostSnapshot', () => {
    it('keeps the newest revision', () => {
        const a = acceptHostSnapshot('L1', 'h', 'h', { payload: snap(2, true) }, snap(1, false));
        expect(a?.revision).toBe(2);
        const b = acceptHostSnapshot('L1', 'h', 'h', { payload: snap(1, false) }, a);
        expect(b).toBe(a);
    });

    it('ignores a non-host sender, another lobby and garbage', () => {
        const prev = snap(1, true);
        expect(acceptHostSnapshot('L1', 'h', 'x', { payload: snap(5, false) }, prev)).toBe(prev);
        expect(acceptHostSnapshot('L1', 'h', 'h', { payload: snap(5, false, 'OTHER') }, prev)).toBe(prev);
        expect(acceptHostSnapshot('L1', 'h', 'h', { payload: 'junk' }, prev)).toBe(prev);
        expect(acceptHostSnapshot('L1', null, 'h', { payload: snap(5, false) }, prev)).toBe(prev);
    });
});

describe('saveLobbySettingsPatch', () => {
    it('saves and returns the server snapshot', async () => {
        const client = { updateLobbySettings: vi.fn().mockResolvedValue(snap(3, false)) };
        const r = await saveLobbySettingsPatch({
            canEdit: true, lobbyId: 'L1', lobbyClient: client, patch: { meshOrders: false }, onError: vi.fn(),
        });
        expect(client.updateLobbySettings).toHaveBeenCalledWith('L1', { meshOrders: false });
        expect(r).toEqual(snap(3, false));
    });

    it('a failed save returns null and reports the error', async () => {
        const client = { updateLobbySettings: vi.fn().mockRejectedValue(new Error('nope')) };
        const onError = vi.fn();
        const r = await saveLobbySettingsPatch({
            canEdit: true, lobbyId: 'L1', lobbyClient: client, patch: { meshOrders: false }, onError,
        });
        expect(r).toBeNull();
        expect(onError).toHaveBeenCalledWith(expect.stringContaining('nope'));
    });

    it('a non-host never calls the server', async () => {
        const client = { updateLobbySettings: vi.fn() };
        const r = await saveLobbySettingsPatch({
            canEdit: false, lobbyId: 'L1', lobbyClient: client, patch: { meshOrders: false }, onError: vi.fn(),
        });
        expect(r).toBeNull();
        expect(client.updateLobbySettings).not.toHaveBeenCalled();
    });
});
