/**
 * BattleSession load paths: fresh deterministic load, full-snapshot resync and in-memory restore.
 * Pure moves out of `BattleSession`; each takes the session as its first argument.
 */
import { MISSION_MAP, DARK_AWAKENING } from '../storylines';
import { SPECTATOR_ID, isControlEnemy } from '../state';
import { TerrainManager } from '../terrain/TerrainManager';
import { getMissionSegmentPOIs, getMissionSegmentZones } from '../terrain/segmentRegistry';
import { mergePartyResearch } from '../storylines/homeBase';
import { activeResearchByPlayer, activeResearchNodeLevelsByPlayer } from '../character_defs/characterLoadout';
import type { SerializedGameState } from './types';
import { debugLog } from '../../../debugLog';
import { logToLobbyLog } from '../../../lobbyLog';
import { GameEngine } from './GameEngine';
import { GameRenderer } from './GameRenderer';
import { Camera } from './Camera';
import type { LoadFromSnapshotOpts } from './battlenet';
import { resolveActiveDarknessStrengths } from '../../../darknessStrength/resolve';
import type { PassiveBonuses } from '../../../researchTrees/types';
import type { BattleSession, BattleSessionLoadArgs } from './BattleSession';
import type { TemporaryBuff } from '../storylines/temporaryBuffs';
import { finalizeEngine } from './sessionEngineBinding';
import { parseBattleRules } from './battleRules';
import { resolvePlayerKnowledgeKeysByPlayer } from './reactions/playerKnowledge';
import { applySnapshotPortraitOverrides, buildMissionEngineFromSnapshot } from './missionEngineFromSnapshot';

const RESYNC_CAMERA_KEY = 'mb_camera_resync_state';

/**
 * Deterministic load: always initialize from mission + seed.
 * Optional initial snapshot is used only for metadata and mismatch fallback.
 */
