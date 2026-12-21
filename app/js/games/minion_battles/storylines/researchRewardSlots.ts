import type { ResearchRewardSlot, StoryChoiceOptionRow } from './storyTypes';
import type { EquipmentSlotType } from '../character_defs/items/types';
import type { ResearchNodeDef, ResearchNodeLevels } from '../../../researchTrees/types';
import {
    isDisabledResearchNode,
    isDraftResearchNode,
    isVirtualRootNode,
    researchTagsAllowedBySlot,
    type Requirement,
    type ResearchTreeDef,
    getResearchNodeTags,
} from '../../../researchTrees/types';
import { getCoreFromEquipment } from '../character_defs/items';
import { getItemUpgradesFor } from '../character_defs/items/itemUpgrades';
import { RESEARCH_TREES } from '../../../researchTrees/list';
import { collectResearchedNodeIds, nodeGrantsEquippedItem } from '../../../researchTrees/evaluator';
import {
    getActiveResearchNodeLevels,
    getActiveResearchTrees,
    getInactiveResearchNodeIds,
} from '../../../researchTrees/activeResearch';
import { canLevelUpNode, getNodeLevel, getNodeMaxLevels } from '../../../researchTrees/passiveBonuses';
import { getNodeRankForLevel } from '../../../researchTrees/treeLevels';

/** Player data the strict (random-slot) checks need beyond research and equipment. */
export interface ResearchRewardContext {
    /** The player's account knowledge keys; without it `accountKnowledge` requirements fail closed. */
    accountKnowledge?: Record<string, unknown>;
    /** Stored levels of multi-level nodes; a researched node stays offerable until it is maxed. */
    researchNodeLevels?: ResearchNodeLevels;
}

interface NodeCandidate {
    treeId: string;
    node: ResearchNodeDef;
    /** Rank of the level this node would grant next. */
    rank: number;
}

function sortCandidatesDeterministic(candidates: NodeCandidate[]): NodeCandidate[] {
    return [...candidates].sort((a, b) => {
        if (a.node.order !== b.node.order) return a.node.order - b.node.order;
        return a.node.id.localeCompare(b.node.id);
    });
}

/**
 * Resolves a `researchRewardSlots` config into `StoryChoiceOptionRow[]`.
 *
 * Each slot becomes one option presented to the player:
 * - Specific slot (treeId + nodeId): uses that exact node. Prereqs and exclusivity are
 *   intentionally bypassed — the designer is making a deliberate grant.
 * - Filter slot: picks the first available node matching treeId / tier range that hasn't
 *   been claimed by a prior slot (deterministic, deduped). By default also checks that
 *   all `prereqNodeIds` are satisfied and no `exclusiveWithNodeIds` entry has been
 *   researched, so players only see nodes they could structurally unlock. Set
 *   `respectRequirements: false` on the slot to bypass these structural checks.
 *
 * - Filter slots may also require a `tag` (see `ResearchTag`). With `random: true` the slot picks a
 *   seeded-random candidate (seed = `randomSeed` + slot index, so the same state gives the same
 *   offer) and uses the strict eligibility rules (`requirementsStrictlyMet`, `treeOpenForRandomReward`).
 *
 * - A filter slot with `preferHighestTier` only draws from the highest rank among its matches.
 *
 * - Nodes with an opt-in tag (`OPT_IN_RESEARCH_TAGS`, e.g. `restSpot`) only match slots that name it as
 *   their `tag` or in `allowTags`.
 *
 * - A filter slot with `omitWhenUnavailable` is left out when nothing matches, instead of a disabled row.
 *
 * - `{ kind: 'equipmentUpgrade' }` slots become `equip_item` rows for upgrades of equipped items (no research),
 *   omitted when the player has no upgrade left to offer.
 *
 * Non-random slots check `node.requirements` loosely (e.g. characterHasEquippedItem, anyResearched).
 * No slot type checks costs — mission rewards intentionally bypass cost gating.
 *
 * Filter slots offer a researched multi-level node (e.g. Healthy) again until it reaches its max level
 * (from `context.researchNodeLevels`); granting it adds one level.
 */
