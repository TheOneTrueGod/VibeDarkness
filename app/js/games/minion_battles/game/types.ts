/**
 * Engine-level types for the battle system.
 */

import type { PathCell } from '../terrain/pathCell';
import type { EnemySpawnDef } from '../storylines/types';
import type { LightTileGridJSON } from './lightTileGrid/LightTileGrid';
import type { ResolvedNetworkNode, ResolvedSegmentPlacement } from '../terrain/segmentRegistry';
import type { NetworkEdgeDef } from '../terrain/networkSchema';
import type { AdminCommandPayload } from './admin/adminCommandTypes';

/**
 * Describes how a unit entered the battle, used to determine whether to play a spawn animation.
 * - `'darknessSpawn'`  — mid-battle wave or darkness spawn; plays the 0.5 s condensing animation.
 * - `'initialGameSpawn'` — placed at mission start; appears immediately with no animation.
 * - `'abilitySpawn'` — created by an ability; appears immediately; the ability provides its own VFX.
 * - `'nestSpawn'` — born from a lanternite nest; plays a 0.3 s grow-in scale animation.
 * - `'adminSpawn'` — summoned or joined by an admin command; appears immediately.
 */
export type SpawnSource = 'darknessSpawn' | 'initialGameSpawn' | 'abilitySpawn' | 'nestSpawn' | 'adminSpawn';

/** Snapshot of engine timing state. */
export interface GameTime {
    /** Total elapsed game time in seconds (only advances when unpaused). */
    elapsed: number;
    /** Current round number (1-based). */
    roundNumber: number;
    /** Progress through the current round (0..1). */
    roundProgress: number;
}

/** One player-controlled unit that owes an order before the parallel batch can resume. */
export interface OrderWaiter {
    unitId: string;
    ownerId: string;
}

/** A recorded co-op Reaction claim: `unitId` joined the open plane as a reactor. */
export interface ReactionClaim {
    unitId: string;
    ownerId: string;
}

/**
 * Frozen set of units waiting for orders at this pause. All must queue orders at {@link atTick}
 * before the simulation unpauses.
 */
export interface WaitingForOrders {
    waiters: OrderWaiter[];
    /** Tick at which batch orders apply (usually `gameTick + 1` at pause time). */
    atTick: number;
    /**
     * Deterministic identity of this pause plane: `${atTick}:${counter}`, the counter being the per-battle
     * `GameState.pausePlaneCounter` (serialized). Omitted on planes restored from older checkpoints.
     */
    planeId?: string;
    /**
     * Co-op Reaction claims accepted on this plane (see `game/reactions/claimRule.ts`), in acceptance order.
     * Each claimant is also in {@link waiters}. Serialized; omitted when empty.
     */
    claims?: ReactionClaim[];
    /**
     * Ephemeral: owners of player units whose casts were ended early by coop cooldown sync.
     * Omitted from checkpoints; used only for live UI (e.g. Teamwork burst).
     */
    teamworkCancelledOwnerIds?: string[];
}

