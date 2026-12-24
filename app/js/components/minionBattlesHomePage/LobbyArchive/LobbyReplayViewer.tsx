/**
 * Lobby Archive "Watch Replay": an archived lobby's battle on the shared `ReplayScreen`, loaded through the
 * manager endpoint (no lobby join). It holds the last frame at the end, so a manager can scrub back.
 */
import React, { useCallback } from 'react';
import type { LobbyClient } from '../../../LobbyClient';
import { buildArchivedLobbyReplay } from '../../../games/minion_battles/replay/archivedLobbyReplay';
import type { LoadReplayResult } from '../../../games/minion_battles/replay/loadedReplay';
import ReplayScreen from '../../../games/minion_battles/replay/ReplayScreen';

interface LobbyReplayViewerProps {
    lobbyId: string;
    lobbyClient: LobbyClient;
    onExit: () => void;
}

export default function LobbyReplayViewer({ lobbyId, lobbyClient, onExit }: LobbyReplayViewerProps) {
    const load = useCallback(async (): Promise<LoadReplayResult> => {
        const data = await lobbyClient.getAdminLobbyReplay(lobbyId);
        if (data == null) return { ok: false, error: 'This lobby has no recorded battle to replay.' };
        return buildArchivedLobbyReplay(data);
    }, [lobbyClient, lobbyId]);
    return (
        <ReplayScreen
            load={load}
            onExit={onExit}
            loadingLabel={`Loading replay for ${lobbyId}…`}
            backLabel="Back to archive"
            subtitle={lobbyId}
        />
    );
}
