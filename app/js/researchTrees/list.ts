import type { ResearchNodeDef, ResearchTreeDef } from './types';
import type { MissionResearchRewardEntry } from '../types';
import { trainingTree } from './trees/training';
import { miscTree } from './trees/misc';
import { earthTree } from './trees/earth';
import { commandCoreTree } from './trees/command_core';
import { lightTree } from './trees/light';
import { gravityTree } from './trees/gravity';
import { bloodMageTree } from './trees/blood_mage';
import { armoryTree } from './trees/armory';
import { darknessUpgradesTree } from './trees/darkness_upgrades';
import { weaponsTree } from './trees/weapons';
import { stormTree } from './trees/storm';
import { winddancerTree } from './trees/winddancer';

export const RESEARCH_TREES: ResearchTreeDef[] = [
    trainingTree,
    miscTree,
    earthTree,
    commandCoreTree,
    lightTree,
    gravityTree,
    bloodMageTree,
    armoryTree,
    stormTree,
    winddancerTree,
    darknessUpgradesTree,
    weaponsTree,
];

export function getResearchTree(treeId: string): ResearchTreeDef | undefined {
    return RESEARCH_TREES.find((t) => t.id === treeId);
}

export function getResearchNode(treeId: string, nodeId: string) {
    const tree = getResearchTree(treeId);
    if (!tree) return undefined;
    return tree.nodes.find((node) => node.id === nodeId);
}

/** Owning tree for a node id (ids are unique across the registry). */
export function getResearchTreeContainingNode(nodeId: string): ResearchTreeDef | undefined {
    return RESEARCH_TREES.find((tree) => tree.nodes.some((node) => node.id === nodeId));
}

/**
 * Tree whose colour and icon a node is drawn with: its `chromeTreeId` tree when set (e.g. a core-specific
 * Training node in its core's chrome), else its owning tree.
 */
export function getResearchNodeChromeTree(
    node: Pick<ResearchNodeDef, 'id' | 'chromeTreeId'>,
    owningTree?: ResearchTreeDef,
): ResearchTreeDef | undefined {
    const chromeTree = node.chromeTreeId ? getResearchTree(node.chromeTreeId) : undefined;
    return chromeTree ?? owningTree ?? getResearchTreeContainingNode(node.id);
}

export interface ResolvedResearchReward {
    rewardId: string;
    treeId: string;
    nodeId: string;
    node: ResearchNodeDef;
}

export function parseResearchRewardId(rewardId: string): { treeId: string; nodeId: string } | null {
    const [treeId, nodeId] = rewardId.split('+');
    if (!treeId || !nodeId) return null;
    return { treeId, nodeId };
}

export function getResolvedResearchRewards(
    rewardIds: string[] | undefined,
): ResolvedResearchReward[] {
    if (!Array.isArray(rewardIds) || rewardIds.length === 0) return [];
    const out: ResolvedResearchReward[] = [];
    for (const rewardId of rewardIds) {
        const parsed = parseResearchRewardId(rewardId);
        if (!parsed) continue;
        const node = getResearchNode(parsed.treeId, parsed.nodeId);
        if (!node) continue;
        out.push({
            rewardId,
            treeId: parsed.treeId,
            nodeId: parsed.nodeId,
            node,
        });
    }
    return out;
}

export function getResolvedResearchRewardsFromEntries(
    entries: MissionResearchRewardEntry[] | undefined,
): ResolvedResearchReward[] {
    if (!Array.isArray(entries) || entries.length === 0) return [];
    const out: ResolvedResearchReward[] = [];
    for (const entry of entries) {
        const rewardId = `${entry.treeId}+${entry.nodeId}`;
        const node = getResearchNode(entry.treeId, entry.nodeId);
        if (!node) continue;
        out.push({
            rewardId,
            treeId: entry.treeId,
            nodeId: entry.nodeId,
            node,
        });
    }
    return out;
}

export function getResearchTreesForKnowledgeKey(key: string): ResearchTreeDef[] {
    return RESEARCH_TREES.filter((tree) =>
        tree.accessRequirements.some((r) => r.type === 'accountKnowledge' && r.key === key),
    );
}

export function getResolvedMissionResearchRewards(payload: {
    researchRewardIds?: string[];
    researchRewards?: MissionResearchRewardEntry[];
} | null | undefined): ResolvedResearchReward[] {
    if (!payload) return [];
    const fromEntries = getResolvedResearchRewardsFromEntries(payload.researchRewards);
    const fromIds = getResolvedResearchRewards(payload.researchRewardIds);
    if (fromEntries.length === 0) return fromIds;
    if (fromIds.length === 0) return fromEntries;
    const seen = new Set(fromEntries.map((reward) => reward.rewardId));
    return [...fromEntries, ...fromIds.filter((reward) => !seen.has(reward.rewardId))];
}