export async function loadSession(
    session: BattleSession,
    {
    players,
    characterSelections,
    battleSeed,
    battleRules,
    initialSnapshot,
    darknessStrength,
    darknessUpgradeBonuses,
    darknessUpgradeNodeIds,
    playerKnowledgeKeysByPlayer,
}: BattleSessionLoadArgs,
): Promise<void> {
    session.updateLobbyContext(players, characterSelections);
    session.appliedRemoteOrderKeys.clear();
    session.ordersBakedThroughTick = -1;
    session.teardownEngineAndRendererOnly();
    const { api, playerId, missionId, isHost } = session.config;
    api.setCurrentPlayerId();
    let renderer = session.renderer;
    if (!renderer) {
        renderer = new GameRenderer();
        session.renderer = renderer;
    }
    const mission = MISSION_MAP[missionId] ?? DARK_AWAKENING;
    const snapshotRecord = (initialSnapshot ?? null) as Record<string, unknown> | null;
    const equippedItemsByPlayer = (snapshotRecord?.playerEquipmentByPlayer as Record<string, string[]> | undefined) ?? {};
    // Active research only (inactive weapon trees dropped, virtual roots added). Idempotent, so
    // it is safe whether the snapshot holds raw or already-active research.
    const playerResearchTreesByPlayer = activeResearchByPlayer(
        equippedItemsByPlayer,
        snapshotRecord?.playerResearchTreesByPlayer as Record<string, Record<string, string[]>> | undefined,
    );
    const terrainCtx = { researchTrees: mergePartyResearch(playerResearchTreesByPlayer) };
    const composed = mission.composeMap(terrainCtx);
    const terrainGrid = mission.createTerrain(terrainCtx);
    const terrainManager = new TerrainManager(terrainGrid);
    const camera = new Camera(800, 600, terrainGrid.worldWidth, terrainGrid.worldHeight);
    session.camera = camera;
    renderer.setTerrain(terrainManager);
    renderer.setMissionLightConfig(mission.lightLevelEnabled ?? true, mission.globalLightLevel ?? 0);

    const selections =
        Object.keys(characterSelections).length > 0
            ? characterSelections
            : ((snapshotRecord?.characterSelections ?? snapshotRecord?.character_selections) as Record<string, string>) ?? {};
    const portraitIds = (snapshotRecord?.characterPortraitIds ?? snapshotRecord?.character_portrait_ids) as
        | Record<string, string>
        | undefined;
    const displayNamesRaw =
        (snapshotRecord?.characterDisplayNames ?? snapshotRecord?.character_display_names) as
            | Record<string, string>
            | undefined;
    const playerUnits = Object.entries(selections)
        .filter(([, charId]) => charId !== SPECTATOR_ID && !isControlEnemy(charId))
        .map(([pid]) => {
            const dn = displayNamesRaw?.[pid]?.trim();
            const fallback = players[pid]?.name ?? 'Unknown';
            return {
                playerId: pid,
                name: dn && dn !== '' ? dn : fallback,
                portraitId: portraitIds?.[pid],
            };
        });
    const playerResearchNodeLevelsByPlayer = activeResearchNodeLevelsByPlayer(
        equippedItemsByPlayer,
        snapshotRecord?.playerResearchNodeLevelsByPlayer as
            | Record<string, Record<string, Record<string, number>>>
            | undefined,
    );
    const questPrepLoadoutsByPlayer =
        (snapshotRecord?.questPrepLoadoutsByPlayer as Record<string, string[]> | undefined) ?? undefined;
    const questAbilityLoadoutsByCharacterId =
        (snapshotRecord?.questAbilityLoadoutsByCharacterId as Record<string, string[]> | undefined)
        ?? undefined;
    const missionPrepLoadoutsByPlayer =
        (snapshotRecord?.missionPrepLoadoutsByPlayer as Record<string, string[]> | undefined)
        ?? undefined;
    const playerHungerDeltaByPlayer =
        (snapshotRecord?.playerHungerDeltaByPlayer as Record<string, number> | undefined) ?? {};
    const playerHungerStartFractionByPlayer =
        (snapshotRecord?.playerHungerStartFractionByPlayer as Record<string, number> | undefined) ?? {};

    const playerTemporaryBuffsByPlayer =
        snapshotRecord?.playerTemporaryBuffsByPlayer as Record<string, TemporaryBuff[]> | undefined;

    const engine = new GameEngine();
    engine.prepareForNewGame({
        localPlayerId: playerId,
        randomSeed: battleSeed,
        terrainManager,
        aiControllerId: mission.aiController,
    });
    // Latch the per-battle rules before anything spawns (player spawn reads them).
    engine.latchBattleRules(parseBattleRules(battleRules ?? snapshotRecord?.battleRules));
    engine.setMissionLightConfig(mission.lightLevelEnabled ?? true, mission.globalLightLevel ?? 0);
    if (mission.levelEvents && mission.levelEvents.length > 0) {
        engine.setLevelEvents(mission.levelEvents);
    }
    engine.setTriggers(mission.triggers ?? []);
    // Install before initializeGameState so enemy (and player) spawns bake statBags.
    if (darknessStrength) {
        engine.setActiveDarknessStrengths(resolveActiveDarknessStrengths(darknessStrength));
    }
    engine.darknessUpgradeBonuses = {
        ...(darknessUpgradeBonuses ?? (snapshotRecord?.darknessUpgradeBonuses as PassiveBonuses | undefined) ?? {}),
    };
    engine.darknessUpgradeNodeIds = [
        ...(darknessUpgradeNodeIds ?? (snapshotRecord?.darknessUpgradeNodeIds as string[] | undefined) ?? []),
    ];
    // Per-player knowledge the engine reads (Reactions): account knowledge from the server-merged
    // snapshot, plus this mission's start grants. Install before initializeGameState.
    engine.playerKnowledgeKeysByPlayer = resolvePlayerKnowledgeKeysByPlayer({
        playerIds: playerUnits.map((pu) => pu.playerId),
        accountKeysByPlayer:
            playerKnowledgeKeysByPlayer
            ?? (snapshotRecord?.playerKnowledgeKeysByPlayer as Record<string, string[]> | undefined),
        missionStartKeys: mission.startRewards?.knowledgeKeys,
    });
    const terrainSegmentPOIs = composed?.pois ?? getMissionSegmentPOIs(mission.segmentIds);
    const terrainSegmentZones = composed?.zones ?? getMissionSegmentZones(mission.segmentIds);
    mission.initializeGameState(engine, {
        playerUnits,
        characterSelections: selections,
        localPlayerId: playerId,
        eventBus: engine.eventBus,
        terrainManager,
        equippedItemsByPlayer,
        playerResearchTreesByPlayer,
        playerResearchNodeLevelsByPlayer,
        questPrepLoadoutsByPlayer,
        questAbilityLoadoutsByCharacterId,
        missionPrepLoadoutsByPlayer,
        playerHungerDeltaByPlayer,
        playerHungerStartFractionByPlayer,
        playerTemporaryBuffsByPlayer,
        terrainSegmentPOIs,
        terrainSegmentZones,
    });
    engine.initNinjutsu(mission.ninjutsuPools);
    engine.applyInstantLightingPass();
    engine.setPlayerResearchTreesByPlayer(playerResearchTreesByPlayer);
    session.applyPlayerPortraitOverrides(engine, portraitIds);
    session.initialFingerprint = engine.computeInitialFingerprint();
    session.initialSerializedState = engine.toJSON();
    finalizeEngine(session, engine);
    if (isHost && typeof api.getLobbyClient === 'function') {
        const selectionKeys = Object.keys(selections).sort();
        void logToLobbyLog({
            lobbyClient: api.getLobbyClient(),
            lobbyId: api.getLobbyId(),
            playerId,
            tick: 0,
            severity: 'info',
            logType: 'debug',
            gameId: api.getGameId(),
            gamePhase: 'battle',
            message: 'battle initial fingerprint inputs',
            context: {
                missionId,
                battleSeed,
                initialFingerprint: session.initialFingerprint,
                characterSelectionsOrdered: selectionKeys.map((id) => [id, selections[id]]),
                equippedItemsByPlayer,
            },
        });
    }
}

