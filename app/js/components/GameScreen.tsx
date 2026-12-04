/**
 * Game screen - shown when inside a lobby
 */
import React, { useState, useEffect, useCallback, useRef, useMemo, useSyncExternalStore } from 'react';
import Chat from './Chat';
import CiStatusPill from './CiStatusPill';
import LobbyIdBadge from './LobbyIdBadge';
import MissionIdBadge, { selectedMissionIdFromGameData } from './MissionIdBadge';
import type { MessageEntry } from './Chat';
import PlayerList from './PlayerList';
import GameCanvas from './GameCanvas';
import type { ClickData } from './GameCanvas';
import GameList from './GameList';
import type { PlayerState, AccountState, LobbyState, GameSidebarInfo } from '../types';
import ObjectivePanel from '../games/minion_battles/ui/components/ObjectivePanel';
import SidebarBattleSyncDebugCard from '../games/minion_battles/ui/components/SidebarBattleSyncDebugCard';
import { getAlwaysShowSyncStatus, subscribeAlwaysShowSyncStatus } from '../debugFlags';
import {
    getBattleReplayControlSnapshot,
    subscribeBattleReplayControl,
    toggleBattleReplay,
} from '../games/minion_battles/replay/battleReplayControl';
import { LobbyClient } from '../LobbyClient';
import { getGameById } from '../games/list';
import { useGameSyncOptional } from '../contexts/GameSyncContext';
import { isUnifiedSlotLayoutPhase } from '../contexts/gameSyncOptimisticPatch';
import { useCurrentUser } from '../user/useCurrentUser';
import { useToast } from '../contexts/ToastContext';
import { MinionBattlesApi } from '../games/minion_battles/api/minionBattlesApi';
import { useWebRtcMeshOptional } from '../contexts/WebRtcMeshContext';
import { campaignCharacterIdFromSelection } from '../games/minion_battles/state';
import HeaderSlotLobbyInfo from './battleUILayout/HeaderSlotLobbyInfo';
import ColumnSlotChat from './battleUILayout/ColumnSlotChat';
import { TestIds } from '../testing/testIds';

const MOBILE_BREAKPOINT = 768;

function useIsMobileOrTablet(): boolean {
    const [isMobileOrTablet, setIsMobileOrTablet] = useState(() =>
        typeof window !== 'undefined' ? window.matchMedia(`(max-width: ${MOBILE_BREAKPOINT - 1}px)`).matches : false
    );
    useEffect(() => {
        const mql = window.matchMedia(`(max-width: ${MOBILE_BREAKPOINT - 1}px)`);
        const handler = () => setIsMobileOrTablet(mql.matches);
        mql.addEventListener('change', handler);
        return () => mql.removeEventListener('change', handler);
    }, []);
    return isMobileOrTablet;
}