export function resolveResearchRewardSlots(
    slots: ResearchRewardSlot[],
    researchedTrees: Record<string, string[]> | undefined,
    equippedItemIds: readonly string[],
    randomSeed = '',
    context: ResearchRewardContext = {},
): StoryChoiceOptionRow[] {
    // Active research: inactive bound (weapon) trees dropped, virtual roots of active ones added.
    // Idempotent, so callers may pass either stored or already-active research.
    const researched = getActiveResearchTrees(researchedTrees ?? {}, equippedItemIds);
    const researchNodeLevels = getActiveResearchNodeLevels(context.researchNodeLevels ?? {}, equippedItemIds);
    const strict: StrictContext = {
        equippedSet: new Set(equippedItemIds),
        equippedItemIds,
        researched,
        accountKnowledge: context.accountKnowledge,
    };
    const claimedKeys = new Set<string>(); // "treeId:nodeId"

    const claimedUpgradeIds = new Set<string>();

    return slots.flatMap((slot, index): StoryChoiceOptionRow[] => {
        const id = `slot_${index}`;

        if (slot.kind === 'equipmentUpgrade') {
            const row = resolveEquipmentUpgradeRow(id, slot.slot, equippedItemIds, claimedUpgradeIds);
            return row ? [row] : [];
        }

        const row = resolveNodeSlot(slot, index, id);
        return row ? [row] : [];
    });

    function resolveNodeSlot(
        slot: Exclude<ResearchRewardSlot, { kind: 'equipmentUpgrade' }>,
        index: number,
        id: string,
    ): StoryChoiceOptionRow | null {
        if ('nodeId' in slot && slot.nodeId !== undefined) {
            // Specific node — no prereq/exclusivity checks (intentional designer grant)
            const tree = RESEARCH_TREES.find((t) => t.id === slot.treeId);
            const node = tree?.nodes.find((n) => n.id === slot.nodeId);
            if (!node) {
                return {
                    id,
                    label: slot.loreTitle ?? 'Unknown',
                    loreTitle: slot.loreTitle,
                    loreDescription: slot.loreDescription,
                    action: { type: 'grant_research_to_player' as const, treeId: slot.treeId, nodeId: slot.nodeId },
                    disabledLabel: 'Research node not found.',
                };
            }
            claimedKeys.add(`${slot.treeId}:${slot.nodeId}`);
            return buildRow(id, slot.treeId, node, slot.loreTitle, slot.loreDescription);
        }

        // Filter slot — collect candidates across all trees
        const checkStructural = slot.respectRequirements !== false;
        const candidates: NodeCandidate[] = [];
        const allResearchedNodeIds = collectResearchedNodeIds(researched);
        for (const tree of RESEARCH_TREES) {
            if (slot.treeId && tree.id !== slot.treeId) continue;
            if (slot.random && !treeOpenForRandomReward(tree, strict)) continue;
            const researchedSet = new Set(researched[tree.id] ?? []);
            // Weapon nodes whose weapon is not equipped are closed to random rewards, even if stored.
            const inactive = slot.random ? getInactiveResearchNodeIds(tree, strict.equippedItemIds) : new Set<string>();
            for (const node of tree.nodes) {
                if (isDraftResearchNode(node) || isDisabledResearchNode(node)) continue;
                // Virtual roots come from equipment, never from rewards.
                if (isVirtualRootNode(node) || inactive.has(node.id)) continue;
                if (researchedSet.has(node.id) && !canLevelUpNode(node, tree.id, researched, researchNodeLevels)) continue;
                const nodeTags = getResearchNodeTags(tree, node);
                if (slot.tag && !nodeTags.includes(slot.tag)) continue;
                if (!researchTagsAllowedBySlot(nodeTags, slot.tag, slot.allowTags)) continue;
                // Multi-level nodes are offered at the rank of the level they would grant next.
                const nextRank = getNodeRankForLevel(node, getNodeLevel(tree.id, node.id, researched, researchNodeLevels) + 1) ?? 0;
                if (slot.minTier !== undefined && nextRank < slot.minTier) continue;
                if (slot.maxTier !== undefined && nextRank > slot.maxTier) continue;
                if (claimedKeys.has(`${tree.id}:${node.id}`)) continue;
                const requirementsMet = slot.random
                    ? requirementsStrictlyMet(node.requirements, strict)
                    : nodeRequirementsMet(node, strict.equippedSet, researched);
                if (!requirementsMet) continue;
                if ((slot.random || checkStructural) && !nodeStructurallyAvailable(node, researchedSet, allResearchedNodeIds)) continue;
                candidates.push({ treeId: tree.id, node, rank: nextRank });
            }
        }

        const topRank = Math.max(...candidates.map((c) => c.rank));
        const pool = slot.preferHighestTier ? candidates.filter((c) => c.rank === topRank) : candidates;
        const sorted = sortCandidatesDeterministic(pool);
        const picked = slot.random
            ? sorted[Math.floor(mulberry32(hashSeed(`${randomSeed}:${index}`))() * sorted.length)]
            : sorted[0];

        if (!picked) {
            if (slot.omitWhenUnavailable) return null;
            return {
                id,
                label: slot.loreTitle ?? (slot.tag ? `No ${slot.tag} research available` : 'No research available'),
                loreTitle: slot.loreTitle,
                loreDescription: slot.loreDescription,
                action: { type: 'grant_research_to_player' as const, treeId: '', nodeId: '__unavailable__' },
                disabledLabel: 'No matching research available for your current equipment.',
            };
        }

        claimedKeys.add(`${picked.treeId}:${picked.node.id}`);
        return buildRow(id, picked.treeId, picked.node, slot.loreTitle, slot.loreDescription);
    }
}