/** Normalize checkpoint `waitingForOrders` (current shape or legacy `{ unitId, ownerId }`). */
export function normalizeWaitingForOrdersFromJSON(raw: unknown, gameTick: number): WaitingForOrders | null {
    if (raw == null) return null;
    if (typeof raw !== 'object') return null;
    const o = raw as Record<string, unknown>;
    const atFallback = gameTick + 1;
    if (Array.isArray(o.waiters)) {
        const waiters: OrderWaiter[] = [];
        for (const w of o.waiters) {
            if (w && typeof w === 'object') {
                const rec = w as Record<string, unknown>;
                if (typeof rec.unitId === 'string' && typeof rec.ownerId === 'string') {
                    waiters.push({ unitId: rec.unitId, ownerId: rec.ownerId });
                }
            }
        }
        if (waiters.length === 0) return null;
        const atTick = typeof o.atTick === 'number' ? o.atTick : atFallback;
        waiters.sort((a, b) =>
            a.ownerId !== b.ownerId ? a.ownerId.localeCompare(b.ownerId) : a.unitId.localeCompare(b.unitId),
        );
        const result: WaitingForOrders = { waiters, atTick };
        if (typeof o.planeId === 'string') result.planeId = o.planeId;
        if (Array.isArray(o.claims)) {
            const claims: ReactionClaim[] = [];
            for (const c of o.claims) {
                const rec = c as Record<string, unknown> | null;
                if (rec && typeof rec.unitId === 'string' && typeof rec.ownerId === 'string') {
                    claims.push({ unitId: rec.unitId, ownerId: rec.ownerId });
                }
            }
            if (claims.length > 0) result.claims = claims;
        }
        return result;
    }
    if (typeof o.unitId === 'string' && typeof o.ownerId === 'string') {
        return {
            waiters: [{ unitId: o.unitId, ownerId: o.ownerId }],
            atTick: typeof o.atTick === 'number' ? o.atTick : atFallback,
        };
    }
    return null;
}

/** Serialized special tile (e.g. Campfire with current HP). */
export interface SerializedSpecialTile {
    id: string;
    defId: string;
    col: number;
    row: number;
    hp: number;
    /** If true, AI treats this as a defend point. */
    defendPoint?: boolean;
}

/** Which of the current round's milestones have run (`GameEngine.processRoundProgressMilestones`). */
export interface SerializedRoundMilestones {
    startRecovery: boolean;
    midRecovery: boolean;
    /** DoT ticks run this round (0..DOT_TICKS_PER_ROUND). */
    dotTicks: number;
}

