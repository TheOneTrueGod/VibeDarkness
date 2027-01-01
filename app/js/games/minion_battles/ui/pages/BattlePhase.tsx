/**
 * BattlePhase - Main battle phase component.
 *
 * Orchestrates BattleSession (engine / camera / renderer), PixiJS canvas, card hand,
 * round tracking, targeting flow, order submission, and server sync.
 */

import React, { useRef, useState, useCallback, useEffect, useMemo, useSyncExternalStore } from 'react';
import type { PlayerState, GameSidebarInfo } from '../../../../types';
import type { MinionBattlesApi } from '../../api/minionBattlesApi';
import type { BattleSession } from '../../game/BattleSession';
import {
    type BattleNet,
    BATTLE_NET_WAITING_HOST_UI_SHOW_POLLS,
} from '../../game/battlenet';
import type { AbilityStatic } from '../../abilities/Ability';
import BattleCanvas from '../components/BattleCanvas';
import ObjectiveMarkerOverlay from '../components/ObjectiveMarkerOverlay';
import TurnIndicator, { type TurnIndicatorSideControls } from '../components/TurnIndicator';
import BattleNoticeSlot from '../components/BattleNoticeSlot';
import ComboMeter from '../components/ComboMeter';
import { DOCK_INSET_PX } from '../components/battleDock/battleDockLayout';
import BattleInfoTabs, { BATTLE_INFO_TABS_MIN_HEIGHT_PX } from '../components/battleRightTabs/BattleInfoTabs';
import TerrainDetailsPanel from '../components/terrainDetails/TerrainDetailsPanel';
import { TERRAIN_DETAILS_HEIGHT_PX } from '../components/terrainDetails/TerrainDetailsView';
import ReactionClaimControls from '../components/ReactionClaimControls';
import {
    createBattleNoticeStore,
    type BattleNotice,
    type BattleNoticeStore,
} from '../components/battleNotices';
import { useBattleDock } from './battlePhase/BattleAbilityBar';
import BattleUISlotLayout from '../../../../components/battleUILayout/BattleUISlotLayout';
import { battleRightColumn } from '../../../../components/battleUILayout/battleRightColumn';
import ColumnSlotPartyAndActions from '../components/battleUiSlots/ColumnSlotPartyAndActions';
import CornerSlotBattleDetails from '../components/battleUiSlots/CornerSlotBattleDetails';
import type { PlayerTileOrderContext } from '../components/playerTileIndicator';
import { WaitAbility } from '../../abilities/WaitAbility';
import BattleSyncStatus from '../components/BattleSyncStatus';
import BattleHostAnchorBanner from '../components/BattleHostAnchorBanner';
import BossFightHud from '../components/boss/BossFightHud';
import { useDebugConsole } from '../../../../contexts/DebugConsoleContext';
import { useLobbySettingsOptional } from '../../../../contexts/LobbySettingsContext';
import { DEFAULT_LOBBY_SETTING_VALUES } from '../../../../lobbySettings/lobbySettings';
import HudEffectCanvas, { type HudEffectCanvasHandle } from '../components/HudEffectCanvas';
import { MISSION_MAP } from '../../storylines';
import { getAbility } from '../../abilities/AbilityRegistry';
import { getTotalAbilityDurationForCast } from '../../abilities/abilityTimings';
import { handleItsCanvasClick, handleItsCanvasRightClick } from '../../game/interaction/itsCanvasInput';
import BattleLoadingScreen from './battlePhase/BattleLoadingScreen';
import { useDelayedFlag } from '../../../../hooks/useDelayedFlag';
import OrderSubmitFailedBanner from './battlePhase/OrderSubmitFailedBanner';
import RewindOverlay from './battlePhase/RewindOverlay';
import BattleReplayOverlay from './battlePhase/BattleReplayOverlay';
import { useBattleReplay } from './battlePhase/useBattleReplay';
import { computeAwaitingServerAfterSubmit, computeTurnIndicatorProps } from './battlePhase/turnIndicatorState';
import { useBossHudPolling } from './battlePhase/useBossHudPolling';
import { useBattleDebugBridge } from './battlePhase/useBattleDebugBridge';
import { usePlaytestBridge } from './battlePhase/usePlaytestBridge';
import { useInteractiveTargetingProgress } from './battlePhase/useInteractiveTargetingProgress';
import { useBattleGhostPlans } from './battlePhase/useBattleGhostPlans';
import { useTeammatePlanningStatus } from './battlePhase/useTeammatePlanningStatus';
import { useBattleSyncNudges } from './battlePhase/useBattleSyncNudges';
import { useReactionClaimMessages } from './battlePhase/useReactionClaimMessages';
import { useBattleOrderMessages } from './battlePhase/useBattleOrderMessages';
import { useAdminCommandMessages } from './battlePhase/useAdminCommandMessages';
import { useRewindOverlay } from './battlePhase/useRewindOverlay';
import ITSTimelineControls from '../components/ITSTimelineControls';
import { abilityDurationSecondsToTicks } from '../components/itsTimelineMath';
import { getActorStepRate } from '../../game/time/actorClock';
import { useInteractionManagerBridge } from './battlePhase/useInteractionManagerBridge';
import { useBattleNetSyncState } from './battlePhase/useBattleNetSyncState';
import { useBattleRoundState } from './battlePhase/useBattleRoundState';
import { useBattleSessionLifecycle } from './battlePhase/useBattleSessionLifecycle';
import { useLobbyHostChangeLog } from './battlePhase/useLobbyHostChangeLog';
import ObjectivesPopover from '../components/objectivesPopover/ObjectivesPopover';
import { useObjectivesPresenter } from './battlePhase/useObjectivesPresenter';
import { useSceneWaitsForCard } from './battlePhase/useSceneWaitsForCard';
import { useBattleSidebarPolling } from './battlePhase/useBattleSidebarPolling';
import { useBattleHudPanelsPolling } from './battlePhase/useBattleHudPanelsPolling';
import type { VictorySnapshot } from '../../storylines/victoryHealthConversion';
import type { LobbyBattleRecording } from '../../replay/lobbyBattleReplay';
import { useHudEffectCanvasBridge } from './battlePhase/useHudEffectCanvasBridge';
import { useBattleTutorial } from './battlePhase/useBattleTutorial';
import TutorialOverlay from '../components/tutorial/TutorialOverlay';
import {
    BATTLE_TURN_PROMPT_LADDER,
    TurnPromptPlaqueFrame,
    TurnPromptScreenLayer,
    turnPromptLayersAt,
    turnPromptThresholds,
} from '../components/turnPrompt/turnPromptStyles';
import { useAttentionStage, useTabTitleNudge } from '../attention/usePlayerAttention';
import { isTurnPromptEnabled, subscribeTurnPromptEnabled } from '../../featureFlags';
import { useCurrentUser } from '../../../../user/useCurrentUser';
import {
    createEmptyTargetingState,
    computeTargetingState,
    type BattleTargetingState,
} from './battlePhase/battlePhaseTargetingState';

