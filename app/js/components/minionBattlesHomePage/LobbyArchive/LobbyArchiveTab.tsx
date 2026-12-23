import React from 'react';
import { useSearchParams } from 'react-router-dom';
import type { LobbyClient } from '../../../LobbyClient';
import LobbyList from './LobbyList';
import LobbyDetail from './LobbyDetail';
import LobbyReplayViewer from './LobbyReplayViewer';
import PanelLayout from '../PanelLayout';

interface LobbyArchiveTabProps {
    lobbyClient: LobbyClient;
    /** Admin-only: join a lobby's battle in progress. */
    onJoinLobby?: (lobbyId: string) => void | Promise<void>;
}

/** `?replay=1` (with `?lobby=`) shows the selected lobby's battle replay full screen. */
const REPLAY_PARAM = 'replay';

export default function LobbyArchiveTab({ lobbyClient, onJoinLobby }: LobbyArchiveTabProps) {
    const [searchParams, setSearchParams] = useSearchParams();
    const selectedLobbyId = searchParams.get('lobby');
    const watchingReplay = selectedLobbyId != null && searchParams.get(REPLAY_PARAM) === '1';

    // Pushed (not replaced) so the browser Back button leaves the replay.
    const handleWatchReplay = () => {
        setSearchParams((prev) => {
            const next = new URLSearchParams(prev);
            next.set(REPLAY_PARAM, '1');
            return next;
        });
    };

    const handleExitReplay = () => {
        setSearchParams(
            (prev) => {
                const next = new URLSearchParams(prev);
                next.delete(REPLAY_PARAM);
                return next;
            },
            { replace: true },
        );
    };

    const handleSelect = (lobbyId: string) => {
        setSearchParams(
            (prev) => {
                const next = new URLSearchParams(prev);
                next.set('lobby', lobbyId);
                next.delete(REPLAY_PARAM);
                next.delete('tab');
                next.delete('batch');
                next.delete('tick');
                return next;
            },
            { replace: true },
        );
    };

    const handleLobbiesDeleted = (deletedIds: string[]) => {
        if (selectedLobbyId == null || !deletedIds.includes(selectedLobbyId)) return;
        setSearchParams(
            (prev) => {
                const next = new URLSearchParams(prev);
                for (const param of ['lobby', REPLAY_PARAM, 'tab', 'batch', 'tick']) next.delete(param);
                return next;
            },
            { replace: true },
        );
    };

    if (watchingReplay) {
        return <LobbyReplayViewer lobbyId={selectedLobbyId} lobbyClient={lobbyClient} onExit={handleExitReplay} />;
    }

    return (
        <PanelLayout
            title="Lobby Archive"
            left={
                <LobbyList
                    lobbyClient={lobbyClient}
                    selectedLobbyId={selectedLobbyId}
                    onSelect={handleSelect}
                    onDeleted={handleLobbiesDeleted}
                />
            }
            leftSize="medium"
            leftClassName="flex flex-col overflow-hidden"
            center={
                selectedLobbyId != null ? (
                    <LobbyDetail
                        key={selectedLobbyId}
                        lobbyId={selectedLobbyId}
                        lobbyClient={lobbyClient}
                        onWatchReplay={handleWatchReplay}
                        onJoinBattle={onJoinLobby}
                    />
                ) : (
                    <div className="flex h-full items-center justify-center text-muted text-sm">
                        Select a lobby to inspect
                    </div>
                )
            }
            centerClassName="flex flex-col overflow-hidden"
        />
    );
}