/** Serialized game state for server sync. */
export interface SerializedGameState {
    /**
     * Checkpoint format version (see `serializedGameStateUpgrade.ts`). Missing means 0, i.e. the
     * format before versioning existed; `GameEngine.fromJSON` upgrades it before reading.
     */
    serializationVersion?: number;
    /**
     * Deploy compatibility only: always written as `{}` so clients still running a build from before
     * `CardManager` was removed (which call `Object.entries(data.cards)`) can load new checkpoints.
     * Nothing reads it. Remove it, and add an upgrade step that drops it, once no such build can be live.
     */
    cards?: Record<string, never>;
    /** Deterministic RNG seed (host-generated before initial sync). */
    randomSeed?: number;
    /**
     * Human player-character roster size at mission start (not pets/summons).
     * Frozen for the whole battle. Omitted on legacy checkpoints — restored by counting
     * player characters present in the snapshot.
     */
    enemyScalingPlayerCount?: number;
    /** Per-battle rule switches, non-default fields only. Omitted when all defaults. */
    battleRules?: Partial<import('./battleRules').BattleRules>;
    /** Active Frame Time Lock controller state. Omitted when the rule is off or nothing is open/locked. */
    activeFrameLock?: import('../abilities/activeFrameLockTypes').SerializedActiveFrameLockState;
    /** Real time mode controller state. Omitted when the rule is off or nothing is waiting. */
    realTime?: import('./realtime/realtimeTypes').SerializedRealTimeState;
    gameTime: number;
    gameTick: number;
    roundNumber: number;
    /**
     * Round milestones already run. Must be saved: the round time alone cannot tell whether the milestone at that
     * exact moment has run. Missing on old checkpoints, where `GameEngine.fromJSON` estimates it from the round time.
     */
    roundMilestones?: SerializedRoundMilestones;
    /** How often each unit has used each ability this round. Omitted when nothing was used yet. */
    abilityUsesThisRound?: import('./managers/AbilityUseTracker').SerializedAbilityUses;
    snapshotIndex: number;
    /** World pace / Time Stops. Omitted while default (pace 1, no stops). */
    timeManager?: import('./time/TimeManager').SerializedTimeManager;
    /** NavGrid epoch: incremented when passability or cost of any cell changes. */
    navEpoch?: number;
    units: Record<string, unknown>[];
    /** Units temporarily out of play (see `game/units/exile.ts`). Omitted when none. */
    exiledUnits?: import('./units/exile').SerializedExiledUnitRecord[];
    /** Bodies of the dead, oldest first (see `game/units/corpses.ts`). Omitted when none. */
    corpses?: import('./units/corpses').SerializedCorpseRecord[];
    projectiles: Record<string, unknown>[];
    waitingForOrders: WaitingForOrders | null;
    /** Orders scheduled for future ticks (included in checkpoints). */
    orders?: OrderAtTick[];
    /** Special tiles (defend points, etc.) with runtime state. */
    specialTiles?: SerializedSpecialTile[];
    /** Map doodads still standing (see `DoodadManager`). Omitted when none. */
    doodads?: import('./managers/DoodadManager').Doodad[];
    /** Conjured weapons left on the ground. Omitted when empty. No expiry. */
    droppedWeapons?: import('./fieldObjects/FieldObjectManager').DroppedWeapon[];
    /** Placed deployables (turrets, repair posts). Omitted when empty. */
    placedDeployables?: import('./fieldObjects/FieldObjectManager').PlacedDeployable[];
    /** AI controller ID for enemy units (e.g. 'legacy', 'defensePoints'). Omitted => legacy. */
    aiControllerId?: string | null;
    /** Indices of one-shot level events that have already fired (spawn waves). Restored on load to avoid re-spawning. */
    firedEventIndices?: number[];
    /** Indices of victory checks that have emitted their first message. */
    victoryCheckFirstEmitDone?: number[];
    /** For continuousSpawn: event index -> gameTime of last spawn (keys as strings in JSON). */
    continuousSpawnLastSpawnedAt?: Record<string, number>;
    /** Mission trigger runtime state (fire counts, enable overrides, region occupancy). */
    triggerState?: import('./triggers/TriggerManager').SerializedTriggerState;
    /** Player research trees available during battle logic (playerId -> treeId -> researched node ids). */
    playerResearchTreesByPlayer?: Record<string, Record<string, string[]>>;
    /**
     * Legacy layout digest only (older saves). Omitted from fresh `GameEngine.toJSON()` output.
     * Server checkpoint runtime hash lives on the snapshot envelope as `synchash`.
     */
    initialFingerprint?: string;
    /** True while a cinematic/gameplay-freeze sequence is active (e.g. boss death story beat). */
    storyPauseActive?: boolean;
    /** Optional tag for the active story pause sequence. */
    storyPauseReason?: string | null;
    /** Absolute gameTime when story pause should auto-end, if any. */
    storyPauseEndsAt?: number | null;
    /** Battle objective completion / reveal state, plus kill-counter unit ids (optional). */
    objectives?: { completedIds: string[]; revealedIds: string[]; killedUnitIds?: Record<string, string[]> };
    /** Persistent in-game light sources (thrown torches, etc.). */
    lightSources?: Record<string, unknown>[];
    /** Stored per-tile light levels (quadrant-organized; legacy `q` or channels-v1). */
    lightTileGrid?: LightTileGridJSON | null;
    /** Per-tile light absorption (omitted when empty; missing = none). */
    tileDarkness?: { col: number; row: number; amount: number; full?: number }[];
    /** Floor where no light reaches (omitted when there is none). */
    pitchDark?: import('./lighting/pitchDark').SerializedPitchDark;
    /** Cells whose dark does nothing for now (omitted when there are none). */
    liftedDark?: import('./lighting/liftedDark').SerializedLiftedDark;
    /** Lane surges lying on the floor (omitted when there are none). */
    laneSurges?: import('./laneSurges/laneSurgeField').SerializedLaneSurges;
    /** Ground/air terrain effect overlays (bramble, etc.). Legacy rock floor effects migrate on load. */
    terrainEffects?: Record<string, unknown>[];
    /** Sparse authoritative floor tile overrides (rock damage, rubble, summoned rock). */
    floorTiles?: import('./TerrainLayerManager').SerializedFloorTileEntry[];
    /** Map POIs (nest sites, etc.) used for networked lanternite spawning. */
    mapPOIs?: import('../terrain/segmentSchema').MapSegmentPOI[];
    /** Map zones (named regions resolvable to grid tiles) used by spawn behaviours and future triggers. */
    mapZones?: import('../terrain/segmentSchema').MapSegmentZone[];
    /**
     * `MapNetworkManager`'s serialized form. Deliberately empty today (see
     * `MapNetworkManager.toJSON`'s doc comment) — node/edge structure is always rebuilt fresh from
     * segment data on restore, never from this field. Kept optional/present for checkpoint
     * back-compat with pre-this-plan snapshots that omit it entirely.
     */
    mapNetwork?: import('./managers/mapNetwork/types').SerializedMapNetwork;
    /** Serialized effect emitters (runtime-only factories not included; short-lived, safe to drop on reconnect). */
    effectEmitters?: Record<string, unknown>[];
    /** Value of the global generateGameObjectId counter at snapshot time. Restored on load so replayed effects/projectiles get identical IDs. */
    nextObjectId?: number;
    /** Serialized AI group blackboards (strategic plans, unit membership, brain scheduling). */
    groups?: import('./units/unitAI/groups/types').SerializedGroup[];
    /** Active world modifier instance states (per-lifetime counters, disabled flag, dynamic defs). */
    worldModifiers?: import('../worldModifiers/types').SerializedWorldModifierInstance[];
    /**
     * Active DarknessStrength instance crumbs for late spawns after resync.
     * Defs are reattached from the static registry on restore.
     */
    activeDarknessStrengths?: import('../../../darknessStrength/types').DarknessStrengthInstance[];
    /** Host's Darkness Upgrades passive bonus bag (omitted when empty). */
    darknessUpgradeBonuses?: import('../../../researchTrees/types').PassiveBonuses;
    /** Host's active Darkness Upgrade node ids (omitted when none). */
    darknessUpgradeNodeIds?: string[];
    /** Battle-relevant knowledge keys per player id (omitted when empty). */
    playerKnowledgeKeysByPlayer?: Record<string, string[]>;
    /** Pause planes formed so far (stamps `WaitingForOrders.planeId`); omitted when 0. */
    pausePlaneCounter?: number;
    /** Named battle-wide numbers (`game/battleVariables.ts`); omitted when none are set. */
    battleVariables?: Record<string, number>;
    /** Serialized ninjutsu pool configs and runtime state (budget, delay). */
    ninjutsuPools?: import('./ninjutsu/NinjutsuPool').SerializedNinjutsuPool[];
    /**
     * Player NPC control assignments (groupId → playerId). Defs are runtime-only and
     * re-registered from the mission after restore; only the assignment map is checkpointed.
     */
    npcControlAssignments?: Record<string, string>;
    /** Admin take-over records (unitId → previous owner), written by `NpcControlRegistry`; omitted when empty. */
    controlOverrides?: Record<string, { previousOwnerId: string }>;
    /** Mission directors (`game/directors/`); omitted when the battle has none. */
    directors?: import('./directors/directorTypes').SerializedDirector[];
    /**
     * Carried only by in-memory preview snapshots taken by InteractiveTargetingSession so
     * restore does not reset the runtime fingerprint; server checkpoints pass it out-of-band
     * via opts.
     */
    checkpointRuntimeFingerprintHex?: string;
    /**
     * Debug-only nested JS timings for the last completed game tick (ms). Present only when
     * Debug Console → JS performance tracking is enabled. Not restored on load; ignored by
     * fingerprint logic.
     */
    performanceLog?: import('./performance/tickPerformanceTracker').PerformanceLog;
}

