/**
 * GameEngine - Core game loop for the battle phase.
 *
 * Thin orchestrator ("manager of managers") that delegates data ownership,
 * CRUD, queries, and per-tick processing to specialized managers while
 * preserving the existing public API via facade methods/getters.
 */

import { endUnitCastOnBlock } from './units/unitAbilityLifecycle';
import { EventBus, type CastEndedEarlyEvent, type NearbyStoneDamagedEvent } from './EventBus';
import {
    type OrderWaiter,
    type WaitingForOrders,
    type SerializedGameState,
    type GameEngineFromJSONOpts,
    type OrderAtTick,
    type SpawnSource,
} from './types';
import { Unit } from './units/Unit';
import { Projectile } from './projectiles/Projectile';
import { processUnitPassiveEvent } from '../abilities/passiveRunner';
import { Effect } from './effects/Effect';
import type { TeamId } from './teams';
import type { TerrainManager } from '../terrain/TerrainManager';
import type { BattleObjectiveDef, LevelEvent, PlayerControlDef } from '../storylines/types';
import type { BattleObjectiveRow } from './managers/ObjectiveManager';
import type { TriggerDef } from './triggers/triggerTypes';
import type { Doodad } from './managers/DoodadManager';
import type { SpecialTile } from './specialTiles/SpecialTile';
import { isTileDefendPoint } from './specialTiles/SpecialTile';
import type { AIContext, AILightSource } from './units/unitAI';
import type { LightSource as GridLightInput } from './LightGrid';
import type { LightType } from './lighting/lightTypes';
import { tickLaneSurges } from './laneSurges/tickLaneSurges';
import type { DarkEdge } from './lighting/pitchDark';
import type { GridCell } from '../terrain/playerMovePath';
import { LightSource } from './lightSources/LightSource';
import type { Deployable, DeployableQuery } from './deployables/Deployable';
import type { EngineContext } from './EngineContext';
import { GameState } from './GameState';
import type { PassiveBonuses } from '../../../researchTrees/types';
import type { ActiveDarknessStrength } from '../../../darknessStrength/resolve';
import { deserializeEngine, serializeEngine } from './engineSerialization';
import { wireCoreEventListeners } from './engineEventWiring';
import { OrderPauseController } from './orderPause/OrderPauseController';
import type { ItsParallelPauseDecisionInfo } from './orderPause/OrderPauseController';
import type { ItsCommitPlane, ItsCommitPlaneCandidate } from './interaction/itsCommitPlane';
import { LightingSystem } from './lighting/LightingSystem';
import type { LightOcclusionCache } from './lighting/lightOcclusion';
import { NpcControlRegistry } from './npcControl/NpcControlRegistry';
import { applyAdminCommand } from './admin/applyAdminCommand';
import { adminCommandOf, type AdminCommandPayload } from './admin/adminCommandTypes';
import {
    FingerprintEvent,
    fingerprintInitial,
    fingerprintToHex,
    mix,
    type Fingerprint64,
} from './Fingerprint';
import {
    addRecoveryChargeToUnitAbilities,
    syncNestedCardAbilityState,
} from '../abilities/abilityUses';
import { debugSettingsSnapshot, consumeDebugAdvanceTickRequest } from '../../../debug/debugSettingsStore';
import { tickStateHistory } from './tickStateHistory';
import {
    PERF_ENGINE,
    PERF_ENGINE_CLEANUP,
    PERF_ENGINE_EFFECTS,
    PERF_ENGINE_LEVEL_EVENTS,
    PERF_ENGINE_LIGHTING,
    PERF_ENGINE_NESTS,
    PERF_ENGINE_ORDERS,
    PERF_ENGINE_PROJECTILES,
    PERF_ENGINE_RENDER_TICK,
    PERF_ENGINE_UNITS,
    tickPerformanceTracker,
} from './performance/tickPerformanceTracker';
import { tickAllDots, DOT_TICKS_PER_ROUND } from './dotTick';
import { tickDayLightDamage } from './lighting/dayLightDamage';
import { tickDayLightOnDarkness } from './lighting/dayLightClearsDarkness';
import { CantDieBuff } from '../buffs/CantDieBuff';
import {
    runUnitComponentRoundMilestone,
    runUnitComponentTick,
    type UnitComponentContext,
} from './units/components/unitComponentHooks';
import { spawnUnit as spawnUnitFromDefinition } from './units/spawning/spawnUnit';
import type { SpawnDefinition } from './units/spawning/spawnDefinition';
import { TerrainLayerManager } from './TerrainLayerManager';
import { resetGameObjectIdCounter } from './GameObject';
import type { EffectEmitter } from './effects/EffectEmitter';
import type { WorldModifierManager } from '../worldModifiers/WorldModifierManager';
import { PERF_ENGINE_DIRECTORS, type DirectorManager } from './directors/DirectorManager';
import type { MapNetworkManager } from './managers/mapNetwork/MapNetworkManager';
import { CellOccupancyManager } from './managers/CellOccupancyManager';
import { CrowdSpacingManager } from './crowdSpacing/CrowdSpacingManager';
import { PathfindingManager } from '../pathfinding/PathfindingManager';
import { getUnitParticleAura, getUnitSpawnDef } from './units/unit_defs/unitDef';
import { applySummoningSickness } from './units/summoningSickness';
import { createAINav } from './units/unitAI/aiNav';
import { NinjutsuManager, countNinjutsuEnemyUnits, type NinjutsuUIState } from './ninjutsu/NinjutsuManager';
import { NINJUTSU_DEFAULT, type NinjutsuPoolConfig } from './ninjutsu/ninjutsuConfig';
import { findImpendingSelectTargetNeed } from './interaction/selectTargetLookahead';
import { findImpendingFinalMoveNeed } from './interaction/finalMovePause';
import { BuffRenderEmitterSystem } from './effects/buffParticleAura';
import { resolveCastParticleAura } from './effects/castParticleAura';
import { ProjectileAfterimageSystem } from './effects/projectileAfterimages';
import { ProjectileParticleTrailSystem } from './effects/projectileParticleTrails';
import { ForcedMoveTrailSystem } from './effects/forcedMoveTrails';
import { advanceUnitLocalClocks, collectUnitFocalRequests } from './time/actorClock';
import {
    isITSPreviewComplete,
    isPreviewCastInstance,
    type SequentialTargetingPreviewCast,
} from './interaction/isITSPreviewComplete';

// Re-exports for backward compatibility

import { FIXED_DT, ROUND_DURATION } from './gameConstants';
import type { CorpseRecord, ReviveOptions } from './units/corpses';
import { tickProximityRevives } from './units/proximityRevive';
import type { ExileOptions, ExiledUnitRecord } from './units/exile';
import type { StartTimeStopSpec, TimeManager, TimeStop } from './time/TimeManager';
import { DEFAULT_BATTLE_RULES, type BattleRules } from './battleRules';
import type { TickPacer } from './tickPacer';
import type { ActiveFrameLockHooks, SerializedActiveFrameLockState } from '../abilities/activeFrameLockTypes';
import {
    ActiveFrameLockController,
    PERF_ENGINE_ACTIVE_FRAME_LOCK,
} from './activeFrameLock/ActiveFrameLockController';
import { RealTimeController } from './realtime/RealTimeController';
import type { SerializedRealTimeState } from './realtime/realtimeTypes';
import { startLoopClock, type StopLoopClock } from './loopClock';
import { activateBoardPiece } from './boardPieces/boardPieceActivation';

/** Beat of the rAF stall clock, and how long rAF may be silent before the clock steps the loop. */
const LOOP_STALL_CLOCK_MS = 50;
const LOOP_STALL_MS = 250;
export { FIXED_DT };

/** Save a checkpoint to the server every this many game ticks. */
export const CHECKPOINT_INTERVAL = 10;

/** Engine ticks between each lightGameTick (60/s → 10 ≈ 6 light updates/s). */
export const LIGHT_TICK_INTERVAL = 10;

/** Game world dimensions. */
export const WORLD_WIDTH = 1200;
export const WORLD_HEIGHT = 800;

export type EngineStateCallback = () => void;

/** Per-cell light from `getLightGrid` (lower = darker). Corruption fills only in full darkness — see `DarknessLevel.FULL_DARKNESS`. */

function parseGameObjectIdNumber(id: string): number | null {
    const match = /_(\d+)$/.exec(id);
    return match ? parseInt(match[1], 10) : null;
}

export class GameEngine implements EngineContext {
    /** Initialized before GameState so managers can subscribe during their constructors. */
    readonly eventBus = new EventBus();

    /** Simulation data: managers, terrain, queues, timing scalars. */
    readonly state: GameState = new GameState(this);

    // -- Loop / orchestration (not stored on GameState) --
    private accumulator = 0;
    private lastTimestamp = 0;
    private animFrameId = 0;
    private running = false;
    /** Wall time (performance.now) of the last `loop` run, from rAF or the stall clock. */
    private lastLoopWallMs = 0;
    /** True while rAF has gone quiet and the stall clock is stepping the loop (see `loopClock.ts`). */
    private rafStalled = false;
    private stopLoopClock: StopLoopClock | null = null;
    /**
     * Decides when the frame loop may run the next tick, and how fast frame time is fed to it (`tickPacer.ts`).
     * Null in turn-based battles: the loop then runs exactly as before. Read only by {@link loop} and
     * {@link isSimulationHalted}; {@link stepSimulationFixedTicks} ignores it. Wiring only, never serialized.
     */
    tickPacer: TickPacer | null = null;

    /** Monotonic id suffix for new GameObjects created while this engine is authoritative. */
    /** @internal read by `engineSerialization.ts`. */
    objectIdSeq = 1;

    // Client-side only — never serialized, never synchronized between host and non-host.
    // Use this (not allocateObjectId) for visual Effect IDs.
    private effectIdSeq = 0;
    /** Render-only buff visuals: particle auras and `Buff.renderEmit` (not serialized). */
    private readonly buffRenderEmitters = new BuffRenderEmitterSystem();
    private readonly projectileAfterimages = new ProjectileAfterimageSystem();
    private readonly projectileParticleTrails = new ProjectileParticleTrailSystem();
    /** Render-only specks behind units carried by a hover flight or knockback (`registerForcedMoveTrail`). */
    private readonly forcedMoveTrails = new ForcedMoveTrailSystem();

    /**
     * Parallel order pause scheduled during a tick; committed in the **same** `fixedUpdate` after
     * `TICK_END` for that tick (see `commitDeferredOrderPauseAfterCompletedTick`).
     *
     * @internal read by `engineSerialization.ts` and the order-pause tests.
     */
    deferredOrderPause: {
        waiters: OrderWaiter[];
        naturalCompletionUnitIds: readonly string[];
    } | null = null;

    /**
     * Units whose casts ended by duration this tick (cleared each normal tick before `processActiveAbilities`).
     * @internal read by `OrderPauseController`.
     */
    naturalAbilityCompletionUnitIdsThisTick = new Set<string>();

    /** Deferred/parallel order-pause logic (`orderPause/OrderPauseController.ts`); state stays on this engine. */
    private readonly orderPause = new OrderPauseController(this);
    /** Light queries and the light-grid driver (`lighting/LightingSystem.ts`); the grid lives on `GameState`. */
    private readonly lighting = new LightingSystem(this);

    // -- Callbacks (engine wiring, not serialized) --
    /** @internal read by `OrderPauseController`. */
    onWaitingForOrders: ((info: WaitingForOrders) => void) | null = null;
    private onRoundEnd: ((roundNumber: number) => void) | null = null;
    /** @internal read by `OrderPauseController`. */
    onStateChanged: EngineStateCallback | null = null;
    /** @internal read by `OrderPauseController`. */
    onCheckpoint: ((gameTick: number, state: SerializedGameState, orders: OrderAtTick[]) => void) | null = null;
    private onTickComplete: ((gameTick: number, fingerprintHex: string, paused: boolean) => void) | null = null;
    /** @internal read by `OrderPauseController`. */
    onParallelBatchResolved: ((batchAtTick: number) => void | Promise<void>) | null = null;
    /**
     * Host: return true to keep the open plane from resuming even though every waiter has an order. The host
     * holds a plane while a co-op Reaction claim request for it is undecided, so "accepted, then resumed anyway"
     * cannot happen. Whoever releases the hold must call `tryResumeParallel` again. Wiring only, never serialized.
     * @internal read by `OrderPauseController`.
     */
    parallelResumeHold: ((plane: WaitingForOrders) => boolean) | null = null;
    /** Fired when a parallel plane closes (resumes), with its `planeId`. @internal read by `OrderPauseController`. */
    onParallelPlaneClosed: ((planeId: string) => void) | null = null;
    /**
     * Non-host multiplayer: during interactive targeting, freeze at parallel pauses that include the
     * local player so the sim cannot run past the host's order batch (lobby 39E984). Host/solo keep
     * legacy ITS playahead. Set by BattleSession from `isHost`.
     */
    freezeItsOnLocalPlayerParallelPause = false;

