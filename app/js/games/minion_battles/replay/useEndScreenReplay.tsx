/**
 * Watch Replay on the victory / defeat screen: plays the battle that just ended over the end screen, and
 * returns to it when the battle ends again or the player exits.
 *
 * The battle page reports its recording as it ends (`BattlePhase`'s `onBattleRecorded`). It is kept here, above
 * the battle page, because a win can go through the post-mission story before the end screen opens. A page that
 * reports nothing (minigames, battles whose orders are not logged) gets no `watchReplay`, so no button.
 */
import React, { useCallback, useRef, useState } from 'react';
import type { PlayerState } from '../../../types';
import type { MinionBattlesApi } from '../api/minionBattlesApi';
import { isSameRecording, loadLobbyBattleReplay, type LobbyBattleRecording } from './lobbyBattleReplay';
import ReplayScreen from './ReplayScreen';

export interface EndScreenReplay {
    onBattleRecorded: (recording: LobbyBattleRecording) => void;
    /** Starts the replay; undefined when this lobby has no battle to replay. */
    watchReplay: (() => void) | undefined;
    /** Render after the end screen, so it draws on top. Null while no replay is open. */
    replayScreen: React.ReactNode;
}

export function useEndScreenReplay(args: {
    api: MinionBattlesApi;
    players: Record<string, PlayerState>;
}): EndScreenReplay {
    const { api, players } = args;
    const [reported, setReported] = useState<LobbyBattleRecording | null>(null);
    const [watching, setWatching] = useState(false);
    const playersRef = useRef(players);
    playersRef.current = players;

    const onBattleRecorded = useCallback((next: LobbyBattleRecording) => {
        // A resync after the end reports the same battle again: keep the object, so an open replay does not reload.
        setReported((prev) => (isSameRecording(prev, next) ? prev : next));
    }, []);

    // The next mission can reuse this component with another lobby: never offer the previous one's battle.
    const recording =
        reported?.lobbyId === api.getLobbyId() && reported.gameId === api.getGameId() ? reported : null;

    const load = useCallback(() => {
        if (!recording) return Promise.resolve({ ok: false as const, error: 'There is no battle to replay' });
        return loadLobbyBattleReplay(api.getLobbyClient(), recording, { players: Object.values(playersRef.current) });
    }, [api, recording]);
    const watchReplay = useCallback(() => setWatching(true), []);
    const exit = useCallback(() => setWatching(false), []);

    return {
        onBattleRecorded,
        watchReplay: recording ? watchReplay : undefined,
        replayScreen:
            recording && watching ? (
                <ReplayScreen
                    load={load}
                    onExit={exit}
                    exitAtEnd
                    loadingLabel="Loading replay…"
                    backLabel="Back"
                />
            ) : null,
    };
}