/** Optional args when hydrating {@link GameEngine} from JSON (e.g. server checkpoint `synchash`). */
export interface GameEngineFromJSONOpts {
    checkpointRuntimeFingerprintHex?: string | null;
    /**
     * Default true: a state with no `waitingForOrders` gets one inferred for idle player units
     * (legacy checkpoints omitted the field). Pass false to restore the state exactly as saved,
     * e.g. a battle's tick-0 initial state, whose first order pause forms only after tick 1 runs.
     */
    inferMissingOrderPause?: boolean;
    /**
     * Mission terrain segment IDs, used to rebuild `mapNetworkManager`'s graph via
     * `getMissionSegmentNetwork`. Checkpoint restore paths (`BattleSession.loadFromSnapshot`/
     * `restoreFromInMemorySnapshot`) call `GameEngine.fromJSON` directly without re-running
     * `mission.initializeGameState`, so the network graph — never itself serialized, see
     * `SerializedGameState.mapNetwork` — would otherwise come back empty. Omit only when no
     * mission context is available (e.g. unit tests constructing bare snapshots); the manager then
     * harmlessly stays empty, matching pre-this-plan behavior.
     */
    segmentIds?: string[];
    /**
     * Layout-composer missions pass explicit placements/network so restore does not use world-grid
     * `gridCol`/`gridRow` math (which would separate `0_0` from `50_50` by fifty tiles).
     */
    segmentPlacements?: ResolvedSegmentPlacement[];
    segmentNetwork?: { nodes: ResolvedNetworkNode[]; edges: NetworkEdgeDef[] };
}

