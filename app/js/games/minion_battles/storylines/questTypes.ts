/**
 * Quest system types: QuestDef, slots, Quest Character / Campaign Rewards, run + result stubs.
 *
 * Vocabulary (locked):
 * - Campaign Character — persistent template
 * - Quest Character — run sheet cloned at prep (`questCharacter` on QuestRunState)
 * - Quest Rewards — power that applies only to the Quest Character for this run
 * - Campaign Rewards — meta grants queued during the run; applied on quest clear
 */

import type { CampaignResourceKey } from '../../../types';
import type { LocationCardModification } from './locationCards';
import type { TemporaryBuff } from './temporaryBuffs';
import type { MissionMapNodeKind } from './types';

/** Campaign map gate: N required quest clears matching filters. */
export type QuestSlotBank = {
    id: string;
    /** Player-facing bank title on the Mission Map / quest panel. */
    title?: string;
    /** Unlocks when this mission (or prior bank) has victory — wire via storyline graph. */
    unlockAfterMissionId?: string;
    /** Unlocks when this bank's requiredClears are satisfied. */
    unlockAfterQuestBankId?: string;
    requiredClears: number;
    filters: QuestEligibilityFilters;
    /** Optional: max simultaneous assigned slots shown in the bank UI. */
    displaySlotCount?: number;
    /** Position on the Mission Map canvas (pixels). */
    mapPosition?: { x: number; y: number };
    /** When true, render like a side-mission node (dashed edge, side-quest label). */
    isSideQuest?: boolean;
    /**
     * Map node kind (icon and colours) for this bank. Unset: picked from the bank's shape (a board of quests, a
     * chain of missions, or a single side quest; see `questBankNodeKind`).
     */
    mapNodeKind?: MissionMapNodeKind;
    /**
     * When set, this map node is that specific quest (not a multi-quest picker).
     * Eligibility and join-fill match this id instead of `filters`.
     */
    questDefId?: string;
};

export type QuestEligibilityFilters = {
    tags?: string[];
    regionIds?: string[];
    excludeQuestDefIds?: string[];
};

export type MissionSlotSpec =
    | { kind: 'fixed'; missionId: string }
    | { kind: 'random_battle'; params: RandomBattleSlotParams }
    | { kind: 'random_story'; params: RandomStorySlotParams }
    | { kind: 'location_encounter'; fallback?: RandomStorySlotParams };

/** Params only — resolvers implemented later. */
export type RandomBattleSlotParams = {
    biome?: string;
    challengeRating?: number;
    tags?: string[];
};

export type RandomStorySlotParams = {
    outcomeBias?: 'beneficial' | 'neutral' | 'harmful';
    /** Inclusive lower bound for mission `challengeRating`. */
    challengeRatingMin?: number;
    /** Inclusive upper bound for mission `challengeRating`. */
    challengeRatingMax?: number;
    /** Skill bags etc. — shape left open for later. */
    skillRequirements?: { skillId: string; minLevel: number }[];
    /** All listed tags must be present on the candidate mission. */
    tags?: string[];
};

export type QuestDef = {
    id: string;
    title: string;
    /** Storyline / content id (e.g. world_of_darkness). */
    campaignId: string;
    tags?: string[];
    /** Optional map regions for QuestSlotBank filter matching. */
    regionIds?: string[];
    slots: MissionSlotSpec[];
    /** Player-facing map tooltip copy. */
    description?: string;
    /** When true, the map node is grayed out and non-admins cannot start this quest. */
    disabled?: boolean;
    /** Static background filling the Quest Prep center slot (falls back to the campfire). */
    prepBackgroundImage?: string;
    /** Campaign Rewards applied on quest clear (plus any queued Campaign Rewards from in-run picks). */
    completionRewards?: {
        resourceDelta?: Partial<Record<CampaignResourceKey, number>>;
        unlockItemIds?: string[];
        knowledgeKeys?: string[];
        locationCardIds?: number[];
    };
};

/**
 * Quest Character: frozen entry loadout + quest-only progression for one attempt.
 * Quest Rewards mutate this sheet; Campaign Rewards are queued here until quest clear.
 */
export type QuestPartyRosterEntry = {
    playerName: string;
    characterId: string;
};

export type QuestCharacter = {
    sourceCharacterId: string;
    equipment: string[];
    /**
     * Primary Quest Prep ability slot picks (not attached/bundle companions).
     * Empty until prep is finalized; battles expand attachments from these IDs.
     */
    selectedAbilityIds: string[];
    /** Campaign Rewards queued during the run; applied only on quest clear. */
    campaignRewards?: CampaignReward[];
    /** Quest Rewards: stat buffs that apply to every later battle of this run. */
    temporaryBuffs?: TemporaryBuff[];
};

export type CampaignReward = {
    source: 'draft_pick' | 'story' | 'other';
    resourceDelta?: Partial<Record<CampaignResourceKey, number>>;
    unlockItemIds?: string[];
    itemCardIds?: string[];
    researchRewardIds?: string[];
    locationCardIds?: number[];
};

export type ResolvedMissionRef =
    | { kind: 'fixed'; missionId: string }
    | { kind: 'generated'; missionId: string; generatorId: string; seed: number; params: unknown; locationCardInstanceId?: string; locationCard?: { locationCardId: number; instanceId: string; modifications: LocationCardModification[] } };

export type QuestRunStatus = 'prep' | 'active' | 'completed' | 'abandoned';

/** In-progress (or prep) quest attempt. Campaign Character stores many via `activeQuestRuns`. */
export type QuestRunState = {
    runId: string;
    questDefId: string;
    runSeed: number;
    status: QuestRunStatus;
    currentSlotIndex: number;
    resolvedSlots: ResolvedMissionRef[];
    /** Quest Character for this run (not Campaign Character). */
    questCharacter: QuestCharacter;
    /** Bank id if started from a map bank; null if optional/side. */
    assignedBankId?: string | null;
    /**
     * Party locked at end of Quest Prep (first mission). Later quest-line lobbies
     * stamp `requiredPlayers` from this roster.
     */
    partyRoster?: QuestPartyRosterEntry[];
};

export type QuestResultPlacement = 'bank' | 'optional';

export type QuestResult = {
    questDefId: string;
    /** Defeat is per-mission, not quest-terminal unless added later. */
    result: 'victory' | 'abandoned';
    timestamp?: number;
    resourceDelta?: Partial<Record<CampaignResourceKey, number>>;
    unlockItemIds?: string[];
    researchRewardIds?: string[];
    locationCardIds?: number[];
    /** How it landed on the player's map. */
    placement?: QuestResultPlacement;
    bankId?: string;
    adminGranted?: boolean;
    /**
     * True after Campaign Rewards grants were applied via campaign/character grant paths.
     * Guards remount/poll from double-applying knowledge / resource grants.
     */
    campaignRewardsApplied?: boolean;
};
