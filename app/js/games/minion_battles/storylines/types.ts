/**
 * Mission battle configuration types.
 *
 * Each mission defines what enemies to spawn when the battle starts,
 * along with the terrain layout for the battlefield.
 */

import type { TeamId } from '../game/teams';
import type { AISettings } from '../game/units/Unit';
import type { UnitTag } from '../game/units/unitTag';
import type { SentryPatrolConfig } from '../game/units/unitAI/sentryPatrol/context';
import type { TerrainGrid } from '../terrain/TerrainGrid';
import type { MissionMapLayout } from '../terrain/missionLayout';
export type { MissionMapLayout };
import type { CampaignResourceKey, MissionResult } from '../../../types';
import type {
    InBattleStoryDef,
    PostMissionStoryDef,
    PreMissionStoryDef,
    StoryChoiceOptionRow,
} from './storyTypes';
import type { WorldModifierDef } from '../worldModifiers/types';
import type { DirectorConfig } from '../game/directors/directorConfig';
import type { OverlapMethod } from '../game/LightGrid';
import type { LightType } from '../game/lighting/lightTypes';
import type { ProximityActivationSpec } from './specialTileDefs';
import type {
    SwarmNestMissionConfig,
    LanternitePatrolDestination,
    LanterniteNestMissionConfig,
} from '../game/units/spawning/nestMissionConfigs';
import type { QuestSlotBank } from './questTypes';
import type { UnlockItemTierReward } from './unlockItemTiers';
import type { ObjectiveType } from './objectiveTypes';
import type { EffectImageKey } from '../game/effectImages';
import type { TriggerCondition, TriggerDef } from '../game/triggers/triggerTypes';

/** Trigger for level events: at round, after round (checks start), or after seconds. */
export type LevelEventTrigger =
    | { atRound: number }
    | { afterRound: number }
    | { afterSeconds: number };

/** Behaviour for where a spawn wave places units. */
export type SpawnBehaviour =
    | 'edgeOfMap'
    | 'anywhere'
    | 'closestEnemySpawnPoint'
    | 'closest'
    | 'network_nearest_owned_leaf';

/** Optional target area for spawn placement (world coordinates, radius in tiles). */
export interface SpawnTarget {
    x: number;
    y: number;
    radius: number;
}

/** Inclusive box of mission-global grid cells (corners in either order). */
export interface SpawnRect {
    minCol: number;
    minRow: number;
    maxCol: number;
    maxRow: number;
}

/** Single enemy entry in a spawn wave (position is computed at spawn time). */
export interface SpawnWaveEntry {
    characterId: string;
    name?: string;
    /** Override unit-def baseline HP when set. */
    hp?: number;
    /** Override unit-def baseline speed when set. */
    speed?: number;
    aiSettings?: AISettings;
    /**
     * Optional control group id for player NPC control (matches {@link PlayerControlDef}).
     * When set, units from this entry can be assigned to a control player.
     */
    controlGroupId?: string;
    /**
     * When false, this unit is never auto-assigned to a control player (default true).
     */
    controllable?: boolean;
    /** Where to spawn this entry's units. Defaults to 'edgeOfMap'. */
    spawnBehaviour?: SpawnBehaviour;
    /**
     * When true, restricts placement to tiles in full darkness. Only honoured with
     * spawnBehaviour 'anywhere' (e.g. `spawnBehaviour: 'anywhere', inDarkness: true` for what
     * used to be a dedicated `'darkness'` behaviour). For 'closest' / 'closestEnemySpawnPoint',
     * use their own `closestConfig.inDarkness` / `enemySpawnPointConfig.inDarkness` instead.
     */
    inDarkness?: boolean;
    /**
     * Optional target area for random placement. When provided, units are spawned within
     * a circular area of radius (in tiles) around (x, y) in world space.
     */
    spawnTarget?: SpawnTarget;
    /**
     * Alternative to `spawnTarget` — resolves candidate tiles from a registered zone
     * (see `terrain/zones.ts` and `EngineContext.getZoneById`). Only honoured with
     * spawnBehaviour 'anywhere'; takes precedence over `spawnTarget` when set.
     */
    spawnZoneId?: string;
    /**
     * Alternative to `spawnTarget` — a box of grid cells to spawn in. Only honoured with spawnBehaviour
     * 'anywhere'; `spawnZoneId` wins over it, and it wins over `spawnTarget`.
     */
    spawnRect?: SpawnRect;
    /**
     * With an area (`spawnZoneId` / `spawnRect` / `spawnTarget`): when the area has too few valid tiles
     * (e.g. it is all lit with `inDarkness`), the rest of the units spawn anywhere on the map under the
     * same rules. Default false: the shortfall is skipped.
     */
    fallbackToAnywhere?: boolean;
    /** How many units to attempt spawning for this entry. Defaults to 1. */
    spawnCount?: number;
    /** Number of individual creatures represented by each spawned token. Defaults to 1. */
    stackSize?: number;
    /** AI tree for this spawn entry (required). */
    unitAITreeId: string;
    /** Tags applied to each spawned unit (e.g. boss HUD). */
    unitTags?: UnitTag[];
    /** Passed through to spawned Lanternites (waves / proximity). */
    lanterniteNestOwnerUnitId?: string;
    lanternPatrolFarWorld?: { x: number; y: number };
    lanternPatrolLeg?: 'toFar' | 'toNest';
    /** Patrol route for `unitAITreeId: 'sentryPatrol'` units. */
    sentryPatrol?: SentryPatrolConfig;
    /**
     * Config for `spawnBehaviour: 'closest'`.
     * Scans Chebyshev rings outward from the average position of living player units,
     * picking the N nearest passable, unoccupied tiles that match the optional filters.
     */
    closestConfig?: {
        /** If true, tiles must be in full darkness (same check as the top-level `inDarkness` flag). */
        inDarkness?: boolean;
    };
    /**
     * Config for `spawnBehaviour: 'closestEnemySpawnPoint'`.
     * Selects the closest enemySpawn POI (by grid distance from any living player unit),
     * then spawns units near it.
     */
    enemySpawnPointConfig?: {
        /**
         * Spawn radius around the chosen POI in tiles.
         * 0 (default) means only the POI cell itself.
         */
        radius?: number;
        /**
         * If true, the spawn tile must be in darkness (same check as the top-level `inDarkness` flag).
         */
        inDarkness?: boolean;
        /**
         * If provided, only POIs whose `tags` array contains ALL of these tags are eligible.
         */
        matchesTags?: string[];
    };
    /**
     * Config for `spawnBehaviour: 'network_nearest_owned_leaf'`.
     * Selects the nearest-to-players "leaf" node (a `MapNetworkManager` node with at most one
     * edge — a dead end of the network graph, e.g. the far end of a nest chain) that is currently
     * owned by a unit (see `MapNetworkManager.getOwnerCharacterId`), then spawns units near it.
     */
    networkNearestOwnedLeafConfig?: {
        /**
         * Only leaf nodes currently owned by one of these characterIds are eligible (e.g.
         * `['swarm_nest', 'swarmling']` to target swarmling-held nests specifically). Omit to
         * match any owned leaf node regardless of owner.
         */
        ownerCharacterIds?: string[];
        /** Spawn radius around the chosen node's cell, in tiles. 0 (default) = only that cell. */
        radius?: number;
        /** If true, the spawn tile(s) must be in full darkness. */
        inDarkness?: boolean;
        /**
         * Max distance (in tiles) from the nearest living player for a leaf node to be eligible.
         * Nodes farther than this are ignored. Omitted = no cap.
         */
        maxDistance?: number;
    };
    /**
     * Ways this entry can shrink or switch off mid-battle. Each reduction whose `when` holds at spawn time takes
     * creatures away; the rest spawn as usual. See {@link SpawnReduction}.
     */
    reductions?: SpawnReduction[];
}