/** Zero-frame special action riding beside the primary ability on a BattleOrder. */
export interface BattleOrderSpecialAction {
    abilityId: string;
    targets: ResolvedTarget[];
    /**
     * Named targets from select defs. Runtime / ITS carry-through; same caveats as
     * {@link BattleOrder.targetsByLabel}.
     */
    targetsByLabel?: Record<string, ResolvedTarget>;
}

/** An order submitted by a player (or AI) for a unit's turn. */
export interface BattleOrder {
    unitId: string;
    abilityId: string;
    targets: ResolvedTarget[];
    /**
     * Set only on admin command rows (`unitId` is `admin:<commandId>`). Read it via `adminCommandOf`, never directly.
     * See `game/admin/adminCommandTypes.ts`.
     */
    adminCommand?: AdminCommandPayload;
    /** Grid-cell path for movement (from pathfinding). Null clears movement. */
    movePath?: PathCell[] | null;
    /** Unit ID to pursue; the unit will re-pathfind toward this target as it moves. */
    moveTargetUnitId?: string;
    /** Exact world-pixel destination (CTRL+right-click); unit stops here instead of the tile centre. */
    moveTargetPixel?: { x: number; y: number };
    /**
     * Named targets from per-timing `SelectTargetDef` entries (new-style abilities).
     * Keyed by `SelectTargetDef.label`. NOT serialized into checkpoints — runtime only.
     * Coexists with `targets[]` for backward compatibility.
     */
    targetsByLabel?: Record<string, ResolvedTarget>;
    /**
     * Select labels this order does not contain, because the previewed cast ended before they were
     * picked. Reaching one in the real timeline pauses the owner for the pick; if no pick arrives,
     * the cast fizzles. Copied onto the cast ({@link ActiveAbility.missingSelectLabels}).
     */
    missingSelectLabels?: string[];
    /**
     * "Update order targets": fills in picks on the unit's running cast of `abilityId` that is waiting at a
     * missing-pick pause ({@link ActiveAbility.awaitingPickLabel}). Not a cast: no recast, cost or use.
     * Carries `targetsByLabel` (the new picks), `targets` (positional), optional `missingSelectLabels`
     * (labels still missing after it) and `endTurn: true`. Rejected unless the unit's cast of `abilityId`
     * is awaiting a pick. A `wait` order at the same pause is a Pass: the cast fizzles.
     */
    updateTargets?: true;
    /**
     * Per-label movement re-input collected during interactive preview.
     * Keyed by `SelectTargetDef.label`. Non-lunge: applied when that select interval
     * fires. Lunge: held until cooldown entry, then repathed from the post-lunge cell.
     * NOT serialized into checkpoints — runtime only.
     */
    movementByLabel?: Record<string, {
        movePath: PathCell[];
        moveTargetUnitId?: string;
        moveTargetPixel?: { x: number; y: number };
    }>;
    /**
     * Optional zero-frame special (e.g. Order: Attack). Applied without occupying
     * `activeAbilities`; may coexist with a primary `abilityId` / wait.
     */
    specialAction?: BattleOrderSpecialAction;
    /** When true, this order ends the unit's turn and allows the parallel batch to resume. */
    endTurn?: boolean;
    /** Per-cast ability mode committed at order time (e.g. push/pull). Serialized with orders. */
    abilityMode?: string;
    /**
     * Cast priority this order starts at (a `CAST_PRIORITY` level, see `game/units/castPriority.ts`). When set,
     * the order only starts if it is strictly greater than the unit's effective priority, and is stamped onto
     * the cast ({@link ActiveAbility.castPriority}). Omitted: today's behaviour. Serialized with orders.
     */
    castPriority?: number;
    /**
     * Follow-up of a running cast: the parent `abilityId` on the same unit (e.g. Pounce → Spirit Flurry). The
     * `castPriority` gate leaves that parent cast out when computing the unit's effective priority, so the
     * follow-up replaces its parent even at equal priority; the preempt then ends the parent with any other
     * running casts. No effect when the parent isn't running. Serialized with orders, omitted when undefined.
     */
    followUpOf?: string;
}

