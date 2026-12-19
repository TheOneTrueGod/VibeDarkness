/**
 * Shared frontend types for lobby, players, and API payloads
 */
import type { CAMPAIGN_RESOURCE_DEFS } from './campaignResources';
import type { BattleOrder } from './games/minion_battles/game/types';
import type { MissionVictoryRecord } from './games/minion_battles/storylines/missionVictoryRecord';
import type { ResearchNodeLevels, ResearchNodeSources } from './researchTrees/types';
import type { LobbySettingsSnapshot } from './lobbySettings/lobbySettings';
import type {
    DarknessStrengthAdminOverride,
    DarknessStrengthInstance,
} from './darknessStrength/types';

export interface LobbyState {
    id: string;
    name: string;
}

export interface PlayerState {
    id: string;
    name: string;
    color: string;
    isHost?: boolean;
    isConnected?: boolean;
}

/** Account roles; mirrors `PlayerAccount::KNOWN_ROLES`. `manager` sees some admin screens (see `permissions.ts`). */
export type AccountRole = 'user' | 'dm' | 'manager' | 'admin';

export interface AccountState {
    id: number;
    name: string;
    role: AccountRole;
    fire: number;
    water: number;
    earth: number;
    air: number;
    recentLobbies?: string[];
    campaignIds?: string[];
    inventoryItemIds?: string[];
    knowledge?: Record<string, Record<string, unknown>>;
    /** Unix timestamp when emergency recovery expires, null/undefined if not active */
    emergencyRecoveryExpiresAt?: number | null;
    /** Unix timestamp of the last sign-in or session resume; null when never recorded. */
    lastLoginAt?: number | null;
    /** Admin-only: a player the admins are tracking (Campaign Summary). */
    adminFavorite?: boolean;
    /** Admin-only: the character admins track for this player (Campaign Summary). */
    adminFavoriteCharacterId?: string | null;
    /** Admin Players list only: preview of the tracked character. */
    adminFavoriteCharacter?: { id: string; name: string; portraitId: string } | null;
    /** Player preferences that follow the account (`AccountPreferences.php`), e.g. `abilityTooltipComplexity`. */
    preferences?: Record<string, string>;
}

export interface CampaignCharacter {
    id: string;
    name: string;
    characterId: string;
}

export interface MissionResearchRewardEntry {
    treeId: string;
    nodeId: string;
}

export interface MissionResult {
    missionId: string;
    result: string;
    timestamp?: number;
    /** Mission reward deltas; summed with campaign.resources for effective display. */
    resourceDelta?: Partial<Record<CampaignResourceKey, number>>;
    /** Optional item card reward ids granted for the mission result. */
    itemCardIds?: string[];
    /** Optional single item reward id for compatibility with older payload shapes. */
    itemId?: string;
    /** Optional generic item id array for compatibility with alternate payload shapes. */
    itemIds?: string[];
    /** Canonical research reward ids (`treeId+nodeId`). */
    researchRewardIds?: string[];
    /**
     * Optional research nodes awarded by this mission result.
     * Duplicate `{ treeId, nodeId }` entries are allowed.
     */
    researchRewards?: MissionResearchRewardEntry[];
    /** Set to true when an admin manually granted this result rather than it being earned in-game. */
    adminGranted?: boolean;
    /** Player completed this mission controlling NPCs instead of their own character. */
    controlledNpcs?: boolean;
    /** HP the match-end Hunger cost restored to the character (victory only; omitted when 0). */
    healthRestored?: number;
    /** What the victory popover showed for this win (victory only); rebuilds the popover after a reload. */
    victory?: MissionVictoryRecord;
    /**
     * The mission's optional (side) objectives and whether each was completed (victory only; omitted when
     * the mission has none). Once completed, a later win that misses it keeps it completed.
     */
    optionalObjectives?: MissionOptionalObjectiveResult[];
}

/** One optional objective on a mission result. */
export interface MissionOptionalObjectiveResult {
    id: string;
    completed: boolean;
}

/** Resource keys come from the `CAMPAIGN_RESOURCE_DEFS` table in `campaignResources.ts`. */
export type CampaignResourceKey = (typeof CAMPAIGN_RESOURCE_DEFS)[number]['key'];

/** Campaign resource totals. `hunger` is a signed delta (negative = lost to wounds + missing HP, positive = recovered). */
export type CampaignResources = Record<CampaignResourceKey, number>;

/** Stub campaign region entry (lord domains later). */
export interface CampaignRegionState {
    activeDomainPackageIds?: string[];
}

/**
 * Player-level darkness upgrades (admin-granted global modifiers). Same shapes as character research,
 * but stored on the campaign rather than on a `CampaignCharacter`.
 */
export interface DarknessUpgradesState {
    researchTrees: Record<string, string[]>;
    researchNodeLevels: ResearchNodeLevels;
    researchNodeSources: ResearchNodeSources;
    /**
     * nodeId -> missionId the upgrade was earned from. The upgrade is only active for characters who
     * have completed that mission; nodes without an entry (e.g. admin grants) are always active.
     */
    sourceMissions?: Record<string, string>;
    /**
     * Node ids the player last chose to apply on missions (auto-applied when hosting). Absent = every
     * owned upgrade is selected; upgrades earned later are not in a stored list until the player opts in.
     */
    selectedNodeIds?: string[];
}

/** Default for legacy saves without `darknessUpgrades`. */
export const EMPTY_DARKNESS_UPGRADES: DarknessUpgradesState = {
    researchTrees: {},
    researchNodeLevels: {},
    researchNodeSources: {},
};