/**
 * Takes creatures off a spawn entry while `when` holds, checked each time the entry spawns (so a repeating spawn
 * shrinks for good once, e.g., a side objective passes a threshold, and grows back if the condition stops holding).
 *
 * The entry is a budget of `spawnCount × stackSize` creatures. Every reduction that holds removes `creatures`
 * from it (omitted: the whole entry is disabled). What is left spawns as full stacks of `stackSize`, plus one
 * smaller stack for the remainder: a 2-stack reduced by 1 rises as a single creature.
 *
 * A reduction whose `when` is an `objectiveProgressAtLeast` leaf also draws a milestone icon on that objective's
 * progress bar (`BattleObjectiveDef.progressDisplay: 'bar'`), so the bar always matches the spawn data.
 */
export interface SpawnReduction {
    /** Any mission condition (victory-condition leaves, and / or / not, trigger state, battle variables). */
    when: TriggerCondition;
    /** Creatures removed while `when` holds. Omitted = all of them (the entry does not spawn). */
    creatures?: number;
}

/** Victory condition: eliminate all enemy units. */
export interface VictoryConditionEliminateAllEnemies {
    type: 'eliminateAllEnemies';
}

/** Victory condition: all living player units must be within range of a grid position. */
export interface VictoryConditionAllUnitsNearPosition {
    type: 'allUnitsNearPosition';
    col: number;
    row: number;
    /** Max grid distance (Chebyshev) to count as "near". Default 1. Ignored when width/height are set. */
    maxDistance?: number;
    /**
     * Rectangular area instead of a radius: `col`/`row` is the top-left tile and the area spans
     * `width` columns × `height` rows (each defaults to 1 if only one is given).
     */
    width?: number;
    height?: number;
}

/** Victory condition: all units with characterId are dead. */
export interface VictoryConditionUnitDead {
    type: 'unitDead';
    unitCharacterId: string;
}

/** True when {@link EngineContext.roundNumber} has reached at least `round` (inclusive). */
export interface VictoryConditionAtLeastRound {
    type: 'atLeastRound';
    round: number;
}

/** True when at least `minCount` alive units with the given characterId exist. */
export interface VictoryConditionAliveUnitCount {
    type: 'aliveUnitCount';
    characterId: string;
    minCount: number;
}

/** True once the battle objective with this id has completed. Ties victory or events to the objective chain. */
export interface VictoryConditionObjectiveCompleted {
    type: 'objectiveCompleted';
    objectiveId: string;
}

/**
 * True when every special tile of `defId` that still stands has woken from dormancy (e.g. every
 * WallCrystal attuned). False while none exist.
 */
export interface VictoryConditionAllSpecialTilesActive {
    type: 'allSpecialTilesActive';
    defId: string;
}

/**
 * True when no living unit carries `tag`. Also true when none ever existed, so the tagged units must
 * exist from battle start (spawned before the first objective pass).
 */
export interface VictoryConditionNoLivingUnitWithTag {
    type: 'noLivingUnitWithTag';
    tag: UnitTag;
}

/** True once at least `count` standing special tiles of `defId` are awake (e.g. two of three crystals purified). */
export interface VictoryConditionSpecialTilesActiveAtLeast {
    type: 'specialTilesActiveAtLeast';
    defId: string;
    count: number;
    /** Only tiles with this `groupId`. Omit for every tile of `defId`. */
    groupId?: string;
}

/**
 * True once the objective's progress counter (`BattleObjectiveDef.progress`) has reached `fraction` of its total,
 * e.g. `fraction: 0.5` once half the crystals are attuned. False while the objective has no progress or a total of 0.
 */
export interface VictoryConditionObjectiveProgressAtLeast {
    type: 'objectiveProgressAtLeast';
    objectiveId: string;
    /** 0–1. */
    fraction: number;
}

/**
 * True once the battle variable (`game/battleVariables.ts`) has reached `value` (unset variables read 0), e.g. a
 * trigger chain's `setBattleVariable` counting the beats of a spawn sequence (`storylines/spawnSequence.ts`).
 */
export interface VictoryConditionBattleVariableAtLeast {
    type: 'battleVariableAtLeast';
    variable: string;
    value: number;
}