/** A confirmed battle order (endTurn: true) that has been finalized by the player. */
export type ConfirmedBattleOrder = BattleOrder & { endTurn: true };

/** Type guard: returns true if an order is confirmed (endTurn: true). */
export function isConfirmedOrder(order: BattleOrder): order is ConfirmedBattleOrder {
    return order.endTurn === true;
}

/** An order scheduled to be applied at a specific game tick. */
export interface OrderAtTick {
    gameTick: number;
    order: BattleOrder;
}

/** @deprecated Legacy ITS sentinel — no longer broadcast; kept for stale peer plans. */
export const GHOST_PLAN_SEQUENTIAL_TARGETING_REBROADCAST_MS = 1000;

/** @deprecated Legacy ITS sentinel TTL — see `isLegacySequentialTargetingSentinel`. */
export const GHOST_PLAN_SEQUENTIAL_TARGETING_STALE_MS = 5000;

/** A peer player's in-progress ability selection, shared via WebRTC for ghost preview rendering. */
export interface GhostPlanData {
    unitId: string;
    abilityId: string;
    currentTargets: ResolvedTarget[];
    mouseWorld: { x: number; y: number };
    /**
     * @deprecated Legacy sentinel (`sequentialTargeting: true`). No longer sent; receivers ignore
     * for render/hold. Peers plan independently while another client is in ITS playahead.
     */
    sequentialTargeting?: boolean;
    /** @deprecated Legacy sentinel timestamp. */
    sentAtMs?: number;
}

/**
 * @deprecated Legacy peer-blocking sentinel consumer — ignore sentinels for render only.
 * @see isLegacySequentialTargetingSentinel in `ghostPlanRenderPolicy.ts`
 */
export function isFreshSequentialTargetingSentinel(
    plan: GhostPlanData | null | undefined,
    firstSeenWithoutTimestampMs: number | undefined,
    nowMs: number = Date.now(),
): boolean {
    if (plan?.sequentialTargeting !== true) {
        return false;
    }
    if (plan.sentAtMs != null) {
        return nowMs - plan.sentAtMs <= GHOST_PLAN_SEQUENTIAL_TARGETING_STALE_MS;
    }
    if (firstSeenWithoutTimestampMs == null) {
        return true;
    }
    return nowMs - firstSeenWithoutTimestampMs <= GHOST_PLAN_SEQUENTIAL_TARGETING_STALE_MS;
}

