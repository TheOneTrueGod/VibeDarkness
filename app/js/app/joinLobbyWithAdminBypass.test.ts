import { afterEach, describe, expect, it, vi } from 'vitest';
import { joinLobbyAllowingAdminBypass, LOBBY_FULL_ERROR } from './joinLobbyWithAdminBypass';
import { QUEST_PARTY_LOBBY_RESERVED_ERROR } from '../../../global_constants.js';
import type { LobbyClient } from '../LobbyClient';

function makeClient(joinLobby: ReturnType<typeof vi.fn>): LobbyClient {
    return { joinLobby } as unknown as LobbyClient;
}

function stubConfirm(answer: boolean) {
    const confirm = vi.fn(() => answer);
    vi.stubGlobal('window', { confirm });
    return confirm;
}

afterEach(() => {
    vi.unstubAllGlobals();
});

describe('joinLobbyAllowingAdminBypass', () => {
    it('returns the first result when the join succeeds', async () => {
        const joinLobby = vi.fn().mockResolvedValue({ ok: 1 });
        const confirm = stubConfirm(true);
        await expect(joinLobbyAllowingAdminBypass(makeClient(joinLobby), 'L1', true)).resolves.toEqual({ ok: 1 });
        expect(joinLobby).toHaveBeenCalledTimes(1);
        expect(confirm).not.toHaveBeenCalled();
    });

    it('retries with adminJoinInProgress when an admin confirms joining a full lobby', async () => {
        const joinLobby = vi
            .fn()
            .mockRejectedValueOnce(new Error(LOBBY_FULL_ERROR))
            .mockResolvedValueOnce({ ok: 2 });
        const confirm = stubConfirm(true);
        await expect(joinLobbyAllowingAdminBypass(makeClient(joinLobby), 'L1', true)).resolves.toEqual({ ok: 2 });
        expect(confirm).toHaveBeenCalledWith('Join the battle in progress as an admin?');
        expect(joinLobby).toHaveBeenLastCalledWith('L1', { adminJoinInProgress: true });
    });

    it('rethrows when the admin declines', async () => {
        const joinLobby = vi.fn().mockRejectedValue(new Error(LOBBY_FULL_ERROR));
        stubConfirm(false);
        await expect(joinLobbyAllowingAdminBypass(makeClient(joinLobby), 'L1', true)).rejects.toThrow(LOBBY_FULL_ERROR);
        expect(joinLobby).toHaveBeenCalledTimes(1);
    });

    it('never offers the bypass to a non-admin', async () => {
        const joinLobby = vi.fn().mockRejectedValue(new Error(LOBBY_FULL_ERROR));
        const confirm = stubConfirm(true);
        await expect(joinLobbyAllowingAdminBypass(makeClient(joinLobby), 'L1', false)).rejects.toThrow(LOBBY_FULL_ERROR);
        expect(confirm).not.toHaveBeenCalled();
    });

    it('keeps the quest-party bypass wording and option', async () => {
        const joinLobby = vi
            .fn()
            .mockRejectedValueOnce(new Error(QUEST_PARTY_LOBBY_RESERVED_ERROR))
            .mockResolvedValueOnce({ ok: 3 });
        const confirm = stubConfirm(true);
        await joinLobbyAllowingAdminBypass(makeClient(joinLobby), 'L1', true);
        expect(confirm).toHaveBeenCalledWith(`${QUEST_PARTY_LOBBY_RESERVED_ERROR}. Join anyway as an admin?`);
        expect(joinLobby).toHaveBeenLastCalledWith('L1', { adminBypassQuestParty: true });
    });
});