    /**
     * Interactive targeting preview: whether a would-be parallel pause was dropped (ally-only) or
     * frozen (local player is a waiter). Wired by BattleSession for lobby-log observability (lobby 39E984).
     * @internal read by `OrderPauseController`.
     */
    onItsParallelPauseDecision:
        | ((
              decision: 'drop' | 'freeze',
              waiters: readonly OrderWaiter[],
              gameTick: number,
              info: ItsParallelPauseDecisionInfo,
          ) => void)
        | null = null;
    /**
     * Interactive targeting preview: fired at the end of a tick on which the preview dropped a parallel pause
     * (not missing-pick) and no pause formed. The receiver keeps the first as the ITS commit plane and calls
     * `takeSnapshot` only then. Wiring only, never serialized. @internal read by `OrderPauseController`.
     */
    onItsCommitPlaneCandidate: ((candidate: ItsCommitPlaneCandidate) => void) | null = null;
    // Round milestones already run this round; saved as `SerializedGameState.roundMilestones`.
    /** @internal saved and restored by `engineSerialization.ts`. */
    appliedRoundStartRecovery = false;
    /** @internal saved and restored by `engineSerialization.ts`. */
    appliedMidRoundRecovery = false;
    /** DoT ticks run this round (0..DOT_TICKS_PER_ROUND). @internal saved and restored by `engineSerialization.ts`. */
    appliedDotTicks = 0;

    /**
     * Mission playerControl defs and group->player assignments (`npcControl/NpcControlRegistry.ts`).
     * Assignments are serialized as {@link SerializedGameState.npcControlAssignments}.
     * @internal `engineSerialization.ts` reads and restores `npcControl.assignments`.
     */
    readonly npcControl = new NpcControlRegistry(this.eventBus);

    /** Runtime occupancy tracker — not serialized, rebuilt at the start of each movement phase. */
    readonly cellOccupancyManager = new CellOccupancyManager();

    /** Ephemeral CrowdSpacing grid — not serialized; clear on load, sync+resolve after movement. */
    readonly crowdSpacingManager = new CrowdSpacingManager();

    /** Pathfinding manager — converts walk goals to paths. Not serialized; cleared on load. */
    readonly pathfindingManager = new PathfindingManager();
    /** Walk-goal surface handed to AI nodes (stateless; reads the current terrain manager). */
    private readonly aiNav = createAINav(() => this.terrainManager);

    /**
     * Set by unitAbilityTick when an interval with a SelectTargetDef is entered but no
     * target is yet resolved. Ephemeral — not serialized (not in toJSON/fromJSON).
     */
    waitingForTargetInput: { label: string; unitId: string; abilityId: string } | null = null;
    /** True while an InteractiveTargetingSession preview is running. Suppresses host save/fingerprint. Ephemeral — not serialized. */
    isSequentialTargetingPreview: boolean = false;
    /**
     * When false, completed ticks skip the process-wide `tickStateHistory` dump (and the «log every tick»
     * console line). Off for side engines that are not the live battle, e.g. a battle replay. Ephemeral.
     */
    recordTickStateHistory: boolean = true;
    /**
     * Identifies the caster, ability, and starting round number being previewed in an interactive
     * sequential targeting session. Set alongside `isSequentialTargetingPreview`; dies with the
     * preview engine on restore. Ephemeral — not serialized.
     *
     * `endedEarly` is recorded from the `cast_ended_early` event (first event only) so ITS keeps
     * playing forward past an interrupt / fizzle instead of rewinding.
     */
    sequentialTargetingPreviewCast: SequentialTargetingPreviewCast | null = null;

    constructor() {
        // Also re-subscribed in registerCoreEventListeners, which clears the bus on prepare / fromJSON.
        this.eventBus.on('cast_ended_early', this.recordPreviewCastEndedEarly);
        // Admin command rows due now (`OrderManager.queueOrder`) apply through the single admin entry point.
        this.state.orderMgr.setAdminCommandApplier((payload) => this.applyAdminCommandPayload(payload));
    }

    /**
     * Apply one admin command now (`game/admin/applyAdminCommand.ts`). The order queue calls it for a row due on the
     * current tick; scheduled rows go through {@link tickApplyScheduledOrders}. Returns whether the handler ran.
     */
    applyAdminCommandPayload(payload: AdminCommandPayload): boolean {
        return applyAdminCommand(this, payload);
    }

    /** Records the first `cast_ended_early` for the ITS preview cast (see `sequentialTargetingPreviewCast`). */
    /** @internal subscribed by `engineEventWiring.ts`. */
    readonly recordPreviewCastEndedEarly = (event: CastEndedEarlyEvent): void => {
        const previewCast = this.sequentialTargetingPreviewCast;
        if (!this.isSequentialTargetingPreview || previewCast == null) return;
        if (previewCast.endedEarly != null) return;
        if (!isPreviewCastInstance(previewCast, event.unitId, event.abilityId, event.castStartTime)) return;
        previewCast.endedEarly = {
            atTick: event.gameTick,
            reason: event.reason,
            ...(event.source ? { source: event.source } : {}),
        };
    };

    get randomSeed(): number { return this.state.randomSeed; }
    set randomSeed(v: number) { this.state.randomSeed = v; }

    get gameTime(): number { return this.state.gameTime; }
    set gameTime(v: number) { this.state.gameTime = v; }

    /** An authored scene (spoken lines, an echo) plays while the battle stands still. */
    get isSceneActive(): boolean {
        return this.state.timeManager.isSceneActive;
    }

    /** World seconds per tick / FIXED_DT, base pace included (1 normal, 0 Time Stop). Resolved at the start of each tick. */
    get worldPace(): number {
        return this.state.timeManager.worldPace;
    }

    /** `gameTick * FIXED_DT`, slowed by the base pace: always advances, even during Time Stop. */
    get tickTime(): number {
        return this.state.timeManager.tickTimeAt(this.state.gameTick);
    }

    get timeManager(): TimeManager {
        return this.state.timeManager;
    }

    get gameTick(): number { return this.state.gameTick; }
    set gameTick(v: number) { this.state.gameTick = v; }

    get roundNumber(): number { return this.state.roundNumber; }
    set roundNumber(v: number) { this.state.roundNumber = v; }

    get snapshotIndex(): number { return this.state.snapshotIndex; }
    set snapshotIndex(v: number) { this.state.snapshotIndex = v; }

    get isPaused(): boolean { return this.state.isPaused; }
    set isPaused(v: boolean) { this.state.isPaused = v; }

    get waitingForOrders(): WaitingForOrders | null { return this.state.orderMgr.waitingForOrders; }
    set waitingForOrders(v: WaitingForOrders | null) { this.state.orderMgr.waitingForOrders = v; }

    get storyPauseActive(): boolean { return this.state.storyPauseActive; }
    set storyPauseActive(v: boolean) { this.state.storyPauseActive = v; }

    get storyPauseReason(): string | null { return this.state.storyPauseReason; }
    set storyPauseReason(v: string | null) { this.state.storyPauseReason = v; }

    get storyPauseEndsAt(): number | null { return this.state.storyPauseEndsAt; }
    set storyPauseEndsAt(v: number | null) { this.state.storyPauseEndsAt = v; }

    get runtimeFingerprint(): Fingerprint64 {
        return this.state.runtimeFingerprint;
    }
    set runtimeFingerprint(v: Fingerprint64) {
        this.state.runtimeFingerprint = [v[0] >>> 0, v[1] >>> 0];
    }

    get terrainManager(): TerrainManager | null {
        return this.state.terrainManager;
    }
    set terrainManager(v: TerrainManager | null) {
        this.state.terrainManager = v;
        if (v) {
            v.setCrystalProtectionProvider(() => this.state.specialTileManager.getCrystalProtectionMap());
            // Gated terrain (Brick) asks the source unit for access; see `Unit.terrainAccess`.
            v.setTerrainAccessResolver((unitId) => this.getUnit(unitId)?.terrainAccess ?? null);
        }
    }

    get mapPOIs(): import('../terrain/segmentSchema').MapSegmentPOI[] { return this.state.mapPOIs; }
    set mapPOIs(v: import('../terrain/segmentSchema').MapSegmentPOI[]) { this.state.mapPOIs = v; }

    /** Register POIs from the loaded terrain segments for use by spawn behaviours. */
    registerMapPOIs(pois: import('../terrain/segmentSchema').MapSegmentPOI[]): void {
        this.state.mapPOIs = pois;
    }

    get mapZones(): import('../terrain/segmentSchema').MapSegmentZone[] { return this.state.mapZones; }
    set mapZones(v: import('../terrain/segmentSchema').MapSegmentZone[]) { this.state.mapZones = v; }

    /** Register zones from the loaded terrain segments for use by spawn behaviours and future triggers. */
    registerMapZones(zones: import('../terrain/segmentSchema').MapSegmentZone[]): void {
        this.state.mapZones = zones;
    }

    getZoneById(id: string): import('../terrain/segmentSchema').MapSegmentZone | undefined {
        return this.state.mapZones.find((z) => z.id === id);
    }

    get pendingOrders(): OrderAtTick[] { return this.state.orderMgr.pendingOrders; }
    set pendingOrders(v: OrderAtTick[]) { this.state.orderMgr.pendingOrders = v; }

    get localPlayerId(): string { return this.state.localPlayerId; }
    set localPlayerId(v: string) { this.state.localPlayerId = v; }

    get enemyScalingPlayerCount(): number { return this.state.enemyScalingPlayerCount; }
    set enemyScalingPlayerCount(v: number) { this.state.enemyScalingPlayerCount = v; }
    /** Per-battle rule switches latched at battle start. */
    get battleRules(): BattleRules { return this.state.battleRules; }
    set battleRules(v: BattleRules) { this.state.battleRules = v; }
    /**
     * Latch the rules of a **new** battle: sets `battleRules` and the starting world speed. A checkpoint restore
     * assigns `battleRules` only, because the saved `timeManager` may hold a speed that was changed since.
     */
    latchBattleRules(rules: BattleRules): void {
        this.battleRules = rules;
        this.state.timeManager.setBasePace(rules.basePace);
    }
    /** Installed by the Active Frame Time Lock controller when that rule is on; null otherwise. */
    activeFrameLockHooks: ActiveFrameLockHooks | null = null;
    /**
     * True while `unitId` never pauses the battle for an order: it is a caster of an open lock (held until release),
     * or the battle runs in real time. The latter reads the rule and not the controller, so it holds from the start.
     */
    isUnitOrderPauseHeld(unitId: string): boolean {
        return this.battleRules.realTime || (this.activeFrameLockHooks?.isOrderPauseHeld(unitId) ?? false);
    }
    /** Whether units may be offered a Reaction. It is answered at an order pause, so not in real time. */
    get reactionsOffered(): boolean { return !this.battleRules.realTime; }
    /**
     * Takes over the mid-cast decision (Combo / conditional cancel) of a unit whose order pauses are held, while its
     * cast runs on. Null: the holder deals with it itself later, as the Active Frame Time Lock does on release.
     */
    offerHeldDecision: NonNullable<EngineContext['offerHeldDecision']> | null = null;
    /**
     * The Active Frame Time Lock controller (`game/activeFrameLock/`). Exists only while `battleRules.activeFrameLock`
     * is on: created lazily on the first tick, or by a restore. Its state is saved in the checkpoint.
     */
    private activeFrameLockController: ActiveFrameLockController | null = null;
    get activeFrameLock(): ActiveFrameLockController | null { return this.activeFrameLockController; }

    /** The controller when the rule is on (created and subscribed on first use); drops it when the rule is off. */
    private ensureActiveFrameLockController(): ActiveFrameLockController | null {
        if (!this.battleRules.activeFrameLock) {
            if (this.activeFrameLockController) this.resetActiveFrameLock();
            return null;
        }
        if (!this.activeFrameLockController) {
            const controller = new ActiveFrameLockController(this);
            controller.subscribe();
            this.activeFrameLockController = controller;
            this.activeFrameLockHooks = controller;
        }
        return this.activeFrameLockController;
    }

