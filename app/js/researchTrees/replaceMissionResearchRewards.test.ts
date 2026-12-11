import { describe, expect, it } from 'vitest';
import type { MissionResearchRewardEntry } from '../types';
import { getResearchNode } from './list';
import { getNodeMaxLevels } from './passiveBonuses';
import { replaceMissionResearchRewards, type ResearchRewardState } from './replaceMissionResearchRewards';
import {
    TRAINING_HEALTHY_LEVELS,
    TRAINING_NODE_DOUBLE_PUNCH,
    TRAINING_NODE_HEALTHY,
    TRAINING_NODE_STRONG_PUNCH,
    TRAINING_TREE_ID,
} from './trees/training';
import { ResearchSource } from './types';

const TREE = TRAINING_TREE_ID;
/** Single-level nodes. */
const NODE_A = TRAINING_NODE_DOUBLE_PUNCH;
const NODE_B = TRAINING_NODE_STRONG_PUNCH;
/** Leveled node (Healthy). */
const LEVELED = TRAINING_NODE_HEALTHY;

const Q = ResearchSource.QuestReward;
const P = ResearchSource.Purchased;

const reward = (nodeId: string): MissionResearchRewardEntry => ({ treeId: TREE, nodeId });

/** Training-tree state from node → sources (one source per owned level). */
function stateOf(nodes: Record<string, ResearchSource[]>): ResearchRewardState {
    const ids = Object.keys(nodes);
    return {
        researchTrees: { [TREE]: ids },
        researchNodeLevels: { [TREE]: Object.fromEntries(ids.map((id) => [id, nodes[id].length])) },
        researchSources: { [TREE]: Object.fromEntries(ids.map((id) => [id, [...nodes[id]]])) },
    };
}

describe('replaceMissionResearchRewards', () => {
    it('uses single-level nodes and a multi-level Healthy', () => {
        expect(getNodeMaxLevels(getResearchNode(TREE, NODE_A)!)).toBe(1);
        expect(getNodeMaxLevels(getResearchNode(TREE, NODE_B)!)).toBe(1);
        expect(getNodeMaxLevels(getResearchNode(TREE, LEVELED)!)).toBe(TRAINING_HEALTHY_LEVELS);
    });

    it('switching A to B removes A and keeps B', () => {
        const state = stateOf({ [NODE_A]: [Q], [NODE_B]: [Q] });
        const out = replaceMissionResearchRewards(state, [reward(NODE_A)], [reward(NODE_B)]);
        expect(out).toEqual(stateOf({ [NODE_B]: [Q] }));
    });

    it('re-picking the same single-level node keeps one quest level', () => {
        // The story grant was a no-op: the node was already at max from the previous clear.
        const state = stateOf({ [NODE_A]: [Q] });
        const out = replaceMissionResearchRewards(state, [reward(NODE_A)], [reward(NODE_A)]);
        expect(out).toEqual(stateOf({ [NODE_A]: [Q] }));
    });

    it('re-picking a leveled node whose grant already added a level ends at one clear', () => {
        const state = stateOf({ [LEVELED]: [Q, Q] });
        const out = replaceMissionResearchRewards(state, [reward(LEVELED)], [reward(LEVELED)]);
        expect(out).toEqual(stateOf({ [LEVELED]: [Q] }));
    });

    it('keeps a Purchased level that shares the node with the removed quest level', () => {
        const state = stateOf({ [LEVELED]: [P, Q], [NODE_B]: [Q] });
        const out = replaceMissionResearchRewards(state, [reward(LEVELED)], [reward(NODE_B)]);
        expect(out).toEqual(stateOf({ [LEVELED]: [P], [NODE_B]: [Q] }));
    });

    it('does nothing for a listed node that has no QuestReward level', () => {
        const state = stateOf({ [LEVELED]: [P] });
        expect(replaceMissionResearchRewards(state, [reward(LEVELED)], [])).toEqual(state);
    });

    it('leaves a purchased single-level node alone when both lists name it', () => {
        const state = stateOf({ [NODE_A]: [P] });
        expect(replaceMissionResearchRewards(state, [reward(NODE_A)], [reward(NODE_A)])).toEqual(state);
    });

    it('drops only one of two quest levels when previous lists the node once', () => {
        const state = stateOf({ [LEVELED]: [Q, Q], [NODE_B]: [Q] });
        const out = replaceMissionResearchRewards(state, [reward(LEVELED)], [reward(NODE_B)]);
        expect(out).toEqual(stateOf({ [LEVELED]: [Q], [NODE_B]: [Q] }));
    });

    it('first clear round-trips a node the grant already applied', () => {
        const state = stateOf({ [LEVELED]: [Q] });
        expect(replaceMissionResearchRewards(state, [], [reward(LEVELED)])).toEqual(state);
        expect(replaceMissionResearchRewards(state, undefined, [reward(LEVELED)])).toEqual(state);
    });

    it('applies a reward whose grant never landed', () => {
        const state = stateOf({ [NODE_A]: [P] });
        const out = replaceMissionResearchRewards(state, [], [reward(NODE_B)]);
        expect(out).toEqual(stateOf({ [NODE_A]: [P], [NODE_B]: [Q] }));
    });

    it('an empty next removes the previous reward and empty tree maps', () => {
        const state = stateOf({ [NODE_A]: [Q] });
        const empty: ResearchRewardState = { researchTrees: {}, researchNodeLevels: {}, researchSources: {} };
        expect(replaceMissionResearchRewards(state, [reward(NODE_A)], [])).toEqual(empty);
        expect(replaceMissionResearchRewards(state, [reward(NODE_A)], undefined)).toEqual(empty);
    });

    it('does not mutate the input state', () => {
        const state = stateOf({ [NODE_A]: [Q], [LEVELED]: [P, Q, Q] });
        const before = structuredClone(state);
        replaceMissionResearchRewards(state, [reward(NODE_A), reward(LEVELED)], [reward(LEVELED), reward(NODE_B)]);
        expect(state).toEqual(before);
    });
});
