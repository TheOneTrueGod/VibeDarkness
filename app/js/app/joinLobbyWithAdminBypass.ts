import type { LobbyClient } from '../LobbyClient';
import { QUEST_PARTY_LOBBY_RESERVED_ERROR } from '../../../global_constants.js';

type JoinLobbyResult = Awaited<ReturnType<LobbyClient['joinLobby']>>;

/** Server error when a lobby has no free slot. */
export const LOBBY_FULL_ERROR = 'Lobby is full';

/**
 * Join a lobby. When the server rejects the join and the account is an admin, ask once whether to
 * bypass the quest-party reservation, or whether to join a full lobby as an admin (a battle in progress).
 */
export async function joinLobbyAllowingAdminBypass(
    lobbyClient: LobbyClient,
    lobbyId: string,
    isAdmin: boolean,
): Promise<JoinLobbyResult> {
    try {
        return await lobbyClient.joinLobby(lobbyId);
    } catch (error) {
        const message = error instanceof Error ? error.message : '';
        if (
            isAdmin
            && message === QUEST_PARTY_LOBBY_RESERVED_ERROR
            && window.confirm(`${QUEST_PARTY_LOBBY_RESERVED_ERROR}. Join anyway as an admin?`)
        ) {
            return await lobbyClient.joinLobby(lobbyId, { adminBypassQuestParty: true });
        }
        if (
            isAdmin
            && message === LOBBY_FULL_ERROR
            && window.confirm('Join the battle in progress as an admin?')
        ) {
            return await lobbyClient.joinLobby(lobbyId, { adminJoinInProgress: true });
        }
        throw error;
    }
}