/** A resolved target from the targeting system. */
export interface ResolvedTarget {
    type: 'player' | 'unit' | 'pixel';
    unitId?: string;
    playerId?: string;
    position?: { x: number; y: number };
    /**
     * When set on a unit lock-on, distinguishes primary select hitbox commits from
     * `SelectTargetDef.companionHitboxes` commits in `order.targets`.
     * Omitted / `'primary'` = primary; `'companion'` is ignored by MeleeAttack tether.
     */
    lockRole?: 'primary' | 'companion';
    /**
     * On a `pixel` target: the unit this aim point was taken from (AI orders aim pixel abilities at a
     * unit's position). Abilities that re-aim during a cast (e.g. `MultiChargeAttack` follow-up dashes)
     * follow this unit; everything else uses `position` as usual. Deliberately not `unitId`, which
     * other code reads as "this target is a unit".
     */
    trackUnitId?: string;
    /**
     * Select-step context carried on a step's primary lock-on (`buildMeleeSelectOrderTargets`).
     * `order.targets` only describes the last select step of a multi-select ability, so each step's
     * label target keeps its own clicked aim and extra lock-ons here (read by `MeleeAttack`'s
     * `withOwnTargetOnly`). Plain JSON, so it survives the order round-trip.
     */
    stepAim?: { x: number; y: number };
    /** See {@link ResolvedTarget.stepAim}: this step's other primary lock-ons (not companions). */
    stepLockOnUnitIds?: string[];
    /** See {@link ResolvedTarget.stepAim}: this step's companion-hitbox lock-ons. */
    stepCompanionLockOnUnitIds?: string[];
}

/** Enemy placement at battle start: mission `EnemySpawnDef` plus owner. Baseline hp/speed resolved from unit defs when omitted. */
export type UnitSpawnConfig = EnemySpawnDef & { ownerId: string };

