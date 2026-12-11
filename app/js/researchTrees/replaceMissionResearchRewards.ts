/**
 * Replay replaces a mission's research reward: the character's QuestReward levels follow the reward
 * list on the mission result, so a new clear swaps out what the previous clear listed instead of stacking.
 * Only missions with `replacesResearchRewardOnReplay` use this (see `BaseMissionDef`).
 */
import type { MissionResearchRewardEntry } from '../types';
import { getResearchNode } from './list';
import { getNodeLevel, getNodeMaxLevels } from './passiveBonuses';
import { getNodeResearchSources } from './researchSources';
import { ResearchSource, type ResearchNodeLevels, type ResearchNodeSources } from './types';

export interface ResearchRewardState {
    researchTrees: Record<string, string[]>;
    researchNodeLevels: ResearchNodeLevels;
    researchSources: ResearchNodeSources;
}

function nodeSources(state: ResearchRewardState, treeId: string, nodeId: string): ResearchSource[] {
    return getNodeResearchSources(treeId, nodeId, state.researchTrees, state.researchNodeLevels, state.researchSources);
}

/** Copy of `map` with `treeId` set to `value`, or removed when `empty`. */
function withTree<T>(map: Record<string, T>, treeId: string, value: T, empty: boolean): Record<string, T> {
    const next = { ...map };
    if (empty) delete next[treeId];
    else next[treeId] = value;
    return next;
}

/** Add one QuestReward level (mirrors backend `Character::addResearchLevel`). Unchanged when already maxed. */
function addQuestRewardLevel(state: ResearchRewardState, treeId: string, nodeId: string): ResearchRewardState {
    const node = getResearchNode(treeId, nodeId);
    const maxLevels = node ? getNodeMaxLevels(node) : 1;
    const level = getNodeLevel(treeId, nodeId, state.researchTrees, state.researchNodeLevels);
    if (level >= maxLevels) return state;
    const list = state.researchTrees[treeId] ?? [];
    return {
        researchTrees: { ...state.researchTrees, [treeId]: list.includes(nodeId) ? [...list] : [...list, nodeId] },
        researchNodeLevels: {
            ...state.researchNodeLevels,
            [treeId]: { ...state.researchNodeLevels[treeId], [nodeId]: level + 1 },
        },
        researchSources: {
            ...state.researchSources,
            [treeId]: {
                ...state.researchSources[treeId],
                [nodeId]: [...nodeSources(state, treeId, nodeId), ResearchSource.QuestReward],
            },
        },
    };
}

/** Drop one QuestReward level. Unchanged when the node has no QuestReward level; other sources are never dropped. */
function removeQuestRewardLevel(state: ResearchRewardState, treeId: string, nodeId: string): ResearchRewardState {
    const sources = nodeSources(state, treeId, nodeId);
    const dropAt = sources.lastIndexOf(ResearchSource.QuestReward);
    if (dropAt < 0) return state;
    sources.splice(dropAt, 1);

    const treeLevels = { ...state.researchNodeLevels[treeId] };
    const treeSources = { ...state.researchSources[treeId] };
    let treeList = state.researchTrees[treeId] ?? [];
    if (sources.length === 0) {
        delete treeLevels[nodeId];
        delete treeSources[nodeId];
        treeList = treeList.filter((id) => id !== nodeId);
    } else {
        treeLevels[nodeId] = sources.length;
        treeSources[nodeId] = sources;
    }
    return {
        researchTrees: withTree(state.researchTrees, treeId, treeList, treeList.length === 0),
        researchNodeLevels: withTree(state.researchNodeLevels, treeId, treeLevels, Object.keys(treeLevels).length === 0),
        researchSources: withTree(state.researchSources, treeId, treeSources, Object.keys(treeSources).length === 0),
    };
}

/**
 * Rewrite research so this mission contributes exactly `next`'s QuestReward levels in place of `previous`'s.
 * `state` is the character after this clear's grants have already been applied.
 *
 * One level per list entry: undo `next` (the grant that just landed), undo `previous`, then apply `next`
 * (capped at the node's max levels). Re-picking a node therefore ends at one clear's contribution, and a grant
 * that never landed is repaired. Inputs are not mutated.
 */
export function replaceMissionResearchRewards(
    state: ResearchRewardState,
    previous: readonly MissionResearchRewardEntry[] | undefined,
    next: readonly MissionResearchRewardEntry[] | undefined,
): ResearchRewardState {
    let out: ResearchRewardState = {
        researchTrees: state.researchTrees,
        researchNodeLevels: state.researchNodeLevels,
        researchSources: state.researchSources,
    };
    for (const { treeId, nodeId } of next ?? []) out = removeQuestRewardLevel(out, treeId, nodeId);
    for (const { treeId, nodeId } of previous ?? []) out = removeQuestRewardLevel(out, treeId, nodeId);
    for (const { treeId, nodeId } of next ?? []) out = addQuestRewardLevel(out, treeId, nodeId);
    return out;
}