/**
 * Replace simulation from a full serialized snapshot (host resync / reconnect).
 * `ordersBakedThroughTick` is required: the caller must say which orders the snapshot already contains
 * (checkpoint envelope tick `T` → `T`; tick-0 initial state → -1).
 */
export function loadSessionFromSnapshot(
    session: BattleSession,
    gameState: SerializedGameState,
    opts: LoadFromSnapshotOpts,
): void {
    const raw = gameState as unknown as Record<string, unknown>;
    debugLog('sync tracking', 'warn', 'BattleSession.loadFromSnapshot', {
        gameTick: raw.gameTick ?? raw.game_tick,
        snapshotIndex: raw.snapshotIndex,
    });
    // If an interactive targeting preview is in progress, abort it before replacing the engine.
    // The mark/preview state is no longer valid after resync, so we just clear without restoring.
    if (session.interactiveTargeting.isActive) {
        session.interactiveTargeting.abort(session, 'resync_load_from_snapshot');
    }
    if (session.camera) {
        localStorage.setItem(
            RESYNC_CAMERA_KEY,
            JSON.stringify({ x: session.camera.x, y: session.camera.y, zoom: session.camera.zoom }),
        );
    }
    session.appliedRemoteOrderKeys.clear();
    session.teardownEngineAndRendererOnly();
    const { api, playerId, missionId } = session.config;
    api.setCurrentPlayerId();
    let renderer = session.renderer;
    if (!renderer) {
        renderer = new GameRenderer();
        session.renderer = renderer;
    }
    const mission = MISSION_MAP[missionId] ?? DARK_AWAKENING;
    const { engine, terrainManager, terrainGrid } = buildMissionEngineFromSnapshot(mission, gameState, playerId, {
        checkpointRuntimeFingerprintHex: opts.checkpointRuntimeFingerprintHex,
        // Tick-0 initial state (nothing baked): restore it as saved. The live battle's first order pause
        // forms after tick 1 runs; an inferred tick-1 pause would wait for an order no player ever sent.
        ...(opts.ordersBakedThroughTick < 0 ? { inferMissingOrderPause: false } : {}),
    });
    const camera = new Camera(800, 600, terrainGrid.worldWidth, terrainGrid.worldHeight);
    session.camera = camera;
    renderer.setMissionLightConfig(mission.lightLevelEnabled ?? true, mission.globalLightLevel ?? 0);
    session.ordersBakedThroughTick = opts.ordersBakedThroughTick;
    renderer.setTerrain(terrainManager);
    applySnapshotPortraitOverrides(engine, gameState);
    finalizeEngine(session, engine);
    // Replacing the engine calls destroy() on the previous instance, which stops its rAF loop.
    // BattlePhase only calls startEngine() once on mount; async resync paths must restart here.
    session.startEngine();
    const savedCamera = localStorage.getItem(RESYNC_CAMERA_KEY);
    if (savedCamera) {
        localStorage.removeItem(RESYNC_CAMERA_KEY);
        try {
            const { x, y, zoom } = JSON.parse(savedCamera) as { x: number; y: number; zoom: number };
            session.camera.setZoomLevel(zoom);
            session.camera.snapTo(x, y);
        } catch {
            // ignore malformed data
        }
    }
}

