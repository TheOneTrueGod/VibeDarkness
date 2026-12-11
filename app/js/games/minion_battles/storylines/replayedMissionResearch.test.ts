import { describe, expect, it } from 'vitest';
import type { MissionResearchRewardEntry } from '../../../types';
import {
    TRAINING_NODE_DOUBLE_PUNCH,
    TRAINING_NODE_STRONG_PUNCH,
    TRAINING_TREE_ID,
} from '../../../researchTrees/trees/training';
import { ResearchSource } from '../../../researchTrees/types';
import { buildReplayedMissionResearchUpdate } from './replayedMissionResearch';

const TREE = TRAINING_TREE_ID;
const PREVIOUS_NODE = TRAINING_NODE_DOUBLE_PUNCH;
const NEXT_NODE = TRAINING_NODE_STRONG_PUNCH;
const Q = ResearchSource.QuestReward;

const reward = (nodeId: string): MissionResearchRewardEntry => ({ treeId: TREE, nodeId });

/** Character holding both the previous pick and the freshly granted one. */
function stackedCharacter() {
    return {
        researchTrees: { [TREE]: [PREVIOUS_NODE, NEXT_NODE] },
        researchNodeLevels: { [TREE]: { [PREVIOUS_NODE]: 1, [NEXT_NODE]: 1 } },
        researchSources: { [TREE]: { [PREVIOUS_NODE]: [Q], [NEXT_NODE]: [Q] } },
    };
}

describe('buildReplayedMissionResearchUpdate', () => {
    it('returns null when the mission does not replace its research reward', () => {
        for (const replacesResearchRewardOnReplay of [false, undefined]) {
            expect(
                buildReplayedMissionResearchUpdate({
                    replacesResearchRewardOnReplay,
                    ...stackedCharacter(),
                    previousRewards: [reward(PREVIOUS_NODE)],
                    nextRewards: [reward(NEXT_NODE)],
                }),
            ).toBeNull();
        }
    });

    it('returns the replaced research state when the mission opts in', () => {
        const out = buildReplayedMissionResearchUpdate({
            replacesResearchRewardOnReplay: true,
            ...stackedCharacter(),
            previousRewards: [reward(PREVIOUS_NODE)],
            nextRewards: [reward(NEXT_NODE)],
        });
        expect(out).toEqual({
            researchTrees: { [TREE]: [NEXT_NODE] },
            researchNodeLevels: { [TREE]: { [NEXT_NODE]: 1 } },
            researchSources: { [TREE]: { [NEXT_NODE]: [Q] } },
        });
    });

    it('removes the previous reward when the new clear records none', () => {
        const out = buildReplayedMissionResearchUpdate({
            replacesResearchRewardOnReplay: true,
            researchTrees: { [TREE]: [PREVIOUS_NODE] },
            researchNodeLevels: { [TREE]: { [PREVIOUS_NODE]: 1 } },
            researchSources: { [TREE]: { [PREVIOUS_NODE]: [Q] } },
            previousRewards: [reward(PREVIOUS_NODE)],
            nextRewards: undefined,
        });
        expect(out).toEqual({ researchTrees: {}, researchNodeLevels: {}, researchSources: {} });
    });
});