    /** Drop the controller and its hooks and listeners (new game, or the rule turned off). */
    private resetActiveFrameLock(): void {
        const controller = this.activeFrameLockController;
        if (!controller) return;
        controller.dispose();
        if (this.activeFrameLockHooks === controller) this.activeFrameLockHooks = null;
        this.activeFrameLockController = null;
    }

    /** @internal `engineSerialization.ts`: rebuild the controller from a checkpoint (after `battleRules`). */
    restoreActiveFrameLock(data: SerializedActiveFrameLockState | null | undefined): void {
        this.resetActiveFrameLock();
        this.ensureActiveFrameLockController()?.restoreFromJSON(data);
    }

    /**
     * The real time mode controller (`game/realtime/`), or null when `battleRules.realTime` is off. Created on first
     * use, so inputs can be queued before the first tick. Its state is saved in the checkpoint.
     */
    private realTimeController: RealTimeController | null = null;
    get realTime(): RealTimeController | null {
        if (!this.battleRules.realTime) {
            if (this.realTimeController) this.resetRealTime();
            return null;
        }
        if (!this.realTimeController) {
            const controller = new RealTimeController(this);
            this.realTimeController = controller;
            this.offerHeldDecision = (unit, active, def) => controller.offerHeldDecision(unit, active, def);
        }
        return this.realTimeController;
    }

    /** Drop the controller and its hook (new game, or the rule turned off). */
    private resetRealTime(): void {
        if (!this.realTimeController) return;
        this.realTimeController = null;
        this.offerHeldDecision = null;
    }

    /** @internal `engineSerialization.ts`: rebuild the controller from a checkpoint (after `battleRules`). */
    restoreRealTime(data: SerializedRealTimeState | null | undefined): void {
        this.resetRealTime();
        this.realTime?.restoreFromJSON(data);
    }

    /** Active DarknessStrength packages (statBag at spawn; WM/spawnTweaks in later steps). */
    get activeDarknessStrengths(): ActiveDarknessStrength[] { return this.state.activeDarknessStrengths; }
    set activeDarknessStrengths(value: ActiveDarknessStrength[]) { this.state.activeDarknessStrengths = value; }

    /** Host's Darkness Upgrades passive bonuses (global unit modifiers). */
    get darknessUpgradeBonuses(): PassiveBonuses { return this.state.darknessUpgradeBonuses; }
    set darknessUpgradeBonuses(value: PassiveBonuses) { this.state.darknessUpgradeBonuses = value; }

    /** Host's active Darkness Upgrade node ids (reward source for all players). */
    get darknessUpgradeNodeIds(): string[] { return this.state.darknessUpgradeNodeIds; }
    set darknessUpgradeNodeIds(value: string[]) { this.state.darknessUpgradeNodeIds = value; }

    /** Battle-relevant account knowledge keys per player id (see `reactions/playerKnowledge.ts`). */
    get playerKnowledgeKeysByPlayer(): Record<string, string[]> { return this.state.playerKnowledgeKeysByPlayer; }
    set playerKnowledgeKeysByPlayer(value: Record<string, string[]>) { this.state.playerKnowledgeKeysByPlayer = value; }
    /** Named battle-wide numbers (`game/battleVariables.ts`); read with `getBattleVariable(engine, id)`. */
    get battleVariables(): Record<string, number> { return this.state.battleVariables; }
    set battleVariables(value: Record<string, number>) { this.state.battleVariables = value; }
    get pausePlaneCounter(): number { return this.state.pausePlaneCounter; }
    set pausePlaneCounter(value: number) { this.state.pausePlaneCounter = value; }

    /** Install resolved DarknessStrengths before mission init / late spawns. */
    setActiveDarknessStrengths(active: ActiveDarknessStrength[]): void {
        this.state.activeDarknessStrengths = active.slice();
    }

    get aiControllerId(): string | null { return this.state.aiControllerId; }
    set aiControllerId(v: string | null) { this.state.aiControllerId = v; }

    get lightLevelEnabled(): boolean { return this.state.lightLevelEnabled; }
    set lightLevelEnabled(v: boolean) { this.state.lightLevelEnabled = v; }

    get globalLightLevel(): number { return this.state.globalLightLevel; }
    set globalLightLevel(v: number) { this.state.globalLightLevel = v; }

    // ========================================================================
    // Facade Getters / Methods
    // ========================================================================

    get units(): Unit[] { return this.state.unitManager.units; }
    get projectiles(): Projectile[] { return this.state.projectileManager.projectiles; }
    get effects(): Effect[] { return this.state.effectManager.effects; }
    get specialTiles(): SpecialTile[] { return this.state.specialTileManager.specialTiles; }
    get doodads(): Doodad[] { return this.state.doodadManager.doodads; }
    get terrainLayers(): TerrainLayerManager { return this.state.terrainLayers; }

    get playerResearchTreesByPlayer(): Record<string, Record<string, string[]>> { return this.state.researchManager.playerResearchTreesByPlayer; }
    set playerResearchTreesByPlayer(value: Record<string, Record<string, string[]>>) { this.state.researchManager.playerResearchTreesByPlayer = value; }

    addUnit(unit: Unit, spawnSource: SpawnSource = 'darknessSpawn'): void {
        if (!unit.isPlayerControlled() && spawnSource === 'darknessSpawn') {
            const spawnDef = getUnitSpawnDef(unit.characterId);
            unit.spawnTimer = spawnDef?.duration ?? 0.5;
        }
        if (spawnSource === 'nestSpawn') {
            unit.growAnimTimer = 0.3;
        }
        // Assign NPC control before unitManager.addUnit so moveJitter uses the player branch.
        this.npcControl.tryAssignNpcControlOnSpawn(unit);
        this.state.unitManager.addUnit(unit);
        applySummoningSickness(unit, spawnSource, this.gameTime, this.roundNumber);
        this.mixRuntimeFingerprint(FingerprintEvent.SPAWN, this.hashString32(unit.id), Math.floor(unit.x), Math.floor(unit.y));
    }

    /**
     * The single code path for constructing a unit from a `SpawnDefinition` and adding it to the
     * battle — resolves placement, builds the unit, applies AI-hookup state, and calls `addUnit`.
     * See game/units/spawning/spawnUnit.ts.
     */
    spawnUnit(def: SpawnDefinition, spawnSource?: SpawnSource): Unit[] {
        return spawnUnitFromDefinition(this, def, spawnSource);
    }

    /** See `NpcControlRegistry.registerPlayerControl`. */
    registerPlayerControl(defs: PlayerControlDef[], assignmentsByGroup: Record<string, string>): void {
        this.npcControl.registerPlayerControl(defs, assignmentsByGroup);
    }

    /** Checkpointed groupId → playerId map (empty when no NPC control is active). */
    getNpcControlAssignments(): Readonly<Record<string, string>> {
        return this.npcControl.getNpcControlAssignments();
    }

    /**
     * Team used for local-client rendering (darkness hiding, previews).
     * First alive unit owned by {@link localPlayerId}, else first owned unit, else `'player'`.
     */
    getLocalPlayerTeamId(): TeamId {
        const owned = this.units.filter((u) => u.ownerId === this.localPlayerId);
        const alive = owned.find((u) => u.isAlive());
        if (alive) return alive.teamId;
        if (owned.length > 0) return owned[0]!.teamId;
        return 'player';
    }

    /** Assign a unit to a player for NPC control. Stamps controlGroupId when provided. */
    assignControl(unit: Unit, playerId: string, groupId?: string | null): void {
        this.npcControl.assignControl(unit, playerId, groupId);
    }

    /** Release a unit back to AI control. */
    releaseControl(unit: Unit): void {
        this.npcControl.releaseControl(unit);
    }

    getUnit(id: string): Unit | undefined { return this.state.unitManager.getUnit(id); }
    getUnits(): Unit[] { return this.state.unitManager.getUnits(); }
    /** Take a unit out of play; see `game/units/exile.ts`. */
    exileUnit(unit: Unit, opts: ExileOptions): boolean { return this.state.unitManager.exileUnit(unit, opts); }
    /** Put an exiled unit back in play at `at` (default: anchor's last position, else where it left). */
    returnExiledUnit(unitId: string, at?: { x: number; y: number }): boolean { return this.state.unitManager.returnExiledUnit(unitId, at); }
    getExiledUnit(id: string): Unit | undefined { return this.state.unitManager.getExiledUnit(id); }
    getExiledUnits(): readonly ExiledUnitRecord[] { return this.state.unitManager.getExiledUnits(); }
    /** A dead unit by id, while its corpse lies on the field; see `game/units/corpses.ts`. */
    getCorpse(id: string): Unit | undefined { return this.state.unitManager.getCorpse(id); }
    getCorpses(): readonly CorpseRecord[] { return this.state.unitManager.getCorpses(); }
    /** Bring a dead unit back where its corpse lies. Undefined when it has no corpse. */
    reviveCorpse(unitId: string, opts?: ReviveOptions): Unit | undefined { return this.state.unitManager.reviveCorpse(unitId, opts); }
    getLocalPlayerUnit(): Unit | undefined { return this.state.unitManager.getLocalPlayerUnit(this.localPlayerId); }
    getAllies(caster: Unit): Unit[] { return this.state.unitManager.getAllies(caster); }

    /** The one entry point for a newly fired projectile (checkpoint restore goes to the manager directly). */
    addProjectile(projectile: Projectile): void {
        projectile.id = this.allocateObjectId('proj');
        this.state.projectileManager.addProjectile(projectile);
        this.mixRuntimeFingerprint(FingerprintEvent.SPAWN, this.hashString32(projectile.id), Math.floor(projectile.x), Math.floor(projectile.y));
        // Passives that react to their owner firing (e.g. the Displacer Spirit conjuring a decoy per shot).
        const shooter = projectile.sourceUnitId ? this.getUnit(projectile.sourceUnitId) : undefined;
        if (shooter) processUnitPassiveEvent(shooter, 'onProjectileFired', this);
    }

    addEffect(effect: Effect): void {
        effect.id = this.allocateEffectObjectId('fx');
        this.state.effectManager.addEffect(effect);
    }

    addLightSource(ls: LightSource): void {
        // Explicit ids (lantern torches, nests, tests) are kept. Auto-ids must come from
        // the engine allocator so preview/rollback cannot leak a process-global counter
        // into fingerprints (see lobby BBA219 / LightSource.determinism.test.ts).
        if (!ls.id) {
            ls.id = this.allocateObjectId('ls');
        }
        this.state.lightSourceManager.addLightSource(ls);
        this.mixRuntimeFingerprint(FingerprintEvent.SPAWN, this.hashString32(ls.id), Math.floor(ls.x), Math.floor(ls.y));
        if (ls.ownerUnitId !== undefined || ls.ownerAbilityId !== undefined || ls.teamId !== undefined) {
            this.mixRuntimeFingerprint(
                FingerprintEvent.SPAWN,
                this.hashString32(ls.ownerUnitId ?? ''),
                this.hashString32(ls.ownerAbilityId ?? ''),
                this.hashString32(ls.teamId ?? ''),
            );
        }
    }

    /** Find deployables on the map owned by `query.castingTeam` (see game/deployables). */
    findDeployables(query: DeployableQuery): Deployable[] {
        return this.state.deployables.findDeployables(query);
    }

    /** Consume a deployable found via {@link findDeployables}. Returns whether it was consumed. */
    consumeDeployable(deployable: Pick<Deployable, 'id' | 'kind'>, durabilityCost?: number): boolean {
        return this.state.deployables.consumeDeployable(deployable, durabilityCost);
    }

    /**
     * Hash of owner/team on every owned light source and terrain effect, so an ownership desync
     * is detected. Returns 0 when nothing is owned (legacy fingerprints stay unchanged).
     */
    private deployableOwnershipHash(): number {
        let h = 0;
        let any = false;
        const fold = (id: string, owner?: string, ability?: string, team?: string): void => {
            if (owner === undefined && ability === undefined && team === undefined) return;
            any = true;
            // Order-independent (sum of per-entry hashes) so store iteration order cannot matter.
            h = (h + this.hashString32(`${id}|${owner ?? ''}|${ability ?? ''}|${team ?? ''}`)) >>> 0;
        };
        for (const ls of this.state.lightSourceManager.lightSources) {
            fold(ls.id, ls.ownerUnitId, ls.ownerAbilityId, ls.teamId);
        }
        for (const r of this.state.terrainLayers.allEffects.values()) {
            fold(r.id, r.ownerUnitId, r.ownerAbilityId, r.teamId);
        }
        return any ? (h | 1) >>> 0 : 0;
    }

