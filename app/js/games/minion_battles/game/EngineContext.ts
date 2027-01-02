/**
 * EngineContext - Minimal interface that managers use to reference the engine
 * without a direct dependency on the full GameEngine class.
 *
 * GameEngine implements this interface and passes itself (as EngineContext)
 * to each manager's constructor.
 */

import type { EventBus } from './EventBus';
import type { TerrainManager } from '../terrain/TerrainManager';
import type { Unit } from './units/Unit';
import type { Effect } from './effects/Effect';
import type { Projectile } from './projectiles/Projectile';
import type { SpecialTile } from './specialTiles/SpecialTile';
import type { LightSource as GridLightSource } from './LightGrid';
import type { LightSource } from './lightSources/LightSource';
import type { Deployable, DeployableQuery } from './deployables/Deployable';
import type { LightType } from './lighting/lightTypes';
import type { DarkEdge } from './lighting/pitchDark';
import type { GridCell } from '../terrain/playerMovePath';
import type { EffectEmitter } from './effects/EffectEmitter';
import type { TerrainLayerManager } from './TerrainLayerManager';
import type { MapSegmentPOI, MapSegmentZone } from '../terrain/segmentSchema';
import type { SpawnSource, WaitingForOrders } from './types';
import type { CellOccupancyManager } from './managers/CellOccupancyManager';
import type { CrowdSpacingManager } from './crowdSpacing/CrowdSpacingManager';
import type { WorldModifierManager } from '../worldModifiers/WorldModifierManager';
import type { MapNetworkManager } from './managers/mapNetwork/MapNetworkManager';
import type { PathfindingManager } from '../pathfinding/PathfindingManager';

export interface EngineContext {
    gameTime: number;
    gameTick: number;
    /**
     * World seconds per tick divided by FIXED_DT, base pace included: 1 normal, 0.5 slow-mo, 0 Time Stop.
     * `gameTime` advances by `worldPace * FIXED_DT` per tick. See `game/time/AGENTS.md`.
     */
    readonly worldPace: number;
    /** Per-actor step rates and the base pace (see `game/time`). Optional so lightweight test contexts can omit it. */
    readonly timeManager?: Pick<import('./time/TimeManager').TimeManager, 'getStepRate' | 'basePace' | 'isSceneActive'>;
    /** `gameTick * FIXED_DT`. Always advances, even during Time Stop. */
    readonly tickTime: number;
    roundNumber: number;
    storyPauseActive: boolean;

    /**
     * Human player-character roster size at mission start (not pets/summons).
     * Frozen for the whole battle; used for enemy HP scaling.
     */
    enemyScalingPlayerCount: number;

    /** Per-battle rule switches. Optional so lightweight test contexts can omit it. */
    readonly battleRules?: import('./battleRules').BattleRules;
    /** True while the unit's order pauses are held (Active Frame Time Lock, real time). Optional for test stubs. */
    isUnitOrderPauseHeld?(unitId: string): boolean;
    /**
     * Given the mid-cast decision (Combo / conditional cancel) of a unit whose order pauses are held; the cast runs on.
     * Null or missing: the decision is skipped, and whoever holds the pauses deals with it later.
     */
    readonly offerHeldDecision?:
        | ((
              unit: Unit,
              active: import('./types').ActiveAbility,
              def: import('../abilities/abilityTimings').ConditionalCancelDef,
          ) => void)
        | null;
    /** False when no unit may be offered a Reaction. Missing (test stubs): they are offered. */
    readonly reactionsOffered?: boolean;

    readonly eventBus: EventBus;
    terrainManager: TerrainManager | null;

    lightLevelEnabled: boolean;
    globalLightLevel: number;
    aiControllerId: string | null;

    generateRandomNumber(): number;
    generateRandomInteger(min: number, max: number): number;

    getWorldWidth(): number;
    getWorldHeight(): number;

    readonly units: Unit[];
    readonly projectiles: Projectile[];
    readonly effects: Effect[];
    readonly specialTiles: SpecialTile[];
    readonly terrainLayers: TerrainLayerManager;

