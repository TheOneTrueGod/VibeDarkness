/**
 * Compute unlocked and completed missions from campaign progress and storyline def.
 * Also: quest slot bank unlock / eligibility / join-fill placement helpers.
 */

import type { CampaignChapterDef, StorylineDef, StorylineFlowEdge } from './types';
import type { MissionResult } from '../../../types';
import { getQuestDef, listQuestsForCampaign } from './questRegistry';
import type {
    QuestDef,
    QuestEligibilityFilters,
    QuestResult,
    QuestResultPlacement,
    QuestSlotBank,
} from './questTypes';

/** One entry per mission id — keeps the newest by optional timestamp (handles legacy duplicate rows). */
export function latestMissionResultsOnly(missionResults: MissionResult[]): MissionResult[] {
    const map = new Map<string, MissionResult>();
    for (const r of missionResults) {
        const existing = map.get(r.missionId);
        if (!existing) {
            map.set(r.missionId, r);
            continue;
        }
        const existingTs = (existing as { timestamp?: number }).timestamp ?? 0;
        const nextTs = (r as { timestamp?: number }).timestamp ?? 0;
        if (nextTs >= existingTs) {
            map.set(r.missionId, r);
        }
    }
    return [...map.values()];
}

/** Mission is completed if it appears in campaign missionResults. */
export function isMissionCompleted(missionId: string, missionResults: MissionResult[]): boolean {
    return latestMissionResultsOnly(missionResults).some((r) => r.missionId === missionId);
}

/** Mission has a victory (non-defeat) result. */
export function hasVictoryResult(missionId: string, missionResults: MissionResult[]): boolean {
    return latestMissionResultsOnly(missionResults).some((r) => r.missionId === missionId && r.result !== 'defeat');
}

/** Player-facing copy when a disabled mission cannot be selected. */
export const MISSION_DISABLED_PLAYER_NOTICE = 'This mission is currently unavailable.';

/** True when the mission def is marked disabled for non-admin map/select. */
export function isMissionDisabled(def: { disabled?: boolean } | undefined | null): boolean {
    return def?.disabled === true;
}

/** True when the quest def is marked disabled for non-admin map/select. */
export function isQuestDisabled(def: { disabled?: boolean } | undefined | null): boolean {
    return def?.disabled === true;
}

/**
 * Whether a player can select or host a mission from the map.
 * Admins bypass lock and disabled. Non-admins need the mission unlocked and not disabled.
 */
export function canPlayerSelectMission(params: {
    isAdmin: boolean;
    isUnlocked: boolean;
    isDisabled: boolean;
}): boolean {
    if (params.isAdmin) return true;
    return params.isUnlocked && !params.isDisabled;
}

/**
 * Whether a player can open a mission node's tooltip.
 * Admins always; non-admins need it unlocked (disabled nodes are still viewable).
 */
export function canPlayerViewMission(params: {
    isAdmin: boolean;
    isUnlocked: boolean;
}): boolean {
    if (params.isAdmin) return true;
    return params.isUnlocked;
}

/** Viewer context for chapter visibility. Omitted / `isAdmin: false` hides `adminOnly` chapters. */
export interface ChapterViewOptions {
    isAdmin?: boolean;
}

/**
 * The single place chapter visibility is decided. Non-admins get the player chapters in declared
 * order; admins additionally get every `adminOnly` chapter, placed FIRST (declared order kept
 * within each group). All index-based helpers below take indexes into this list.
 */
export function getCampaignChapters(
    storyline: StorylineDef,
    options: ChapterViewOptions = {},
): CampaignChapterDef[] {
    const all = storyline.chapters ?? [];
    const player = all.filter((c) => !c.adminOnly);
    if (!options.isAdmin) return player;
    return [...all.filter((c) => c.adminOnly), ...player];
}

/**
 * Admin-only chapters are always unlocked (and only ever listed for admins). Otherwise the first
 * player chapter, or any chapter without `unlockAfterMissionId`, is always unlocked; others need
 * that victory. `index` is an index into `getCampaignChapters` for the same viewer.
 */