    get effectEmitterManager() { return this.state.effectEmitterManager; }
    get lightSources(): LightSource[] { return this.state.lightSourceManager.lightSources; }

    addEffectEmitter(emitter: EffectEmitter): void {
        this.state.effectEmitterManager.addEmitter(emitter);
    }

    private getUnitPositionSnapshot(): Map<string, { x: number; y: number }> {
        const snap = new Map<string, { x: number; y: number }>();
        for (const unit of this.units) snap.set(unit.id, { x: unit.x, y: unit.y });
        return snap;
    }

    addSpecialTile(tile: SpecialTile): void { this.state.specialTileManager.addSpecialTile(tile); }
    damageSpecialTile(tileId: string, amount: number): boolean { return this.state.specialTileManager.damageSpecialTile(tileId, amount); }
    getCrystalProtectionMap(): Map<string, number> { return this.state.specialTileManager.getCrystalProtectionMap(); }
    getCrystalProtectedSet(): Set<string> { return this.state.specialTileManager.getCrystalProtectedSet(); }
    getCrystalProtectionCount(col: number, row: number): number { return this.state.specialTileManager.getCrystalProtectionCount(col, row); }
    getDarkCrystalFilterSet(): Set<string> { return this.state.specialTileManager.getDarkCrystalFilterSet(); }

    setPlayerResearchTreesByPlayer(map: Record<string, Record<string, string[]>>): void { this.state.researchManager.setPlayerResearchTreesByPlayer(map); }
    getPlayerResearchNodes(playerId: string, treeId: string): string[] { return this.state.researchManager.getPlayerResearchNodes(playerId, treeId); }

    registerLevelEvents(events: LevelEvent[]): void { this.state.levelEventManager.registerLevelEvents(events); }
    setLevelEvents(events: LevelEvent[]): void { this.state.levelEventManager.setLevelEvents(events); }
    registerTriggers(triggers: TriggerDef[]): void { this.state.levelEventManager.registerTriggers(triggers); }
    setTriggers(triggers: TriggerDef[]): void { this.state.levelEventManager.setTriggers(triggers); }
    registerBattleObjectives(defs: BattleObjectiveDef[]): void {
        this.state.objectiveManager.setDefs(defs);
    }

    getBattleObjectiveRows(): BattleObjectiveRow[] {
        const levelEvents = this.state.levelEventManager;
        return this.state.objectiveManager.getDisplayRows((id) => levelEvents.getProgressMilestones(id));
    }

    /** Every optional objective and whether it was completed (for mission results). */
    getOptionalObjectiveRows(): BattleObjectiveRow[] {
        return this.state.objectiveManager.getOptionalObjectiveRows();
    }

    /** True when the objective is revealed in the objectives panel and not yet completed. */
    isBattleObjectiveActive(id: string): boolean {
        return this.state.objectiveManager.isActive(id);
    }

    getObjectiveTileMarkers() {
        return this.state.objectiveManager.getActiveTileMarkers();
    }

    getActiveWorldModifiersForUI():import('../worldModifiers/types').WorldModifierDef[] {
        return this.state.worldModifierManager.getActiveModifiersForUI(this.roundNumber);
    }

    /**
     * Initialise the ninjutsu pool(s) from mission config.
     * Call after initializeGameState; absent config defaults to NINJUTSU_DEFAULT on the 'shadow' pool.
     */
    initNinjutsu(poolConfigs: Partial<Record<string, NinjutsuPoolConfig>> | undefined): void {
        const config: Partial<Record<string, NinjutsuPoolConfig>> = poolConfigs ?? { shadow: NINJUTSU_DEFAULT };
        const enemyUnitCount = countNinjutsuEnemyUnits(this.units);
        this.state.ninjutsuManager = new NinjutsuManager(config, enemyUnitCount);
    }

    getNinjutsuPoolState(): NinjutsuUIState[] | null {
        return this.state.ninjutsuManager?.getUIState(countNinjutsuEnemyUnits(this.units)) ?? null;
    }

    getWorldModifiersDebugSnapshot(): import('../worldModifiers/WorldModifierManager').WorldModifierDebugEntry[] {
        return this.state.worldModifierManager.getModifiersDebugSnapshot(this.roundNumber);
    }

    revealBattleObjectives(ids: readonly string[]): void {
        this.state.objectiveManager.revealObjectiveIds(ids);
    }

    isObjectiveCompleted(id: string): boolean {
        return this.state.objectiveManager.isCompleted(id);
    }

    getObjectiveProgress(id: string): { current: number; total: number } | null {
        return this.state.objectiveManager.getProgress(id);
    }

    get worldModifierManager(): WorldModifierManager {
        return this.state.worldModifierManager;
    }

    /** Mission directors (`game/directors/`): add with `directorManager.add(config)`, find with `get(id)`. */
    get directorManager(): DirectorManager {
        return this.state.directorManager;
    }

    /** Read-only: mutation goes through `loadFromSegments`/`buildInitialMembership` (mission init
     *  and resync) and `updateUnitNode`/`unregisterUnit` (per-unit steady-state, from
     *  `UnitManager.gameTick` and the `unit_died` listener). */
    get mapNetworkManager(): MapNetworkManager {
        return this.state.mapNetworkManager;
    }

    trackAbilityUse(unitId: string, abilityId: string): void {
        this.state.abilityUseTracker.trackAbilityUse(unitId, abilityId);
    }

    mixOrderFingerprint(unitId: string, abilityId: string): void {
        this.mixRuntimeFingerprint(
            FingerprintEvent.ORDER_APPLIED,
            this.hashString32(unitId),
            this.hashString32(abilityId),
            this.gameTick >>> 0,
        );
    }

    getLightLevelAt(x: number, y: number): number | null {
        return this.lighting.getLightLevelAt(x, y);
    }

    getLightAt(col: number, row: number): number | null {
        return this.lighting.getLightAt(col, row);
    }

    getLightIntensity(col: number, row: number, type: LightType): number | null {
        return this.lighting.getLightIntensity(col, row, type);
    }

    getDominantLightType(col: number, row: number): LightType | null {
        return this.lighting.getDominantLightType(col, row);
    }

    addTileDarkness(col: number, row: number, amount: number, source?: { unitId?: string; abilityId?: string }): void {
        if (!(amount > 0)) return;
        const grid = this.terrainManager?.grid;
        if (grid && (col < 0 || row < 0 || col >= grid.width || row >= grid.height)) return;
        const total = this.state.tileDarkness.add(col, row, amount);
        this.eventBus.emit('tile_darkness_changed', {
            col,
            row,
            amount,
            total,
            ...(source?.unitId !== undefined ? { unitId: source.unitId } : {}),
            ...(source?.abilityId !== undefined ? { abilityId: source.abilityId } : {}),
        });
    }

    /** Takes darkness off a tile (DayLight does this: `lighting/dayLightClearsDarkness.ts`). Fires `tile_darkness_changed`. */
    removeTileDarkness(col: number, row: number, amount: number): void {
        const before = this.state.tileDarkness.get(col, row);
        const total = this.state.tileDarkness.remove(col, row, amount);
        if (total !== before) this.eventBus.emit('tile_darkness_changed', { col, row, amount: total - before, total });
    }

    getTileDarkness(col: number, row: number): number {
        return this.state.tileDarkness.get(col, row);
    }

    addPitchDark(cells: readonly GridCell[], seconds: number): void {
        if (seconds > 0) this.state.pitchDark.addCells(cells, this.gameTime + seconds);
    }

    liftDarkFloor(sourceId: string, cells: readonly GridCell[]): void {
        const changed = this.state.liftedDark.hold(sourceId, cells);
        this.state.pitchDark.onLiftChanged(changed);
        this.state.tileDarkness.onLiftChanged(changed);
    }

    setDarkEdge(edge: DarkEdge | null): void {
        this.state.pitchDark.setEdge(edge);
    }

    getDarkEdge(): DarkEdge | null {
        return this.state.pitchDark.getEdge();
    }

    isPitchDark(col: number, row: number): boolean {
        return this.state.pitchDark.isDark(col, row);
    }

    setOnEmitMessage(cb: (text: string, npcId?: string) => void): void {
        this.state.levelEventManager.setOnEmitMessage(cb);
        this.state.objectiveManager.setOnEmitMessage(cb);
    }
    setOnVictory(cb: (missionResult: string) => void): void { this.state.levelEventManager.setOnVictory(cb); }
    setOnDefeat(cb: () => void): void { this.state.levelEventManager.setOnDefeat(cb); }

    // ========================================================================
    // World
    // ========================================================================

    getWorldWidth(): number {
        const grid = this.terrainManager?.grid;
        return grid ? grid.worldWidth : WORLD_WIDTH;
    }

    getWorldHeight(): number {
        const grid = this.terrainManager?.grid;
        return grid ? grid.worldHeight : WORLD_HEIGHT;
    }

    // ========================================================================
    // Light
    // ========================================================================

    getAllLightSources(): GridLightInput[] {
        return this.lighting.getAllLightSources();
    }

    /** Engine-scoped wall-occlusion masks for light (pass to `computeLightGrid` / `getLightGrid`). */
    getLightOcclusion(): LightOcclusionCache | undefined {
        return this.lighting.getLightOcclusion();
    }

    /** Light sources with id for AI (FindLight state). */
    private getLightSourcesForAI(): AILightSource[] {
        return this.lighting.getLightSourcesForAI();
    }

    // ========================================================================
    // Lifecycle
    // ========================================================================

    /** @internal also called by `engineSerialization.ts` after a restore. */
    registerCoreEventListeners(): void {
        wireCoreEventListeners(this);
        // The wiring clears the bus: the lock controller (if any) subscribes again.
        this.activeFrameLockController?.subscribe();
    }

    startStoryPause(reason: string, durationSeconds: number): void {
        this.storyPauseActive = true;
        this.storyPauseReason = reason;
        this.storyPauseEndsAt = this.gameTime + durationSeconds;
        this.waitingForOrders = null;
        this.deferredOrderPause = null;
        this.isPaused = false;
        for (const unit of this.units) {
            if (!unit.isPlayerControlled() || !unit.isAlive()) continue;
            if (unit.hasBuff('cant_die')) continue;
            unit.addBuff(new CantDieBuff(durationSeconds), this.gameTime, this.roundNumber);
        }
        this.onStateChanged?.();
    }

    private endStoryPause(): void {
        this.storyPauseActive = false;
        this.storyPauseReason = null;
        this.storyPauseEndsAt = null;
        for (const unit of this.units) {
            if (!unit.isPlayerControlled()) continue;
            unit.buffs = unit.buffs.filter((buff) => buff._type !== 'cant_die');
        }
    }

    prepareForNewGame(config: {
        localPlayerId: string;
        randomSeed: number;
        terrainManager?: TerrainManager | null;
        aiControllerId?: string | null;
    }): void {
        this.resetActiveFrameLock();
        this.activeFrameLockHooks = null;
        this.resetRealTime();
        this.registerCoreEventListeners();
        this.localPlayerId = config.localPlayerId;
        this.terrainManager = config.terrainManager ?? null;
        this.terrainManager?.setStoneDamagedEmitter((event) => {
            this.eventBus.emit('terrain_stone_damaged', event);
        });
        this.terrainManager?.setWaterDrainedEmitter((event) => {
            this.eventBus.emit('terrain_water_drained', event);
        });
        this.terrainManager?.setTerrainGrownEmitter((event) => {
            this.eventBus.emit('terrain_grown', event);
        });
        this.terrainManager?.setTerrainEffectsClearedEmitter((cleared) => {
            this.eventBus.emit('terrain_effects_cleared', { cleared });
        });
        if (this.terrainManager) {
            this.terrainManager.setTerrainLayers(this.state.terrainLayers);
            this.terrainManager.setCrystalProtectionProvider(
                () => this.state.specialTileManager.getCrystalProtectionMap(),
            );
        }
        this.aiControllerId = config.aiControllerId ?? null;
        this.enemyScalingPlayerCount = 1;
        this.latchBattleRules(DEFAULT_BATTLE_RULES);
        this.state.levelEventManager.resetTerminalState();
        this.resetObjectIdSequence(1);
        this.randomSeed = config.randomSeed >>> 0;
        this.runtimeFingerprint = fingerprintInitial();
        this.state.runtimeFingerprintRing.clear();
        this.pausePlaneCounter = 0;
        this.battleVariables = {};
        this.state.directorManager.clear();
        this.appliedRoundStartRecovery = false;
        this.appliedMidRoundRecovery = false;
        this.appliedDotTicks = 0;
        this.crowdSpacingManager.clear();
        this.pathfindingManager.clear();
        this.terrainManager?.pathQuery.clearCache();
    }