export type VictoryCondition =
    | VictoryConditionBattleVariableAtLeast
    | VictoryConditionObjectiveProgressAtLeast
    | VictoryConditionSpecialTilesActiveAtLeast
    | VictoryConditionNoLivingUnitWithTag
    | VictoryConditionAllSpecialTilesActive
    | VictoryConditionEliminateAllEnemies
    | VictoryConditionObjectiveCompleted
    | VictoryConditionAllUnitsNearPosition
    | VictoryConditionUnitDead
    | VictoryConditionAtLeastRound
    | VictoryConditionAliveUnitCount;

/** When an objective completes, run these in order (host only for npcChat). */
export type ObjectiveOnCompleteEffect =
    | { type: 'revealObjective'; id: string }
    | { type: 'npcChat'; text: string; npcId?: string };

/** World-position or unit-tag target for an objective marker. */
export type ObjectiveMarkerTarget =
    | { type: 'position'; x: number; y: number }
    | { type: 'unitTag'; tag: UnitTag }
    /** One marker above every living unit with this characterId (e.g. each spawner to destroy). */
    | { type: 'unitCharacterId'; characterId: string }
    /** One marker above the living unit with this tag nearest the local hero; moves on as it dies. */
    | { type: 'nearestUnitTag'; tag: UnitTag }
    /**
     * One marker above every enemy `eliminateAllEnemies` still waits on, once at most `maxCount` (default
     * `REMAINING_ENEMIES_MARKER_MAX`) are left, so stragglers out of sight can be found. The default marker of
     * `ObjectiveType.EliminateAll`.
     */
    | { type: 'remainingEnemies'; maxCount?: number }
    /**
     * The first of `targets` that has anything to mark right now, e.g. a spawner while it lives, then the last
     * enemies standing. Use it when an objective outlives its main target.
     */
    | { type: 'firstOf'; targets: ObjectiveMarkerTarget[] }
    /** One marker on every special tile of `defId` that is not active yet, e.g. each winch still to be turned. */
    | { type: 'dormantSpecialTiles'; defId: string }
    /** `target` while `condition` holds, nothing before, e.g. the way out once its gate is open. */
    | { type: 'when'; condition: VictoryCondition; target: ObjectiveMarkerTarget };

/** Configuration for an in-world exclamation-mark marker shown above an objective target. */
export interface ShowObjectiveMarker {
    enable: boolean;
    target: ObjectiveMarkerTarget;
    /** When true, show an edge indicator pointing toward the target when it is off-screen. */
    showOffscreen: boolean;
}

/**
 * Low, since large goal areas mark many tiles, and so the hint never reads as a unit token
 * (the footprint has no background disc or border). Playtest: was 0.25.
 */
export const DEFAULT_OBJECTIVE_TILES_ALPHA = 0.18;

/**
 * Faint icons drawn on the tiles an objective cares about.
 * Shown while the objective is revealed and incomplete.
 */
export interface ShowObjectiveTiles {
    /** Key into EFFECT_IMAGE_SOURCES. Defaults to the objective type's `tileImage`. */
    image?: EffectImageKey;
    /** Sprite opacity, 0–1. Defaults to `DEFAULT_OBJECTIVE_TILES_ALPHA`. */
    alpha?: number;
    /**
     * Explicit grid tiles. Omit to use every tile within `maxDistance` (Chebyshev) of an
     * `allUnitsNearPosition` completion condition.
     */
    tiles?: { col: number; row: number }[];
}

/**
 * Live tally drawn after an objective label, e.g. "Destroy Spawners (1/4)".
 * `killed` is the number of distinct units of `unitCharacterId` that have died.
 */
export interface ObjectiveUnitsKilledProgress {
    type: 'unitsKilled';
    unitCharacterId: string;
    /** Denominator. The numerator is capped at this. */
    total: number;
}

/**
 * Live tally of special tiles of `defId` that are awake (not dormant), e.g. "Attune all of the
 * crystals (3/12)". The denominator is `total`, or else the number of those tiles still standing.
 */
export interface ObjectiveSpecialTilesActiveProgress {
    type: 'specialTilesActive';
    defId: string;
    /**
     * Fixed denominator, for tiles that appear during the battle (e.g. crystals purified one by one
     * by `convertSpecialTile`). The numerator is capped at this. Omitted = tiles still standing.
     */
    total?: number;
}

/**
 * Live tally of dead units carrying `tag`, e.g. "Clean up the garden (3/8)". Without `total`, the
 * denominator is the number of distinct tagged units seen so far (alive or dead).
 */
export interface ObjectiveUnitsWithTagKilledProgress {
    type: 'unitsWithTagKilled';
    tag: UnitTag;
    /** Fixed denominator. The numerator is capped at this. */
    total?: number;
}

/** Live tally of a battle variable (`game/battleVariables.ts`), e.g. "Bring your shadows home (1/3)". */
export interface ObjectiveBattleVariableProgress {
    type: 'battleVariable';
    variable: string;
    /** Denominator. The numerator is capped at this. */
    total: number;
}

export type ObjectiveProgress =
    | ObjectiveUnitsKilledProgress
    | ObjectiveSpecialTilesActiveProgress
    | ObjectiveUnitsWithTagKilledProgress
    | ObjectiveBattleVariableProgress;

/** In-battle objective shown in ObjectivePanel; evaluated each tick on the host sim. */
export interface BattleObjectiveDef {
    id: string;
    /** Player-facing line in the objectives list. A `progress` counter is appended when set. */
    label: string;
    /**
     * What the objective asks the player to do. Picks the default hints via `OBJECTIVE_TYPE_DEFS`
     * (only `ReachLocation` draws footprint tiles).
     */
    objectiveType: ObjectiveType;
    /**
     * When false (default true), stays hidden until `revealObjective` / proximity bundle reveals this id.
     */
    revealedInitially?: boolean;
    /** If set, hidden in UI until that objective id is completed. */
    requiresCompletedId?: string;
    /**
     * Optional (side) objective: listed and checked off like any other, but never needed to win.
     * Whether it was completed is recorded on the mission result (`MissionResult.optionalObjectives`).
     */
    optional?: boolean;
    toComplete: VictoryCondition;
    /** When set, the objectives list appends `(current/total)` and updates it as the count changes. */
    progress?: ObjectiveProgress;
    /**
     * How `progress` is shown. `'count'` (default) appends `(current/total)` to the label only. `'bar'` also draws a
     * progress bar under it, with an icon for every spawn reduction keyed to this objective's progress
     * (`SpawnReduction` with an `objectiveProgressAtLeast` condition) at its threshold; an icon disappears once
     * its threshold is reached.
     */
    progressDisplay?: 'count' | 'bar';
    onComplete?: ObjectiveOnCompleteEffect[];
    /** When set, renders a yellow exclamation marker above the target during battle. */
    showObjectiveMarker?: ShowObjectiveMarker;
    /**
     * Faint icons on the objective's tiles. Default true: drawn when the objective type has a
     * `tileImage` (footprints for `ReachLocation`) at `DEFAULT_OBJECTIVE_TILES_ALPHA`; set false to
     * disable, or pass an object to override.
     */
    showObjectiveTiles?: boolean | ShowObjectiveTiles;
}