/**
 * The next unclaimed upgrade of an equipped item as an `equip_item` row, or null when none is left.
 * Upgrades follow equipped-item order, then registry order, so the offer is deterministic.
 */
function resolveEquipmentUpgradeRow(
    id: string,
    slot: EquipmentSlotType | undefined,
    equippedItemIds: readonly string[],
    claimedUpgradeIds: Set<string>,
): StoryChoiceOptionRow | null {
    for (const equippedId of equippedItemIds) {
        for (const upgrade of getItemUpgradesFor(equippedId)) {
            if (claimedUpgradeIds.has(upgrade.id)) continue;
            if (slot && !upgrade.slots.includes(slot)) continue;
            claimedUpgradeIds.add(upgrade.id);
            return {
                id,
                label: upgrade.name,
                loreTitle: upgrade.name,
                loreDescription: upgrade.description,
                action: { type: 'equip_item', itemId: upgrade.id },
            };
        }
    }
    return null;
}

function hashSeed(seed: string): number {
    let h = 2166136261;
    for (let i = 0; i < seed.length; i++) {
        h ^= seed.charCodeAt(i);
        h = Math.imul(h, 16777619);
    }
    return h >>> 0;
}

function mulberry32(seed: number): () => number {
    let a = seed;
    return () => {
        a = (a + 0x6d2b79f5) | 0;
        let t = Math.imul(a ^ (a >>> 15), 1 | a);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

/**
 * Strict requirement check for *random* rewards, which (unlike a designer-specified slot) must only
 * offer what the player could legitimately unlock. Differences from `nodeRequirementsMet`:
 * - `missionReward` nodes (e.g. every alternative Core) are story-specific grants, never random picks;
 * - `characterHasEquippedItem` must really be equipped (no exemption for nodes that grant that item);
 * - `accountKnowledge` needs the caller's `accountKnowledge`, and fails closed without it;
 * - requirements we cannot verify here (`characterHasTrait`) fail closed.
 * `campaignResourceMin` is ignored: like costs, rewards bypass resource gating.
 */
interface StrictContext {
    equippedSet: Set<string>;
    equippedItemIds: readonly string[];
    researched: Record<string, string[]>;
    accountKnowledge: Record<string, unknown> | undefined;
}

function requirementsStrictlyMet(requirements: readonly Requirement[], ctx: StrictContext): boolean {
    const { equippedSet, equippedItemIds, researched, accountKnowledge } = ctx;
    return requirements.every((req) => {
        switch (req.type) {
            case 'missionReward':
                return false;
            case 'characterHasEquippedItem':
                return equippedSet.has(req.itemId);
            case 'characterHasCore':
                return getCoreFromEquipment([...equippedItemIds]) !== null;
            case 'anyResearched':
                return req.nodeIds.some((id) => (researched[req.treeId] ?? []).includes(id));
            case 'notResearched':
                return !(researched[req.treeId] ?? []).includes(req.nodeId);
            case 'campaignResourceMin':
                return true;
            case 'accountKnowledge':
                return !!accountKnowledge?.[req.key];
            default:
                return false;
        }
    });
}

/** Same gate the Upgrades UI uses: a tree is open once researched in, otherwise its access requirements must hold. */
function treeOpenForRandomReward(tree: ResearchTreeDef, ctx: StrictContext): boolean {
    if ((ctx.researched[tree.id] ?? []).length > 0) return true;
    return requirementsStrictlyMet(tree.accessRequirements, ctx);
}

function nodeRequirementsMet(
    node: ResearchNodeDef,
    equippedSet: Set<string>,
    researched: Record<string, string[]>,
): boolean {
    for (const req of node.requirements) {
        if (req.type === 'characterHasEquippedItem') {
            if (nodeGrantsEquippedItem(node, req.itemId)) continue;
            if (!equippedSet.has(req.itemId)) return false;
        }
        if (req.type === 'anyResearched') {
            const researchedSet = new Set(researched[req.treeId] ?? []);
            if (!req.nodeIds.some((id) => researchedSet.has(id))) return false;
        }
        // missionReward is satisfied here — this path is a mission reward grant.
    }
    return true;
}

function nodeStructurallyAvailable(
    node: ResearchNodeDef,
    researchedSet: Set<string>,
    allResearchedNodeIds: Set<string>,
): boolean {
    if (!node.prereqNodeIds.every((id) => researchedSet.has(id))) return false;
    if (node.exclusiveWithNodeIds.some((id) => allResearchedNodeIds.has(id))) return false;
    return true;
}

function buildRow(
    id: string,
    treeId: string,
    node: ResearchNodeDef,
    loreTitle: string | undefined,
    loreDescription: string | undefined,
): StoryChoiceOptionRow {
    return {
        id,
        label: loreTitle ?? node.title,
        loreTitle: loreTitle ?? node.title,
        loreDescription: loreDescription ?? node.flavorText ?? node.description,
        action: { type: 'grant_research_to_player', treeId, nodeId: node.id },
    };
}

/** Research a player holds: node ids per tree plus levels of multi-level nodes. */
export interface ResearchSnapshot {
    researchTrees: Record<string, string[]>;
    researchNodeLevels: ResearchNodeLevels;
}

/**
 * Research as it will be once the grants picked earlier in this story land, for offering a later choice
 * before the server echoes them back. `baseline` is the research when the story started; each grant adds
 * the node and one level on top of it (capped at the node's max). Idempotent against `stored`: a grant the
 * server already applied is not counted twice.
 */
export function overlayPendingResearchGrants(
    stored: ResearchSnapshot,
    baseline: ResearchSnapshot,
    grants: readonly { treeId: string; nodeId: string }[],
): ResearchSnapshot {
    if (grants.length === 0) return stored;
    const researchTrees: Record<string, string[]> = { ...stored.researchTrees };
    const researchNodeLevels: ResearchNodeLevels = { ...stored.researchNodeLevels };
    const counts = new Map<string, { treeId: string; nodeId: string; n: number }>();
    for (const { treeId, nodeId } of grants) {
        const key = `${treeId}:${nodeId}`;
        const entry = counts.get(key) ?? { treeId, nodeId, n: 0 };
        entry.n += 1;
        counts.set(key, entry);
    }
    for (const { treeId, nodeId, n } of counts.values()) {
        const ids = researchTrees[treeId] ?? [];
        if (!ids.includes(nodeId)) researchTrees[treeId] = [...ids, nodeId];
        const node = RESEARCH_TREES.find((t) => t.id === treeId)?.nodes.find((nd) => nd.id === nodeId);
        if (!node || getNodeMaxLevels(node) <= 1) continue;
        const target = Math.min(
            getNodeMaxLevels(node),
            getNodeLevel(treeId, nodeId, baseline.researchTrees, baseline.researchNodeLevels) + n,
        );
        const current = getNodeLevel(treeId, nodeId, stored.researchTrees, stored.researchNodeLevels);
        researchNodeLevels[treeId] = { ...(researchNodeLevels[treeId] ?? {}), [nodeId]: Math.max(current, target) };
    }
    return { researchTrees, researchNodeLevels };
}