interface BattlePhaseProps {
    api: MinionBattlesApi;
    playerId: string;
    isHost: boolean;
    players: Record<string, PlayerState>;
    characterSelections: Record<string, string>;
    missionId: string;
    /** Initial game state from server (if reconnecting). */
    initialGameState?: Record<string, unknown> | null;
    onSidebarInfoChange?: (info: GameSidebarInfo | null) => void;
    /** Host-only: loads the host's campaign Darkness Upgrades so their bag lands in the initial snapshot. */
    onLoadDarknessUpgrades?: () => Promise<import('../../../../types').DarknessUpgradesState | undefined>;
    /** Reports the host's active Darkness Upgrade node ids (all clients) once the battle is loaded. */
    onActiveDarknessUpgradeNodeIds?: (nodeIds: string[]) => void;
    /** Called when victory is achieved. Passes mission result from the winning victory check. */
    onVictory?: (missionResult: string, hungerLoss?: number, snapshot?: VictorySnapshot) => void;
    /** Called when defeat is achieved (all player units dead). */
    onDefeat?: () => void;
    /**
     * Called just before `onVictory` / `onDefeat` with what a replay of this battle needs. Only a page whose
     * battle can be rebuilt from its order log reports one: the end screen offers Watch Replay on it.
     */
    onBattleRecorded?: (recording: LobbyBattleRecording) => void;
    /** Propagates Minion Battles BattleNet recovery overlay to GameScreen (`GET /heartbeat`-driven resync only). */
    onBattleNetResyncingChange?: (resyncing: boolean) => void;
    /** Header slot content, built by GameScreen (player/CI/lobby info). */
    headerSlot?: React.ReactNode;
    /** Right column slot content, built by GameScreen (lobby sidebar). */
    sidebarSlot?: React.ReactNode;
    /** Loading/resync overlay, built by GameScreen; rendered absolutely within the center slot. */
    centerOverlay?: React.ReactNode;
}

/** Fly-to fallback for the objectives popover when the sidebar panel is not mounted (sidebar hidden). */
/** Quiet times of the turn prompt's steps (stable, so the attention hook does not re-arm). */
const BATTLE_TURN_PROMPT_THRESHOLDS = turnPromptThresholds(BATTLE_TURN_PROMPT_LADDER);
/** Alternates with the page title while it is the player's turn and the tab is hidden or unfocused. */
const TURN_PROMPT_TAB_TITLE = '▶ Your turn!';

function getCanvasTopRightRect(el: HTMLElement | null) {
    if (!el) return null;
    const r = el.getBoundingClientRect();
    return { left: r.right - 240, top: r.top + 8, width: 240, height: 80 };
}

/** How long a non-host waits on the host before the loading screen says it is waiting for the party. */
const HOST_WAIT_MESSAGE_DELAY_MS = 3000;