    setMissionLightConfig(lightLevelEnabled: boolean, globalLightLevel: number): void {
        this.lightLevelEnabled = lightLevelEnabled;
        this.globalLightLevel = globalLightLevel;
        if (lightLevelEnabled && this.terrainManager?.grid && !this.state.lightTileGrid) this.lighting.initLightGrid();
    }

    applyInstantLightingPass(): void {
        this.lighting.applyInstantLightingPass();
    }

    setOnWaitingForOrders(cb: (info: WaitingForOrders) => void): void {
        this.onWaitingForOrders = cb;
    }

    setOnItsParallelPauseDecision(
        cb:
            | ((
                  decision: 'drop' | 'freeze',
                  waiters: readonly OrderWaiter[],
                  gameTick: number,
                  /** `missingPick` marks an automatic pass-and-fizzle; merged waiters are what canon would form. */
                  info: ItsParallelPauseDecisionInfo,
              ) => void)
            | null,
    ): void {
        this.onItsParallelPauseDecision = cb;
    }

    /** See {@link onItsCommitPlaneCandidate}. */
    setOnItsCommitPlaneCandidate(cb: ((c: ItsCommitPlaneCandidate) => void) | null): void {
        this.onItsCommitPlaneCandidate = cb;
    }

    setOnRoundEnd(cb: (roundNumber: number) => void): void {
        this.onRoundEnd = cb;
    }

    setOnStateChanged(cb: EngineStateCallback): void {
        this.onStateChanged = cb;
    }

    setOnCheckpoint(cb: (gameTick: number, state: SerializedGameState, orders: OrderAtTick[]) => void): void {
        this.onCheckpoint = cb;
    }

    setOnTickComplete(cb: (gameTick: number, fingerprintHex: string, paused: boolean) => void): void {
        this.onTickComplete = cb;
    }

    setOnParallelBatchResolved(cb: ((batchAtTick: number) => void | Promise<void>) | null): void {
        this.onParallelBatchResolved = cb;
    }

    setParallelResumeHold(cb: ((plane: WaitingForOrders) => boolean) | null): void {
        this.parallelResumeHold = cb;
    }

    setOnParallelPlaneClosed(cb: ((planeId: string) => void) | null): void {
        this.onParallelPlaneClosed = cb;
    }

    /** True while {@link GameEngine.start} has started the rAF/tick loop and {@link GameEngine.stop} has not torn it down. */
    get isSimulationLoopRunning(): boolean {
        return this.running;
    }

    // ========================================================================
    // RNG
    // ========================================================================

    /** Returns a raw 31-bit integer in [0, 0x7fffffff]. NOT a [0, 1] float.
     *  Divide by 0x7fffffff to normalise: `const rand = () => engine.generateRandomNumber() / 0x7fffffff;`
     *  Use generateRandomInteger(min, max) when you need a bounded integer — it normalises internally. */
    generateRandomNumber(): number {
        this.randomSeed = ((this.randomSeed * 1103515245 + 12345) >>> 0);
        this.mixRuntimeFingerprint(FingerprintEvent.RNG, this.randomSeed);
        return this.randomSeed & 0x7fffffff;
    }

    generateRandomInteger(min: number, max: number): number {
        if (max < min) return min;
        const n = this.generateRandomNumber();
        const range = max - min + 1;
        return min + (n % range);
    }

    // ========================================================================
    // Game Loop
    // ========================================================================

    start(): void {
        if (this.running) return;
        this.running = true;
        this.accumulator = 0;
        this.lastTimestamp = performance.now();
        this.lastLoopWallMs = this.lastTimestamp;
        this.rafStalled = false;
        this.requestLoopFrame();
        this.stopLoopClock?.();
        this.stopLoopClock = startLoopClock(LOOP_STALL_CLOCK_MS, () => this.onLoopClock());
    }

    /** Keep exactly one animation frame pending; the stall clock may run `loop` between frames. */
    private requestLoopFrame(): void {
        if (this.animFrameId) cancelAnimationFrame(this.animFrameId);
        this.animFrameId = requestAnimationFrame((ts) => {
            this.animFrameId = 0;
            this.rafStalled = false;
            this.loop(ts);
        });
    }

    /**
     * Hidden pages stop or throttle rAF. Once no loop has run for `LOOP_STALL_MS`, step the loop
     * from the stall clock on every beat until a real animation frame arrives again. The fixed-step
     * accumulator makes the simulation identical either way; only the render cadence differs.
     */
    private onLoopClock(): void {
        if (!this.running) return;
        const now = performance.now();
        if (!this.rafStalled && now - this.lastLoopWallMs < LOOP_STALL_MS) return;
        this.rafStalled = true;
        this.loop(now);
    }

    /** Clear deferred pause and wall-clock catch-up so a loaded battle does not burst-simulate on first paint. */
    clearDeferredOrderPauseAndAccumulator(): void {
        this.deferredOrderPause = null;
        this.accumulator = 0;
    }

    stop(): void {
        this.running = false;
        this.stopLoopClock?.();
        this.stopLoopClock = null;
        if (this.animFrameId) {
            cancelAnimationFrame(this.animFrameId);
            this.animFrameId = 0;
        }
    }

    /**
     * Advance the simulation by N fixed physics steps (60 Hz), independent of `requestAnimationFrame`, pause and
     * {@link tickPacer}. Intended for headless tests and tooling.
     */
    stepSimulationFixedTicks(n: number): void {
        const steps = Math.max(0, Math.floor(n));
        for (let i = 0; i < steps; i++) {
            this.fixedUpdate(FIXED_DT);
        }
    }

    /**
     * True while game ticks are not running: explicit pause, a parallel order batch (pause plane), waiting for
     * target input, host catch-up, a halted {@link tickPacer}, or a finished level. Effects and emitters use it for
     * their `pauseBehaviour`.
     * Story pauses are not halts (game ticks keep running through them).
     */
    get isSimulationHalted(): boolean {
        return this.isPaused
            || this.waitingForOrders != null
            || this.waitingForTargetInput != null
            || this.state.multiplayerAwaitHostCatchup
            || this.state.localSimulationHold
            || (this.tickPacer?.isHalted() ?? false)
            || this.state.levelEventManager.isTerminal;
    }

    /** True while `start()` has been called and `stop()` / `destroy()` has not. */
    get isRunningLoop(): boolean {
        return this.running;
    }

    /**
     * Advance purely visual effects (Effect elapsed time, emitter particle bursts) by `realDt` seconds.
     *
     * The engine's own `loop()` calls this automatically every rAF frame. External renderers that drive
     * the engine manually (e.g. scenario-preview modal) should call this once per render frame so effects
     * animate and expire correctly — but only when the engine is **not** already running its own loop
     * (i.e. when `isRunningLoop` is false).
     */
    doRenderTick(realDt: number): void {
        tickPerformanceTracker.measure([PERF_ENGINE, PERF_ENGINE_RENDER_TICK], () => {
            const halted = this.isSimulationHalted;
            this.state.effectManager.renderUpdate(realDt, halted);
            const posSnapshot = this.getUnitPositionSnapshot();
            const emitterVisualEffects = this.state.effectEmitterManager.renderUpdate(
                realDt, posSnapshot, halted, this,
            );
            for (const fx of emitterVisualEffects) {
                fx.id = this.allocateEffectObjectId('fx');
                this.state.effectManager.addEffect(fx);
            }
            // Auras and trails follow the base pace, so they are not denser in a slowed battle.
            const pacedDt = realDt * this.state.timeManager.basePace;
            this.buffRenderEmitters.update(this.units, pacedDt, (fx) => {
                fx.id = this.allocateEffectObjectId('fx');
                this.state.effectManager.addEffect(fx);
            }, { gameTime: this.gameTime, halted }, (u) => getUnitParticleAura(u.characterId) ?? resolveCastParticleAura(u, this));
            this.projectileAfterimages.update(this.projectiles, pacedDt, (fx) => {
                fx.id = this.allocateEffectObjectId('fx');
                this.state.effectManager.addEffect(fx);
            }, this.gameTime);
            this.projectileParticleTrails.update(this.projectiles, pacedDt, (fx) => {
                fx.id = this.allocateEffectObjectId('fx');
                this.state.effectManager.addEffect(fx);
            });
            this.forcedMoveTrails.update(this.units, (fx) => {
                fx.id = this.allocateEffectObjectId('fx');
                this.state.effectManager.addEffect(fx);
            });
        });
    }

    /** Advance simulation by a wall-clock duration using fixed-step integration at 60 Hz. */
    advanceSimulationSeconds(sec: number): void {
        if (sec <= 0) return;
        const steps = Math.round(sec / FIXED_DT);
        this.stepSimulationFixedTicks(steps);
    }

    /**
     * Effect types that may stay `active` for a long time but are not transient combat/VFX
     * (scenario runners should not wait on them to "finish playing").
     */
    private static readonly SCENARIO_RUNNER_NON_BLOCKING_EFFECT_TYPES = new Set<string>(['Torch']);

    /**
     * True when scripted battle work is done: no pending orders, no casts/movement/knockback/wait
     * lockout on units, no active projectiles, and no active transient effects.
     * Used by `testing/runner/SimulationRunner` to end scenarios early instead of burning max ticks.
     */
    isScenarioRunnerBattleIdle(): boolean {
        if (this.pendingOrders.length > 0) return false;
        for (const unit of this.units) {
            if (!unit.active) continue;
            if (unit.activeAbilities.length > 0) return false;
            if (unit.isInKnockback()) return false;
            if (unit.movement != null && unit.movement.path.length > 0) return false;
            if (unit.steer) return false;
            if (unit.isInWaitLockout()) return false;
        }
        for (const p of this.projectiles) {
            if (p.active) return false;
        }
        for (const e of this.effects) {
            if (!e.active) continue;
            if (GameEngine.SCENARIO_RUNNER_NON_BLOCKING_EFFECT_TYPES.has(e.effectType)) continue;
            return false;
        }
        return true;
    }

    /** Allocate a unique id for a new unit or projectile under this engine instance. */
    allocateObjectId(prefix = 'obj'): string {
        return `${prefix}_${this.objectIdSeq++}`;
    }

    /** Allocate a unique id for a visual Effect. Client-side only — never fingerprinted or synced. */
    private allocateEffectObjectId(prefix = 'fx'): string {
        return `${prefix}_${this.effectIdSeq++}`;
    }

    /** Reset id allocation (e.g. fresh battle). */
    resetObjectIdSequence(next = 1): void {
        this.objectIdSeq = Math.max(1, Math.floor(next));
    }

    /**
     * After deserializing a snapshot, bump the allocator so newly spawned objects never reuse
     * numeric suffixes from restored ids.
     */
    syncObjectIdsFromSnapshot(data: SerializedGameState): void {
        if (data.nextObjectId != null) {
            this.resetObjectIdSequence(data.nextObjectId);
            resetGameObjectIdCounter(data.nextObjectId);
            return;
        }
        // Legacy snapshots without nextObjectId: derive from max serialized ID.
        let maxN = 0;
        for (const u of data.units ?? []) {
            const id = (u as { id?: string }).id;
            if (typeof id === 'string') {
                const n = parseGameObjectIdNumber(id);
                if (n !== null && n > maxN) maxN = n;
            }
        }
        for (const p of data.projectiles ?? []) {
            const id = (p as { id?: string }).id;
            if (typeof id === 'string') {
                const n = parseGameObjectIdNumber(id);
                if (n !== null && n > maxN) maxN = n;
            }
        }
        for (const ls of data.lightSources ?? []) {
            const id = (ls as { id?: string }).id;
            if (typeof id === 'string') {
                const n = parseGameObjectIdNumber(id);
                if (n !== null && n > maxN) maxN = n;
            }
        }
        if (maxN > 0) {
            this.resetObjectIdSequence(maxN + 1);
            resetGameObjectIdCounter(maxN + 1);
        }
    }