/** Props for game components loaded dynamically */
export interface GameComponentProps {
    lobbyClient: LobbyClient;
    lobbyId: string;
    gameId: string;
    playerId: string;
    /** When set (Minion Battles), the game should prefer this over constructing its own facade. */
    minionBattlesApi?: MinionBattlesApi;
    isHost: boolean;
    players: Record<string, PlayerState>;
    gameData: Record<string, unknown> | null;
    onSidebarInfoChange?: (info: GameSidebarInfo | null) => void;
    onRecordMissionResult?: (
        missionId: string,
        result: string,
        resourceDelta?: Partial<Record<import('../types').CampaignResourceKey, number>>,
        grantKnowledgeKeys?: string[],
        itemIds?: string[],
        researchRewardIds?: string[],
        researchRewards?: import('../types').MissionResearchRewardEntry[],
        options?: {
            controlledNpcs?: boolean;
            /** Host-only: fold mission-end DarknessStrength progression into this PATCH. */
            applyDarknessStrengthProgression?: boolean;
            darknessStrengthPromotions?: import('../darknessStrength/progression').DarknessStrengthDataPromotion[];
            grantDarknessUpgradeIds?: string[];
        }
    ) => Promise<void>;
    /** Host-only: mission-end DarknessStrength progression without recording a mission result (e.g. defeat). */
    onDarknessStrengthMissionEnd?: (
        outcome: 'victory' | 'defeat',
        promotions?: import('../darknessStrength/progression').DarknessStrengthDataPromotion[]
    ) => Promise<void>;
    /** Loads this client's campaign Darkness Upgrades (only the host's are used in battle and for rewards). */
    onLoadDarknessUpgrades?: () => Promise<import('../types').DarknessUpgradesState | undefined>;
    /** Called when user leaves (e.g. from defeat modal). */
    onLeave?: () => void;
    /** Called when the player presses Continue after a victory; passes the campaign character id they
     *  brought (undefined for spectators/control-enemies). Falls back to onLeave if not provided. */
    onContinue?: (characterId: string | undefined, missionMapChapterId?: string | null) => void;
    /** Called when user clicks Try Again after defeat or Continue after victory; creates a new lobby for the given
     *  mission. Returns true on success so the caller can fall back if lobby creation fails.
     *  Optional questLobby stamps quest chain fields on the new lobby. */
    onTryAgain?: (
        missionId: string,
        previousCharacterSelections: Record<string, string>,
        questLobby?: import('../games/minion_battles/storylines/questLobby').QuestLobbyFields | null,
    ) => Promise<boolean>;
    /** Client-only: join the next lobby that the host created after a victory. */
    onJoinNextLobby?: (nextLobbyId: string) => Promise<void>;
    /** Retry after a defeat: claims (or joins) the party's shared retry lobby. Returns true on success. */
    onRetryMission?: () => Promise<boolean>;
    /** Called when host sends an emitted message (e.g. NPC chat) so the UI can show it immediately. */
    onEmittedChatMessage?: (entry: MessageEntry) => void;
    /** Called when the game is about to enter battle so the lobby UI can switch immediately. */
    onBattleStartStatusChange?: (starting: boolean) => void;
    /** BattleNet desync recovery fullscreen overlay (distinct from GameSyncContext lobby poll). */
    onBattleNetResyncingChange?: (resyncing: boolean) => void;
    /** Active campaign context used by campaign mission UX. */
    currentCampaignId?: string | null;
    /** Header slot content (player/CI/lobby info), built by GameScreen. Only used by games that render BattleUISlotLayout. */
    headerSlot?: React.ReactNode;
    /** Right column slot content (chat), built by GameScreen. Only used by games that render BattleUISlotLayout. */
    chatSlot?: React.ReactNode;
    /** Loading/resync overlay, built by GameScreen; rendered absolutely within the game's own center slot. */
    centerOverlay?: React.ReactNode;
}

interface GameScreenProps {
    lobbyClient: LobbyClient;
    lobby: LobbyState;
    player: PlayerState;
    account: AccountState | null;
    players: Record<string, PlayerState>;
    chatMessages: MessageEntry[];
    chatEnabled: boolean;
    clicks: Record<string, ClickData>;
    lobbyPageState: 'home' | 'in_game';
    lobbyGameType: string | null;
    lobbyGameId: string | null;
    lobbyGameData: Record<string, unknown> | null;
    currentCampaignId?: string | null;
    onSendChat: (message: string) => void;
    onCanvasClick: (x: number, y: number) => void;
    /** Leave the lobby; a campaign character id returns to that character's page. */
    onLeave: (characterId?: string) => void;
    onContinue?: (characterId: string | undefined, missionMapChapterId?: string | null) => void;
    onSelectGame: (gameId: string) => void;
    onRecordMissionResult?: (
        missionId: string,
        result: string,
        resourceDelta?: Partial<Record<import('../types').CampaignResourceKey, number>>,
        grantKnowledgeKeys?: string[],
        itemIds?: string[],
        researchRewardIds?: string[],
        researchRewards?: import('../types').MissionResearchRewardEntry[],
        options?: {
            controlledNpcs?: boolean;
            applyDarknessStrengthProgression?: boolean;
            darknessStrengthPromotions?: import('../darknessStrength/progression').DarknessStrengthDataPromotion[];
            grantDarknessUpgradeIds?: string[];
        }
    ) => Promise<void>;
    /** Host-only: mission-end DarknessStrength progression without addMissionResult (defeat). */
    onDarknessStrengthMissionEnd?: (
        outcome: 'victory' | 'defeat',
        promotions?: import('../darknessStrength/progression').DarknessStrengthDataPromotion[]
    ) => Promise<void>;
    onLoadDarknessUpgrades?: () => Promise<import('../types').DarknessUpgradesState | undefined>;
    /** Create a new lobby for the given mission and navigate to it (e.g. Try Again after defeat). */
    onTryAgain?: (
        missionId: string,
        previousCharacterSelections: Record<string, string>,
        questLobby?: import('../games/minion_battles/storylines/questLobby').QuestLobbyFields | null,
    ) => Promise<boolean>;
    /** Client-only: join the next lobby that the host created after a victory. */
    onJoinNextLobby?: (nextLobbyId: string) => Promise<void>;
    /** Retry after a defeat: claims (or joins) the party's shared retry lobby. Returns true on success. */
    onRetryMission?: () => Promise<boolean>;
    /** Called when the game sends an emitted message (e.g. NPC chat) so the UI can show it immediately. */
    onEmittedChatMessage?: (entry: MessageEntry) => void;
    /** Sends a WebRTC ping event to other players. */
    onPing?: () => void;
    /** Player IDs whose cards should currently flash (e.g. WebRTC ping highlight). */
    flashingPlayerIds?: string[];
}