/** When creatures enter a world-circle, run bundled effects once (fire-once keyed by level event index). */
export interface LevelEventProximitySpawn extends LevelEventBase {
    type: 'proximitySpawn';
    trigger: {
        centerWorldX: number;
        centerWorldY: number;
        radiusPx: number;
    };
    /** If false, retriggers whenever the zone clears and re-enters (default true). */
    fireOnce?: boolean;
    /** Same shape as spawn wave entries (thornbinder, wolves, slimes, etc.). */
    spawnWaveEntries?: SpawnWaveEntry[];
    /** Extra units spawned at exact positions (e.g. bonus lanternites beside a nest). */
    extraEnemySpawns?: EnemySpawnDef[];
    /** Reveal objectives that declare `revealedInitially: false`. */
    revealObjectiveIds?: string[];
}

/** Base fields shared by all level events. */
interface LevelEventBase {
    /** Optional message sent to lobby chat when the event triggers. */
    emittedMessage?: string;
    /** NPC id (e.g. '1') whose name/color is used when displaying the message. */
    emittedByNpcId?: string;
    /**
     * Objective gate: the event is inactive until this battle objective completes. A one-shot event
     * then fires as soon as its own trigger is also met; a continuous spawn starts its interval from
     * the moment the gate opens. Ties events to the objective chain (e.g. spawn guards on arrival).
     */
    afterObjective?: string;
    /** Objective gate: the event stops (or never fires) once this battle objective completes. */
    untilObjective?: string;
    /**
     * Trigger gate: inactive until the mission trigger with this id has fired (see `game/triggers/`).
     * Continuous spawns start their interval from the moment it fires, as with `afterObjective`.
     */
    afterTrigger?: string;
    /** Trigger gate: the event stops (or never fires) once this mission trigger has fired. */
    untilTrigger?: string;
}

/** Spawn wave: spawns enemies around map edges when trigger fires. */
export interface LevelEventSpawnWave extends LevelEventBase {
    type: 'spawnWave';
    trigger: { atRound: number } | { afterSeconds: number };
    spawns: SpawnWaveEntry[];
    /** Extra units spawned at exact positions (e.g. swarm nests with their config), as in proximitySpawn. */
    extraEnemySpawns?: EnemySpawnDef[];
}

/** Victory check: runs periodically (every 10 frames + before turns) when trigger is met. */
export interface LevelEventVictoryCheck extends LevelEventBase {
    type: 'victoryCheck';
    trigger: { afterRound: number };
    conditions: VictoryCondition[];
    /** Mission result to record when this victory check succeeds (e.g. 'victory', 'dark_awakening_complete'). Defaults to 'victory'. */
    missionResult?: string;
}

/** Continuous spawn: spawns at an interval (e.g. every 0.5 rounds). Runs every tick; spawns when interval has elapsed. */
export interface LevelEventContinuousSpawn extends LevelEventBase {
    type: 'continuousSpawn';
    /** Spawn every this many rounds (e.g. 0.25 = quarter-round). Optional startRound/endRound limit the active window by round number. */
    trigger: {
        intervalRounds: number;
        /** First spawn may fire at this fractional round (game time: startRound&lt;1 → startRound×round duration; else (startRound−1)×round duration). Omitted = legacy first spawn after one interval. */
        startRound?: number;
        /** Last round when spawning is active (inclusive). Omitted = no end. */
        endRound?: number;
    };
    /**
     * Optional per-team cap. If the destination team already has more than this many units,
     * the spawn entry is skipped for that tick.
     */
    maxUnits?: number;
    /**
     * Optional cap per kind of enemy: an entry only spawns as many as keep its character at or under this many
     * living units. Unlike `maxUnits`, nobody else on the team counts.
     */
    maxAliveOfKind?: number;
    /**
     * Scale the spawn with how dark the arena is (`darkShare`: share of passable tiles in full darkness, sampled
     * only when a spawn check runs). Below `minShare` nothing spawns. Otherwise the interval runs from `atMin`
     * rounds (at `minShare`) to `atFull` rounds (fully dark), replacing `trigger.intervalRounds`, and each entry's
     * character is capped at `base + floor(perShare * share)` living units. Absent = fixed interval.
     */
    darknessScaling?: {
        minShare: number;
        intervalRounds: { atMin: number; atFull: number };
        maxUnits: { base: number; perShare: number };
    };
    spawns: SpawnWaveEntry[];
}

/** Convert a special tile mid-battle: remove Crystal at (col, row) and place a replacement at the same position. */
export interface LevelEventConvertSpecialTile extends LevelEventBase {
    type: 'convertSpecialTile';
    trigger: { atRound: number };
    /** Global grid column of the tile to remove. */
    col: number;
    row: number;
    /** defId for the replacement tile (e.g. 'DarkCrystal'). */
    replacementDefId: string;
    /** Optional overrides for the replacement tile's runtime properties. */
    replacementTile?: {
        hp?: number;
        maxHp?: number;
        emitsLight?: SpecialTilePlacement['emitsLight'];
        colorFilter?: SpecialTilePlacement['colorFilter'];
    };
    /**
     * Telegraph the conversion: for this many rounds before `atRound` starts, the tile being replaced
     * fills its progress ring (`SpecialTile.activationProgress`, 0 to 1 on world time), so players see
     * which tile changes next and when. Omitted = no ring, the tile just changes.
     */
    windUpRounds?: number;
}