    /** Whether the frame loop may advance the simulation (render ticks run regardless). */
    private canRunSimulationNow(): boolean {
        return (
            !this.state.levelEventManager.isTerminal &&
            !this.isPaused &&
            !this.state.multiplayerAwaitHostCatchup &&
            !this.state.localSimulationHold
        );
    }

    private loop(timestamp: number): void {
        if (!this.running) return;

        const frameTime = Math.max(0, Math.min((timestamp - this.lastTimestamp) / 1000, 0.1));
        this.lastTimestamp = timestamp;
        this.lastLoopWallMs = performance.now();

        // Advance purely visual effects every render frame regardless of game pause.
        this.doRenderTick(frameTime);

        const debugPauseModeActive = debugSettingsSnapshot.debugPauseMode;
        const canRunSimulation = this.canRunSimulationNow();
        if (!canRunSimulation) {
            // Time spent paused is not owed to the simulation. Without this, the frame time left over
            // when a pause began mid-frame drained through real ticks on the next frames while still
            // paused: a host's completed ITS preview advanced 1-4 ticks during its in-place persist and
            // formed the caster's next order pause late (playtest 0003, P0.16).
            this.accumulator = 0;
        } else {
            if (debugPauseModeActive) {
                // Explicit one-step mode for deterministic debug inspection.
                if (consumeDebugAdvanceTickRequest()) {
                    this.accumulator += FIXED_DT;
                } else {
                    this.accumulator = 0;
                }
            } else {
                this.accumulator += this.tickPacer ? frameTime * this.tickPacer.timeScale() : frameTime;
            }
        }

        let stateChanged = false;
        while (this.accumulator >= FIXED_DT && this.canRunSimulationNow()) {
            if (this.tickPacer && !this.tickPacer.beforeTick(this.gameTick + 1)) {
                // Time spent waiting for the pacer is not owed to the simulation (as for a pause above).
                this.accumulator = 0;
                break;
            }
            const hadWaitingOrders = this.waitingForOrders != null;
            const wasPaused = this.isPaused;
            this.fixedUpdate(FIXED_DT);
            this.accumulator -= FIXED_DT;
            stateChanged = true;
            // Stop draining this frame once we enter a parallel-order pause; remainder stays for later frames.
            if (this.waitingForOrders != null && !hadWaitingOrders) break;
            // Stop draining when fixedUpdate paused the engine (e.g. sequential target-input pause).
            if (this.isPaused && !wasPaused) break;
        }

        if (stateChanged) {
            this.onStateChanged?.();
        }

        this.requestLoopFrame();
    }

    /** @internal used by `engineEventWiring.ts`. */
    hashString32(input: string): number {
        let h = 2166136261 >>> 0;
        for (let i = 0; i < input.length; i++) {
            h ^= input.charCodeAt(i) & 0xff;
            h = Math.imul(h, 16777619) >>> 0;
        }
        return h >>> 0;
    }

    /** @internal used by `engineEventWiring.ts`. */
    mixRuntimeFingerprint(tag: number, ...payload: number[]): void {
        this.runtimeFingerprint = mix(this.runtimeFingerprint, tag, ...payload.map((v) => v >>> 0));
    }

    getRuntimeFingerprintHex(): string {
        return fingerprintToHex(this.runtimeFingerprint);
    }

    computeInitialFingerprint(): string {
        let fp = fingerprintInitial();
        fp = mix(
            fp,
            FingerprintEvent.TICK_END,
            this.randomSeed >>> 0,
            this.roundNumber >>> 0,
            this.gameTick >>> 0,
            this.snapshotIndex >>> 0,
        );
        const sortedUnits = [...this.units].sort((a, b) => a.id.localeCompare(b.id));
        for (const unit of sortedUnits) {
            fp = mix(
                fp,
                FingerprintEvent.SPAWN,
                this.hashString32(unit.id),
                Math.floor(unit.x),
                Math.floor(unit.y),
                Math.floor(unit.hp),
            );
        }
        return fingerprintToHex(fp);
    }

    /**
     * Same boolean written with each tick-complete fingerprint row (`runtimeFingerprintRing` / `onTickComplete`).
     */
    getFingerprintTailPaused(): boolean {
        return (
            this.isPaused ||
            this.waitingForOrders != null ||
            this.deferredOrderPause != null ||
            this.storyPauseActive
        );
    }

    /**
     * For a pause formed after this tick's fingerprint row was recorded (ITS plane / in-place commit): flip that
     * row to `paused: true` in place and re-emit it through `onTickComplete` with the hash already stored.
     * Never pushes a second row. Returns false (and warns) when the newest row is not this tick's.
     */
    markCompletedTickPaused(): boolean {
        const entry = this.state.runtimeFingerprintRing.markLatestPaused(this.gameTick);
        if (entry == null) {
            const latest = this.state.runtimeFingerprintRing.latest();
            console.warn(
                `[GameEngine] markCompletedTickPaused: no row for tick ${this.gameTick} (latest row tick ${latest?.tick ?? 'none'})`,
            );
            return false;
        }
        const storedHex = fingerprintToHex(entry.fp);
        const runtimeHex = this.getRuntimeFingerprintHex();
        if (runtimeHex !== storedHex) {
            console.warn(
                `[GameEngine] markCompletedTickPaused: tick ${this.gameTick} runtime hash ${runtimeHex} differs from stored ${storedHex}`,
            );
        }
        this.onTickComplete?.(this.gameTick, storedHex, true);
        return true;
    }

    private commitDeferredOrderPauseAfterCompletedTick(): boolean {
        return this.orderPause.commitDeferredOrderPauseAfterCompletedTick();
    }

    /**
     * Start a Time Stop: the single engine entry point. World pace is 0 from the next tick for `durationTickSeconds`
     * of TICK time (clamped to `MAX_TIME_STOP_TICK_SECONDS`); exempt actors keep stepping at `exemptRate`.
     * `frozenHitPolicy` is the stop's own policy for hits on frozen actors (wins over a per-hit option).
     * Emits `time_stop_started`; `time_stop_ended` and `world_pace_changed` follow when pace resolves.
     * See `game/time/AGENTS.md`.
     */
    startTimeStop(spec: StartTimeStopSpec): TimeStop {
        const stop = this.state.timeManager.startTimeStop(spec, this.gameTick);
        this.eventBus.emit('time_stop_started', {
            id: stop.id,
            sourceActorId: stop.sourceActorId,
            durationTicks: stop.durationTicks,
            exemptActorIds: [...stop.exemptActorIds],
            exemptRate: stop.exemptRate,
            gameTick: this.gameTick,
        });
        return stop;
    }

    /** End a Time Stop early (it also ends by itself on its tick-time duration). Returns false for an unknown id. */
    endTimeStop(id: string): boolean {
        const stop = this.state.timeManager.endTimeStop(id);
        if (!stop) return false;
        this.eventBus.emit('time_stop_ended', {
            id: stop.id,
            sourceActorId: stop.sourceActorId,
            reason: 'ended',
            gameTick: this.gameTick,
        });
        return true;
    }

    /**
     * Add `actorId` to a running Time Stop's exempt set and emit `time_stop_exempt_changed`. Returns false (no
     * event) for an unknown stop or an actor already exempt. Units feel the change from the next tick's clock
     * advance (`advanceUnitLocalClocks` reads the stops); projectiles from the next projectile phase. Both are
     * in tick order, so the change is deterministic. Saved with the stop. See `game/time/AGENTS.md`.
     */
    addTimeStopExempt(stopId: string, actorId: string): boolean {
        if (!this.state.timeManager.addExempt(stopId, actorId)) return false;
        this.eventBus.emit('time_stop_exempt_changed', { id: stopId, actorId, exempt: true, gameTick: this.gameTick });
        return true;
    }

    /**
     * Remove `actorId` from a running Time Stop's exempt set and emit `time_stop_exempt_changed`. Returns false
     * (no event) for an unknown stop or a non-member. A removed unit is `localFrozen` from the next tick: it keeps
     * its orders (held), stores knockback and releases it when it thaws.
     */
    removeTimeStopExempt(stopId: string, actorId: string): boolean {
        if (!this.state.timeManager.removeExempt(stopId, actorId)) return false;
        this.eventBus.emit('time_stop_exempt_changed', { id: stopId, actorId, exempt: false, gameTick: this.gameTick });
        return true;
    }

    /**
     * Focal world-pace requests from actors (each in `[WORLD_PACE_MIN, 1]`): one per living unit buff whose
     * `timeModifier.focal` is set. Projectile buffs join in Step 6.
     */
    private collectFocalRequests(): number[] {
        return collectUnitFocalRequests(this.state.unitManager.getUnits());
    }

    /**
     * Host in-place ITS commit: the preview stopped at a tick whose parallel pause playahead dropped.
     * A canonical run of the same order commits that pause at the end of this tick (atTick = gameTick + 1),
     * so form it now — otherwise the next `fixedUpdate` collects the waiters one tick late.
     * Call after preview flags are cleared (promotion). No-op when the drop was on an earlier tick.
     *
     * @returns true when a parallel order pause was committed.
     */
    commitDroppedItsPreviewPauseForStopTick(): boolean {
        return this.orderPause.commitDroppedItsPreviewPauseForStopTick();
    }

    /**
     * ITS plane commit: on an engine just restored from `plane.snapshot` with preview flags cleared, form the
     * pause the preview dropped there, exactly as a canonical run would (merge, co-op cancels, `planeId`,
     * `onWaitingForOrders`, `onCheckpoint`). Runs victory checks first. Declines while previewing, off the
     * plane's tick, or when a real pause is already open or deferred.
     *
     * @returns true when a parallel order pause was committed.
     */
    formItsCommitPlanePause(plane: ItsCommitPlane): boolean {
        return this.orderPause.formItsCommitPlanePause(plane);
    }

    /**
     * Snapshot for an ITS commit plane: `toJSON()` plus the runtime fingerprint, so a restore continues the
     * same fingerprint chain (as the ITS mark does).
     */
    takeItsCommitPlaneSnapshot(): SerializedGameState {
        const snapshot = this.toJSON();
        snapshot.checkpointRuntimeFingerprintHex = this.getRuntimeFingerprintHex();
        return snapshot;
    }

    /** Diagnostics: why the last {@link commitDroppedItsPreviewPauseForStopTick} did or did not form a pause. */
    getLastDroppedPauseCommitDiag(): OrderPauseController['lastDroppedPauseCommitDiag'] {
        return this.orderPause.lastDroppedPauseCommitDiag;
    }

    /**
     * One fixed simulation step. Reads as the ordered list of tick phases; the order is load-bearing
     * (determinism across host and clients), so never reorder without a determinism test.
     */
    private fixedUpdate(dt: number): void {
        if (this.state.levelEventManager.isTerminal) {
            return;
        }

        // Fingerprint invariant: row for tick N is emitted after TICK_END for tick N; `paused` matches
        // {@link getFingerprintTailPaused} after any in-frame deferred pause commit.
        // Plans/end_of_tick_persistence_and_fingerprint_paused.md

        // Parallel order batch (`waitingForOrders`): do not advance gameTick or simulate further until resumed.
        // Do not key off `isPaused` alone — GameState defaults `isPaused` true before the battle shell clears it,
        // while headless `stepSimulationFixedTicks` must still run ticks in that window.
        // `loop()` may drain multiple FIXED_DT steps per rAF; without this guard, a second `fixedUpdate` in the
        // same frame could run the normal path after the deferred pause branch above committed this pause.
        if (this.waitingForOrders != null) {
            return;
        }

        // Interactive select-target lookahead: pause before advancing time for a gated select's entry tick.
        // The tick that reaches a select's start is cut short there (findSelectGateSplit), so effects
        // scheduled at or before the start run first. The pause is then taken before the select enters.
        if (this.waitingForTargetInput != null) return;

        const worldDt = this.tickResolveWorldPace(dt);
        if (this.tickPauseForImpendingSelectTarget(dt)) return;

        this.tickAdvanceClocks(dt, worldDt);
        this.tickRunSimulation(dt, worldDt);
        this.tickFinish();
    }

    /**
     * Phase: resolve world pace for this tick (Time Stops, then focal requests), then derive world dt.
     * Pace-1 invariance: when pace is exactly 1, worldDt === dt (no multiply, no float drift).
     */
    private tickResolveWorldPace(dt: number): number {
        const previousPace = this.state.timeManager.worldPace;
        const endedStops = this.state.timeManager.resolveWorldPace(this.collectFocalRequests(), this.gameTick + 1);
        const worldPace = this.state.timeManager.worldPace;
        for (const stop of endedStops) {
            this.eventBus.emit('time_stop_ended', {
                id: stop.id,
                sourceActorId: stop.sourceActorId,
                reason: 'expired',
                gameTick: this.gameTick + 1,
            });
        }
        if (worldPace !== previousPace) {
            this.eventBus.emit('world_pace_changed', { previousPace, worldPace, gameTick: this.gameTick + 1 });
        }
        return worldPace === 1 ? dt : dt * worldPace;
    }

