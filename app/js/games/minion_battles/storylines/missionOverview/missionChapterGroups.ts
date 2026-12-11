/**
 * Groups missions by the storyline chapter they belong to, in story order, for dev tools that list
 * missions (the Mission Overview tab).
 *
 * A chapter lists its `missionIds` in their order (authored in story order), with each quest its
 * quest banks accept placed right after the mission that unlocks the bank (or at the chapter start
 * when that mission is in an earlier chapter). A quest is one item holding its slots in order, so
 * the list can draw it under one border; slots that are not a battle (non-combat fixed missions,
 * random story events, location encounters) stay in the list as placeholders.
 */
import type { IBaseMissionDef } from '../BaseMissionDef';
import { listQuestsForCampaign } from '../questRegistry';
import type { MissionSlotSpec, QuestDef, QuestSlotBank } from '../questTypes';
import type { StorylineDef } from '../types';
import { bankAcceptsQuest, isSideMissionId } from '../unlock';

/**
 * - `boss`: `missionType === 'boss'` (wins over side quest).
 * - `sideQuest`: the mission is a side mission (`isSideMission`, or only reachable by side edges), or a
 *   quest from a bank drawn as a side quest (`isSideQuest`, default true, as on the Mission Map).
 * - `main`: everything else.
 */
export type MissionListCategory = 'boss' | 'sideQuest' | 'main';

export interface MissionListEntry {
    kind: 'mission';
    mission: IBaseMissionDef;
    category: MissionListCategory;
}

/** One quest slot as the list shows it: a battle mission, or a placeholder for a non-combat step. */
export type QuestSlotListEntry =
    | { kind: 'mission'; mission: IBaseMissionDef }
    | { kind: 'nonCombat'; label: string };

export interface QuestListEntry {
    kind: 'quest';
    quest: QuestDef;
    category: MissionListCategory;
    slots: QuestSlotListEntry[];
}

export type MissionListItem = MissionListEntry | QuestListEntry;

export interface MissionChapterGroup {
    /** `${storylineId}/${chapterId}`, or `NO_CHAPTER_GROUP_KEY`. */
    key: string;
    /** e.g. "A World of Darkness · Chapter I: A Dark Awakening". */
    label: string;
    /** Storyline title, or '' for the no-chapter group. */
    storylineTitle: string;
    /** e.g. "Chapter I: A Dark Awakening". */
    chapterLabel: string;
    adminOnly: boolean;
    /** Battle missions and quests, in story order. */
    items: MissionListItem[];
}

export const NO_CHAPTER_GROUP_KEY = 'no_chapter';

/** Battle missions an item holds (a quest's battle slots, in slot order). */
export function missionsInItem(item: MissionListItem): IBaseMissionDef[] {
    if (item.kind === 'mission') return [item.mission];
    return item.slots.flatMap((s) => (s.kind === 'mission' ? [s.mission] : []));
}

const isBattle = (m: IBaseMissionDef | undefined): m is IBaseMissionDef => m != null && !m.skipBattle;

function categorize(mission: IBaseMissionDef, storylines: readonly StorylineDef[]): MissionListCategory {
    if (mission.missionType === 'boss') return 'boss';
    if (mission.isSideMission === true || isSideMissionId(mission.missionId, [...storylines])) return 'sideQuest';
    return 'main';
}

/** Placeholder label for a slot that is not a battle. */
function nonCombatLabel(slot: MissionSlotSpec, byId: ReadonlyMap<string, IBaseMissionDef>): string {
    switch (slot.kind) {
        case 'fixed':
            return byId.get(slot.missionId)?.name ?? slot.missionId;
        case 'random_story':
            return 'Random story event';
        case 'location_encounter':
            return 'Location encounter';
        case 'random_battle':
            return 'Random battle';
    }
}

