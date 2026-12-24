/**
 * RealtimeBattlePhase - the battle page of a lobby that plays in real time. Takes the same props as `BattlePhase` and
 * uses the same layout and HUD parts, without anything that belongs to taking turns.
 *
 * The session, the net and the input controller come from `useRealtimeBattleLifecycle`. The engine and the camera are
 * replaced now and then (rebase), so they are read from the session on every render.
 */
import React, { useCallback, useEffect, useRef, useSyncExternalStore } from 'react';
import BattleUISlotLayout from '../../../../../components/battleUILayout/BattleUISlotLayout';
import ColumnSlotLobbySidebar from '../../../../../components/battleUILayout/ColumnSlotLobbySidebar';
import { useDelayedFlag } from '../../../../../hooks/useDelayedFlag';
import type { BattleSession, BattleSessionEvent } from '../../../game/BattleSession';
import type { RealtimeInputUiState } from '../../../game/realtimeInput/RealtimeInputController';
import { REALTIME_CARD_KEY_LABELS } from '../../../game/realtimeInput/realtimeKeymap';
import type { RealtimeStatus } from '../../../game/realtimenet/realtimeNetTypes';
import { MISSION_MAP } from '../../../storylines';
import type { VictorySnapshot } from '../../../storylines/victoryHealthConversion';
import BattleCanvas from '../../components/BattleCanvas';
import ColumnSlotPartyAndActions from '../../components/battleUiSlots/ColumnSlotPartyAndActions';
import CornerSlotBattleDetails from '../../components/battleUiSlots/CornerSlotBattleDetails';
import CornerSlotPlayerStats from '../../components/battleUiSlots/CornerSlotPlayerStats';
import RowSlotAbilities from '../../components/battleUiSlots/RowSlotAbilities';
import BossFightHud from '../../components/boss/BossFightHud';
import CombatLogPanel, { COMBAT_LOG_MIN_HEIGHT_PX } from '../../components/combatLog/CombatLogPanel';
import HudEffectCanvas, { type HudEffectCanvasHandle } from '../../components/HudEffectCanvas';
import ObjectiveMarkerOverlay from '../../components/ObjectiveMarkerOverlay';
import ObjectivesPopover from '../../components/objectivesPopover/ObjectivesPopover';
import { realtimeStatusView } from '../../components/realtime/realtimeStatusView';
import type BattlePhase from '../BattlePhase';
import BattleLoadingScreen from '../battlePhase/BattleLoadingScreen';
import { useBattleHudPanelsPolling } from '../battlePhase/useBattleHudPanelsPolling';
import { useBattleRoundState } from '../battlePhase/useBattleRoundState';
import { useBattleSidebarPolling } from '../battlePhase/useBattleSidebarPolling';
import { useBossHudPolling } from '../battlePhase/useBossHudPolling';
import { useHudEffectCanvasBridge } from '../battlePhase/useHudEffectCanvasBridge';
import { useObjectivesPresenter } from '../battlePhase/useObjectivesPresenter';
import RealtimeStatusBar, { REALTIME_NOTICE_TEXT } from './RealtimeStatusBar';
import { useRealtimeBattleLifecycle } from './useRealtimeBattleLifecycle';

/** How long a load may take before the loading screen says what it is waiting for. */
const LOADING_DETAIL_DELAY_MS = 3000;

const STATUS_BEFORE_START: RealtimeStatus = { phase: 'starting', pausedBy: null, waitingFor: [], absent: [] };
const NO_INPUT_UI_STATE: RealtimeInputUiState = {
    selectedCardIndex: null,
    selectedAbility: null,
    currentTargets: [],
    abilityModeByAbilityId: {},
};

/** `read` must return the same value until the store tells its listeners. */
function useStoreValue<S extends { subscribe(listener: () => void): () => void }, T>(
    store: S | undefined,
    read: (store: S) => T,
    fallback: T,
): T {
    const subscribe = useCallback((listener: () => void) => store?.subscribe(listener) ?? (() => undefined), [store]);
    return useSyncExternalStore(subscribe, () => (store ? read(store) : fallback));
}

/** Where the objectives fly to while the sidebar panel is not mounted. */
function getCanvasTopRightRect(el: HTMLElement | null) {
    if (!el) return null;
    const r = el.getBoundingClientRect();
    return { left: r.right - 240, top: r.top + 8, width: 240, height: 80 };
}