    /**
     * Phase: select-target lookahead, then the ITS final-move pause (`finalMovePause.ts`). Returns true when
     * the tick must stop before advancing time.
     */
    private tickPauseForImpendingSelectTarget(dt: number): boolean {
        const impendingSelectTarget = findImpendingSelectTargetNeed(this, dt) ?? findImpendingFinalMoveNeed(this, dt);
        if (impendingSelectTarget != null) {
            const { label, unitId, abilityId } = impendingSelectTarget;
            this.signalWaitingForTarget(label, unitId, abilityId);
            return true;
        }
        return false;
    }

    /**
     * Phase: advance world time, per-actor local clocks and the tick counter.
     *
     * Clock audit for `dt` in the tick phases (see game/time/AGENTS.md):
     *  - WORLD (`worldDt`): gameTime/round progress, DoTs/regen/passives/buffs/units/projectiles (interim:
     *    Steps 5-6 move unit/projectile steps to per-actor local time), darkness corruption, light source
     *    decay, nests, select-target lookahead.
     *  - TICK (`gameTick`): AI cadence (`everyAITicks`, group manager), LIGHT_TICK_INTERVAL, orders.
     *  - WALL (`dt`): visual effects and emitters (unaffected by pace unless a `timeDomain` opt-in).
     */
    private tickAdvanceClocks(dt: number, worldDt: number): void {
        const prevGameTime = this.gameTime;
        this.gameTime += worldDt;
        // Local clocks advance right after gameTime and before orders apply (a cast started this tick stamps its
        // local startTime after the advance, exactly like startTime = gameTime at pace 1). Step 5 may restructure.
        advanceUnitLocalClocks(this.state.unitManager.getUnits(), this, dt, prevGameTime);
        this.gameTick++;
        this.naturalAbilityCompletionUnitIdsThisTick.clear();
        this.orderPause.clearDroppedItsPreviewPause();
    }

    /** Phases that simulate the tick, in order, under the performance tracker. */
    private tickRunSimulation(dt: number, worldDt: number): void {
        tickPerformanceTracker.begin(PERF_ENGINE);
        try {
            const roundTime = this.gameTime - (this.roundNumber - 1) * ROUND_DURATION;
            this.processRoundProgressMilestones(roundTime);
            this.tickApplyScheduledOrders();
            this.tickDecayLights();
            this.tickCheckRoundEnd(roundTime);
            this.tickLevelEventsAndUnits(worldDt);
            this.state.unitManager.tickDarknessCorruption(worldDt, this);
            this.state.fieldObjects.tick(this);
            tickLaneSurges(this, this.state.laneSurges);
            this.tickProjectiles();
            this.tickEffects(dt);
            this.state.pitchDark.expire(this.gameTime);
            this.tickLighting(worldDt);
            this.tickDirectors(worldDt);
            this.tickUnitComponents(worldDt);
            tickProximityRevives(this, worldDt);
            this.tickCleanup();
            this.tickMixEffectFingerprint();
            this.tickStoryPauseAndEndChecks();
        } finally {
            tickPerformanceTracker.end();
            // Finalize before checkpoint / tick-log toJSON so performanceLog is attached.
            tickPerformanceTracker.finalizeLastGameTick(this.gameTick);
        }
    }

    /**
     * Phase: apply scheduled orders (stable merge when multiple orders share this tick). Admin command rows due
     * this tick apply first, sorted by `commandId`; the unit orders follow, sorted by `unitId`. In a real-time battle
     * the players' stamped inputs come before both.
     */
    private tickApplyScheduledOrders(): void {
        tickPerformanceTracker.measure([PERF_ENGINE_ORDERS], () => {
            this.realTime?.beginTick();
            this.tickApplyDueAdminCommands();
            const toApply = this.pendingOrders.filter((o) => o.gameTick === this.gameTick);
            this.pendingOrders = this.pendingOrders.filter((o) => o.gameTick !== this.gameTick);
            toApply.sort((a, b) => {
                const ua = a.order.unitId;
                const ub = b.order.unitId;
                return ua < ub ? -1 : ua > ub ? 1 : 0;
            });
            for (const { order } of toApply) {
                this.state.orderMgr.applyOrderLogic(order);
            }
        });
    }

    /**
     * Admin command rows due this tick (Design D2, `game/admin/applyAdminCommand.ts`): taken out of the queue and
     * applied in `commandId` order, before the unit orders, so a unit order sees their effects (a killed unit's
     * order no-ops; a taken-over unit's dropped orders never run). A unit order an admin effect queues for this
     * tick applies on queue, as any same-tick order does, so it is set aside here and not applied a second time.
     */
    private tickApplyDueAdminCommands(): void {
        const tick = this.gameTick;
        if (!this.pendingOrders.some((o) => o.gameTick === tick && o.order.adminCommand !== undefined)) return;
        const due: AdminCommandPayload[] = [];
        const rest: OrderAtTick[] = [];
        for (const entry of this.pendingOrders) {
            const payload = entry.gameTick === tick ? adminCommandOf(entry.order) : null;
            if (payload) due.push(payload);
            else rest.push(entry);
        }
        this.pendingOrders = rest;
        due.sort((a, b) => (a.commandId < b.commandId ? -1 : a.commandId > b.commandId ? 1 : 0));
        const dueUnitOrders = new Set(rest.filter((o) => o.gameTick === tick));
        for (const payload of due) {
            applyAdminCommand(this, payload);
        }
        // Orders queued at this tick while the commands ran were applied on queue: keep them out of the unit pass.
        const queuedDuringAdmin = this.pendingOrders.filter((o) => o.gameTick === tick && !dueUnitOrders.has(o));
        if (queuedDuringAdmin.length > 0) {
            const skip = new Set(queuedDuringAdmin);
            this.pendingOrders = this.pendingOrders.filter((o) => !skip.has(o));
        }
    }

    /** Phase: world-time decay of special-tile and standalone light sources. */
    private tickDecayLights(): void {
        this.state.specialTileManager.processSpecialTileLightDecays();
        this.state.lightSourceManager.processDecays();
    }

    /** Phase: round end (event, callback, round counter, milestone flags). */
    private tickCheckRoundEnd(roundTime: number): void {
        if (roundTime >= ROUND_DURATION) {
            this.eventBus.emit('round_end', { roundNumber: this.roundNumber });
            this.onRoundEnd?.(this.roundNumber);
            this.roundNumber++;
            this.appliedRoundStartRecovery = false;
            this.appliedMidRoundRecovery = false;
            this.appliedDotTicks = 0;
        }
    }

    /** Phase: level events, objectives, AI groups, units, parallel-pause scheduling, crystal aura, special tiles. */
    private tickLevelEventsAndUnits(worldDt: number): void {
        if (!this.storyPauseActive) {
            tickPerformanceTracker.measure([PERF_ENGINE_LEVEL_EVENTS], () => {
                this.state.levelEventManager.processLevelEvents();
                this.state.objectiveManager.processObjectives();
            });
            const aiCtx = this.buildAIContext();
            this.state.groupManager.tick(this.gameTick, aiCtx);
            tickPerformanceTracker.measure([PERF_ENGINE_UNITS], () => {
                this.state.unitManager.gameTick(
                    worldDt,
                    this,
                    (unitId: string) => this.naturalAbilityCompletionUnitIdsThisTick.add(unitId),
                    aiCtx,
                );
            });
            // Active Frame Time Lock (rule on only): open / grow / close the lock. A close releases its casters with a
            // mid-cast pause request, so it must run before the parallel pause is scheduled below.
            const activeFrameLock = this.ensureActiveFrameLockController();
            if (activeFrameLock) {
                tickPerformanceTracker.measure([PERF_ENGINE_ACTIVE_FRAME_LOCK], () => activeFrameLock.update());
            }
            // Preview stop: pause when isITSPreviewComplete (natural completion or conditional cancel).
            if (isITSPreviewComplete(this) && !this.isPaused) {
                this.isPaused = true;
            }
            this.orderPause.scheduleParallelPauseAfterUnitTick();
            this.state.unitManager.tickExiledUnits();
            this.state.unitManager.processCrystalAura();
            this.state.specialTileManager.gameTick(this.units, this);
            this.state.specialTileManager.tickProximityActivations(this.units, worldDt);
            this.state.doodadManager.tick();
        }
    }

    /** Phase: projectile movement and hits (skipped during a story pause). */
    private tickProjectiles(): void {
        if (!this.storyPauseActive) {
            tickPerformanceTracker.measure([PERF_ENGINE_PROJECTILES], () => {
                this.state.projectileManager.update(this.state.timeManager);
            });
        }
    }

    /** Phase: visual effects and emitters (wall-clock `dt`). */
    private tickEffects(dt: number): void {
        tickPerformanceTracker.measure([PERF_ENGINE_EFFECTS], () => {
            const emitterEffects = this.state.effectEmitterManager.update(dt, this);
            for (const fx of emitterEffects) {
                fx.id = this.allocateEffectObjectId('fx');
                this.state.effectManager.addEffect(fx);
            }
            this.state.effectManager.gameUpdate(dt);
        });
    }

    /** Phase: light source update and the periodic light-grid animation. */
    private tickLighting(worldDt: number): void {
        tickPerformanceTracker.measure([PERF_ENGINE_LIGHTING], () => {
            this.state.lightSourceManager.update(worldDt);
            if (this.gameTick % LIGHT_TICK_INTERVAL === 0) this.lighting.runLightGameTick();
        });
    }

    /**
     * Phase: mission directors (`game/directors/`). After orders, AI, units and projectiles, so a director sees
     * this tick's deaths and positions and never races the units it drives; right before the unit-component hooks,
     * so a move a director activates with no lead plays on this same tick (the `boardPiece` hook runs it). Skipped
     * during a story pause, like level events and units.
     */
    private tickDirectors(worldDt: number): void {
        if (this.storyPauseActive || this.state.directorManager.size === 0) return;
        tickPerformanceTracker.measure([PERF_ENGINE_DIRECTORS], () => {
            this.state.directorManager.tick(worldDt);
        });
    }

    /** Phase: unit-component tick hooks (nests, spawners, ...). */
    private tickUnitComponents(worldDt: number): void {
        tickPerformanceTracker.measure([PERF_ENGINE_NESTS], () => {
            runUnitComponentTick(this.buildUnitComponentContext(worldDt));
        });
    }

    /** Phase: remove inactive units, projectiles, effects, light sources and expired terrain effects. */
    private tickCleanup(): void {
        tickPerformanceTracker.measure([PERF_ENGINE_CLEANUP], () => {
            // Record kill-counter deaths while the bodies are still in the unit list.
            this.state.objectiveManager.noteFallenTargets();
            this.state.unitManager.cleanupInactive();
            this.state.projectileManager.cleanupInactive();
            this.state.effectManager.cleanupInactive();
            this.state.lightSourceManager.cleanupInactive();
            this.state.terrainLayers.cleanupExpired(this.gameTime);
        });
    }

    /** Phase: mix entity counts and deployable ownership into the runtime fingerprint. */
    private tickMixEffectFingerprint(): void {
        this.mixRuntimeFingerprint(
            FingerprintEvent.EFFECT_TICK,
            this.projectiles.length >>> 0,
            this.units.length >>> 0,
            this.state.lightSourceManager.lightSources.length >>> 0,
        );
        const deployableHash = this.deployableOwnershipHash();
        if (deployableHash !== 0) {
            this.mixRuntimeFingerprint(FingerprintEvent.EFFECT_TICK, deployableHash);
        }
    }

    /** Phase: defeat/victory checks, or ending an elapsed story pause. */
    private tickStoryPauseAndEndChecks(): void {
        if (!this.storyPauseActive) {
            this.state.levelEventManager.runDefeatCheck();
            // Mirror defeat: catch projectile/DoT kills after unitManager's per-enemy checks.
            this.state.levelEventManager.runVictoryChecks();
        } else if (this.storyPauseEndsAt != null && this.gameTime >= this.storyPauseEndsAt) {
            this.endStoryPause();
        }
    }