/**
 * Mid-battle modifier change: add, remove, enable, or disable a world modifier when trigger fires.
 * Actions execute once; the event is not re-triggered if the trigger condition re-evaluates.
 */
export interface LevelEventSetWorldModifiers extends LevelEventBase {
    type: 'setWorldModifiers';
    trigger: { atRound: number } | { afterSeconds: number };
    actions: Array<
        | { action: 'add'; modifier: WorldModifierDef }
        | { action: 'remove'; modifierId: string }
        | { action: 'enable' | 'disable'; modifierId: string }
    >;
}

export type LevelEvent =
    | LevelEventSpawnWave
    | LevelEventVictoryCheck
    | LevelEventContinuousSpawn
    | LevelEventProximitySpawn
    | LevelEventConvertSpecialTile
    | LevelEventSetWorldModifiers;

/** Nest-kind mission config types now live in game/units/spawning/nestMissionConfigs.ts (leaf
 *  module) to avoid an import cycle with SpawnAiHookup; re-exported here so existing imports
 *  from storylines/types keep working unchanged. */
export type {
    SwarmNestMissionConfig,
    LanternitePatrolDestination,
    LanterniteNestMissionConfig,
};

/**
 * Declares an NPC group a permitted player may control instead of spawning a hero.
 *
 * Resolved group id = `id ?? controlGroupId ?? unitTag`. At least one of
 * `unitTag` or `controlGroupId` is required so units can be matched at spawn.
 */
export interface PlayerControlDef {
    /** Explicit group id; when omitted, falls back to controlGroupId then unitTag. */
    id?: string;
    /** Match units that include this tag (e.g. UnitTag.Boss). */
    unitTag?: UnitTag;
    /** Match units whose spawn def sets this controlGroupId. */
    controlGroupId?: string;
    /** Player-facing label on the character-select control card. */
    label: string;
}

/** Config for a single enemy spawn. */
export interface EnemySpawnDef {
    /** Character archetype for visuals and resources. */
    characterId: string;
    /** Display name for this enemy. */
    name: string;
    /** Hit points. Omitted → `getDefaultHp(characterId)` from unit defs. */
    hp?: number;
    /** Movement speed in px/s. Omitted → `getDefaultSpeed(characterId)`. */
    speed?: number;
    /** Number of individual creatures this token represents (a unit stack). Defaults to 1. */
    stackSize?: number;
    /** Starting position in world space. */
    position: { x: number; y: number };
    /** Team this enemy belongs to. */
    teamId: TeamId;
    /** Ability IDs available to this enemy. */
    abilities: string[];
    /** AI behavior settings (range preferences, etc.). */
    aiSettings?: AISettings;
    /**
     * Optional control group id for player NPC control (matches {@link PlayerControlDef}).
     * When set, this unit can be assigned to a control player.
     */
    controlGroupId?: string;
    /**
     * When false, this unit is never auto-assigned to a control player (default true).
     */
    controllable?: boolean;
    /** Visual/collision radius. Omitted uses unit default for that character. */
    radius?: number;
    /** AI tree for this enemy (required). */
    unitAITreeId: string;
    /** Tags on the spawned unit (see `UnitTag` enum). */
    unitTags?: UnitTag[];
    /** Stable checkpoint id when set (e.g. nests referenced by Lanternite patrol). */
    unitId?: string;
    /** When spawning a `lanternite_nest`, wires spawn pacing and patrol corridor for Lanternites from this nest. */
    lanterniteNest?: LanterniteNestMissionConfig;
    /** When spawning a `swarm_nest`, wires spawn pacing and home POI for swarmlings from this nest. */
    swarmNest?: SwarmNestMissionConfig;
    /** Optional Lanternite ecology wiring beyond nest auto-spawns (e.g. proximity reinforcements). */
    lanterniteNestOwnerUnitId?: string;
    lanternPatrolFarWorld?: { x: number; y: number };
    lanternPatrolLeg?: 'toFar' | 'toNest';
    /** Patrol route for `unitAITreeId: 'sentryPatrol'` units. */
    sentryPatrol?: SentryPatrolConfig;
    /** Assign a role for the lanterniteNetwork AI tree ('scout' heads to targetNestPoiId; 'defender' guards home nest). */
    lanterniteRole?: 'scout' | 'defender';
    /** POI id of the nest this scout is traveling to build. Requires lanterniteRole: 'scout'. */
    lanterniteTargetNestPoiId?: string;
    /**
     * Generational invulnerability. If > 0, this unit is invulnerable. Each time it creates a
     * child unit (lanternite or nest), the child receives max(0, generations - 1), so children
     * become vulnerable once the counter reaches 0.
     */
    invulnerabilityGenerations?: number;
}

/** Tags that can be applied to special tile placements (e.g. destructible). */
export type SpecialTilesTags = 'destructible';

