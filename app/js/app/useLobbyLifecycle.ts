import { useCallback, type MutableRefObject } from 'react';
import type { NavigateFunction } from 'react-router-dom';
import type { LobbyClient } from '../LobbyClient';
import { MessageType } from '../MessageTypes';
import type { ClickData } from '../components/GameCanvas';
import type { WebRtcMeshHandle } from '../contexts/WebRtcMeshContext';
import type {
    LobbyState,
    PlayerState,
    AccountState,
    GameStatePayload,
    PollMessagePayload,
} from '../types';
import { campaignHomePath, playerCharacterPath } from '../components/ability-tests/campaignTabPaths';
import { ENABLE_WEBRTC_LOBBY, LOBBY_PATH_PREFIX } from './constants';
import { joinLobbyAllowingAdminBypass } from './joinLobbyWithAdminBypass';
import type { LobbySessionSetters, ShowToast, UserDataUser } from './types';

interface UseLobbyLifecycleArgs extends Pick<LobbySessionSetters, 'setScreen' | 'setCurrentLobby' | 'setCurrentPlayer' | 'setCurrentAccount' | 'setPlayers' | 'setClicks' | 'setConnectionStatus' | 'setLobbyPageState' | 'setLobbyGameId' | 'setLobbyGameType' | 'setLobbyGameData' | 'setCurrentCampaignId' | 'setLastPollMessageId' | 'setPollMessagesReady'> {
    navigate: NavigateFunction;
    showToast: ShowToast;
    user: UserDataUser;
    refetchUser: () => Promise<void>;
    isAdmin: boolean;
    lobbyClient: LobbyClient;
    currentLobby: LobbyState | null;
    currentPlayer: PlayerState | null;
    currentPlayerRef: MutableRefObject<PlayerState | null>;
    webRtcMeshRef: MutableRefObject<WebRtcMeshHandle | null>;
    triggerPlayerFlash: (playerId: string) => void;
}