    addUnit(unit: Unit, spawnSource?: SpawnSource): void;
    addEffect(effect: Effect): void;
    addProjectile(projectile: Projectile): void;
    getUnit(id: string): Unit | undefined;
    /** Take a unit out of play (see `game/units/exile.ts`). False when it is not in play or is dead. */
    exileUnit(unit: Unit, opts: import('./units/exile').ExileOptions): boolean;
    /** Put an exiled unit back in play at `at` (default: its anchor's last position, else where it left). No-op for a unit that is not exiled. */
    returnExiledUnit(unitId: string, at?: { x: number; y: number }): boolean;
    /** An exiled unit by id (`getUnit` only finds units in play). */
    getExiledUnit(id: string): Unit | undefined;
    getExiledUnits(): readonly import('./units/exile').ExiledUnitRecord[];
    /** A dead unit by id, while its corpse lies on the field (`game/units/corpses.ts`). */
    getCorpse(id: string): Unit | undefined;
    /** Corpses on the field, oldest first. None of them are in `units`. */
    getCorpses(): readonly import('./units/corpses').CorpseRecord[];
    /** Bring a dead unit back where its corpse lies. Undefined when it has no corpse. */
    reviveCorpse(unitId: string, opts?: import('./units/corpses').ReviveOptions): Unit | undefined;
    getAllies(caster: Unit): Unit[];
    addSpecialTile(tile: SpecialTile): void;
    damageSpecialTile(tileId: string, amount: number): boolean;
    getCrystalProtectedSet(): Set<string>;
    getCrystalProtectionMap(): Map<string, number>;

    getAllLightSources(): GridLightSource[];

    /** All active and inactive persistent LightSources in the scene. */
    readonly lightSources: LightSource[];

    /** Add a persistent LightSource to the scene (e.g. TorchProjectile landing). */
    addLightSource(ls: LightSource): void;

    /** Find deployables owned by `query.castingTeam` (ownerless story objects never match). */
    findDeployables(query: DeployableQuery): Deployable[];

    /** Consume a deployable returned by {@link findDeployables}; see `DeployableProvider.consume`. */
    consumeDeployable(deployable: Pick<Deployable, 'id' | 'kind'>, durabilityCost?: number): boolean;

    /** Trigger a story pause: freeze the sim, grant can't-die to player units, resume after durationSeconds. */
    startStoryPause(reason: string, durationSeconds: number): void;

    /** Start a Time Stop (see `game/time/AGENTS.md`). Duration is tick time. */
    startTimeStop(spec: import('./time/TimeManager').StartTimeStopSpec): import('./time/TimeManager').TimeStop;

    /** Register an EffectEmitter to be ticked by the EffectEmitterManager. */
    addEffectEmitter(emitter: EffectEmitter): void;

    /** Reveal battle objectives that declare `revealedInitially: false`. */
    revealBattleObjectives(ids: readonly string[]): void;

    /** Returns true when the objective with the given id is completed. */
    isObjectiveCompleted(id: string): boolean;

    /** The objective's `progress` counter (`current` capped at `total`), or null when it has none. */
    getObjectiveProgress(id: string): { current: number; total: number } | null;

    /** Record that a unit cast an ability this round (for per-round use tracking). */
    trackAbilityUse(unitId: string, abilityId: string): void;

    /** Mix the ORDER_APPLIED fingerprint event for a given order (called by OrderManager). */
    mixOrderFingerprint(unitId: string, abilityId: string): void;

    /** Unpause when every frozen waiter has a pending order; called by OrderManager after queueing. */
    tryResumeParallel(): void;

    /** Current parallel-order pause batch (null when the simulation is running). */
    readonly waitingForOrders: WaitingForOrders | null;

    /**
     * Cancel an active ability on a unit by ID.
     * Fires ON_CAST_END, runs onInterrupt on all active CastBehaviours, then removes the cast.
     */
    cancelActiveAbility(unitId: string, abilityId: string): void;

    /**
     * A blocked attack's cast ends: snapped to its cooldown with no refund (removed if it has none).
     * See `endUnitCastOnBlock`.
     */
    endBlockedCast?(unitId: string, abilityId: string): void;

    /** Interrupt a unit mid-cast and refund ability costs still eligible for refund. */
    interruptUnitAndRefundAbilities?(unit: Unit): void;

    /**
     * Called from unitAbilityTick when a conditionalCancel condition fires on interval exit.
     * Schedules a deferred order pause scoped to the triggering unit so the player can
     * choose an eligible ability or wait (which resumes the current cast).
     * The eligible ability filter is stored on the unit's active ability (conditionalCancelTagFilter).
     */
    requestConditionalCancelPause(unit: Unit): void;

    /**
     * Called from unitAbilityTick on the gate tick of a select whose label is in the cast's
     * `missingSelectLabels`, for an alive player-controlled caster (the cast has `awaitingPickLabel` set).
     * Schedules the same kind of deferred order pause as {@link requestConditionalCancelPause}, scoped to
     * that unit, so the owner can supply the pick (an `updateTargets` order) or pass (the cast fizzles).
     */
    requestMissingPickPause(unit: Unit): void;

