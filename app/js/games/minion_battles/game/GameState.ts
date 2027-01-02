/**
 * GameState — authoritative battle data: managers, terrain, timing scalars, and queues.
 * GameEngine owns orchestration (tick loop, callbacks); simulation data lives here.
 */
import type { TerrainManager } from '../terrain/TerrainManager';
import type { EngineContext } from './EngineContext';
import { DEFAULT_BATTLE_RULES, type BattleRules } from './battleRules';
import { UnitManager } from './managers/UnitManager';
import { ProjectileManager } from './managers/ProjectileManager';
import { EffectManager } from './effects/EffectManager';
import { AbilityUseTracker } from './managers/AbilityUseTracker';
import { ResearchManager } from './managers/ResearchManager';
import { DoodadManager } from './managers/DoodadManager';
import { SpecialTileManager } from './managers/SpecialTileManager';
import { LevelEventManager } from './managers/LevelEventManager';
import { ObjectiveManager } from './managers/ObjectiveManager';
import { LightSourceManager } from './lightSources/LightSourceManager';
import { EffectEmitterManager } from './effects/EffectEmitterManager';
import { fingerprintInitial, FingerprintRing, type Fingerprint64 } from './Fingerprint';
import { TerrainLayerManager } from './TerrainLayerManager';
import { DeployableRegistry } from './deployables/DeployableRegistry';
import type { MapSegmentPOI, MapSegmentZone } from '../terrain/segmentSchema';
import { OrderManager } from './managers/OrderManager';
import type { LightTileGrid } from './lightTileGrid/LightTileGrid';
import { LaneSurgeField } from './laneSurges/laneSurgeField';
import { LiftedDark } from './lighting/liftedDark';
import { PitchDarkField } from './lighting/pitchDark';
import { TileDarknessField } from './lighting/tileDarkness';
import { GroupManager } from './units/unitAI/groups/GroupManager';
import { InterruptSystem } from './units/unitAI/plans/InterruptSystem';
import { WorldModifierManager } from '../worldModifiers/WorldModifierManager';
import type { NinjutsuManager } from './ninjutsu/NinjutsuManager';
import { MapNetworkManager } from './managers/mapNetwork/MapNetworkManager';
import { FieldObjectManager } from './fieldObjects/FieldObjectManager';
import { TimeManager } from './time/TimeManager';
import { DirectorManager } from './directors/DirectorManager';
import { getActorTempo } from './time/actorClock';
import type { PassiveBonuses } from '../../../researchTrees/types';
import type { ActiveDarknessStrength } from '../../../darknessStrength/resolve';

export class GameState {

    /** Deterministic RNG seed (host-generated before initial sync). */
    randomSeed = 0;
    gameTime = 0;
    gameTick = 0;
    roundNumber = 1;
    snapshotIndex = 0;
    isPaused = true;
    /**
     * Non-host: reserved gate for freezing fixed-step sim relative to heartbeat tail.
     * {@link BattleNet} keeps this cleared during normal optimistic playahead so the client can run
     * until the next natural pause; do not use `gameTick > hostTick` alone to set this.
     */
    multiplayerAwaitHostCatchup = false;
    /**
     * Local-only, never serialized or synced: this client's frame loop stops advancing the sim while true
     * (a tutorial that holds the game for the player reading it). Other players keep running; the held client
     * catches up through the normal order sync.
     */
    localSimulationHold = false;
    storyPauseActive = false;
    storyPauseReason: string | null = null;
    storyPauseEndsAt: number | null = null;
    /** Runtime deterministic fingerprint, incrementally mixed during simulation events. */
    runtimeFingerprint: Fingerprint64 = fingerprintInitial();
    /** Ring buffer of recent per-tick fingerprints for sync diagnostics/recovery. */
    runtimeFingerprintRing = new FingerprintRing();

    readonly unitManager: UnitManager;
    readonly projectileManager: ProjectileManager;
    readonly effectManager: EffectManager;
    readonly effectEmitterManager: EffectEmitterManager;
    readonly abilityUseTracker: AbilityUseTracker;
    readonly researchManager: ResearchManager;
    readonly specialTileManager: SpecialTileManager;
    /** Map doodads (flavour pictures), dropped when the tiles they are tied to change. */
    readonly doodadManager: DoodadManager;
    readonly levelEventManager: LevelEventManager;
    readonly objectiveManager: ObjectiveManager;
    readonly lightSourceManager: LightSourceManager;
    readonly orderMgr: OrderManager;
    readonly groupManager: GroupManager;
    readonly interruptSystem: InterruptSystem;
    readonly worldModifierManager: WorldModifierManager;
    readonly mapNetworkManager: MapNetworkManager;
    /** World pace + Time Stops (see `game/time/AGENTS.md`). */
    readonly timeManager = new TimeManager();
    /** Mission directors: serialized per-tick controllers of unit sets (see `game/directors/AGENTS.md`). */
    readonly directorManager: DirectorManager;

    terrainManager: TerrainManager | null = null;

    /** Global attack-budget manager. Null when ninjutsu is not configured for this session. */
    ninjutsuManager: NinjutsuManager | null = null;

    /** Stored per-tile light levels, updated every LIGHT_TICK_INTERVAL engine ticks. */
    lightTileGrid: LightTileGrid | null = null;