export function isChapterUnlocked(
    chapter: CampaignChapterDef,
    index: number,
    missionResults: MissionResult[],
): boolean {
    if (chapter.adminOnly) return true;
    if (index === 0 || !chapter.unlockAfterMissionId) return true;
    return hasVictoryResult(chapter.unlockAfterMissionId, missionResults);
}

/**
 * Highest 0-based index (into `getCampaignChapters` for this viewer) of an unlocked PLAYER chapter.
 * Admin-only chapters never count, so the Mission Map defaults to the player's current chapter.
 * Returns the first player chapter's index (0, or 1 for an admin with Chapter 0) when none unlock.
 */
export function getHighestUnlockedChapterIndex(
    storyline: StorylineDef,
    missionResults: MissionResult[],
    options: ChapterViewOptions = {},
): number {
    const chapters = getCampaignChapters(storyline, options);
    const firstPlayer = Math.max(0, chapters.findIndex((c) => !c.adminOnly));
    let highest = firstPlayer;
    for (let i = firstPlayer; i < chapters.length; i++) {
        if (chapters[i].adminOnly) continue;
        if (isChapterUnlocked(chapters[i], i, missionResults)) highest = i;
    }
    return highest;
}

/**
 * Missions next in line after a result: the target of every edge whose result (and quest bank gate) is
 * met. `requiresAll` edges count only once every such edge into the same target is met. Ignores chapter
 * locks, which {@link getUnlockedMissionIds} applies on top.
 */
export function getMissionIdsFollowingResults(
    storyline: StorylineDef,
    missionResults: MissionResult[],
    questResults: QuestResult[] = [],
): Set<string> {
    const following = new Set<string>();
    const edges = storyline.edges ?? [];
    const latest = latestMissionResultsOnly(missionResults);
    const isMet = (edge: StorylineFlowEdge): boolean => {
        if (!latest.some((r) => r.missionId === edge.fromMissionId && r.result === edge.result)) return false;
        if (!edge.requiresQuestBankId) return true;
        const bank = (storyline.questSlotBanks ?? []).find((b) => b.id === edge.requiresQuestBankId);
        return bank != null && isQuestBankRequiredClearsSatisfied(bank, questResults);
    };
    for (const edge of edges) {
        const needed = edge.requiresAll
            ? edges.filter((e) => e.requiresAll && e.toMissionId === edge.toMissionId)
            : [edge];
        if (needed.every(isMet)) following.add(edge.toMissionId);
    }
    return following;
}

/**
 * Return set of mission IDs that are unlocked for this storyline given campaign missionResults.
 * Unlocked = start mission + any toMissionId where fromMissionId has a matching result.
 * Edges with `requiresQuestBankId` also need that bank's requiredClears satisfied (via questResults).
 * `requiresAll` edges into one mission must all be met.
 *
 * When the storyline defines `chapters`, unlock is additionally gated by chapter: an unlocked
 * chapter's "entry" missions (no incoming edge from the same chapter) become available, and any
 * mission belonging to a still-locked chapter is removed.
 */
export function getUnlockedMissionIds(
    storyline: StorylineDef,
    missionResults: MissionResult[],
    questResults: QuestResult[] = [],
    options: ChapterViewOptions = {},
): Set<string> {
    const unlocked = new Set<string>();
    unlocked.add(storyline.startMissionId);

    const edges = storyline.edges ?? [];
    for (const id of getMissionIdsFollowingResults(storyline, missionResults, questResults)) unlocked.add(id);

    // `cave_respite` was inserted after `light_empowered`; keep `monster` unlocked for campaigns that
    // already had an Alpha Wolf victory, and allow the optional story mission for backfill.
    if (storyline.id === 'world_of_darkness' && hasVictoryResult('monster', missionResults)) {
        unlocked.add('monster');
        unlocked.add('cave_respite');
    }

    // Same filtered list the Mission Map uses, so indexes agree. Admin-only chapter missions are
    // therefore only unlocked for admins.
    const chapters = getCampaignChapters(storyline, options);
    if (chapters.length > 0) {
        const chapterIdxByMission = new Map<string, number>();
        chapters.forEach((ch, i) => ch.missionIds.forEach((m) => chapterIdxByMission.set(m, i)));
        for (let i = 0; i < chapters.length; i++) {
            if (!isChapterUnlocked(chapters[i], i, missionResults)) continue;
            for (const missionId of chapters[i].missionIds) {
                const hasIncomingSameChapter = edges.some(
                    (e) => e.toMissionId === missionId && chapterIdxByMission.get(e.fromMissionId) === i,
                );
                // Bank-gated incoming edges (any chapter) unlock only via the edge loop.
                const hasQuestBankGate = edges.some(
                    (e) => e.toMissionId === missionId && e.requiresQuestBankId != null,
                );
                if (!hasIncomingSameChapter && !hasQuestBankGate) unlocked.add(missionId);
            }
        }
        for (const missionId of [...unlocked]) {
            const idx = chapterIdxByMission.get(missionId);
            if (idx != null && !isChapterUnlocked(chapters[idx], idx, missionResults)) {
                unlocked.delete(missionId);
            }
        }
    }

    return unlocked;
}