export default function BattlePhase({
    api,
    playerId,
    isHost,
    players,
    characterSelections,
    missionId,
    initialGameState,
    onSidebarInfoChange,
    onLoadDarknessUpgrades,
    onActiveDarknessUpgradeNodeIds,
    onVictory,
    onDefeat,
    onBattleRecorded,
    onBattleNetResyncingChange,
    headerSlot,
    sidebarSlot,
    centerOverlay,
}: BattlePhaseProps) {
    const canSubmitOrders = true;

    const { setBattleBridge, requestDebugTab } = useDebugConsole();
    const { knowledge: accountKnowledge, refetch: refetchUser, isAdmin } = useCurrentUser();

    const sessionRef = useRef<BattleSession | null>(null);
    const netRef = useRef<BattleNet | null>(null);
    const { sendSyncNudge, peerLinks } = useBattleSyncNudges(
        netRef,
        Object.keys(players).filter((id) => id !== playerId),
    );
    const { sendReactionClaimMessage } = useReactionClaimMessages(netRef);
    const { sendAdminCommandMessage } = useAdminCommandMessages(netRef);
    const { sendBattleOrderMessage } = useBattleOrderMessages(netRef);
    const hostPlayerId = useMemo(
        () => Object.values(players).find((p) => p.isHost)?.id,
        [players],
    );
    const hudEffectCanvasRef = useRef<HudEffectCanvasHandle | null>(null);
    const battleCanvasAreaRef = useRef<HTMLDivElement>(null);
    /** Same corner as the canvas area, but ends where the dock begins. */
    const clearAreaRef = useRef<HTMLDivElement>(null);
    // One notice store per mount; useInteractiveTargetingProgress shows ended-early / missing-pick notices in it.
    const battleNoticeStoreRef = useRef<BattleNoticeStore | null>(null);
    if (battleNoticeStoreRef.current == null) {
        battleNoticeStoreRef.current = createBattleNoticeStore();
    }
    const battleNoticeStore = battleNoticeStoreRef.current;
    const [battleNotices, setBattleNotices] = useState<readonly BattleNotice[]>(() =>
        battleNoticeStore.getNotices(),
    );
    useEffect(() => {
        setBattleNotices(battleNoticeStore.getNotices());
        return battleNoticeStore.subscribe(() => setBattleNotices(battleNoticeStore.getNotices()));
    }, [battleNoticeStore]);
    /** Stable engine accessor for self-polling HUD widgets (ComboMeter). */
    const getBattleEngine = useCallback(() => sessionRef.current?.getEngine() ?? null, []);
    const getPlayerName = useCallback((id: string) => players[id]?.name ?? 'Player', [players]);

    const {
        netSyncStatus,
        setNetSyncStatus,
        netSyncDetails,
        resyncInformAck,
        dismissResyncInformAck,
        waitingForHostCatchup,
        hostCatchupHostTick,
        hostCatchupTargetTick,
        hostCatchupStuckHeartbeats,
        fallingBehindHost,
        ticksBehindHost,
        hostAnchorWaitPhase,
        hostAnchorWaitElapsedMs,
        waitingForHostPollStreak,
        blockingHostPausePlane,
        hostPersistBacklogBlocking,
        hostPersistBacklogAcknowledgedTick,
        hostPersistBacklogEngineTick,
        hostPersistQueueDepth,
        hostPersistQueueOldestAgeMs,
        orderPipeline,
        hasReceivedInitialHeartbeat,
        wireNetEvents,
    } = useBattleNetSyncState({ isHost, onBattleNetResyncingChange });
    /** Non-host waits on the host's first heartbeat before it can load. */
    const waitingForHost = !isHost && !hasReceivedInitialHeartbeat;
    const hostWaitIsLong = useDelayedFlag(waitingForHost, HOST_WAIT_MESSAGE_DELAY_MS);

    const {
        roundNumber,
        roundProgress,
        isPaused,
        waitingForOrders,
        activeLocalWaiter,
        myAbilityIds,
        storyPauseActive,
        orderSubmitFailed,
        setOrderSubmitFailed,
        handleSessionEvent: handleRoundSessionEvent,
    } = useBattleRoundState({ playerId, hudEffectCanvasRef });

    /** Ability hovered in the AbilityBar (only set while the card is selectable); overrides the timeline preview. */
    const [hoveredAbility, setHoveredAbility] = useState<AbilityStatic | null>(null);

    const {
        interactiveTargetingState,
        itsCommitInFlight,
        playerTileRefresh,
        getItsPlayaheadTicks,
        autoCommitItsAttemptedRef,
    } = useInteractiveTargetingProgress({
        sessionRef,
        activeLocalWaiter,
        setOrderSubmitFailed,
        battleNoticeStore,
    });
    const itsPreviewActive = interactiveTargetingState !== 'inactive';

    const { renderGhostPlans, setPeerGhostPlansVisibleAfterRewind } = useBattleGhostPlans({
        sessionRef,
        playerId,
        itsPreviewActive,
    });

    const { rewindOverlay, rewindOverlayOpaque, captureAndFade } = useRewindOverlay({
        battleCanvasAreaRef,
        hudEffectCanvasRef,
    });
    const [rewindSeed, setRewindSeed] = useState<{
        savedLocalTick: number;
        playaheadTick: number;
        expectedDurationTicks: number;
    } | null>(null);

    useEffect(() => {
        if (rewindOverlay == null) {
            setRewindSeed(null);
        }
    }, [rewindOverlay]);

    /** Tutorials hear every session event (local orders advance their steps); set once the hook below runs. */
    const tutorialSessionEventRef = useRef<(ev: Parameters<typeof handleRoundSessionEvent>[0]) => void>(() => undefined);
    const handleSessionEvent = useCallback(
        (ev: Parameters<typeof handleRoundSessionEvent>[0], session: BattleSession) => {
            tutorialSessionEventRef.current(ev);
            if (ev.type === 'local_order_submitted') return;
            if (ev.type === 'sequential_targeting_rewind') {
                // Capture peak ticks + ability span before restore — ITS/engine still at playahead here.
                const ticks = getItsPlayaheadTicks();
                let expectedDurationTicks = 0;
                const its = session.interactiveTargeting;
                const eng = session.getEngine();
                if (its.isActive && eng != null && its.abilityId != null && its.unitId != null) {
                    const ability = getAbility(its.abilityId);
                    const caster = eng.getUnit(its.unitId);
                    if (ability && caster) {
                        try {
                            const durationSec = getTotalAbilityDurationForCast(ability, caster, eng);
                            expectedDurationTicks = abilityDurationSecondsToTicks(durationSec, getActorStepRate(caster, eng));
                        } catch {
                            // keep defaults
                        }
                    }
                }
                setRewindSeed(
                    ticks != null
                        ? { ...ticks, expectedDurationTicks }
                        : null,
                );
                setPeerGhostPlansVisibleAfterRewind(true);
                // Hold sim resume until the DOM crossfade finishes.
                session.deferRewindPresentationUntilNotified();
                captureAndFade(session, ev.reason);
                return;
            }
            handleRoundSessionEvent(ev, session);
        },
        [captureAndFade, getItsPlayaheadTicks, handleRoundSessionEvent, setPeerGhostPlansVisibleAfterRewind],
    );
    const handleSessionEventRef = useRef(handleSessionEvent);
    handleSessionEventRef.current = handleSessionEvent;

    useBattleDebugBridge({
        sessionRef,
        netRef,
        setBattleBridge,
    });

    const { bossHud } = useBossHudPolling(sessionRef);

    const targetingStateRef = useRef<BattleTargetingState>(createEmptyTargetingState());
    // Computed in the component body so it's always current before each render.
    // BattleCanvas reads targetingStateRef.current.selectedAbility to suppress drag-to-pan.
    // This must stay a plain render-body assignment (not an effect) — BattleCanvas's RAF loop
    // reads the ref synchronously.
    targetingStateRef.current = computeTargetingState(sessionRef.current, {
        waitingForOrders,
        activeLocalWaiterUnitId: activeLocalWaiter?.unitId ?? null,
        ghostPlans: renderGhostPlans,
    });
    const { activeWorldModifiers, ninjutsuPools } = useBattleHudPanelsPolling(sessionRef);

    // BattleSession captures `onVictory` / `onDefeat` once at creation (mount-once lifecycle), so hand it stable
    // wrappers that read the latest props through a ref. The victory popover plays the objectives cross-off itself,
    // so the snapshot only carries the rows still on the list (not the ones the objectives card already dismissed).
    const outcomePropsRef = useRef({ onVictory, onDefeat, onBattleRecorded });
    outcomePropsRef.current = { onVictory, onDefeat, onBattleRecorded };
    const reportRecording = useCallback(() => {
        const endTick = sessionRef.current?.getEngine()?.gameTick;
        if (endTick == null) return;
        outcomePropsRef.current.onBattleRecorded?.({
            lobbyId: api.getLobbyId(),
            gameId: api.getGameId(),
            missionId,
            viewerPlayerId: playerId,
            endTick,
        });
    }, [api, missionId, playerId]);
    const dismissedObjectiveIdsRef = useRef<string[]>([]);
    const hideObjectivesForVictoryRef = useRef<() => void>(() => undefined);
    const victoryForwardedRef = useRef(false);
    const handleVictory = useCallback(
        (missionResult: string, hungerLoss?: number, snapshot?: VictorySnapshot) => {
            if (victoryForwardedRef.current) return;
            victoryForwardedRef.current = true;
            hideObjectivesForVictoryRef.current();
            reportRecording();
            const dismissed = new Set(dismissedObjectiveIdsRef.current);
            outcomePropsRef.current.onVictory?.(
                missionResult,
                hungerLoss,
                snapshot
                    ? { ...snapshot, objectives: snapshot.objectives.filter((r) => r.optional || !dismissed.has(r.id)) }
                    : undefined,
            );
        },
        [reportRecording],
    );
    const handleDefeat = useCallback(() => {
        reportRecording();
        outcomePropsRef.current.onDefeat?.();
    }, [reportRecording]);

    const meshOrdersEnabled =
        useLobbySettingsOptional()?.values.meshOrders ?? DEFAULT_LOBBY_SETTING_VALUES.meshOrders;
    const { battleInitPhase } = useBattleSessionLifecycle({
        api,
        missionId,
        playerId,
        isHost,
        players,
        characterSelections,
        initialGameState,
        onLoadDarknessUpgrades,
        onActiveDarknessUpgradeNodeIds,
        onVictory: handleVictory,
        onDefeat: handleDefeat,
        sessionRef,
        netRef,
        wireNetEvents,
        onSessionEventRef: handleSessionEventRef,
        setNetSyncStatus,
        sendSyncNudge,
        peerLinks,
        hostPlayerId,
        sendReactionClaimMessage,
        sendBattleOrderMessage,
        sendAdminCommandMessage,
        meshOrdersEnabled,
    });

    const objectivesPresenter = useObjectivesPresenter({
        sessionRef,
        engine: sessionRef.current?.getEngine() ?? null,
        missionId,
        lobbyId: api.getLobbyId(),
        storyPauseActive,
        suppress: itsPreviewActive || rewindOverlay != null,
        objectivesIntro: MISSION_MAP[missionId]?.objectivesIntro,
    });
    dismissedObjectiveIdsRef.current = objectivesPresenter.state.dismissedIds;
    hideObjectivesForVictoryRef.current = objectivesPresenter.hideForVictory;

    const HOST_WAIT_POPOVER_AFTER_HEARTBEATS = BATTLE_NET_WAITING_HOST_UI_SHOW_POLLS;

    const isMyTurn = activeLocalWaiter != null;
    const canUseOrderUi =
        netSyncStatus !== 'synced_pending_ack' &&
        isMyTurn &&
        canSubmitOrders &&
        !storyPauseActive &&
        !waitingForHostCatchup &&
        !hostPersistBacklogBlocking &&
        !blockingHostPausePlane &&
        !sessionRef.current?.isMultiplayerAwaitHostCatchup() &&
        (isHost || !fallingBehindHost);

    const {
        selectedCardIndex,
        selectedAbility,
        nonconfirmedOrder,
        abilityModeByAbilityId,
        handleSetAbilityMode,
        selectedTile,
        tileInspectSeq,
    } = useInteractionManagerBridge({
        sessionRef,
        canUseOrderUi,
        waitingForOrders,
        myAbilityIds,
        battleInitPhase,
    });

    const objectivesPhase = objectivesPresenter.state.phase;
    useSceneWaitsForCard(sessionRef, objectivesPhase === 'intro');
    const objectivesIntroSettled =
        (MISSION_MAP[missionId]?.battleObjectives?.length ?? 0) === 0 ||
        (objectivesPhase !== 'hidden' && objectivesPhase !== 'intro' && objectivesPhase !== 'docking');
    const setTutorialSimulationHold = useCallback(
        (held: boolean) => sessionRef.current?.setLocalSimulationHold(held),
        [sessionRef],
    );
    const tutorial = useBattleTutorial({
        api,
        missionId,
        localPlayerId: playerId,
        engine: sessionRef.current?.getEngine() ?? null,
        camera: sessionRef.current?.getCamera() ?? null,
        knowledge: accountKnowledge,
        refetchUser,
        ready: battleInitPhase === 'ready' && canUseOrderUi && objectivesIntroSettled,
        battleReady: battleInitPhase === 'ready' && objectivesIntroSettled,
        setSimulationHold: setTutorialSimulationHold,
    });
    tutorialSessionEventRef.current = tutorial.onSessionEvent;

    const battleReplay = useBattleReplay({ api, sessionRef, missionId, playerId });

    const showHostCatchupPopover =
        !isHost &&
        isPaused &&
        waitingForHostCatchup &&
        hostCatchupStuckHeartbeats >= HOST_WAIT_POPOVER_AFTER_HEARTBEATS;

    useLobbyHostChangeLog(players, api, playerId, sessionRef);
    useBattleSidebarPolling(roundNumber, players, characterSelections, sessionRef, onSidebarInfoChange);
    useHudEffectCanvasBridge(battleInitPhase, sessionRef, hudEffectCanvasRef, battleCanvasAreaRef);

    // ========================================================================
    // Canvas event callbacks — delegate to manager.
    // ========================================================================
    const handleCanvasClick = useCallback((screenX: number, screenY: number) => {
        const session = sessionRef.current;
        if (session && handleItsCanvasClick(session, screenX, screenY)) {
            return;
        }
        session?.getInteractionManager()?.onCanvasClick(screenX, screenY);
    }, []);

    const handleCanvasRightClick = useCallback((screenX: number, screenY: number, shiftKey: boolean, ctrlKey: boolean, previewOnly = false) => {
        const session = sessionRef.current;
        // ITS right-click resolves (commits) a movement pause, so a drag preview never reaches it.
        if (session && !previewOnly && handleItsCanvasRightClick(session, screenX, screenY, shiftKey, ctrlKey)) {
            return;
        }
        if (previewOnly && session?.interactiveTargeting.isActive) return;
        session?.getInteractionManager()?.onCanvasRightClick(screenX, screenY, shiftKey, ctrlKey, previewOnly);
    }, []);

    const handleCanvasMouseMove = useCallback((screenX: number, screenY: number) => {
        const mgr = sessionRef.current?.getInteractionManager();
        mgr?.onCanvasMouseMove(screenX, screenY);
        // Bypass the React render cycle: write the live world position directly into
        // targetingStateRef so the RAF loop always gets the current mouse location.
        const mw = mgr?.getUIState()?.mouseWorld;
        if (mw && targetingStateRef.current) {
            targetingStateRef.current.mouseWorld = mw;
        }
    }, []);

    const handleForceResync = useCallback(() => {
        netRef.current?.requestResync('manual-force-resync');
    }, []);

    const engine = sessionRef.current?.getEngine() ?? null;
    const renderer = sessionRef.current?.getRenderer() ?? null;
    const camera = sessionRef.current?.getCamera() ?? null;

    // An admin with no living unit of their own (e.g. joined a battle in progress) gets a shortcut to the Admin tab.
    const [adminHasNoUnits, setAdminHasNoUnits] = useState(false);
    useEffect(() => {
        if (!isAdmin || !engine) {
            setAdminHasNoUnits(false);
            return;
        }
        const check = () =>
            setAdminHasNoUnits(!engine.units.some((u) => u.ownerId === playerId && u.isAlive()));
        check();
        const id = window.setInterval(check, 1000);
        return () => window.clearInterval(id);
    }, [isAdmin, engine, playerId]);

    const itsForPlayerTile = sessionRef.current?.interactiveTargeting;
    const playerTileOrderContext: PlayerTileOrderContext | undefined = !engine
        ? undefined
        : itsPreviewActive && itsForPlayerTile?.isActive
          ? itsForPlayerTile.getMarkOrderContextForUi()
          : {
                waitingForOrders: engine.waitingForOrders,
                pendingOrders: engine.state.orderMgr.pendingOrders,
            };
    void playerTileRefresh;

    const showWebRtcConnectionStatus = Object.keys(players).length > 1;

    // Teammate chips beside the plaque (and this player's own planning_status over the mesh).
    const teammateChips = useTeammatePlanningStatus({
        sessionRef,
        playerId,
        players,
        orderContext: playerTileOrderContext,
    });

    const turnIndicatorState = computeTurnIndicatorProps({
        waitingForOrders,
        storyPauseActive,
        canUseOrderUi,
        hostPersistBacklogBlocking,
        playerId,
        players,
    });

    // Turn submitted, waiting on the server: the plaque shows a spinner instead of the ITS controls.
    const awaitingServerAfterSubmit = computeAwaitingServerAfterSubmit({
        itsCommitInFlight,
        orderSubmitFailed,
    });
    // Idle turn prompt (Options card "Turn prompt"): armed while the local player can pick a card (no preview
    // running, nothing submitted). Each new pause (a new game time) restarts the quiet count.
    const turnPromptOn = useSyncExternalStore(subscribeTurnPromptEnabled, isTurnPromptEnabled);
    const turnPromptArmed =
        turnPromptOn
        && turnIndicatorState.state === 'your_turn'
        && canUseOrderUi
        && interactiveTargetingState === 'inactive'
        && !awaitingServerAfterSubmit;
    const turnPromptAttention = useAttentionStage(turnPromptArmed, BATTLE_TURN_PROMPT_THRESHOLDS, {
        armKey: engine?.gameTime,
    });
    const turnPromptLayers = turnPromptLayersAt(BATTLE_TURN_PROMPT_LADDER, turnPromptAttention.stage);
    useTabTitleNudge(turnPromptArmed && turnPromptAttention.away, TURN_PROMPT_TAB_TITLE);

    usePlaytestBridge({
        sessionRef,
        missionId,
        playerId,
        isHost,
        canUseOrderUi,
        interactiveTargetingState,
        awaitingServerAfterSubmit,
    });

    const renderTurnIndicator = (sideControls: TurnIndicatorSideControls) => (
        <TurnPromptPlaqueFrame layers={turnPromptLayers}>
            <TurnIndicator
                variant="strip"
                state={turnIndicatorState.state}
                allyName={turnIndicatorState.allyName}
                freezePresentation={rewindOverlay != null}
                sideControls={sideControls}
                teammateChips={storyPauseActive ? undefined : teammateChips}
                noticeSlot={
                    <>
                        {!isHost && hostAnchorWaitPhase !== 'idle' && (
                            // The banner places itself 24px above the foot of this box.
                            <div className="relative h-14 w-full shrink-0">
                                <BattleHostAnchorBanner phase={hostAnchorWaitPhase} />
                            </div>
                        )}
                        <BattleNoticeSlot notices={battleNotices} actions={sideControls.noticeActions} />
                        <ComboMeter getEngine={getBattleEngine} endCombo={sideControls.endComboAction} />
                        <ReactionClaimControls
                            getEngine={getBattleEngine}
                            netRef={netRef}
                            playerId={playerId}
                            getPlayerName={getPlayerName}
                        />
                    </>
                }
                hostCatchupPopover={
                    showHostCatchupPopover
                        ? {
                              hostTick: hostCatchupHostTick,
                              targetTick: hostCatchupTargetTick,
                              stuckHeartbeats: hostCatchupStuckHeartbeats,
                              onForceResync: handleForceResync,
                          }
                        : null
                }
                orderPipeline={orderPipeline}
                awaitingServerAfterSubmit={awaitingServerAfterSubmit}
                itsControls={
                    interactiveTargetingState !== 'inactive' || rewindOverlay != null
                        ? (
                            <ITSTimelineControls
                                state={
                                    interactiveTargetingState === 'inactive'
                                        ? 'paused'
                                        : interactiveTargetingState
                                }
                                sessionRef={sessionRef}
                                getItsPlayaheadTicks={getItsPlayaheadTicks}
                                setOrderSubmitFailed={setOrderSubmitFailed}
                                autoCommitItsAttemptedRef={autoCommitItsAttemptedRef}
                                rewindToken={rewindOverlay?.token ?? null}
                                rewindSeed={rewindSeed}
                                rewindDurationMs={rewindOverlay?.fadeMs}
                                pauseLabel={sideControls.pauseLabel}
                            />
                        )
                        : null
                }
            />
        </TurnPromptPlaqueFrame>
    );

    const dock = useBattleDock({
        sessionRef,
        hudEffectCanvasRef,
        engine,
        myAbilityIds,
        activeLocalWaiter,
        canUseOrderUi,
        interactiveTargetingState,
        isRewindCrossfade: rewindOverlay != null,
        roundNumber,
        roundProgress,
        isPaused,
        selectedCardIndex,
        nonconfirmedOrder,
        abilityModeByAbilityId,
        handleSetAbilityMode,
        setHoveredAbility,
        renderTurnIndicator,
        turnPromptLayers,
    });

    // One steady loading screen: the engine's init steps (terrain, engine, initial save) used to swap the
    // label two or three times in about a second. The party-wait text only shows once the wait is real.
    if (waitingForHost || !engine || !renderer || !camera || battleInitPhase !== 'ready') {
        return (
            <BattleLoadingScreen
                message={hostWaitIsLong ? 'You must gather your party before venturing forth.' : 'Loading battle…'}
            />
        );
    }

    // itsActive/itsAbility/itsUnitId feed the BattleTimeline preview props below so the timeline
    // reflects the ITS ability even before it has an active-ability instance (e.g. the very
    // first target select, which pauses the engine before queuing any order).
    const its = sessionRef.current?.interactiveTargeting;
    const itsActive = its?.isActive ?? false;
    const itsAbilityId = itsActive && its ? its.abilityId : null;
    const itsUnitId = itsActive && its ? its.unitId : null;
    const itsAbility = itsAbilityId ? getAbility(itsAbilityId) : null;

    const { rightColumn, rightColumnCompact } = battleRightColumn(
        sidebarSlot,
        <BattleInfoTabs getEngine={getBattleEngine} terrain={{ selectedTile, inspectSeq: tileInspectSeq }} />,
        BATTLE_INFO_TABS_MIN_HEIGHT_PX,
        selectedTile && (
            <div className="box-content border-t border-border-custom" style={{ height: TERRAIN_DETAILS_HEIGHT_PX }}>
                <TerrainDetailsPanel getEngine={getBattleEngine} selectedTile={selectedTile} />
            </div>
        ),
    );

    return (
        <>
            <BattleUISlotLayout
                header={headerSlot}
                leftColumn={
                    <ColumnSlotPartyAndActions
                        engine={engine}
                        targetingHighlights={renderer.targetingHighlights}
                        players={players}
                        localPlayerId={playerId}
                        previewAbility={
                            itsActive && itsAbility
                                ? itsAbility
                                : canUseOrderUi
                                  ? (hoveredAbility ?? selectedAbility ?? WaitAbility)
                                  : null
                        }
                        previewOrderUnitId={itsActive && itsUnitId ? itsUnitId : (activeLocalWaiter?.unitId ?? null)}
                        playaheadAbilityId={
                            interactiveTargetingState === 'playing' && engine.waitingForOrders == null
                                ? itsAbilityId
                                : null
                        }
                        ghostPlans={renderGhostPlans}
                        playerTileOrderContext={playerTileOrderContext}
                        showWebRtcConnectionStatus={showWebRtcConnectionStatus}
                    />
                }
                rightColumn={rightColumn}
                showBottomBand={false}
                collapsibleColumns={{
                    leftLabel: 'party and actions',
                    rightLabel: 'combat log and terrain',
                    rightColumnCompact,
                }}
                center={
                    <div className="relative flex h-full min-h-0 w-full flex-col">
                        <div ref={battleCanvasAreaRef} className="relative flex min-h-0 flex-1 flex-col">
                            <BossFightHud
                                boss={bossHud}
                                onRegisterCcStatusTarget={(pageX, pageY) => {
                                    hudEffectCanvasRef.current?.registerHudFlightTarget('boss:cc_status', pageX, pageY);
                                }}
                            />
                            <CornerSlotBattleDetails
                                modifiers={activeWorldModifiers}
                                ninjutsuPools={ninjutsuPools}
                                getItsTicks={getItsPlayaheadTicks}
                            />
                            <BattleSyncStatus
                                variant="battle"
                                isHost={isHost}
                                isPaused={isPaused}
                                syncStatus={netSyncStatus}
                                syncDetails={netSyncDetails}
                                fallingBehindHost={fallingBehindHost}
                                ticksBehindHost={ticksBehindHost}
                                waitingForHostPollStreak={waitingForHostPollStreak}
                                stuckHeartbeats={hostCatchupStuckHeartbeats}
                                deferredOrderCount={orderPipeline.queued}
                                queuedOrders={orderPipeline.queued}
                                sendingOrders={orderPipeline.sending}
                                hostPersistBacklogBlocking={hostPersistBacklogBlocking}
                                hostPersistBacklogAcknowledgedTick={hostPersistBacklogAcknowledgedTick}
                                hostPersistBacklogEngineTick={hostPersistBacklogEngineTick}
                                hostPersistQueueDepth={hostPersistQueueDepth}
                                hostPersistQueueOldestAgeMs={hostPersistQueueOldestAgeMs}
                                hostAnchorWaitElapsedMs={hostAnchorWaitElapsedMs}
                                onRequestBattleReload={() =>
                                    netRef.current?.requestResync('user-reload-from-sync-box')
                                }
                                onAcknowledgeRecoveryContinue={() => netRef.current?.acknowledgeRecoveryContinue()}
                                resyncInformAck={resyncInformAck}
                                onDismissResyncInformAck={dismissResyncInformAck}
                            />
                            {/* `isolate`: the rewind picture covers the battlefield, but not the dock over it. */}
                            <div className="relative isolate flex min-h-0 flex-1 flex-col">
                                <BattleCanvas
                                    engine={engine}
                                    camera={camera}
                                    renderer={renderer}
                                    targetingStateRef={targetingStateRef}
                                    onCanvasClick={handleCanvasClick}
                                    onCanvasRightClick={handleCanvasRightClick}
                                    onCanvasMouseMove={handleCanvasMouseMove}
                                    bottomInsetPx={DOCK_INSET_PX}
                                />
                                <TurnPromptScreenLayer layers={turnPromptLayers} className="z-10" />
                                <ObjectiveMarkerOverlay
                                    engine={engine}
                                    camera={camera}
                                    battleObjectives={MISSION_MAP[missionId]?.battleObjectives ?? []}
                                />
                                {rewindOverlay && (
                                    <RewindOverlay overlay={rewindOverlay} opaque={rewindOverlayOpaque} />
                                )}
                            </div>
                            {orderSubmitFailed && (
                                <OrderSubmitFailedBanner onDismiss={() => setOrderSubmitFailed(false)} />
                            )}
                        </div>
                        <div
                            ref={clearAreaRef}
                            aria-hidden
                            className="pointer-events-none absolute inset-x-0 top-0"
                            style={{ bottom: DOCK_INSET_PX }}
                        />

                        {/* These three and the HUD effect canvas share z-30, so the later one is on top. */}
                        <div className="pointer-events-none absolute inset-0 z-30">{dock}</div>
                        {battleReplay.view && (
                            <BattleReplayOverlay
                                view={battleReplay.view}
                                progress={battleReplay.progress}
                                onExit={battleReplay.stop}
                            />
                        )}
                        {centerOverlay && <div className="absolute inset-0 z-30">{centerOverlay}</div>}
                        {isAdmin && adminHasNoUnits && (
                            <button
                                type="button"
                                className="absolute right-[calc(var(--battle-overlay-right,0px)+0.75rem)] top-3 z-20 rounded border border-amber-600/60 bg-amber-900/70 px-3 py-1.5 text-xs text-amber-200 hover:bg-amber-800/80"
                                onClick={() => requestDebugTab('admin')}
                            >
                                Admin: join battle
                            </button>
                        )}
                    </div>
                }
            />
            <HudEffectCanvas ref={hudEffectCanvasRef} engine={engine} />
            {tutorial.active && (
                <TutorialOverlay
                    tutorial={tutorial.active}
                    engine={engine}
                    camera={camera}
                    // Keeps the panel, and the ring on a unit or tile, off the dock.
                    canvasAreaRef={clearAreaRef}
                    onNext={tutorial.next}
                    onSkip={tutorial.skip}
                />
            )}
            <ObjectivesPopover
                state={objectivesPresenter.state}
                onStart={objectivesPresenter.onStart}
                onPhaseAnimationEnd={objectivesPresenter.onPhaseAnimationEnd}
                fallbackAnchorRect={getCanvasTopRightRect(battleCanvasAreaRef.current)}
            />
        </>
    );
}