    /** Cells whose dark does nothing for now (not that of the edge). Serialized. The two fields below read it. */
    liftedDark = new LiftedDark();

    /** Per-tile light absorption (Gather Light, shrouds). Serialized; see `game/lighting/AGENTS.md`. */
    tileDarkness = new TileDarknessField(this.liftedDark);

    /** Floor where no light reaches: for a while, or behind the dark edge. Serialized; see `game/lighting/AGENTS.md`. */
    pitchDark = new PitchDarkField(this.liftedDark);

    /** Lane surges that lie on the floor by themselves. Serialized. */
    laneSurges = new LaneSurgeField();

    /** Layered terrain effects: floor (rock modifications), ground (bramble, ice), air (future). */
    terrainLayers = new TerrainLayerManager();

    /** Query/consume view over everything abilities leave on the map (lights, bramble, story tiles). */
    readonly deployables = new DeployableRegistry();

    /** Dropped weapons and placed deployables. Not units. */
    readonly fieldObjects: FieldObjectManager;

    /** POIs from the loaded map segment(s), used for enemySpawn point lookups. */
    mapPOIs: MapSegmentPOI[] = [];

    /** Zones from the loaded map segment(s), in mission-global grid coords. */
    mapZones: MapSegmentZone[] = [];

    /** The local player's ID. */
    localPlayerId = '';

    /**
     * Human player-character roster size at mission start (not pets/summons).
     * Frozen for the whole battle; used for enemy HP scaling and solo-battle checks.
     */
    enemyScalingPlayerCount = 1;

    /** Per-battle rule switches, latched at battle start. */
    battleRules: BattleRules = DEFAULT_BATTLE_RULES;

    /**
     * Active DarknessStrength packages for this battle (resolve → compile at spawn / WM install).
     * Serialized as instance crumbs; defs reattached from the registry on restore.
     */
    activeDarknessStrengths: ActiveDarknessStrength[] = [];

    /**
     * Host's Darkness Upgrades passive bonuses (see `resolveActiveDarknessUpgrades`).
     * Serialized in checkpoints so recovery/refresh keeps them.
     */
    darknessUpgradeBonuses: PassiveBonuses = {};

    /**
     * Node ids of the host's active Darkness Upgrades (see `resolveActiveDarknessUpgrades`).
     * Every human player's victory bonus rewards derive from these. Serialized in checkpoints.
     */
    darknessUpgradeNodeIds: string[] = [];

    /**
     * Account knowledge keys each player brings into this battle (only keys the engine reads, e.g.
     * `Reactions`), resolved once at load from account knowledge plus the mission's start grants.
     * Serialized so every client agrees. Read with `playerHasBattleKnowledge` / `playerKnowsReactions`.
     */
    playerKnowledgeKeysByPlayer: Record<string, string[]> = {};

    /** Named battle-wide numbers any system may set and read (`game/battleVariables.ts`). Serialized. */
    battleVariables: Record<string, number> = {};

    /**
     * Pause planes formed so far this battle; stamps `WaitingForOrders.planeId` (`${atTick}:${counter}`).
     * Serialized so every client derives the same ids.
     */
    pausePlaneCounter = 0;

    /** AI controller ID for enemy units. */
    aiControllerId: string | null = null;

    /** Mission light config. */
    lightLevelEnabled = true;
    globalLightLevel = 0;

    constructor(ctx: EngineContext) {
        this.unitManager = new UnitManager(ctx);
        this.projectileManager = new ProjectileManager(ctx);
        this.effectManager = new EffectManager(ctx);
        this.effectEmitterManager = new EffectEmitterManager();
        // 'owner'-domain effects/emitters follow their owner unit's tempo (world pace / Time Stop come from getStepRate).
        const ownerTempo = (ownerId: string): number => {
            const owner = this.unitManager.getUnit(ownerId);
            return owner ? getActorTempo(owner) : 1;
        };
        this.effectManager.ownerTempoResolver = ownerTempo;
        this.effectEmitterManager.ownerTempoResolver = ownerTempo;
        this.abilityUseTracker = new AbilityUseTracker();
        this.researchManager = new ResearchManager();
        this.specialTileManager = new SpecialTileManager(ctx);
        this.doodadManager = new DoodadManager(ctx);
        this.levelEventManager = new LevelEventManager(ctx);
        this.objectiveManager = new ObjectiveManager(ctx);
        this.lightSourceManager = new LightSourceManager(ctx);
        this.orderMgr = new OrderManager(ctx, () => ctx.tryResumeParallel());
        this.groupManager = new GroupManager();
        this.interruptSystem = new InterruptSystem(() => this.unitManager.units);
        this.worldModifierManager = new WorldModifierManager(ctx);
        this.mapNetworkManager = new MapNetworkManager();
        this.fieldObjects = new FieldObjectManager();
        this.directorManager = new DirectorManager(ctx);
        this.deployables.registerProvider(this.fieldObjects);
        this.deployables.registerProvider(this.lightSourceManager);
        this.deployables.registerProvider(this.specialTileManager);
        // GameEngine.fromJSON replaces `terrainLayers`, so resolve it at call time.
        this.deployables.registerProvider({
            listDeployables: () => this.terrainLayers.listDeployables(),
            consume: (id) => this.terrainLayers.consume(id),
        });
    }
}