/** Placement of a special tile in a mission (def + grid position). */
export interface SpecialTilePlacement {
    defId: string;
    col: number;
    row: number;
    /** If true, AI will treat this tile as a defend point (seek and siege). Set per placement. */
    defendPoint?: boolean;
    /** Optional initial HP; defaults to placement maxHp or 5 (Campfire) / 1 (Crystal). */
    hp?: number;
    /** Maximum hit points (mission-configured). Defaults 5 for Campfire, 1 for Crystal if omitted. */
    maxHp?: number;
    /** Optional tags (e.g. destructible = can be corrupted by AI). */
    tags?: Partial<Record<SpecialTilesTags, boolean>>;
    /**
     * When true, light-eating abilities (the Displacer Spirit's Light Eater, Drink Light, ...) never target or
     * drain this tile's light. Set per placement.
     */
    lightDrainImmune?: boolean;
    /** Light at full HP: amount and radius (mission-configured). */
    emitsLight?: {
        lightAmount: number;
        radius: number;
        /**
         * Optional decay config.
         * `decayRate` is how much light it loses each `decayInterval` (expressed in rounds).
         */
        decayRate?: number;
        /**
         * How often to decay, expressed in rounds.
         * Example: decayInterval=0.25 means decay happens 4 times per round.
         */
        decayInterval?: number;
        /** How this source combines with other light sources on the same tile. Defaults to 'max'. */
        overlapMethod?: OverlapMethod;
        /** Typed light channel. Defaults to FireLight. */
        lightType?: LightType;
        /** The falloff beyond `radius` keeps `lightType` (default: it falls off as FireLight). */
        typedFalloff?: boolean;
    };
    /** Legacy crystal protect aura (Chebyshev). Optional for old data; new missions omit. */
    protectRadius?: number;
    /** For DarkCrystal: purple color filter in a square area. Tile distance (Chebyshev) from center. */
    colorFilter?: { color: number; alpha: number; filterRadius: number };
    /**
     * Override the def's starting state. `false` on a wall crystal starts it awake and lit,
     * instead of dormant until a hero stands nearby.
     */
    dormant?: boolean;
    /**
     * Proximity activation never runs for this tile (it stays dormant until a trigger wakes it, e.g.
     * `wakeSpecialTiles`). The `extinguishSpecialTiles` trigger action can also set it mid-battle.
     */
    activationLocked?: boolean;
    /** Names a set of tiles, so conditions and trigger actions can match just that set. */
    groupId?: string;
    /** Which glyph this tile carries (rune stones: 1-8). */
    symbol?: number;
    /** Overrides fields of the def's `proximityActivation` for this tile. */
    activation?: Partial<ProximityActivationSpec>;
    /**
     * Draws the tile this far (in tiles) from its cell's centre, e.g. to line it up with floor art centred between
     * cells. Looks only: its light, activation and every rule still use `col` / `row`.
     */
    drawOffset?: { col: number; row: number };
}

/** Grid-based player spawn point (col/row on the terrain grid). */
export interface PlayerSpawnPoint {
    col: number;
    row: number;
}

/** AI controller ID. Default is 'legacy' when omitted. */
export type AIControllerId = 'legacy' | 'defensePoints' | 'stateBased' | 'alphaWolfBoss';

/** Inputs for missions that compute post-mission choice rows at runtime (equipment / research). */
export interface PostMissionChoiceResolveParams {
    choiceId: string;
    equippedItemIds: readonly string[];
    /** Local campaign character research (tree id → researched node ids). */
    playerResearchTrees?: Record<string, string[]>;
    /** The player's ID, for per-player personalised options. */
    playerId?: string;
}

/**
 * Mission category. Drives the mission's Mission Map node kind (see {@link MissionMapNodeKind});
 * `coreUpgrade` is a battle-less node offering Training and core research picks.
 */
export type MissionType = 'battle' | 'story' | 'boss' | 'campsite' | 'coreUpgrade';

/**
 * Every kind of Mission Map node. Each has one icon, colour theme and display name, kept in
 * `MISSION_MAP_NODE_THEMES` (`ui/components/CharacterEditor/MissionMap/missionMapNodeThemes.ts`);
 * use these kinds (not ad-hoc colours or icons) wherever a node, its tooltip or a divider is drawn.
 *
 * - `combat`: a battle mission (swords, red).
 * - `story`: a story mission (scroll, blue).
 * - `boss`: a boss battle (skull, rose gradient).
 * - `campsite`: rest and research (tent, amber).
 * - `coreUpgrade`: Training and core research picks, no battle (arrow over a sphere, teal).
 * - `sideQuest`: an optional single-mission quest or side mission (swords, dark red).
 * - `questChain`: a side quest of several missions in a row (winding route, dark red).
 * - `questBoard`: a bank of optional quests to pick from (flag, dark red).
 * - `optionalQuest`: an optional detour off the main path (swords, side-quest purple, as the Side Quest boxes).
 *   Never picked automatically: a quest bank opts in with `mapNodeKind`.
 * - `optionalActivity`: an optional detour that is not a battle, e.g. a minigame ("?", side-quest purple).
 *   Never picked automatically: a mission or quest bank opts in with `mapNodeKind`.
 */
export type MissionMapNodeKind =
    | 'combat'
    | 'story'
    | 'boss'
    | 'campsite'
    | 'coreUpgrade'
    | 'sideQuest'
    | 'questChain'
    | 'questBoard'
    | 'optionalQuest'
    | 'optionalActivity';

/** Set on a mission def so non-admins cannot select or host it from the map. */
export const MISSION_MAP_DISABLED = true;