    /**
     * Reaction frame (see `game/reactions/reactionFrame.ts`): add `unit`, already marked `reactionPending`,
     * to this tick's deferred pause so its owner can answer the Reactable attack.
     */
    requestReactionPause(unit: Unit): void;

    /** Per-player battle knowledge keys (serialized); read through `game/reactions/playerKnowledge.ts`. */
    readonly playerKnowledgeKeysByPlayer: Readonly<Record<string, readonly string[]>>;

    /** Named battle-wide numbers (serialized); read and write through `game/battleVariables.ts`. Optional for stubs. */
    battleVariables?: Record<string, number>;

    /**
     * Called from unitAbilityTick when an interval with a SelectTargetDef is entered but no
     * target is yet resolved. Freezes gameTime until the target is provided via the UI.
     */
    signalWaitingForTarget(label: string, unitId: string, abilityId: string): void;

    /**
     * Returns the light level (0–1+) at a world position, or null if light is disabled.
     * Computed lazily and cached per tick.
     */
    getLightLevelAt(x: number, y: number): number | null;

    /**
     * Returns the light level at a grid cell (col, row), or null if light is disabled or out of bounds.
     * Prefer this over getLightLevelAt for renderer tile-index queries (no pixel→grid conversion needed).
     * Visibility = max(typed channels) + void darkness + globalLightLevel.
     */
    getLightAt(col: number, row: number): number | null;

    /** Animated intensity for a typed light channel at a grid cell. */
    getLightIntensity(col: number, row: number, type: LightType): number | null;

    /** Dominant render light type at a grid cell (null if unlit / disabled). */
    getDominantLightType(col: number, row: number): LightType | null;

    /**
     * Adds darkness to a tile: light entering it is that much dimmer, until DayLight wears it away
     * (see `game/lighting/AGENTS.md`). Out-of-bounds tiles and `amount <= 0` are ignored. Fires
     * `tile_darkness_changed`.
     */
    addTileDarkness(col: number, row: number, amount: number, source?: { unitId?: string; abilityId?: string }): void;

    /** Darkness on a tile, also while it is lifted (0 when none). */
    getTileDarkness(col: number, row: number): number;

    /** No light reaches these cells for this many world seconds, whatever shines on them (`game/lighting/pitchDark.ts`). */
    addPitchDark(cells: readonly GridCell[], seconds: number): void;

    /**
     * From now on this source holds these cells and no others: pitch dark for a while and Darkness on them do nothing and
     * are not drawn, until it lets go (`game/lighting/liftedDark.ts`). Not what lies behind the dark edge.
     */
    liftDarkFloor(sourceId: string, cells: readonly GridCell[]): void;

    /** Everything behind this line is pitch dark; null for none. The `nightfall` director moves it. */
    setDarkEdge(edge: DarkEdge | null): void;
    getDarkEdge(): DarkEdge | null;
    isPitchDark(col: number, row: number): boolean;

    /**
     * Allocate a unique id for a game entity (unit, projectile, special tile) owned by this
     * battle instance. The returned ids are serialized and compared between host and non-host.
     *
     * Do NOT use this for visual effects — call `addEffect()` instead, which allocates
     * effect ids from a separate client-side counter that is never fingerprinted or synced.
     */
    allocateObjectId?(prefix?: string): string;

    /** POIs from the loaded map segment(s), used for enemySpawn point lookups. */
    mapPOIs: MapSegmentPOI[];

    /** Zones from the loaded map segment(s), in mission-global grid coords. */
    mapZones: MapSegmentZone[];

    /** Looks up a registered zone by id (see `terrain/zones.ts` to resolve it to tiles). */
    getZoneById(id: string): MapSegmentZone | undefined;

    /** Runtime cell occupancy tracker for managed units (swarmlings, wolves, etc.). null when unused. */
    cellOccupancyManager: CellOccupancyManager | null;

    /**
     * Ephemeral CrowdSpacing soft-pack grid + one-pass resolve.
     * Always present; runtime-only — clear on load, never checkpointed.
     */
    readonly crowdSpacingManager: CrowdSpacingManager;

    /** Pathfinding manager: converts walk goals to paths. Always present; runtime-only — cleared on load. */
    readonly pathfindingManager: PathfindingManager;

    /** Mid-battle modifier API: add/remove/enable/disable world modifiers. */
    readonly worldModifierManager: WorldModifierManager;

    /**
     * Generic map-network graph (node/edge structure + per-node unit membership), e.g. lanternite
     * nest sites. Always present (harmlessly empty when a mission has no network data), matching
     * `mapPOIs`/`mapZones`'s always-array convention rather than `cellOccupancyManager`'s nullable
     * one.
     */
    readonly mapNetworkManager: MapNetworkManager;
}
