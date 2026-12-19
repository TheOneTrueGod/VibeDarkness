/**
 * Pure rules for the victory popover's map picker (chapter `victoryNextPicker: 'missionMap'`): which
 * chapter map to show after a win, and which missions on it can be picked next.
 */
import type { MissionResult } from '../../../../../types';
import type { CampaignChapterDef, StorylineDef } from '../../../storylines/types';
import type { QuestResult } from '../../../storylines/questTypes';
import { MISSION_MAP } from '../../../storylines/index';
import {
    getCampaignChapters,
    getUnlockedMissionIds,
    hasVictoryResult,
    isMissionDisabled,
} from '../../../storylines/unlock';

export interface VictoryMapPickerTarget {
    storyline: StorylineDef;
    chapter: CampaignChapterDef;
    /** The mission just won. */
    missionId: string;
}

/** Null unless `missionId` is in a player chapter whose `victoryNextPicker` is the map. */
export function findVictoryMapPicker(
    storylines: readonly StorylineDef[],
    missionId: string,
): VictoryMapPickerTarget | null {
    for (const storyline of storylines) {
        for (const chapter of getCampaignChapters(storyline)) {
            if (chapter.victoryNextPicker !== 'missionMap') continue;
            if (chapter.missionIds.includes(missionId)) return { storyline, chapter, missionId };
        }
    }
    return null;
}

/** `missionResults` with a win of `missionId` added (the popover can open before it is saved). */
export function withVictory(missionResults: readonly MissionResult[], missionId: string): MissionResult[] {
    if (hasVictoryResult(missionId, [...missionResults])) return [...missionResults];
    return [...missionResults, { missionId, result: 'victory' }];
}

/**
 * Missions in the target's chapter the party can play next, once `missionId` is won: unlocked for a
 * player, not yet won, and not disabled. Missions that `missionId` leads to come first (in edge order,
 * so the first is the old Continue target), then the rest of the chapter in its order.
 */
export function victoryNextMissionChoices(
    target: VictoryMapPickerTarget,
    missionResults: readonly MissionResult[],
    questResults: readonly QuestResult[] = [],
): string[] {
    const { storyline, chapter, missionId } = target;
    const results = withVictory(missionResults, missionId);
    const unlocked = getUnlockedMissionIds(storyline, results, [...questResults]);
    const inChapter = new Set(chapter.missionIds);
    const followers = (storyline.edges ?? [])
        .filter((e) => e.fromMissionId === missionId && e.result === 'victory')
        .map((e) => e.toMissionId);
    const ordered = [...new Set([...followers, ...chapter.missionIds])];
    return ordered.filter(
        (id) =>
            inChapter.has(id) &&
            unlocked.has(id) &&
            !hasVictoryResult(id, results) &&
            !isMissionDisabled(MISSION_MAP[id]),
    );
}

/** Missions `missionId` leads straight to (on any victory edge, side missions included). */
export function directVictoryFollowers(storyline: StorylineDef, missionId: string): Set<string> {
    return new Set(
        (storyline.edges ?? [])
            .filter((e) => e.fromMissionId === missionId && e.result === 'victory')
            .map((e) => e.toMissionId),
    );
}