/**
 * Return the mission ID that follows `currentMissionId` on a victory edge, or null if there is none
 * (final mission or mission not found in any storyline). Side mission edges are skipped.
 */
export function getNextVictoryMissionId(
    currentMissionId: string,
    storylines: StorylineDef[],
): string | null {
    for (const storyline of storylines) {
        for (const edge of storyline.edges ?? []) {
            if (edge.fromMissionId === currentMissionId && edge.result === 'victory' && !edge.isSideMission) {
                return edge.toMissionId;
            }
        }
    }
    return null;
}

/**
 * True when `missionId` is the last mission of its (player) chapter. When the next chapter names the
 * mission that unlocks it (`unlockAfterMissionId`), only that mission ends the chapter: a mission
 * followed by a quest bank rather than a mission edge (e.g. a campsite before Swarmling Source) is still
 * mid-chapter. Otherwise: nothing follows it inside the chapter.
 */
export function isLastMissionInChapter(missionId: string, storylines: StorylineDef[]): boolean {
    const nextMissionId = getNextVictoryMissionId(missionId, storylines);
    for (const storyline of storylines) {
        const chapters = getCampaignChapters(storyline);
        const idx = chapters.findIndex((c) => c.missionIds.includes(missionId));
        if (idx < 0) continue;
        const nextChapterGate = chapters[idx + 1]?.unlockAfterMissionId;
        if (nextChapterGate) return nextChapterGate === missionId;
        return nextMissionId == null || !chapters[idx]!.missionIds.includes(nextMissionId);
    }
    return false;
}

/**
 * Chapter the Mission Map should show after pressing Continue on `missionId`: the next player chapter
 * when it is the last mission of its chapter, else the same chapter. Null when it is in no chapter.
 */
export function getChapterIdAfterVictory(
    missionId: string,
    storylines: StorylineDef[],
): string | null {
    const isLast = isLastMissionInChapter(missionId, storylines);
    for (const storyline of storylines) {
        const chapters = getCampaignChapters(storyline);
        const idx = chapters.findIndex((c) => c.missionIds.includes(missionId));
        if (idx < 0) continue;
        return (isLast ? (chapters[idx + 1] ?? chapters[idx]) : chapters[idx]).id;
    }
    return null;
}

/**
 * Return all side mission IDs available from `currentMissionId` after victory.
 */
export function getSideMissionIds(
    currentMissionId: string,
    storylines: StorylineDef[],
): string[] {
    const ids: string[] = [];
    for (const storyline of storylines) {
        for (const edge of storyline.edges ?? []) {
            if (edge.fromMissionId === currentMissionId && edge.isSideMission) {
                ids.push(edge.toMissionId);
            }
        }
    }
    return ids;
}

/**
 * Return true if `missionId` is only reachable via side mission edges (i.e. it is itself a side mission).
 */
export function isSideMissionId(missionId: string, storylines: StorylineDef[]): boolean {
    for (const storyline of storylines) {
        const edges = storyline.edges ?? [];
        const incomingEdges = edges.filter((e) => e.toMissionId === missionId);
        if (incomingEdges.length > 0 && incomingEdges.every((e) => e.isSideMission)) {
            return true;
        }
    }
    return false;
}