export interface CampaignState {
    id: string;
    name: string;
    campaignCharacters: CampaignCharacter[];
    missionResults: MissionResult[];
    resources: CampaignResources;
    /** Active DarknessStrength crumbs; API defaults to `[]` when absent on disk. */
    darknessStrengthInstances: DarknessStrengthInstance[];
    /** Admin force enable/disable keyed by packageId; API defaults to `{}`. */
    adminDarknessStrengthOverrides?: Record<string, DarknessStrengthAdminOverride>;
    /** Region stub map; API defaults to `{}`. */
    regions?: Record<string, CampaignRegionState>;
    /**
     * Darkness upgrades owned by this campaign's player. Lives on CampaignState (the same owner level
     * as `campaignCharacters`, not on a character); defaults to EMPTY_DARKNESS_UPGRADES when absent.
     */
    darknessUpgrades?: DarknessUpgradesState;
    /**
     * Campaign-level equipment unlocks (deduplicated item ids). Grown by mission-result `itemIds`
     * and story `equip_item`; defaults to `[]` when absent (legacy saves).
     */
    unlockedItemIds?: string[];
}

/** Info pushed from a game component into the lobby sidebar. */
export interface GameSidebarInfo {
    /** Battle objectives (Minion Battles); shown as a todo-style list in the sidebar. */
    objectives: import('./games/minion_battles/ui/components/ObjectivePanel').ObjectivePanelRow[];
}

export interface GameStatePayload {
    lobbyState?: string;
    /** Unique game instance id (for save file and API) */
    gameId?: string | null;
    /** Game type id (e.g. minion_battles) used to load the game UI module */
    gameType?: string | null;
    /** Game-specific state (when in game); contents of game save file */
    game?: Record<string, unknown>;
    /** Newest per-lobby settings snapshot (see lobbySettings/lobbySettings.ts). */
    lobbySettings?: LobbySettingsSnapshot;
    players: Record<string, PlayerState>;
    clicks: Record<string, { playerId: string; playerName: string; color: string; x: number; y: number }>;
}

export interface PollMessagePayload {
    messageId?: number;
    type: string;
    data: Record<string, unknown>;
}

/** Minimal game state from GET /games/{id}/minimal - for sync verification during battle */
export interface MinimalStateResult {
    gameTick: number | null;
    synchash: string | null;
    orders: Array<{ gameTick: number; order: Record<string, unknown> }>;
}

export interface HeartbeatResponse {
    /** Server storage activity stamp (max mtime of snapshots, orders, fingerprints). */
    heartbeatSeq?: number | null;
    /** Wire name for authoritative last completed simulation tick (= human-facing `serverTick`). */
    hostTick: number | null;
    hostFingerprint: string | null;
    /** Doc alias: same as `hostTick` / `hostFingerprint`. */
    latestServerGameTick?: number | null;
    latestServerGameHash?: string | null;
    /** Legacy client query echo: hash at `gameTick` when `gameTick` query param set. */
    gameTick?: number | null;
    gameHash?: string | null;
    /**
     * Dual fingerprint echo (preferred): what the client asked about via `?gameTick=N`.
     * - `requestedGameTick`: echoes the numeric tick the client sent (null when 'latest' / non-numeric / unset).
     * - `requestedGameHash`: fingerprint at that tick from `fingerprints.jsonl`, or null when no row.
     * - `requestedGamePaused`: `paused` flag at that tick, or null when no row.
     * Authoritative latest tail stays in `hostTick` / `hostFingerprint` / `hostPaused`.
     */
    requestedGameTick?: number | null;
    requestedGameHash?: string | null;
    requestedGamePaused?: boolean | null;
    pendingOrders?: BattleOrderRecord[];
    appliedOrdersAtTick?: { atTick: number | null; orders: BattleOrderRecord[] };
    /**
     * Present only when the client sent `includePastApplied=1` with numeric `?gameTick=N`.
     * Applied rows for `atTick >= N + 1` through the applied log (same shape as `appliedOrders`
     * on `GET …/orders` for that range). Empty array when `N >= hostTick`.
     */
    pastAppliedActions?: BattleOrderRecord[] | null;
    /** `paused` from fingerprints.jsonl for `hostTick` (false when unknown / no row). */
    hostPaused?: boolean | null;
    ordersTipTick: number | null;
    /** Monotonic-ish count of order rows — advances when append wins even if atTick repeats. */
    ordersRecordCount?: number | null;
    /**
     * Parallel order batch (`waitingForOrders.atTick`), only while paused waiting on waiters.
     * Same value as `pausedAtTick` when both are present (backward-compatible alias).
     */
    orderBatchAtTick?: number | null;
    /**
     * When non-null during a parallel pause, same as `orderBatchAtTick` (batch tick for submitted orders).
     * Not the checkpoint envelope tick.
     */
    pausedAtTick: number | null;
    expectingFromPlayerIds: string[] | null;
    initialFingerprint: string | null;
    /**
     * Max tick in `fingerprints.jsonl` (unclamped). May exceed `hostTick` while snapshot
     * `waitingForOrders.atTick` still lags; see `BattleStorage::resolveLastCompletedTickAndFingerprint`.
     */
    fingerprintTailTick?: number | null;
    fingerprintTailFingerprint?: string | null;
}

export interface BattleOrderRecord {
    atTick: number;
    playerId: string;
    order: BattleOrder;
    idHash: string;
    pendingLineId?: string;
    finalized?: boolean;
    basisFingerprint?: string;
}