/** An ability actively being executed by a unit (tracked for tick-based effects). */
export interface ActiveAbility {
    /**
     * The cast's mid-cast decision (Combo / conditional cancel, final-move pause) was already offered;
     * skip any later one. Used by the Active Frame Time Lock release pause. Serialized only when true.
     */
    decisionPointConsumed?: boolean;
    /** The ability being used. */
    abilityId: string;
    /**
     * **Local time** (`unit.localTime`, not `engine.gameTime`) when the ability was activated. Cast elapsed is
     * `getCastElapsed(unit, active, engine)`; never subtract it from `engine.gameTime`. See `game/time/AGENTS.md`.
     */
    startTime: number;
    /**
     * `engine.gameTick` when the cast started. Compared with `UnitWalkIntent.issuedTick` to tell a walk ordered
     * before this cast from one ordered with it (see `endWalkQueuedBeforeCast`). Serialized; absent on casts
     * from older checkpoints.
     */
    castTick?: number;
    /** Resolved targets for this ability. */
    targets: ResolvedTarget[];
    /**
     * Set by one-shot abilities when their effect has fired (prevents duplicate triggers).
     * @legacy TODO: remove when remaining beginActiveCast abilities are ported to CastBehaviours
     */
    fired?: boolean;
    /**
     * Ability-specific snapshot set once in `beginActiveCast` (e.g. charge lunge vectors).
     * Prefer this over inferring setup from phase boundaries. Serialized with checkpoints.
     */
    castPayload?: unknown;
    /**
     * Committed per-cast mode from the BattleOrder (e.g. push/pull). Serialized with checkpoints
     * so mid-cast recovery preserves the mode behaviours read via ctx.abilityMode.
     */
    abilityMode?: string;
    /**
     * Priority this cast started at, stamped from {@link BattleOrder.castPriority}. Undefined counts as `Minor`.
     * Effective priority (cooldown cap, held units) is derived in `game/units/castPriority.ts`. Serialized,
     * omitted when undefined.
     */
    castPriority?: number;
    /** Per-behaviour per-cast runtime state. Keyed by `${intervalId}_${behaviourIndex}`. Serialized (Set/Map-safe, see castBehaviourStateSerialization.ts). */
    castBehaviourPayloads?: Record<string, unknown>;
    /**
     * Named targets collected via per-timing `SelectTargetDef` entries, keyed by
     * `SelectTargetDef.label`. Coexists with (and never replaces) `targets[]`.
     * NOT serialized.
     */
    targetsByLabel?: Record<string, ResolvedTarget>;
    /**
     * Per-label movement re-input from `BattleOrder.movementByLabel`.
     * Non-lunge: applied when that select interval fires.
     * Lunge: applied (repathed) when cooldown begins. Serialized for mid-cast checkpoints.
     */
    movementByLabel?: Record<string, {
        movePath: PathCell[];
        moveTargetUnitId?: string;
        moveTargetPixel?: { x: number; y: number };
    }>;
    /**
     * Guards legacy evade-break firing to once per cast. NOT serialized.
     * @legacy TODO: remove when all evade abilities use declarative evadeEffect intervals
     */
    evadeFired?: boolean;
    /**
     * Set by the conditionalCancel system when a condition fires on interval exit.
     * Prevents the cast from advancing until the player resolves the decision.
     * Cleared when "wait" is chosen; ability is cancelled if an ability is chosen instead.
     * Serialized.
     */
    conditionalCancelPaused?: boolean;
    /**
     * One-shot cast behaviour setup keys already fired this cast (`${intervalId}_${bIdx}`).
     * Prevents duplicate onSetup when enteredTimingIds re-enters at prevElapsed === start.
     * Serialized as an array; also marks which sustained behaviours a restore must rebuild.
     */
    setupFiredBehaviourKeys?: Set<string>;
    /**
     * Tag filter stored when conditionalCancelPaused is set — defines which abilities the player
     * may choose as a replacement. Undefined means any ability is valid. Serialized.
     */
    conditionalCancelTagFilter?: readonly string[];
    /**
     * Auto-start hint copied from `ConditionalCancelDef.followUpDefault` when conditionalCancelPaused is set
     * (like conditionalCancelTagFilter). Serialized.
     */
    conditionalCancelFollowUp?: 'same_ability';
    /**
     * Combo Cancel chain depth for this cast (starts at 1 on a fresh cast). Serialized.
     */
    comboCount?: number;
    /**
     * Ability ids of the earlier casts in this cast's combo chain, oldest first (absent on a fresh cast).
     * Combo limits count appearances per ability (`comboAppearances`). Serialized.
     */
    comboChainIds?: readonly string[];
    /**
     * Select-gate split state (see `findSelectGateSplit` in selectTargetLookahead.ts). Set when a
     * tick was cut short at an interactive select interval's start so that effects scheduled at or
     * before that start run first; the select itself enters on the next tick. Holds the elapsed
     * time the cast was processed up to. Cleared by the tick that resumes from it. Serialized.
     */
    processedElapsed?: number;
    /**
     * Interval id of the select whose entry is pending on the next tick (set with
     * `processedElapsed`). The pre-tick lookahead pauses only for this interval. Serialized.
     */
    pendingSelectGate?: string;
    /**
     * Copied from {@link BattleOrder.missingSelectLabels}: select labels the cast's order does not
     * contain. Missing-pick decisions read only this and `awaitingPickLabel` (never the
     * non-serialized `targetsByLabel`), so they survive `toJSON` / `fromJSON`. Serialized when non-empty.
     */
    missingSelectLabels?: string[];
    /**
     * Label of the missing select the cast is paused at, waiting for the owner's pick (set by the
     * missing-pick pause, Step 3). Cleared when the pick arrives or the owner passes. Serialized.
     */
    awaitingPickLabel?: string;
}
