/** Which chapter map, and which node on it, stands behind a mission's story and Prepare screens. */
import type { CampaignChapterDef, StorylineDef } from '../../../../storylines/types';
import { getCampaignChapters } from '../../../../storylines/unlock';
import { questBankMapNodeKey } from '../questBankUi';

export interface MissionMapBackdropTarget {
    storyline: StorylineDef;
    chapter: CampaignChapterDef;
    /** The current mission's map node key. */
    nodeKey: string;
}

/**
 * Null unless the mission (or the quest it is part of) has a node in a chapter whose `storyBackdrop`
 * is the map.
 */
export function findMissionMapBackdrop(
    storylines: readonly StorylineDef[],
    missionId: string,
    questDefId?: string | null,
): MissionMapBackdropTarget | null {
    for (const storyline of storylines) {
        for (const chapter of getCampaignChapters(storyline, { isAdmin: true })) {
            if (chapter.storyBackdrop !== 'missionMap') continue;
            if (chapter.missionIds.includes(missionId)) return { storyline, chapter, nodeKey: missionId };
            const bank = (storyline.questSlotBanks ?? []).find(
                (b) => questDefId && b.questDefId === questDefId && chapter.questBankIds?.includes(b.id),
            );
            if (bank) return { storyline, chapter, nodeKey: questBankMapNodeKey(bank.id) };
        }
    }
    return null;
}