/** Full battle configuration for a mission. */
export interface MissionBattleConfig {
    /** Mission ID (matches selectedMissionId in game state). */
    missionId: string;
    /** Campaign ID this mission belongs to (for character allowlist: same campaign). */
    campaignId?: string;
    /** Display name. */
    name: string;
    /** AI controller for enemy units. Omitted or 'legacy' uses LegacyAIController. */
    aiController?: AIControllerId;
    /** List of enemies to spawn at battle start. */
    enemies: EnemySpawnDef[];
    /** Level events: spawn waves, victory checks, etc. */
    levelEvents?: LevelEvent[];
    /** Mission triggers: "when event, if conditions, do actions" (see `game/triggers/`). */
    triggers?: TriggerDef[];
    /** Optional battle objectives (ObjectivePanel); state is checkpointed. */
    battleObjectives?: BattleObjectiveDef[];
    /**
     * Set `false` to skip the centred objectives popover shown at mission start.
     * Objective-change and victory animations are unaffected. Defaults to enabled.
     */
    objectivesIntro?: boolean;
    /**
     * Fraction (0..1) of max Hunger every player starts this mission with, overriding the character's own
     * starting fraction. `0` = start at 0% food. Omit to use the character's Hunger as usual.
     */
    startingHungerFraction?: number;
    /**
     * Optional mission-local layout (destination tiles + spawn slot). When set, `createTerrain`
     * may be omitted — {@link BaseMissionDef} composes from this via `composeMissionMap`.
     */
    mapLayout?: MissionMapLayout;
    /**
     * Pin the spawn/home segment for layout missions. When omitted, {@link resolveHomeSegmentId}
     * picks from campaign research / progress.
     */
    spawnSegmentId?: string;
    /** Shared lobby context for resolving the home/spawn tile. */
    createTerrain: (ctx?: {
        researchTrees?: Record<string, string[]>;
        missionResults?: MissionResult[];
    }) => TerrainGrid;
    /** Optional special tiles (Campfire, Crystal, etc.) placed on the map. */
    specialTiles?: SpecialTilePlacement[];
    /** Optional map doodads (flavour pictures, e.g. a kennel cage) on mission-global cells. */
    doodads?: import('../game/managers/DoodadManager').DoodadPlacement[];
    /**
     * Optional grid-based player spawn points.
     * When provided, players spawn at the index derived from their playerId.
     */
    playerSpawnPoints?: PlayerSpawnPoint[];
    /** Optional pre-mission story (visual novel segment before battle). */
    preMissionStory?: PreMissionStoryDef;
    /**
     * Optional background image URL for the “gather your party” wait screen (after the last story step).
     * When omitted, the client uses the default bundled art (`assets/story/gather_party.png`).
     */
    gatherPartyBackgroundImage?: string;
    /** Optional post-mission story (after victory, before victory screen). */
    postMissionStory?: PostMissionStoryDef;
    /**
     * When a post-mission `choice` phrase uses empty or placeholder `options`, the client calls this
     * to build the rows (equipment- or research-dependent rewards). Omit when all options are static.
     */
    getPostMissionChoiceOptions?: (
        params: PostMissionChoiceResolveParams
    ) => StoryChoiceOptionRow[] | null;
    /**
     * If true, this mission skips the battle phase entirely.
     * Host advances directly into post_mission_story (when present).
     */
    skipBattle?: boolean;
    /**
     * A singleplayer minigame played in place of the battle (`minigames/`). The battle phase shows it
     * instead of the battle; each player plays their own copy, and pressing Next records their victory
     * with `rewardPerPoint` x their score (capped at the minigame's max score) added to `completionRewards`.
     */
    minigame?: import('../minigames/minigameTypes').MinigameDef;
    /**
     * If true, the Prepare screen readies each player automatically as soon as they have a
     * character, so the lobby moves straight on (e.g. campsites: nothing to prepare, the
     * upgrades come in the post-mission story).
     */
    skipPrepareScreen?: boolean;
    /** Optional in-battle story segments (types only; no runtime yet). */
    inBattleStories?: InBattleStoryDef[];
    /** If true, apply global and source-based light level (darkness overlay, enemy visibility). Default true. */
    lightLevelEnabled?: boolean;
    /** Global light level (integer). 0 = baseline; negative = darker. Default 0. */
    globalLightLevel?: number;
    /** Optional allowlist: character must have at least one of these traits to be used. */
    allowedTraits?: string[];
    /** Optional denylist: character must not have any of these traits to be used. */
    disallowedTraits?: string[];
    /** World width in pixels (e.g. terrain columns × cell size). */
    worldWidth: number;
    /** World height in pixels (e.g. terrain rows × cell size). */
    worldHeight: number;
    /**
     * Granted when the battle starts (not on victory). `knowledgeKeys` are added to every player's
     * engine knowledge for this battle (so the mechanic works from the first tick) and each client
     * records its own grant on its account (`POST /api/account/battle-start-knowledge`; the server only
     * accepts keys in `BattleKnowledge::START_GRANTABLE_KEYS`). Idempotent.
     */
    startRewards?: {
        knowledgeKeys?: string[];
    };
    /** Rewards granted automatically on mission victory. */
    completionRewards?: {
        knowledgeKeys?: string[];
        resourceDelta?: Partial<Record<CampaignResourceKey, number>>;
        /** Darkness Upgrade node ids (tree `darkness_upgrades`) granted to each rewarded player's campaign. */
        darknessUpgradeIds?: string[];
        /**
         * Unlocks every item of the given slot + tier belonging to this mission's `campaignId`
         * (see `ItemDef.tier` / `campaignIds`), added to the mission result `itemIds`.
         */
        unlockItemTiers?: UnlockItemTierReward[];
    };
    /** World modifiers active for this mission (merged with builtins and story sources at load time). */
    worldModifiers?: WorldModifierDef[];
    /**
     * Directors (`game/directors/`): serialized per-tick controllers that coordinate a set of units, e.g. the
     * `chessBoard` director that plays the board pieces standing on a board. Created after the units spawn.
     */
    directors?: DirectorConfig[];
    /**
     * Optional NPC groups players with CONTROL_NPCS permission may control instead of a hero.
     * Character select shows one card per entry; selection is `control_enemy:<groupId>`.
     */
    playerControl?: PlayerControlDef[];
    /**
     * Challenge rating for random quest slot matching (e.g. random_story bags).
     * Omit on missions that should not enter random pools.
     */
    challengeRating?: number;
    /** Content tags for filters (e.g. `location:plains`). */
    tags?: string[];
    /**
     * When true, this mission may be selected by `random_story` slot resolvers
     * (still must match challengeRating / tags params).
     */
    randomStoryPool?: boolean;
    /**
     * When true, non-admins cannot select or host this mission from the Mission Map
     * or the Campaign Summary. Admins can still select and start it.
     */
    disabled?: boolean;
}

/** Storyline flow edge: fromMissionId + result unlocks toMissionId. */
export interface StorylineFlowEdge {
    fromMissionId: string;
    result: string;
    toMissionId: string;
    /** When true, this edge leads to an optional side mission that players can skip. */
    isSideMission?: boolean;
    /**
     * When set, the edge also requires that quest slot bank's `requiredClears`
     * victory placements before `toMissionId` unlocks (see unlock.ts).
     */
    requiresQuestBankId?: string;
    /**
     * By default any one met edge unlocks `toMissionId`. When true, every `requiresAll` edge into that
     * mission must be met before they unlock it (set it on each of them).
     */
    requiresAll?: boolean;
}

