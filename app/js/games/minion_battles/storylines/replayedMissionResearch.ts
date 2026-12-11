/**
 * Research patch for saving a mission victory: missions flagged `replacesResearchRewardOnReplay`
 * swap the previous result's research rewards for the new ones instead of stacking them.
 */
import type { MissionResearchRewardEntry } from '../../../types';
import {
    replaceMissionResearchRewards,
    type ResearchRewardState,
} from '../../../researchTrees/replaceMissionResearchRewards';

export interface ReplayedMissionResearchInput extends ResearchRewardState {
    /** `BaseMissionDef.replacesResearchRewardOnReplay` of the mission being saved. */
    replacesResearchRewardOnReplay: boolean | undefined;
    /** Reward list still stored on the mission's previous result. */
    previousRewards: readonly MissionResearchRewardEntry[] | undefined;
    /** Reward list recorded by this clear. */
    nextRewards: readonly MissionResearchRewardEntry[] | undefined;
}

/**
 * The research fields to write alongside the new mission result, or `null` when the mission does not
 * replace its research reward on replay. `researchTrees` / `researchNodeLevels` / `researchSources` are the
 * character after this clear's grants were applied.
 */
export function buildReplayedMissionResearchUpdate({
    replacesResearchRewardOnReplay,
    researchTrees,
    researchNodeLevels,
    researchSources,
    previousRewards,
    nextRewards,
}: ReplayedMissionResearchInput): ResearchRewardState | null {
    if (!replacesResearchRewardOnReplay) return null;
    return replaceMissionResearchRewards(
        { researchTrees, researchNodeLevels, researchSources },
        previousRewards,
        nextRewards,
    );
}