/**
 * Return all mission IDs for this storyline in display order.
 *
 * With `chapters`: chapter order first (so missions that no longer sit on an edge still appear),
 * then the start mission and any edge targets not already listed.
 * Without `chapters`: start mission first, then each edge's toMissionId.
 *
 * Pair with getUnlockedMissionIds to show locked state.
 */
export function getAllMissionIdsInOrder(storyline: StorylineDef, options: ChapterViewOptions = {}): string[] {
    const ids: string[] = [];
    const push = (id: string) => {
        if (!ids.includes(id)) ids.push(id);
    };
    for (const chapter of getCampaignChapters(storyline, options)) {
        for (const missionId of chapter.missionIds) push(missionId);
    }
    push(storyline.startMissionId);
    for (const edge of storyline.edges ?? []) push(edge.toMissionId);
    return ids;
}

// --- Quest slot banks -------------------------------------------------------

/** True when the bank is a single pinned quest (not a multi-quest picker). */
export function isDedicatedQuestBank(bank: QuestSlotBank): boolean {
    return bank.questDefId != null && bank.questDefId !== '';
}

/** Bank accepts this quest: pinned id, or filter match for picker banks. */
export function bankAcceptsQuest(bank: QuestSlotBank, quest: QuestDef): boolean {
    if (isDedicatedQuestBank(bank)) {
        return quest.id === bank.questDefId;
    }
    return questMatchesFilters(quest, bank.filters);
}

/** True when the bank has no mission/bank gate, or those gates are satisfied. */
export function isQuestSlotBankUnlocked(
    bank: QuestSlotBank,
    missionResults: MissionResult[],
    questResults: QuestResult[] = [],
    banks: readonly QuestSlotBank[] = [],
): boolean {
    if (bank.unlockAfterMissionId && !hasVictoryResult(bank.unlockAfterMissionId, missionResults)) {
        return false;
    }
    if (bank.unlockAfterQuestBankId) {
        const prior = banks.find((b) => b.id === bank.unlockAfterQuestBankId);
        if (!prior || !isQuestBankRequiredClearsSatisfied(prior, questResults)) {
            return false;
        }
    }
    return true;
}

/** Unlocked banks on a storyline (order preserved from def). */
export function getUnlockedQuestSlotBanks(
    storyline: StorylineDef,
    missionResults: MissionResult[],
    questResults: QuestResult[] = [],
): QuestSlotBank[] {
    const banks = storyline.questSlotBanks ?? [];
    return banks.filter((b) => isQuestSlotBankUnlocked(b, missionResults, questResults, banks));
}

/**
 * Quest matches bank filters: all filter tags present, not excluded, and at least one
 * overlapping regionId when the filter lists regions.
 */
export function questMatchesFilters(
    quest: QuestDef,
    filters: QuestEligibilityFilters,
): boolean {
    if (filters.excludeQuestDefIds?.includes(quest.id)) {
        return false;
    }
    if (filters.tags?.length) {
        const questTags = quest.tags ?? [];
        if (!filters.tags.every((t) => questTags.includes(t))) {
            return false;
        }
    }
    if (filters.regionIds?.length) {
        const questRegions = quest.regionIds ?? [];
        if (!filters.regionIds.some((r) => questRegions.includes(r))) {
            return false;
        }
    }
    return true;
}

/** Victory QuestResults already recorded for this questDefId. */
export function hasQuestVictoryResult(
    questDefId: string,
    questResults: QuestResult[],
): boolean {
    return questResults.some((r) => r.questDefId === questDefId && r.result === 'victory');
}

/**
 * Eligible quests for a bank: campaign match + accept (pinned id or filters),
 * not yet victory-cleared.
 * Pass `quests` to override registry (tests); default uses QUEST_MAP via listQuestsForCampaign.
 */
export function getEligibleQuestsForBank(
    bank: QuestSlotBank,
    campaignId: string,
    questResults: QuestResult[],
    quests: QuestDef[] = listQuestsForCampaign(campaignId),
): QuestDef[] {
    return quests.filter(
        (q) =>
            q.campaignId === campaignId
            && bankAcceptsQuest(bank, q)
            && !hasQuestVictoryResult(q.id, questResults),
    );
}