/** An ordered stage within a campaign. The first chapter is always unlocked. */
export interface CampaignChapterDef {
    id: string;
    /** Roman numeral shown on the chapter button, e.g. 'I', 'II', 'III'. */
    numeral: string;
    /** Longer name for tooltip / aria-label (optional). */
    title?: string;
    /** Design notes for this chapter (e.g. which research tier its campsites grant). Not shown to players. */
    description?: string;
    /**
     * Mission ids in this chapter, in story order (one branch at a time). The Mission Overview lists
     * them in this order, with each quest bank's quests after the mission that unlocks the bank.
     */
    missionIds: string[];
    /** Quest slot bank ids shown on this chapter's Mission Map canvas. */
    questBankIds?: string[];
    /**
     * Chapter unlocks once this mission has a victory result.
     * Omit on the first chapter (always unlocked).
     */
    unlockAfterMissionId?: string;
    /**
     * Admins may skip this chapter from the Mission Map: a wizard asks for each story choice,
     * then records every mission as a victory (see `chapterSkip.ts`).
     */
    adminSkippable?: boolean;
    /**
     * Visible and playable only for admins (e.g. a holding ground for unused missions). Filtered out
     * in one place, `getCampaignChapters(storyline, { isAdmin })` (unlock.ts); for admins these
     * chapters sort FIRST, are always unlocked, and never count as the player's current chapter.
     * Never skippable (`isChapterSkippable`). Missions here must not be targets of storyline edges.
     */
    adminOnly?: boolean;
    /** Horizontal section dividers drawn across this chapter's Mission Map (e.g. above side quests). */
    mapDividers?: CampaignMapDividerDef[];
    /** Labelled boxes drawn on this chapter's Mission Map around a group of nodes (e.g. side quests). */
    mapRegions?: CampaignMapRegionDef[];
    /** Picture drawn under this chapter's Mission Map dividers, edges and nodes. */
    mapBackground?: CampaignMapBackgroundDef;
    /** Fog of war over the background: only completed and next-up nodes are shown (default none). */
    mapFog?: CampaignMapFogDef;
    /**
     * What stands behind this chapter's story segments and Prepare screen where they would show the
     * campfire (default: the campfire). `missionMap`: this map, with the current mission ringed.
     */
    storyBackdrop?: 'missionMap';
    /**
     * How the victory popover offers the next mission after a win in this chapter (default: one
     * Continue, to the mission on the first victory edge). `missionMap`: this chapter's map, with every
     * mission the party can play next marked to pick from, for chapters that branch (built by
     * `ui/components/victoryPopover/VictoryMapPicker.tsx`).
     */
    victoryNextPicker?: 'missionMap';
    /**
     * Fraction of the panel width this chapter's Mission Map renders at (default 1, full width).
     * Below 1, the castle (or other picture) and its nodes shrink together and the map is centered.
     */
    mapScale?: number;
}

/**
 * Mission Map background drawn from registered map segments: the block of world-grid addresses
 * `col0..col0+cols-1` x `row0..row0+rows-1`, one `tilePx` square per segment, with the top-left of
 * `(col0, row0)` at map-space `(originX, originY)`. Addresses with no registered segment draw nothing.
 * Built by `ui/components/CharacterEditor/MissionMap/segmentGridBackground.ts`.
 */
export interface SegmentGridMapBackgroundDef {
    kind: 'segmentGrid';
    col0: number;
    row0: number;
    cols: number;
    rows: number;
    tilePx: number;
    originX: number;
    originY: number;
    /** Group opacity of the whole background (default `SEGMENT_GRID_BACKGROUND_DEFAULT_OPACITY`). */
    opacity?: number;
}

/** Every Mission Map background kind (only segment grids so far). */
export type CampaignMapBackgroundDef = SegmentGridMapBackgroundDef;

/** A rectangle in map space (same coordinate space as `mapPosition`). */
export interface CampaignMapRect {
    x: number;
    y: number;
    width: number;
    height: number;
}

/**
 * Mission Map fog of war. It dims the chapter background and hides every node that is neither
 * completed nor up next; the rest clear the fog around themselves. Admins can switch it off.
 * Rules: `ui/components/CharacterEditor/MissionMap/missionMapFog.ts`.
 */
export interface CampaignMapFogDef {
    /** Fog colour (default near-black). */
    color?: string;
    /** Below 1, so the background's rough shape shows through (default `MISSION_MAP_FOG_DEFAULT_OPACITY`). */
    opacity?: number;
    /** Blur of the cleared areas' edges, in map px. */
    edgeSoftness?: number;
    /** Side of the square a node with no `revealAreas` entry clears around itself, in map px. */
    defaultRevealSize: number;
    /** Node keys shown, and their areas cleared, whatever the progress (e.g. the chapter's first node). */
    alwaysRevealed?: string[];
    /** Areas each node clears, keyed by mission id or `questBank:<id>`. */
    revealAreas?: Record<string, CampaignMapRect[]>;
}

/** A full-width rule on the Mission Map, with an optional small subheader beneath it. */
export interface CampaignMapDividerDef {
    /** Map-space y of the rule (same coordinate space as `mapPosition`). */
    y: number;
    /** Subheader shown just under the rule, left-aligned. */
    label?: string;
    /** Colour the rule and subheader with this node kind's theme, e.g. `combat` (default: side-quest purple). */
    nodeKind?: MissionMapNodeKind;
}

/** A labelled rectangle on the Mission Map, drawn under the nodes it groups. */
export interface CampaignMapRegionDef {
    /** Map-space top-left corner and size (same coordinate space as `mapPosition`). */
    x: number;
    y: number;
    width: number;
    height: number;
    /** Small label inside the box's top-left corner. */
    label?: string;
    /** Colour the border and label with this node kind's theme, e.g. `combat` (default: side-quest purple). */
    nodeKind?: MissionMapNodeKind;
}

/** Storyline definition for campaign UI and unlock logic. */
export interface StorylineDef {
    id: string;
    title: string;
    startMissionId: string;
    edges?: StorylineFlowEdge[];
    /** Campaign map quest banks (filters + required clears). */
    questSlotBanks?: QuestSlotBank[];
    /** Ordered chapters. When present, the Mission Map shows one chapter at a time. */
    chapters?: CampaignChapterDef[];
}