/** Lobby create / join / leave, lobby-state loading, and poll-message handling. */
export function useLobbyLifecycle({
    navigate,
    showToast,
    user,
    refetchUser,
    isAdmin,
    lobbyClient,
    currentLobby,
    currentPlayer,
    currentPlayerRef,
    webRtcMeshRef,
    triggerPlayerFlash,
    setScreen,
    setCurrentLobby,
    setCurrentPlayer,
    setCurrentAccount,
    setPlayers,
    setClicks,
    setConnectionStatus,
    setLobbyPageState,
    setLobbyGameId,
    setLobbyGameType,
    setLobbyGameData,
    setCurrentCampaignId,
    setLastPollMessageId,
    setPollMessagesReady,
}: UseLobbyLifecycleArgs) {
    const handlePollMessage = useCallback(
        (msg: PollMessagePayload) => {
            const { type, data } = msg;

            if (type === MessageType.CLICK) {
                setClicks((prev) => ({
                    ...prev,
                    [data.playerId as string]: {
                        playerId: data.playerId as string,
                        playerName: data.playerName as string,
                        color: data.color as string,
                        x: data.x as number,
                        y: data.y as number,
                    },
                }));
            } else if (type === MessageType.PLAYER_JOIN) {
                const newPlayer: PlayerState = {
                    id: data.playerId as string,
                    name: data.playerName as string,
                    color: data.color as string,
                    isHost: (data.isHost as boolean) ?? false,
                    isConnected: true,
                };
                setPlayers((prev) => ({ ...prev, [newPlayer.id]: newPlayer }));
            } else if (type === MessageType.PLAYER_LEAVE) {
                const pid = data.playerId as string;
                setPlayers((prev) => {
                    if (!prev[pid]) return prev;
                    return { ...prev, [pid]: { ...prev[pid], isConnected: false } };
                });
            } else if (type === MessageType.HOST_CHANGED) {
                const newHostId = data.newHostId as string;
                setPlayers((prev) => {
                    const updated: Record<string, PlayerState> = {};
                    for (const [id, p] of Object.entries(prev)) {
                        updated[id] = { ...p, isHost: id === newHostId };
                    }
                    return updated;
                });
                setCurrentPlayer((prev) => {
                    if (!prev) return prev;
                    if (prev.id === newHostId) {
                        showToast('You are now the host!', 'info');
                        return { ...prev, isHost: true };
                    }
                    return { ...prev, isHost: false };
                });
            } else if (type === MessageType.WEBRTC_SIGNAL) {
                if (ENABLE_WEBRTC_LOBBY) {
                    const targetId = (data.toPlayerId as string) ?? '';
                    const fromPlayerId = (data.fromPlayerId as string) ?? '';
                    const signal = (data.signal ?? {}) as Record<string, unknown>;
                    const me = currentPlayerRef.current;
                    if (!me || targetId !== me.id) return;
                    if (!webRtcMeshRef.current) return;
                    void webRtcMeshRef.current.handleSignal(fromPlayerId, signal);
                }
            } else if (type === MessageType.PING) {
                const fromPlayerId = (data.fromPlayerId as string) ?? null;
                if (fromPlayerId) {
                    triggerPlayerFlash(fromPlayerId);
                }
            }
            // GAME_PHASE_CHANGED: GameSyncContext refetches full state when it sees this in its poll loop.
        },
        [showToast, triggerPlayerFlash, currentPlayerRef, setClicks, setCurrentPlayer, setPlayers, webRtcMeshRef]
    );

    const handlePollMessagesFromSync = useCallback(
        (messages: PollMessagePayload[]) => {
            for (const msg of messages) {
                handlePollMessage(msg);
            }
        },
        [handlePollMessage],
    );

    const loadGameState = useCallback((state: GameStatePayload) => {
        setLobbyPageState((state.lobbyState === 'in_game' ? 'in_game' : 'home') as 'home' | 'in_game');
        setLobbyGameId(state.gameId ?? null);
        setLobbyGameType(state.gameType ?? null);
        setLobbyGameData(state.game ?? null);

        const newPlayers: Record<string, PlayerState> = {};
        for (const p of Object.values(state.players)) {
            newPlayers[p.id] = p;
        }
        setPlayers(newPlayers);

        // Load clicks
        const newClicks: Record<string, ClickData> = {};
        for (const click of Object.values(state.clicks)) {
            newClicks[click.playerId] = {
                playerId: click.playerId,
                playerName: click.playerName,
                color: click.color,
                x: click.x,
                y: click.y,
            };
        }
        setClicks(newClicks);
    }, [ setClicks, setLobbyGameData, setLobbyGameId, setLobbyGameType, setLobbyPageState, setPlayers]);

    const startInLobby = useCallback(
        async (lobby: LobbyState, player: PlayerState) => {
            try {
                const { gameState, lastMessageId } = await lobbyClient.getLobbyState(lobby.id, player.id);
                loadGameState(gameState as unknown as GameStatePayload);
                setLastPollMessageId(lastMessageId ?? null);
                setPollMessagesReady(true);
                setConnectionStatus('connected');
            } catch (error) {
                console.error('Failed to load lobby state:', error);
                showToast('Failed to load lobby', 'error');
                setConnectionStatus('disconnected');
                setPollMessagesReady(false);
            }
        },
        [lobbyClient, loadGameState, showToast, setConnectionStatus, setLastPollMessageId, setPollMessagesReady]
    );

    const _handleCreateLobby = useCallback(
        async () => {
            try {
                const name = user?.name ?? 'Player';
                const accountId = user?.id ?? 0;
                const result = await lobbyClient.createLobby(`${name}'s Lobby`, accountId);
                const lobby = result.lobby as LobbyState;
                const player = result.player as PlayerState;
                const account = result.account as AccountState;
                setCurrentAccount(account);
                setCurrentLobby(lobby);
                setCurrentPlayer(player);
                setConnectionStatus('connecting');
                setScreen('game');
                navigate(`${LOBBY_PATH_PREFIX}${lobby.id}`, { replace: true });
                setPlayers({ [player.id]: { ...player, isConnected: false } });
                await startInLobby(lobby, player);
            } catch (error) {
                showToast(
                    'Failed to create lobby: ' + (error instanceof Error ? error.message : 'Unknown error'),
                    'error'
                );
            }
        },
        [lobbyClient, showToast, startInLobby, user, navigate, setConnectionStatus, setCurrentAccount, setCurrentLobby, setCurrentPlayer, setPlayers, setScreen]
    );

    const handleJoinLobby = useCallback(
        async (lobbyId: string) => {
            try {
                const result = await joinLobbyAllowingAdminBypass(lobbyClient, lobbyId, isAdmin);
                const lobby = result.lobby as LobbyState;
                const player = result.player as PlayerState;
                const account = result.account as AccountState;
                setCurrentAccount(account);
                setCurrentLobby(lobby);
                setCurrentPlayer(player);
                setConnectionStatus('connecting');
                setScreen('game');
                navigate(`${LOBBY_PATH_PREFIX}${lobby.id}`, { replace: true });
                setPlayers({ [player.id]: { ...player, isConnected: false } });
                await startInLobby(lobby, player);
            } catch (error) {
                showToast(
                    'Failed to join lobby: ' + (error instanceof Error ? error.message : 'Unknown error'),
                    'error'
                );
            }
        },
        [isAdmin, lobbyClient, showToast, startInLobby, navigate, setConnectionStatus, setCurrentAccount, setCurrentLobby, setCurrentPlayer, setPlayers, setScreen]
    );

    const handleLeaveLobby = useCallback(async (characterId?: string) => {
        if (!currentLobby || !currentPlayer) return;
        const lobbyId = currentLobby.id;
        const playerId = currentPlayer.id;

        // Drop game UI immediately so battle heartbeat (BattleNet) and lobby sync unmount;
        // previously we awaited leaveLobby first, so Minion Battles kept polling /heartbeat.
        setCurrentLobby(null);
        setCurrentPlayer(null);
        setCurrentAccount(null);
        setPlayers({});
        setClicks({});
        setConnectionStatus('disconnected');
        setLobbyPageState('home');
        setLobbyGameId(null);
        setLobbyGameType(null);
        setLobbyGameData(null);
        setCurrentCampaignId(null);
        setLastPollMessageId(null);
        setPollMessagesReady(false);
        const home = campaignHomePath(isAdmin, user?.id);
        // typeof guard: DOM onClick handlers can leak a MouseEvent into this optional param
        const target = typeof characterId === 'string' && user?.id ? playerCharacterPath(user.id, characterId) : home;
        navigate(target, { replace: true });
        setScreen('lobby');
        refetchUser();
        showToast('Left the lobby', 'info');

        try {
            await lobbyClient.leaveLobby(lobbyId, playerId);
        } catch (error) {
            console.error('Error leaving lobby:', error);
            showToast(
                'Could not confirm leave with server. Refresh or rejoin if something looks wrong.',
                'error'
            );
        }
    }, [currentLobby, currentPlayer, lobbyClient, showToast, refetchUser, navigate, isAdmin, user?.id, setClicks, setConnectionStatus, setCurrentAccount, setCurrentCampaignId, setCurrentLobby, setCurrentPlayer, setLastPollMessageId, setLobbyGameData, setLobbyGameId, setLobbyGameType, setLobbyPageState, setPlayers, setPollMessagesReady, setScreen]);

    const handleContinueFromMission = useCallback((characterId: string | undefined, missionMapChapterId?: string | null) => {
        if (!currentLobby || !currentPlayer) return;
        const lobbyId = currentLobby.id;
        const playerId = currentPlayer.id;

        setCurrentLobby(null);
        setCurrentPlayer(null);
        setCurrentAccount(null);
        setPlayers({});
        setClicks({});
        setConnectionStatus('disconnected');
        setLobbyPageState('home');
        setLobbyGameId(null);
        setLobbyGameType(null);
        setLobbyGameData(null);
        setCurrentCampaignId(null);
        setLastPollMessageId(null);
        setPollMessagesReady(false);

        const home = campaignHomePath(isAdmin, user?.id);
        const target = characterId && user?.id ? playerCharacterPath(user.id, characterId) : home;
        navigate(target, {
            replace: true,
            state: missionMapChapterId ? { missionMapChapterId } : undefined,
        });
        setScreen('lobby');
        refetchUser();
        showToast('Left the lobby', 'info');

        lobbyClient.leaveLobby(lobbyId, playerId).catch((error) => {
            console.error('Error leaving lobby:', error);
            showToast('Could not confirm leave with server. Refresh or rejoin if something looks wrong.', 'error');
        });
    }, [currentLobby, currentPlayer, lobbyClient, showToast, refetchUser, navigate, isAdmin, user, setClicks, setConnectionStatus, setCurrentAccount, setCurrentCampaignId, setCurrentLobby, setCurrentPlayer, setLastPollMessageId, setLobbyGameData, setLobbyGameId, setLobbyGameType, setLobbyPageState, setPlayers, setPollMessagesReady, setScreen]);

    return { handlePollMessagesFromSync, loadGameState, startInLobby, handleJoinLobby, handleLeaveLobby, handleContinueFromMission };
}