/** True when a bank-placed victory should fill a slot on this bank. */
function questResultCountsTowardBank(bank: QuestSlotBank, result: QuestResult): boolean {
    if (result.result !== 'victory' || result.placement !== 'bank') return false;
    if (result.bankId === bank.id) return true;
    // Picker banks also credit matching quests cleared on a dedicated node.
    if (isDedicatedQuestBank(bank)) return false;
    const quest = getQuestDef(result.questDefId);
    return quest != null && bankAcceptsQuest(bank, quest);
}

/** Count victory results that fill this bank (own placements, plus matching picker credit). */
export function countQuestBankClears(
    bank: QuestSlotBank,
    questResults: QuestResult[],
): number {
    return getQuestBankVictorySlots(bank, questResults).length;
}

/** True when bank has at least `requiredClears` victory placements. */
export function isQuestBankRequiredClearsSatisfied(
    bank: QuestSlotBank,
    questResults: QuestResult[],
): boolean {
    return countQuestBankClears(bank, questResults) >= bank.requiredClears;
}

/** True when the bank still has room for another join-fill clear toward requiredClears. */
export function isQuestBankOpenForJoinFill(
    bank: QuestSlotBank,
    questResults: QuestResult[],
): boolean {
    return countQuestBankClears(bank, questResults) < bank.requiredClears;
}

/**
 * Uncleared campaign quests available as the optional/side outlet.
 * May overlap bank-eligible defs — the player can choose bank assign vs optional.
 */
export function getOptionalEligibleQuests(
    campaignId: string,
    questResults: QuestResult[],
    quests: QuestDef[] = listQuestsForCampaign(campaignId),
): QuestDef[] {
    return quests.filter(
        (q) => q.campaignId === campaignId && !hasQuestVictoryResult(q.id, questResults),
    );
}

/** Victory QuestResults for a campaign (newest-first when timestamps exist). */
export function listQuestVictoryResults(questResults: QuestResult[]): QuestResult[] {
    return questResults
        .filter((r) => r.result === 'victory')
        .slice()
        .sort((a, b) => (b.timestamp ?? 0) - (a.timestamp ?? 0));
}

/** Victory results that fill this bank (display order). */
export function getQuestBankVictorySlots(
    bank: QuestSlotBank,
    questResults: QuestResult[],
): QuestResult[] {
    const slots: QuestResult[] = [];
    const seen = new Set<string>();
    for (const result of questResults) {
        if (!questResultCountsTowardBank(bank, result)) continue;
        if (seen.has(result.questDefId)) continue;
        seen.add(result.questDefId);
        slots.push(result);
    }
    return slots;
}

export type QuestMapPlacement = {
    placement: QuestResultPlacement;
    bankId?: string;
};

/**
 * Join-fill: on a new victory QuestResult, place into the first open bank that
 * accepts the quest (pinned `questDefId` or filter match); otherwise optional/side.
 *
 * - If this questDefId already has a victory in existingResults, keep that placement
 *   (or optional if the prior row had none).
 * - `banks` should typically be unlocked banks only (caller filters via getUnlockedQuestSlotBanks).
 * - Quest def is resolved via QUEST_MAP; pass `quest` to override (tests / unregistered defs).
 */
export function placeQuestResultOnMap(
    result: Pick<QuestResult, 'questDefId' | 'result'>,
    banks: QuestSlotBank[],
    existingResults: QuestResult[],
    quest: QuestDef | undefined = getQuestDef(result.questDefId),
): QuestMapPlacement {
    const priorVictory = existingResults.find(
        (r) => r.questDefId === result.questDefId && r.result === 'victory',
    );
    if (priorVictory) {
        if (priorVictory.placement === 'bank' && priorVictory.bankId) {
            return { placement: 'bank', bankId: priorVictory.bankId };
        }
        return { placement: priorVictory.placement ?? 'optional' };
    }

    if (result.result !== 'victory' || !quest) {
        return { placement: 'optional' };
    }

    for (const bank of banks) {
        if (!bankAcceptsQuest(bank, quest)) continue;
        if (!isQuestBankOpenForJoinFill(bank, existingResults)) continue;
        return { placement: 'bank', bankId: bank.id };
    }

    return { placement: 'optional' };
}