function questItem(
    quest: QuestDef,
    bank: QuestSlotBank,
    byId: ReadonlyMap<string, IBaseMissionDef>,
): QuestListEntry | null {
    const slots: QuestSlotListEntry[] = quest.slots.map((slot) => {
        const mission = slot.kind === 'fixed' ? byId.get(slot.missionId) : undefined;
        return isBattle(mission) ? { kind: 'mission', mission } : { kind: 'nonCombat', label: nonCombatLabel(slot, byId) };
    });
    if (!slots.some((s) => s.kind === 'mission')) return null;
    const boss = slots.some((s) => s.kind === 'mission' && s.mission.missionType === 'boss');
    return { kind: 'quest', quest, category: boss ? 'boss' : (bank.isSideQuest ?? true) ? 'sideQuest' : 'main', slots };
}

/**
 * One group per chapter that has any battle in `missions`: storylines in order, player chapters in
 * order, then admin-only chapters, then battle missions in no chapter. Missions with `skipBattle`
 * are left out, except as placeholders inside quests. Each quest appears once (under the first bank
 * that accepts it), and each standalone mission once.
 */
export function groupMissionsByChapter(
    missions: readonly IBaseMissionDef[],
    storylines: readonly StorylineDef[],
): MissionChapterGroup[] {
    const byId = new Map(missions.map((m) => [m.missionId, m]));
    const placed = new Set<string>();
    const placedQuests = new Set<string>();
    const groups: MissionChapterGroup[] = [];

    for (const storyline of storylines) {
        const chapters = storyline.chapters ?? [];
        const ordered = [...chapters.filter((c) => !c.adminOnly), ...chapters.filter((c) => c.adminOnly)];
        const quests = listQuestsForCampaign(storyline.id);
        for (const chapter of ordered) {
            // Quests anchored after a mission in this chapter, or at the start ('').
            const questsAfter = new Map<string, QuestListEntry[]>();
            for (const bankId of chapter.questBankIds ?? []) {
                const bank = storyline.questSlotBanks?.find((b) => b.id === bankId);
                if (!bank) continue;
                const anchor = bank.unlockAfterMissionId && chapter.missionIds.includes(bank.unlockAfterMissionId)
                    ? bank.unlockAfterMissionId
                    : '';
                for (const quest of quests) {
                    if (placedQuests.has(quest.id) || !bankAcceptsQuest(bank, quest)) continue;
                    const item = questItem(quest, bank, byId);
                    if (!item) continue;
                    placedQuests.add(quest.id);
                    for (const m of missionsInItem(item)) placed.add(m.missionId);
                    questsAfter.set(anchor, [...(questsAfter.get(anchor) ?? []), item]);
                }
            }

            const items: MissionListItem[] = [...(questsAfter.get('') ?? [])];
            for (const id of chapter.missionIds) {
                const mission = byId.get(id);
                if (isBattle(mission) && !placed.has(id)) {
                    placed.add(id);
                    items.push({ kind: 'mission', mission, category: categorize(mission, storylines) });
                }
                items.push(...(questsAfter.get(id) ?? []));
            }
            if (items.length === 0) continue;
            const name = chapter.title ? `Chapter ${chapter.numeral}: ${chapter.title}` : `Chapter ${chapter.numeral}`;
            groups.push({
                key: `${storyline.id}/${chapter.id}`,
                label: `${storyline.title} · ${name}`,
                storylineTitle: storyline.title,
                chapterLabel: name,
                adminOnly: chapter.adminOnly ?? false,
                items,
            });
        }
    }

    const rest = missions.filter((m) => isBattle(m) && !placed.has(m.missionId));
    if (rest.length > 0) {
        groups.push({
            key: NO_CHAPTER_GROUP_KEY,
            label: 'Not in a chapter',
            storylineTitle: '',
            chapterLabel: 'Not in a chapter',
            adminOnly: false,
            items: rest.map((mission) => ({ kind: 'mission', mission, category: categorize(mission, storylines) })),
        });
    }
    return groups;
}