/**
 * Restore engine to an in-memory snapshot taken earlier in the same session.
 * Used by {@link InteractiveTargetingSession} to rewind after a local preview run.
 * Unlike {@link loadFromSnapshot}, this does NOT fetch from the server and does NOT
 * save/restore the camera from localStorage — it preserves the current camera directly.
 */
export function restoreSessionFromInMemorySnapshot(session: BattleSession, snapshot: SerializedGameState): void {
    const { playerId, missionId } = session.config;
    // Preserve current camera state before teardown.
    const savedCamera = session.camera
        ? { x: session.camera.x, y: session.camera.y, zoom: session.camera.zoom }
        : null;
    // Keep dedupe keys so BattleNet poll does not re-apply orders already applied before
    // this restore (e.g. ITS commit/reset/replay after a local preview).
    const preservedRemoteOrderKeys = new Set(session.appliedRemoteOrderKeys);
    session.appliedRemoteOrderKeys.clear();
    session.teardownEngineAndRendererOnly();
    const { api } = session.config;
    api.setCurrentPlayerId();
    let renderer = session.renderer;
    if (!renderer) {
        renderer = new GameRenderer();
        session.renderer = renderer;
    }
    const mission = MISSION_MAP[missionId] ?? DARK_AWAKENING;
    const { engine, terrainManager, terrainGrid } = buildMissionEngineFromSnapshot(mission, snapshot, playerId, {
        checkpointRuntimeFingerprintHex: snapshot.checkpointRuntimeFingerprintHex,
    });
    const camera = new Camera(800, 600, terrainGrid.worldWidth, terrainGrid.worldHeight);
    session.camera = camera;
    renderer.setMissionLightConfig(mission.lightLevelEnabled ?? true, mission.globalLightLevel ?? 0);
    renderer.setTerrain(terrainManager);
    finalizeEngine(session, engine);
    for (const key of preservedRemoteOrderKeys) {
        session.appliedRemoteOrderKeys.add(key);
    }
    session.startEngine();
    // Restore camera to what it was before the preview (no localStorage involved).
    if (savedCamera) {
        session.camera.setZoomLevel(savedCamera.zoom);
        session.camera.snapTo(savedCamera.x, savedCamera.y);
    }
}