    /**
     * Phase: end of tick. Fingerprint tail (TIME_STATE, TICK_END), commit any deferred parallel order pause,
     * push the fingerprint ring row, notify `onTickComplete` and retain the tick record.
     */
    private tickFinish(): void {
        if (!this.state.timeManager.isDefault()) {
            // Only while non-default so pace-1 fingerprints stay byte-identical.
            this.mixRuntimeFingerprint(
                FingerprintEvent.TIME_STATE,
                Math.round(this.state.timeManager.worldPace * 1e6),
                this.state.timeManager.timeStops.length,
            );
        }
        this.mixRuntimeFingerprint(FingerprintEvent.TICK_END, this.gameTick >>> 0, Math.floor(this.gameTime * 1000));
        if (!this.commitDeferredOrderPauseAfterCompletedTick()) {
            // ITS preview: offer a pause dropped this tick as the commit plane (snapshot taken lazily).
            this.orderPause.offerItsCommitPlaneCandidateAfterTick();
        }
        const paused =
            this.isPaused ||
            this.waitingForOrders != null ||
            this.deferredOrderPause != null ||
            this.storyPauseActive;
        this.state.runtimeFingerprintRing.push(this.gameTick, this.runtimeFingerprint, paused);
        this.onTickComplete?.(this.gameTick, this.getRuntimeFingerprintHex(), paused);
        if (this.recordTickStateHistory) {
            // Always retain the same payload the console toggle would print; dump via «Log local state».
            const tickRecord = {
                syncHash: this.getRuntimeFingerprintHex(),
                gameTick: this.gameTick,
                gameState: this.toJSON(),
            };
            tickStateHistory.push(tickRecord);
            if (debugSettingsSnapshot.logEveryTick) {
                console.log('[tick]', tickRecord);
            }
        }
    }

    // ========================================================================
    // Turn / Pause System
    // ========================================================================

    /**
     * Unpause only when every frozen waiter has a pending order at the batch tick.
     * Invoked after each `applyOrder` / remote `queueOrder` while paused.
     *
     * Host: when {@link setOnParallelBatchResolved} returns a Promise (or promise-like result),
     * clears the pause only after it settles successfully — merge-applied HTTP uses this path.
     * When the hook returns a non‑thenable (for example undefined with no networked adapter),
     * the pause clears synchronously so headless/engine-only loops remain deterministic.
     * Non-host / no hook: clears synchronously.
     */
    tryResumeParallel(): void {
        this.orderPause.tryResumeParallel();
    }

    /** @deprecated Use {@link tryResumeParallel}; kept for tests and gradual migration. */
    resumeAfterOrders(): void {
        this.tryResumeParallel();
    }

    // ========================================================================
    // Active Ability Processing
    // ========================================================================

    /**
     * Emit a typed nearby-stone-damaged event for Earth Core reactions.
     * Producers can call this helper instead of emitting directly.
     */
    emitNearbyStoneDamaged(event: NearbyStoneDamagedEvent): void {
        this.eventBus.emit('nearby_stone_damaged', event);
    }

    cancelActiveAbility(unitId: string, abilityId: string): void {
        const unit = this.getUnit(unitId);
        if (!unit) return;
        unit.cancelActiveAbility(abilityId, this);
    }

    endBlockedCast(unitId: string, abilityId: string): void {
        const unit = this.getUnit(unitId);
        if (!unit) return;
        endUnitCastOnBlock(unit, abilityId, this);
    }

    requestConditionalCancelPause(unit: Unit): void {
        this.orderPause.requestMidCastOrderPause(unit);
    }

    /**
     * Reaction frame: `unit` (already marked `reactionPending`) is added to the deferred pause. Same
     * mechanics as a conditional cancel, so it merges with any other pause forming this tick.
     */
    requestReactionPause(unit: Unit): void {
        this.orderPause.requestMidCastOrderPause(unit);
    }

    /**
     * Missing-pick pause: the cast (`awaitingPickLabel` set by the caller) reached a select whose pick its
     * order lacks. Same deferred-pause mechanics as a conditional cancel; the order resolver is
     * `OrderManager`'s missing-pick decision (an `updateTargets` order, or `wait` to fizzle).
     */
    requestMissingPickPause(unit: Unit): void {
        this.orderPause.requestMidCastOrderPause(unit);
    }

    interruptUnitAndRefundAbilities(unit: Unit): void {
        unit.interruptAndRefundAbilities(this);
    }

    /**
     * Pause the simulation until the player provides a SelectTargetDef target.
     * Called from the pre-tick lookahead in fixedUpdate.
     */
    signalWaitingForTarget(label: string, unitId: string, abilityId: string): void {
        this.waitingForTargetInput = { label, unitId, abilityId };
        this.isPaused = true;
    }

    // ========================================================================
    // AI
    // ========================================================================

    private buildAIContext(): AIContext {
        return {
            gameTick: this.gameTick,
            gameTime: this.gameTime,
            getUnit: (id) => this.getUnit(id),
            getUnits: () => this.units,
            getSpecialTiles: () => this.specialTiles,
            getAliveDefendPoints: () => this.specialTiles.filter(isTileDefendPoint),
            getLightSources: () => this.getLightSourcesForAI(),
            terrainManager: this.terrainManager,
            nav: this.aiNav,
            queueOrder: (atTick, order) => this.state.orderMgr.queueOrder(atTick, order),
            hasPendingOrderForUnit: (unitId) => this.state.orderMgr.hasAnyPendingOrderForUnit(unitId),
            emitTurnEnd: (unitId) => this.eventBus.emit('turn_end', { unitId, unitIds: [unitId] }),
            emitUnitAlerted: (unitId, targetUnitId) =>
                this.eventBus.emit('unit_alerted', targetUnitId === undefined ? { unitId } : { unitId, targetUnitId }),
            generateRandomInteger: (min, max) => this.generateRandomInteger(min, max),
            getAbilityUsesThisRound: (unitId, abilityId) =>
                this.state.abilityUseTracker.getAbilityUsesThisRound(unitId, abilityId),
            battleVariables: this.battleVariables,
            getDarkEdge: () => this.getDarkEdge(),
            activateBoardPiece: (unit, plan, leadSec) => activateBoardPiece(this, unit, plan, leadSec),
            WORLD_WIDTH: this.getWorldWidth(),
            WORLD_HEIGHT: this.getWorldHeight(),
            hasLineOfSight: (fromX, fromY, toX, toY) =>
                this.terrainManager?.grid.hasLineOfSight(fromX, fromY, toX, toY) ?? false,
            cancelActiveAbility: (unitId, abilityId) => this.cancelActiveAbility(unitId, abilityId),
            getBumpedUnitIds: (unitId) => this.crowdSpacingManager.getContacts(unitId),
            addEffect: (effect) => this.addEffect(effect),
            mapPOIs: this.mapPOIs,
            ninjutsuManager: this.state.ninjutsuManager ?? undefined,
            mapNetwork: this.state.mapNetworkManager,
        };
    }

    // ========================================================================
    // Round End
    // ========================================================================

    /** @internal invoked by `engineEventWiring.ts` on `round_end`. */
    handleRoundEnd(roundNumber: number): void {
        this.state.abilityUseTracker.clearAbilityUses();
        this.state.lightSourceManager.handleRoundEnd(this.roundNumber);
        this.state.unitManager.onRoundEnd(roundNumber);
        this.state.worldModifierManager.handleRoundEnd(roundNumber);
    }

    /**
     * Round timer milestones (same cadence as UI round progress: 0% and 50%).
     * All DoT effects tick DOT_TICKS_PER_ROUND times per round. Ability uses recover on their own timers
     * (`tickAbilityRecovery`), not here.
     */
    private processRoundProgressMilestones(roundTime: number): void {
        const bleedFx = {
            addEffect: (e: Effect) => this.addEffect(e),
            generateRandomInteger: (min: number, max: number) => this.generateRandomInteger(min, max),
        };
        if (!this.appliedRoundStartRecovery) {
            this.eventBus.emit('round_start', { roundNumber: this.roundNumber });
            this.state.unitManager.onRoundStart(this.roundNumber, this);
            this.state.ninjutsuManager?.onRoundStart(this.roundNumber, countNinjutsuEnemyUnits(this.units));
            this.applyItemRoundStartRecoveryCharges();
            runUnitComponentRoundMilestone('round_start', this.buildUnitComponentContext(0));
            this.appliedRoundStartRecovery = true;
        }
        if (!this.appliedMidRoundRecovery && roundTime >= ROUND_DURATION / 2) {
            runUnitComponentRoundMilestone('round_half', this.buildUnitComponentContext(0));
            this.appliedMidRoundRecovery = true;
        }
        const dotTickInterval = ROUND_DURATION / DOT_TICKS_PER_ROUND;
        while (this.appliedDotTicks < DOT_TICKS_PER_ROUND && roundTime >= this.appliedDotTicks * dotTickInterval) {
            tickAllDots(this.units, this.terrainLayers, this.eventBus, bleedFx, this.appliedDotTicks);
            tickDayLightDamage(this.units, this, this.appliedDotTicks);
            tickDayLightOnDarkness(this);
            this.appliedDotTicks++;
        }
    }

    /** Context handed to unit-component hooks (see `units/components/unitComponentHooks.ts`). */
    /** @internal used by `engineEventWiring.ts`. */
    buildUnitComponentContext(dt: number): UnitComponentContext {
        return {
            gameTime: this.gameTime,
            dt,
            units: this.units,
            eventBus: this.eventBus,
            engine: this,
            addUnit: (u, src) => this.addUnit(u, src),
            mapPOIs: this.mapPOIs,
            mapNetwork: this.state.mapNetworkManager,
            lightLevelEnabled: this.lightLevelEnabled,
            addLightSource: (ls) => this.addLightSource(ls),
            lightSources: this.state.lightSourceManager.lightSources,
            addEffectEmitter: (em) => this.addEffectEmitter(em),
            generateRandomInteger: (min, max) => this.generateRandomInteger(min, max),
        };
    }

    /** Item passives: grants each living unit the recovery charges its equipped items declare, once per round. */
    private applyItemRoundStartRecoveryCharges(): void {
        for (const unit of this.units) {
            if (!unit.isAlive() || unit.roundStartRecoveryCharges.length === 0) continue;
            for (const { chargeType, amount } of unit.roundStartRecoveryCharges) {
                addRecoveryChargeToUnitAbilities(
                    unit,
                    chargeType,
                    amount,
                    (min, max) => this.generateRandomInteger(min, max),
                    this.eventBus,
                );
            }
            syncNestedCardAbilityState(unit);
        }
    }

    // ========================================================================
    // Timing Helpers
    // ========================================================================

    get roundProgress(): number {
        const roundTime = this.gameTime - (this.roundNumber - 1) * ROUND_DURATION;
        return Math.min(1, roundTime / ROUND_DURATION);
    }

    // ========================================================================
    // Serialization
    // ========================================================================

    toJSON(): SerializedGameState {
        return serializeEngine(this);
    }

    /** See `deserializeEngine` in `engineSerialization.ts` (upgrades the checkpoint first). */
    static fromJSON(
        data: SerializedGameState,
        localPlayerId: string,
        terrainManager?: TerrainManager | null,
        opts?: GameEngineFromJSONOpts,
    ): GameEngine {
        return deserializeEngine(() => new GameEngine(), data, localPlayerId, terrainManager, opts);
    }

    /**
     * Global simulation pause. Strike pauses live in `applyUnitHitPause` / `applyProjectileHitStop`.
     * This method no longer grows a global pause (no-op).
     */
    requestHitPause(frames: number): void {
        void frames;
    }

    destroy(): void {
        this.stop();
        this.deferredOrderPause = null;
        this.terrainManager?.setStoneDamagedEmitter(undefined);
        this.terrainManager?.setWaterDrainedEmitter(undefined);
        this.terrainManager?.setTerrainGrownEmitter(undefined);
        this.terrainManager?.setTerrainEffectsClearedEmitter(undefined);
        for (const unit of this.units) {
            unit.detachAllResources(this.eventBus);
        }
        this.eventBus.clear();
        this.state.unitManager.units = [];
        this.state.unitManager.exiledUnits = [];
        this.state.unitManager.corpses = [];
        this.state.projectileManager.projectiles = [];
        this.state.effectManager.effects = [];
        this.state.effectEmitterManager.emitters = [];
        this.state.specialTileManager.specialTiles = [];
        this.state.doodadManager.doodads = [];
        this.terrainManager?.markNavDirty();
    }
}
