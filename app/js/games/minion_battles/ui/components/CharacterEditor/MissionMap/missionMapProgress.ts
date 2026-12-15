/**
 * What a character has done on a mission map: completed nodes and, on fogged chapters, the revealed
 * ones. Shared by the character Mission Map and the story / Prepare map backdrop.
 */
import type { MissionResult } from '../../../../../../types';
import type { StorylineDef } from '../../../../storylines/types';
import type { QuestResult } from '../../../../storylines/questTypes';
import {
    getMissionIdsFollowingResults,
    getUnlockedMissionIds,
    getUnlockedQuestSlotBanks,
    hasVictoryResult,
} from '../../../../storylines/unlock';
import { isQuestBankFinished, questBankMapNodeKey } from '../questBankUi';
import type { MissionMapLayout } from './missionMapLayout';
import { revealedMapNodeKeys } from './missionMapFog';

/** Map node keys (mission ids and `questBank:<id>`) that are complete. */
export function completedMapNodeKeys(
    layout: Pick<MissionMapLayout, 'missions' | 'questBanksOnMap'> | null,
    missionResults: MissionResult[],
    questResults: QuestResult[],
): Set<string> {
    const done = new Set<string>();
    for (const { id } of layout?.missions ?? []) {
        if (hasVictoryResult(id, missionResults)) done.add(id);
    }
    for (const bank of layout?.questBanksOnMap ?? []) {
        if (isQuestBankFinished(bank, questResults)) done.add(questBankMapNodeKey(bank.id));
    }
    return done;
}

/** Node keys seen through the fog; `extraNodeKeys` are shown whatever the progress. */
export function revealedNodeKeysFor(
    storyline: StorylineDef,
    layout: MissionMapLayout,
    missionResults: MissionResult[],
    questResults: QuestResult[],
    extraNodeKeys: readonly string[] = [],
): Set<string> {
    // What a player would have unlocked (an admin's extra access reveals nothing), plus whatever
    // follows a result: a mission played in a chapter that is still locked still leads onwards.
    const nextUp = getUnlockedMissionIds(storyline, missionResults, questResults);
    for (const id of getMissionIdsFollowingResults(storyline, missionResults, questResults)) nextUp.add(id);
    for (const bank of getUnlockedQuestSlotBanks(storyline, missionResults, questResults)) {
        nextUp.add(questBankMapNodeKey(bank.id));
    }
    return revealedMapNodeKeys(
        layout.posMap.keys(),
        completedMapNodeKeys(layout, missionResults, questResults),
        nextUp,
        [...(layout.fog?.alwaysRevealed ?? []), ...extraNodeKeys],
    );
}