export default function GameScreen({
    lobbyClient,
    lobby,
    player,
    players,
    chatMessages,
    chatEnabled,
    clicks,
    lobbyPageState,
    lobbyGameType,
    lobbyGameId,
    lobbyGameData,
    currentCampaignId = null,
    onSendChat,
    onCanvasClick,
    onLeave,
    onContinue,
    onSelectGame,
    onRecordMissionResult,
    onDarknessStrengthMissionEnd,
    onLoadDarknessUpgrades,
    onTryAgain,
    onJoinNextLobby,
    onRetryMission,
    onEmittedChatMessage,
    onPing,
    flashingPlayerIds,
}: GameScreenProps) {
    const { isAdmin } = useCurrentUser();
    const { showToast } = useToast();
    const gameSync = useGameSyncOptional();
    const webRtcMesh = useWebRtcMeshOptional();
    const pingEnabled = webRtcMesh?.ready ?? false;
    const webRtcPeerConnected = webRtcMesh?.peerConnected;
    const [GameComp, setGameComp] = useState<React.ComponentType<GameComponentProps> | null>(null);
    const [gameLoadError, setGameLoadError] = useState<string | null>(null);
    const [gameSidebarInfo, setGameSidebarInfo] = useState<GameSidebarInfo | null>(null);
    const [battlePlayerListHidden, setBattlePlayerListHidden] = useState(false);
    const [adminRestartLoading, setAdminRestartLoading] = useState(false);

    const effectiveLobbyPageState = gameSync?.gameState?.lobbyState ?? lobbyPageState;
    const effectiveLobbyGameId = gameSync?.gameState?.gameId ?? lobbyGameId;
    const effectiveLobbyGameType = gameSync?.gameState?.gameType ?? lobbyGameType;
    const effectiveLobbyGameData = gameSync?.gameState?.game ?? lobbyGameData;
    const basePlayers: Record<string, PlayerState> = gameSync?.gameState?.players
        ? Object.fromEntries(Object.entries(gameSync.gameState.players).map(([k, p]) => [k, p as PlayerState]))
        : players;
    const effectivePlayers = useMemo(() => {
        if (!webRtcPeerConnected || Object.keys(webRtcPeerConnected).length === 0) return basePlayers;
        return Object.fromEntries(
            Object.entries(basePlayers).map(([id, p]) => {
                const connected = webRtcPeerConnected[id];
                if (id === player.id || connected === undefined) return [id, p];
                return [id, { ...p, isConnected: connected }];
            })
        );
    }, [basePlayers, webRtcPeerConnected, player.id]);

    /** Campaign character this player has selected, so Leave returns to that character's page. */
    const myCampaignCharacterId = campaignCharacterIdFromSelection(
        ((effectiveLobbyGameData?.characterSelections ?? effectiveLobbyGameData?.character_selections) as
            | Record<string, string>
            | undefined)?.[player.id],
    );

    const minionBattlesApi = useMemo((): MinionBattlesApi | undefined => {
        if (effectiveLobbyGameType !== 'minion_battles') return undefined;
        return new MinionBattlesApi(lobbyClient, lobby.id, effectiveLobbyGameId ?? '', player.id);
    }, [effectiveLobbyGameType, lobbyClient, lobby.id, effectiveLobbyGameId, player.id]);

    const [battleNetResyncing, setBattleNetResyncing] = useState(false);

    const isLoading = gameSync?.syncStatus === 'loading';

    // Only show resyncing overlay during battle; pre-battle phases use GameSyncContext's unified
    // poll loop (full state on a phase-based cadence) and don't need to block the whole screen
    const gamePhase = effectiveLobbyGameData?.gamePhase ?? effectiveLobbyGameData?.game_phase;
    const selectedMissionId = selectedMissionIdFromGameData(effectiveLobbyGameData);
    const inBattle = gamePhase === 'battle';
    const alwaysShowSyncStatus = useSyncExternalStore(
        subscribeAlwaysShowSyncStatus,
        getAlwaysShowSyncStatus,
        getAlwaysShowSyncStatus,
    );
    const showResyncOverlay = isLoading || (battleNetResyncing && inBattle);
    const showAdminRestartBattle =
        isAdmin &&
        inBattle &&
        effectiveLobbyGameType === 'minion_battles' &&
        !!effectiveLobbyGameId;
    const battleReplayControl = useSyncExternalStore(
        subscribeBattleReplayControl,
        getBattleReplayControlSnapshot,
        getBattleReplayControlSnapshot,
    );
    const showBattleReplay =
        inBattle && effectiveLobbyGameType === 'minion_battles' && battleReplayControl.available;

    // Load game component dynamically when game type changes
    useEffect(() => {
        if (effectiveLobbyPageState !== 'in_game' || !effectiveLobbyGameType) {
            setGameComp(null);
            setGameLoadError(null);
            setBattlePlayerListHidden(false);
            return;
        }

        const game = getGameById(effectiveLobbyGameType);
        if (!game) {
            setGameLoadError('Unknown game type');
            return;
        }

        let cancelled = false;
        setGameLoadError(null);

        import(`../games/${effectiveLobbyGameType}/Game.tsx`)
            .then((mod) => {
                if (!cancelled) {
                    setGameComp(() => mod.default);
                }
            })
            .catch((err) => {
                console.error('Failed to load game:', err);
                if (!cancelled) {
                    setGameLoadError(`Failed to load game: ${game.title}`);
                }
            });

        return () => {
            cancelled = true;
        };
    }, [effectiveLobbyPageState, effectiveLobbyGameType]);

    useEffect(() => {
        setBattlePlayerListHidden(false);
    }, [effectiveLobbyGameId, effectiveLobbyGameType]);

    const isHost = player.isHost ?? false;
    const isMobileOrTablet = useIsMobileOrTablet();
    const [chatPanelOpen, setChatPanelOpen] = useState(false);
    const [lastSeenMessageCount, setLastSeenMessageCount] = useState(0);

    const unreadCount = isMobileOrTablet && !chatPanelOpen
        ? Math.max(0, chatMessages.length - lastSeenMessageCount)
        : 0;

    const openChat = useCallback(() => {
        setChatPanelOpen(true);
        setLastSeenMessageCount(chatMessages.length);
    }, [chatMessages.length]);

    const closeChat = useCallback(() => setChatPanelOpen(false), []);

    const handleAdminRestartBattle = useCallback(async () => {
        if (!effectiveLobbyGameId || adminRestartLoading) return;
        setAdminRestartLoading(true);
        try {
            await lobbyClient.resetBattleToInitialSnapshot(lobby.id, effectiveLobbyGameId, player.id);
            gameSync?.requestResync();
            showToast('Mission combat restarted from mission definition', 'success');
        } catch (e) {
            showToast(e instanceof Error ? e.message : 'Failed to reset battle', 'error');
        } finally {
            setAdminRestartLoading(false);
        }
    }, [
        adminRestartLoading,
        effectiveLobbyGameId,
        gameSync,
        lobby.id,
        lobbyClient,
        player.id,
        showToast,
    ]);

    useEffect(() => {
        if (chatPanelOpen) {
            setLastSeenMessageCount(chatMessages.length);
        }
    }, [chatPanelOpen, chatMessages.length]);

    const wasMobileOrTablet = useRef(isMobileOrTablet);
    useEffect(() => {
        if (isMobileOrTablet && !wasMobileOrTablet.current) {
            setChatPanelOpen(false);
        }
        wasMobileOrTablet.current = isMobileOrTablet;
    }, [isMobileOrTablet]);

    const chatTopContent = useMemo(() => {
        const showSyncDebugCard =
            alwaysShowSyncStatus && inBattle && effectiveLobbyGameType === 'minion_battles';
        if (!gameSidebarInfo && !showSyncDebugCard) return null;

        return (
            <div className="flex flex-col">
                {showSyncDebugCard ? (
                    <div
                        className={
                            gameSidebarInfo != null ? 'border-b border-border-custom pb-2' : undefined
                        }
                    >
                        <SidebarBattleSyncDebugCard />
                    </div>
                ) : null}
                {gameSidebarInfo != null ? (
                    <div className={showSyncDebugCard ? 'pt-2' : undefined}>
                        <ObjectivePanel objectives={gameSidebarInfo.objectives} />
                    </div>
                ) : null}
            </div>
        );
    }, [gameSidebarInfo, alwaysShowSyncStatus, inBattle, effectiveLobbyGameType]);

    const chatHeaderLeaveButton = useMemo(
        () => (
            <div className="flex items-center gap-2">
                {showBattleReplay ? (
                    <button
                        type="button"
                        data-testid={TestIds.battleReplay}
                        className="px-3 py-2 bg-surface-light text-white font-semibold text-xs rounded hover:bg-surface-light/80 transition-colors shrink-0 disabled:opacity-50"
                        onClick={toggleBattleReplay}
                        title={
                            battleReplayControl.phase === 'idle'
                                ? 'Watch the battle again from the start, up to now'
                                : 'Return to the live battle'
                        }
                    >
                        {battleReplayControl.phase === 'loading'
                            ? 'Loading…'
                            : battleReplayControl.phase === 'playing'
                              ? 'Exit replay'
                              : 'Replay'}
                    </button>
                ) : null}
                {showAdminRestartBattle ? (
                    <button
                        type="button"
                        className="px-3 py-2 bg-warning text-secondary font-semibold text-xs rounded hover:bg-warning/90 transition-colors shrink-0 disabled:opacity-50"
                        onClick={handleAdminRestartBattle}
                        disabled={adminRestartLoading}
                    >
                        {adminRestartLoading ? 'Restarting…' : 'Restart'}
                    </button>
                ) : (
                    <button
                        type="button"
                        className="px-3 py-2 bg-primary text-secondary font-semibold text-xs rounded hover:bg-primary-hover transition-colors shrink-0"
                        onClick={onPing}
                        disabled={!pingEnabled}
                    >
                        Ping
                    </button>
                )}
                <button
                    type="button"
                    data-testid={TestIds.lobbyLeave}
                    className="px-4 py-2 bg-danger text-white font-semibold text-sm rounded hover:bg-danger-hover transition-colors shrink-0"
                    onClick={isHost && inBattle ? () => { window.location.href = '/'; } : () => onLeave(myCampaignCharacterId ?? undefined)}
                >
                    Leave
                </button>
            </div>
        ),
        [
            adminRestartLoading,
            battleReplayControl.phase,
            handleAdminRestartBattle,
            inBattle,
            isHost,
            myCampaignCharacterId,
            onLeave,
            onPing,
            pingEnabled,
            showAdminRestartBattle,
            showBattleReplay,
        ],
    );

    const shouldHideBattlePlayerList =
        effectiveLobbyPageState === 'in_game' &&
        effectiveLobbyGameType === 'minion_battles' &&
        (battlePlayerListHidden ||
            (effectiveLobbyGameData?.gamePhase ?? effectiveLobbyGameData?.game_phase) === 'battle');

    /** Desktop Minion Battles character select / battle / pre/post-mission story: shared BattleUISlotLayout shell
     *  (header/chat built here and handed down as props; the rest of the screen is owned by the game component). */
    const usesUnifiedSlotLayout =
        !isMobileOrTablet &&
        effectiveLobbyPageState === 'in_game' &&
        effectiveLobbyGameType === 'minion_battles' &&
        isUnifiedSlotLayoutPhase(typeof gamePhase === 'string' ? gamePhase : null);

    const lobbyHeader = useMemo(
        () => (
            <div className="flex flex-wrap items-center gap-2 sm:gap-3 px-2 sm:px-4 py-3 bg-surface rounded mb-4">
                <div className="min-w-0 flex-1 flex items-center gap-2">
                    <span className="truncate">{player.name}</span>
                    {isHost && (
                        <span className="px-2 py-1 bg-warning text-secondary rounded text-xs font-bold shrink-0">
                            HOST
                        </span>
                    )}
                </div>
                <div className="flex-shrink-0 flex items-center justify-center min-w-0 max-w-[50%] sm:max-w-none">
                    <div className="flex items-center gap-2 sm:gap-3 min-w-0">
                        {isAdmin ? <CiStatusPill embedded /> : null}
                        <span className="text-lg sm:text-xl font-semibold truncate">{lobby.name}</span>
                        <LobbyIdBadge id={lobby.id} className="hidden sm:inline" />
                        <MissionIdBadge missionId={selectedMissionId} className="hidden sm:inline" />
                    </div>
                </div>
                <div className="flex-1 flex justify-end items-center gap-2 sm:gap-3 min-w-0">
                    {isMobileOrTablet && (
                        <button
                            type="button"
                            onClick={openChat}
                            className="relative p-2 rounded bg-surface-light hover:bg-surface-light/80 transition-colors shrink-0"
                            aria-label="Open chat"
                        >
                            <svg className="w-6 h-6 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
                                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 6h16M4 12h16M4 18h16" />
                            </svg>
                            {unreadCount > 0 && (
                                <span className="absolute -top-0.5 -right-0.5 flex h-5 min-w-[20px] items-center justify-center rounded-full bg-danger px-1.5 text-xs font-bold text-white">
                                    {unreadCount > 99 ? '99+' : unreadCount}
                                </span>
                            )}
                        </button>
                    )}
                </div>
            </div>
        ),
        [
            isAdmin,
            isHost,
            isMobileOrTablet,
            lobby.id,
            lobby.name,
            openChat,
            player.name,
            selectedMissionId,
            unreadCount,
        ],
    );

    const headerSlot = useMemo(
        () => (
            <HeaderSlotLobbyInfo
                playerName={player.name}
                isHost={isHost}
                isAdmin={isAdmin}
                lobbyName={lobby.name}
                lobbyId={lobby.id}
                missionId={selectedMissionId}
            />
        ),
        [player.name, isHost, isAdmin, lobby.name, lobby.id, selectedMissionId],
    );

    const centralSection = useMemo(
        () => (gamePanelRounding: string, overlayRounding: string) => (
            <div className="flex-1 relative flex flex-col min-h-0">
                {isLoading && effectiveLobbyPageState !== 'in_game' && (
                    <div
                        className="absolute inset-0 z-20 flex flex-col items-center justify-center bg-surface"
                        aria-busy="true"
                        aria-live="polite"
                    >
                        <div className="flex flex-col items-center gap-4 px-6 py-6 bg-surface rounded-xl border border-border-custom shadow-xl">
                            <div className="w-16 h-16 border-4 border-primary border-t-transparent rounded-full animate-spin" />
                            <p className="text-muted">Loading game state...</p>
                        </div>
                    </div>
                )}
                {effectiveLobbyPageState === 'home' && !isLoading && <GameList isHost={isHost} onSelectGame={onSelectGame} />}
                {effectiveLobbyPageState === 'in_game' && effectiveLobbyGameType && (
                    <div
                        className={`flex-1 relative flex items-center justify-center bg-surface overflow-hidden min-h-0 ${gamePanelRounding}`}
                    >
                        {gameLoadError ? (
                            <p className="p-5 text-danger">{gameLoadError}</p>
                        ) : GameComp ? (
                            <>
                                <GameComp
                                    lobbyClient={lobbyClient}
                                    lobbyId={lobby.id}
                                    gameId={effectiveLobbyGameId ?? ''}
                                    minionBattlesApi={minionBattlesApi}
                                    playerId={player.id}
                                    isHost={isHost}

                                    players={effectivePlayers}
                                    gameData={effectiveLobbyGameData}
                                    onSidebarInfoChange={setGameSidebarInfo}
                                    onRecordMissionResult={onRecordMissionResult}
                                    onDarknessStrengthMissionEnd={onDarknessStrengthMissionEnd}
                                    onLoadDarknessUpgrades={onLoadDarknessUpgrades}
                                    onLeave={onLeave}
                                    onContinue={onContinue}
                                    onTryAgain={onTryAgain}
                                    onJoinNextLobby={onJoinNextLobby}
                                    onRetryMission={onRetryMission}
                                    onEmittedChatMessage={onEmittedChatMessage}
                                    onBattleStartStatusChange={setBattlePlayerListHidden}
                                    onBattleNetResyncingChange={setBattleNetResyncing}
                                    currentCampaignId={currentCampaignId}
                                />
                                {showResyncOverlay && (
                                    <div
                                        className={`absolute inset-0 z-20 flex flex-col items-center justify-center bg-black/40 ${overlayRounding}`}
                                        style={{ pointerEvents: 'auto' }}
                                        aria-busy="true"
                                        aria-live="polite"
                                    >
                                        <div className="flex flex-col items-center gap-4 px-6 py-6 bg-surface rounded-xl border border-border-custom shadow-xl">
                                            <div className="w-16 h-16 border-4 border-primary border-t-transparent rounded-full animate-spin" />
                                            <p className="text-muted">
                                                {isLoading
                                                    ? 'Loading game state...'
                                                    : battleNetResyncing && !isLoading
                                                      ? 'Resyncing battle…'
                                                      : 'Resyncing...'}
                                            </p>
                                        </div>
                                    </div>
                                )}
                            </>
                        ) : (
                            <>
                                <div className="flex flex-col items-center gap-4 text-muted">
                                    <p>Loading game...</p>
                                </div>
                                {showResyncOverlay && (
                                    <div
                                        className={`absolute inset-0 z-20 flex flex-col items-center justify-center bg-black/40 ${overlayRounding}`}
                                        style={{ pointerEvents: 'auto' }}
                                        aria-busy="true"
                                    >
                                        <div className="flex flex-col items-center gap-4 px-6 py-6 bg-surface rounded-xl border border-border-custom shadow-xl">
                                            <div className="w-16 h-16 border-4 border-primary border-t-transparent rounded-full animate-spin" />
                                            <p className="text-muted">Loading game state...</p>
                                        </div>
                                    </div>
                                )}
                            </>
                        )}
                    </div>
                )}
                {effectiveLobbyPageState === 'home' && !isLoading && <GameCanvas clicks={clicks} onCanvasClick={onCanvasClick} />}
            </div>
        ),
        [
            GameComp,
            battleNetResyncing,
            clicks,
            currentCampaignId,
            effectiveLobbyGameData,
            effectiveLobbyGameId,
            effectiveLobbyGameType,
            effectiveLobbyPageState,
            effectivePlayers,
            gameLoadError,
            isHost,
            isLoading,
            lobby.id,
            lobbyClient,
            minionBattlesApi,
            onEmittedChatMessage,
            onJoinNextLobby,
            onRetryMission,
            onLeave,
            onRecordMissionResult,
            onDarknessStrengthMissionEnd,
            onLoadDarknessUpgrades,
            onSelectGame,
            onTryAgain,
            onCanvasClick,
            player.id,
            showResyncOverlay,
            onContinue,
        ],
    );

    const playerListSection =
        !shouldHideBattlePlayerList ? (
            <PlayerList
                players={effectivePlayers}
                currentPlayerId={player.id}
                characterSelections={
                    effectiveLobbyGameData != null
                        ? (effectiveLobbyGameData.characterSelections as Record<string, string>) ??
                          (effectiveLobbyGameData.character_selections as Record<string, string>)
                        : undefined
                }
                readyPlayerIds={
                    effectiveLobbyGameData != null &&
                    (effectiveLobbyGameData.gamePhase ?? effectiveLobbyGameData.game_phase) === 'character_select'
                        ? ((effectiveLobbyGameData.characterSelectReadyPlayerIds ??
                              effectiveLobbyGameData.character_select_ready_player_ids) as string[] | undefined) ?? []
                        : undefined
                }
                flashingPlayerIds={flashingPlayerIds}
            />
        ) : null;

    const chatPanel = (
        <Chat
            messages={chatMessages}
            enabled={chatEnabled}
            onSend={onSendChat}
            topContent={chatTopContent}
            headerRightContent={chatHeaderLeaveButton}
        />
    );

    const chatSlot = (
        <ColumnSlotChat
            messages={chatMessages}
            enabled={chatEnabled}
            onSend={onSendChat}
            topContent={chatTopContent}
            headerRightContent={chatHeaderLeaveButton}
        />
    );

    const centerOverlay = showResyncOverlay ? (
        <div
            className="absolute inset-0 z-20 flex flex-col items-center justify-center bg-black/40"
            style={{ pointerEvents: 'auto' }}
            aria-busy="true"
            aria-live="polite"
        >
            <div className="flex flex-col items-center gap-4 px-6 py-6 bg-surface rounded-xl border border-border-custom shadow-xl">
                <div className="w-16 h-16 border-4 border-primary border-t-transparent rounded-full animate-spin" />
                <p className="text-muted">
                    {isLoading
                        ? 'Loading game state...'
                        : battleNetResyncing && !isLoading
                          ? 'Resyncing battle…'
                          : 'Resyncing...'}
                </p>
            </div>
        </div>
    ) : null;

    if (isMobileOrTablet) {
        return (
            <div className="flex h-screen max-md:flex-col">
                <div className="flex-1 flex flex-col p-4 min-w-0">
                    {lobbyHeader}
                    {centralSection('rounded-lg', 'rounded-lg')}
                    {playerListSection}
                </div>
                <>
                    {chatPanelOpen && (
                        <div
                            className="fixed inset-0 z-40 bg-black/50 md:bg-transparent"
                            aria-hidden
                            onClick={closeChat}
                        />
                    )}
                    <div
                        className={`
                            fixed top-0 right-0 z-50 h-full w-full max-w-sm flex flex-col bg-surface border-l border-border-custom
                            shadow-lg transition-transform duration-300 ease-out
                            ${chatPanelOpen ? 'translate-x-0' : 'translate-x-full'}
                        `}
                    >
                        <Chat
                            messages={chatMessages}
                            enabled={chatEnabled}
                            onSend={onSendChat}
                            isSlideOver
                            onClose={closeChat}
                            topContent={chatTopContent}
                            headerRightContent={chatHeaderLeaveButton}
                        />
                    </div>
                </>
            </div>
        );
    }

    if (usesUnifiedSlotLayout) {
        return (
            <div className="flex h-screen min-h-0 flex-col">
                {gameLoadError ? (
                    <div className="flex h-full w-full flex-col items-center justify-center gap-4 text-muted">
                        <p className="text-danger">{gameLoadError}</p>
                    </div>
                ) : GameComp ? (
                    <GameComp
                        lobbyClient={lobbyClient}
                        lobbyId={lobby.id}
                        gameId={effectiveLobbyGameId ?? ''}
                        minionBattlesApi={minionBattlesApi}
                        playerId={player.id}
                        isHost={isHost}
                        players={effectivePlayers}
                        gameData={effectiveLobbyGameData}
                        onSidebarInfoChange={setGameSidebarInfo}
                        onRecordMissionResult={onRecordMissionResult}
                        onDarknessStrengthMissionEnd={onDarknessStrengthMissionEnd}
                        onLoadDarknessUpgrades={onLoadDarknessUpgrades}
                        onLeave={onLeave}
                        onContinue={onContinue}
                        onTryAgain={onTryAgain}
                        onJoinNextLobby={onJoinNextLobby}
                        onRetryMission={onRetryMission}
                        onEmittedChatMessage={onEmittedChatMessage}
                        onBattleStartStatusChange={setBattlePlayerListHidden}
                        onBattleNetResyncingChange={setBattleNetResyncing}
                        currentCampaignId={currentCampaignId}
                        headerSlot={headerSlot}
                        chatSlot={chatSlot}
                        centerOverlay={centerOverlay}
                    />
                ) : (
                    <div className="flex h-full w-full flex-col items-center justify-center gap-4 text-muted">
                        <p>Loading game...</p>
                    </div>
                )}
            </div>
        );
    }

    return (
        <div className="flex h-screen max-md:flex-col">
            {/* Classic lobby / non-unified games: mirror Chat `w-80` so the main column stays centered.
                Desktop Minion Battles character_select uses the unified branch above (no spacer / no bottom PlayerList). */}
            <div className="w-80 shrink-0" aria-hidden="true" />
            <div className="flex min-w-0 flex-1 flex-col p-4">
                {lobbyHeader}
                {centralSection('rounded-lg', 'rounded-lg')}
                {playerListSection}
            </div>
            {chatPanel}
        </div>
    );
}