/** GameScreen's lobby sidebar with the combat log in its children area; any other sidebar gets the log below it. */
function renderRightColumn(sidebarSlot: React.ReactNode, combatLog: React.ReactNode): React.ReactNode {
    if (
        React.isValidElement<{ children?: React.ReactNode; childrenMinHeightPx?: number }>(sidebarSlot)
        && sidebarSlot.type === ColumnSlotLobbySidebar
    ) {
        return React.cloneElement(sidebarSlot, { childrenMinHeightPx: COMBAT_LOG_MIN_HEIGHT_PX }, combatLog);
    }
    return (
        <div className="flex h-full min-h-0 w-full flex-col">
            {sidebarSlot}
            <div className="flex min-h-0 flex-1 flex-col" style={{ minHeight: COMBAT_LOG_MIN_HEIGHT_PX }}>
                {combatLog}
            </div>
        </div>
    );
}

export default function RealtimeBattlePhase({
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
    headerSlot,
    sidebarSlot,
    centerOverlay,
}: React.ComponentProps<typeof BattlePhase>) {
    const sessionRef = useRef<BattleSession | null>(null);
    const hudEffectCanvasRef = useRef<HudEffectCanvasHandle | null>(null);
    const battleCanvasAreaRef = useRef<HTMLDivElement>(null);
    /** Stable engine accessor for HUD widgets that poll by themselves. */
    const getBattleEngine = useCallback(() => sessionRef.current?.getEngine() ?? null, []);

    const { roundNumber, myAbilityIds, handleSessionEvent } = useBattleRoundState({ playerId, hudEffectCanvasRef });
    const handleSessionEventRef = useRef<(ev: BattleSessionEvent, session: BattleSession) => void>(handleSessionEvent);
    handleSessionEventRef.current = handleSessionEvent;

    // The session keeps the callbacks it was made with, so these are stable and read the latest props. Each fires
    // once: the outcome is not part of a snapshot, so an engine loaded after it would report it again.
    const outcomePropsRef = useRef({ onVictory, onDefeat });
    outcomePropsRef.current = { onVictory, onDefeat };
    const outcomeForwardedRef = useRef(false);
    const dismissedObjectiveIdsRef = useRef<string[]>([]);
    const hideObjectivesForVictoryRef = useRef<() => void>(() => undefined);
    const handleVictory = useCallback((missionResult: string, hungerLoss?: number, snapshot?: VictorySnapshot) => {
        if (outcomeForwardedRef.current) return;
        outcomeForwardedRef.current = true;
        hideObjectivesForVictoryRef.current();
        // The victory popover crosses the objectives off itself, so it only gets the rows still on the list.
        const dismissed = new Set(dismissedObjectiveIdsRef.current);
        outcomePropsRef.current.onVictory?.(
            missionResult,
            hungerLoss,
            snapshot && { ...snapshot, objectives: snapshot.objectives.filter((r) => r.optional || !dismissed.has(r.id)) },
        );
    }, []);
    const handleDefeat = useCallback(() => {
        if (outcomeForwardedRef.current) return;
        outcomeForwardedRef.current = true;
        outcomePropsRef.current.onDefeat?.();
    }, []);

    const { battle, battleInitPhase, loadFailed } = useRealtimeBattleLifecycle({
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
        onSessionEventRef: handleSessionEventRef,
    });
    const status = useStoreValue(battle?.net, (net) => net.getStatus(), STATUS_BEFORE_START);
    const notice = useStoreValue(battle?.net, (net) => net.getNotice(), null);
    const { selectedCardIndex, abilityModeByAbilityId } = useStoreValue(
        battle?.input,
        (input) => input.getUiState(),
        NO_INPUT_UI_STATE,
    );

    const engine = battle?.session.getEngine() ?? null;
    const renderer = battle?.session.getRenderer() ?? null;
    const camera = battle?.session.getCamera() ?? null;

    const { bossHud } = useBossHudPolling(sessionRef);
    const { activeWorldModifiers, ninjutsuPools } = useBattleHudPanelsPolling(sessionRef);
    const objectivesPresenter = useObjectivesPresenter({
        sessionRef,
        engine,
        missionId,
        lobbyId: api.getLobbyId(),
        // Read from the engine: without order pauses, no session event follows a story pause.
        storyPauseActive: engine?.storyPauseActive ?? false,
        suppress: false,
        objectivesIntro: MISSION_MAP[missionId]?.objectivesIntro,
    });
    // The battle starts once every player has closed the objectives card (or has none to read).
    const { introDone } = objectivesPresenter;
    useEffect(() => {
        if (introDone) battle?.net.markBriefed();
    }, [battle, introDone]);
    dismissedObjectiveIdsRef.current = objectivesPresenter.state.dismissedIds;
    hideObjectivesForVictoryRef.current = objectivesPresenter.hideForVictory;

    useBattleSidebarPolling(roundNumber, players, characterSelections, sessionRef, onSidebarInfoChange);
    useHudEffectCanvasBridge(battleInitPhase, sessionRef, hudEffectCanvasRef, battleCanvasAreaRef);
    // The bridge hands over the first camera only.
    useEffect(() => {
        if (camera) hudEffectCanvasRef.current?.setCamera(camera);
    }, [camera, battleInitPhase]);
    const registerHudFlightTarget = useCallback((key: string, pageX: number, pageY: number) => {
        hudEffectCanvasRef.current?.registerHudFlightTarget(key, pageX, pageY);
    }, []);

    const isReady = battleInitPhase === 'ready' && battle !== null && engine !== null && renderer !== null && camera !== null;
    const loadingTakesLong = useDelayedFlag(!isReady, LOADING_DETAIL_DELAY_MS);
    if (!isReady) {
        const detail = notice ? REALTIME_NOTICE_TEXT[notice] : realtimeStatusView(status, players, playerId, 1).message;
        return (
            <BattleLoadingScreen
                message={
                    loadFailed
                        ? 'The battle could not be loaded. Reload the page to try again.'
                        : loadingTakesLong
                          ? detail
                          : 'Loading battle…'
                }
            />
        );
    }

    const { net, input } = battle;
    const playerUnit = engine.getLocalPlayerUnit() ?? null;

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
                        showWebRtcConnectionStatus={Object.keys(players).length > 1}
                    />
                }
                rightColumn={renderRightColumn(sidebarSlot, <CombatLogPanel getEngine={getBattleEngine} />)}
                center={
                    <div className="relative flex h-full min-h-0 w-full flex-col">
                        <div ref={battleCanvasAreaRef} className="relative flex min-h-0 flex-1 flex-col">
                            <BossFightHud
                                boss={bossHud}
                                onRegisterCcStatusTarget={(pageX, pageY) =>
                                    registerHudFlightTarget('boss:cc_status', pageX, pageY)
                                }
                            />
                            <CornerSlotBattleDetails modifiers={activeWorldModifiers} ninjutsuPools={ninjutsuPools} />
                            <BattleCanvas
                                engine={engine}
                                camera={camera}
                                renderer={renderer}
                                targetingStateRef={input.targetingStateRef}
                                onCanvasClick={(x, y) => input.onCanvasClick(x, y)}
                                onCanvasRightClick={(x, y, shiftKey, ctrlKey, previewOnly) =>
                                    input.onCanvasRightClick(x, y, shiftKey, ctrlKey, previewOnly)
                                }
                                onCanvasMouseMove={(x, y) => input.onCanvasMouseMove(x, y)}
                                controlScheme="realTime"
                            />
                            <ObjectiveMarkerOverlay
                                engine={engine}
                                camera={camera}
                                battleObjectives={MISSION_MAP[missionId]?.battleObjectives ?? []}
                            />
                        </div>
                        {centerOverlay}
                    </div>
                }
                bottomLeftCorner={
                    <CornerSlotPlayerStats
                        unit={playerUnit}
                        gameTime={engine.gameTime}
                        roundNumber={engine.roundNumber}
                    />
                }
                bottomRow={
                    <RowSlotAbilities
                        abilityIds={myAbilityIds}
                        playerUnit={playerUnit}
                        isMyTurn
                        roundNumber={roundNumber}
                        selectedCardIndex={selectedCardIndex}
                        onSelectCard={(cardIndex) => input.selectCard(cardIndex)}
                        gameState={engine}
                        allUnits={engine.units}
                        abilityModeByAbilityId={abilityModeByAbilityId}
                        onSetAbilityMode={(abilityId, mode) => input.setAbilityMode(abilityId, mode)}
                        onRegisterCardTarget={registerHudFlightTarget}
                        hotkeyLabels={REALTIME_CARD_KEY_LABELS}
                        turnIndicator={
                            <RealtimeStatusBar
                                status={status}
                                notice={notice}
                                players={players}
                                localPlayerId={playerId}
                                basePace={engine.state.timeManager.basePace}
                                roundNumber={roundNumber}
                                onTogglePause={() => net.togglePause()}
                                onContinueWithout={(id) => net.continueWithout(id)}
                            />
                        }
                    />
                }
                bottomRowClassName="px-3 py-0"
            />
            <HudEffectCanvas ref={hudEffectCanvasRef} engine={engine} />
            <ObjectivesPopover
                state={objectivesPresenter.state}
                onStart={objectivesPresenter.onStart}
                onPhaseAnimationEnd={objectivesPresenter.onPhaseAnimationEnd}
                fallbackAnchorRect={getCanvasTopRightRect(battleCanvasAreaRef.current)}
            />
        </>
    );
}
