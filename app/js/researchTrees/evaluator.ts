import type { AccountState, CampaignResources } from '../types';
import type { CampaignCharacter } from '../games/minion_battles/character_defs/CampaignCharacter';
import { fromCampaignCharacterData } from '../games/minion_battles/character_defs/CampaignCharacter';
import { getCoreFromEquipment } from '../games/minion_battles/character_defs/items';
import type {
    ResearchTreeDef,
    ResearchNodeDef,
    Requirement,
    CampaignResourceCost,
    CampaignResourceKey,
    ResearchEffect,
    AbilityModifier,
    AbilityResearchModifier,
    ResearchNodeLevels,
    ResearchNodeSources,
} from './types';
import {
    DISABLED_RESEARCH_MISSING,
    isDisabledResearchNode,
    isDraftResearchNode,
    MISSION_REWARD_MISSING,
    ResearchSource,
} from './types';
import { ZERO_CAMPAIGN_RESOURCES } from '../campaignResources';
import { RESEARCH_TREES } from './list';
import { DEFAULT_PASSIVE_MULT, getAddAtLevel, getMultBonusAtLevel, getNodeLevel, getNodeMaxLevels } from './passiveBonuses';
import { getNodeResearchSources } from './researchSources';
import { mergeAbilityModifierInto } from './abilityModifierMerge';
import { resolveSpecifiedAbilityIds } from './abilitySpecification';
import type { SenseGrant } from '../games/minion_battles/game/visibility/senses';
import type { CharacterKeywordId } from '../games/minion_battles/research/characterKeywords';
import { getCharacterTreeLevel, requiredTreeLevelForNode } from './treeLevels';

export interface ResearchContext {
    account: AccountState;
    character: CampaignCharacter;
    campaignResources: CampaignResources;
}

export interface CanResearchNodeOptions {
    skipCostCheck?: boolean;
    skipMissionRewardCheck?: boolean;
    includeDisabled?: boolean;
}

/** Admin Shift+click grant: skip player availability (cost, requirements, prereqs, exclusivity). */
export const ADMIN_RESEARCH_CHECK_OPTIONS: CanResearchNodeOptions = {
    skipCostCheck: true,
    skipMissionRewardCheck: true,
    includeDisabled: true,
};

/** True when researching this node swaps in `itemId` (core `replaceEquippedItem` effects only). */
export function nodeGrantsEquippedItem(node: ResearchNodeDef, itemId: string): boolean {
    return node.effects.some(
        (effect) => effect.type === 'replaceEquippedItem' && effect.toItemId === itemId,
    );
}

/** Nodes that may appear on research screens (excludes draft; disabled unless `includeDisabled`). */
export function selectableResearchNodes(
    tree: ResearchTreeDef,
    options?: { includeDisabled?: boolean },
): ResearchNodeDef[] {
    return tree.nodes.filter((n) => {
        if (isDraftResearchNode(n)) return false;
        if (isDisabledResearchNode(n) && !options?.includeDisabled) return false;
        return true;
    });
}

export function getResearchedSet(character: CampaignCharacter, treeId: string): Set<string> {
    const ids = character.researchTrees?.[treeId] ?? [];
    return new Set(Array.isArray(ids) ? ids : []);
}

/** All researched node ids across every tree (for cross-tree exclusivity checks). */
export function collectResearchedNodeIds(
    researchedTrees: Record<string, string[]> | undefined,
): Set<string> {
    const out = new Set<string>();
    for (const ids of Object.values(researchedTrees ?? {})) {
        if (!Array.isArray(ids)) continue;
        for (const id of ids) out.add(id);
    }
    return out;
}

/**
 * True when a grant/research of `treeId`/`nodeId` should be blocked because the node is
 * already owned or conflicts via `exclusiveWithNodeIds` with any researched node.
 */
export function isResearchNodeBlockedByOwnershipOrExclusivity(
    treeId: string,
    nodeId: string,
    researchedTrees: Record<string, string[]> | undefined,
): boolean {
    const inTree = researchedTrees?.[treeId] ?? [];
    if (Array.isArray(inTree) && inTree.includes(nodeId)) return true;
    const node = RESEARCH_TREES.find((t) => t.id === treeId)?.nodes.find((n) => n.id === nodeId);
    if (!node) return true;
    const allResearched = collectResearchedNodeIds(researchedTrees);
    return node.exclusiveWithNodeIds.some((exId) => allResearched.has(exId));
}

export function treeHasAnyResearch(character: CampaignCharacter, treeId: string): boolean {
    return (character.researchTrees?.[treeId] ?? []).length > 0;
}

export function nodeById(tree: ResearchTreeDef): Record<string, ResearchNodeDef> {
    const map: Record<string, ResearchNodeDef> = {};
    for (const n of tree.nodes) {
        map[n.id] = n;
    }
    return map;
}

export function multiplyCost(cost: CampaignResourceCost, times: number): CampaignResourceCost {
    if (times <= 1) return { ...cost };
    const out: CampaignResourceCost = {};
    for (const [k, v] of Object.entries(cost ?? {})) {
        const key = k as CampaignResourceKey;
        out[key] = (v ?? 0) * times;
    }
    return out;
}

export function sumCosts(nodes: ResearchNodeDef[]): CampaignResourceCost {
    const out: CampaignResourceCost = {};
    for (const n of nodes) {
        for (const [k, v] of Object.entries(n.cost ?? {})) {
            const key = k as CampaignResourceKey;
            out[key] = (out[key] ?? 0) + (v ?? 0);
        }
    }
    return out;
}

/** Cost for the next purchase of a node at `currentLevel` (0 = not yet unlocked). */
export function getResearchNodePurchaseCost(
    node: ResearchNodeDef,
    currentLevel: number,
): CampaignResourceCost {
    const base = node.cost ?? {};
    if (node.purchaseCostMultipliesByTargetLevel) {
        return multiplyCost(base, currentLevel + 1);
    }
    return { ...base };
}

function addCostsInto(target: CampaignResourceCost, add: CampaignResourceCost): void {
    for (const [k, v] of Object.entries(add)) {
        const key = k as CampaignResourceKey;
        target[key] = (target[key] ?? 0) + (v ?? 0);
    }
}

/** Total campaign resources spent on Purchased levels of a node. */
export function sumNodeTotalSpentCost(
    node: ResearchNodeDef,
    purchasedLevel: number,
    sources?: readonly ResearchSource[],
): CampaignResourceCost {
    const out: CampaignResourceCost = {};
    if (purchasedLevel <= 0) return out;
    const sourceList = sources ?? Array.from({ length: purchasedLevel }, () => ResearchSource.Purchased);
    const levelCount = Math.min(purchasedLevel, sourceList.length);
    if (node.purchaseCostMultipliesByTargetLevel) {
        for (let level = 1; level <= levelCount; level++) {
            if (sourceList[level - 1] !== ResearchSource.Purchased) continue;
            addCostsInto(out, multiplyCost(node.cost ?? {}, level));
        }
        return out;
    }
    for (let level = 1; level <= levelCount; level++) {
        if (sourceList[level - 1] !== ResearchSource.Purchased) continue;
        addCostsInto(out, node.cost ?? {});
    }
    return out;
}

function sumPurchaseCostsForNodes(
    tree: ResearchTreeDef,
    nodes: ResearchNodeDef[],
    researchTrees: Record<string, string[]> | undefined,
    researchNodeLevels: ResearchNodeLevels | undefined,
): CampaignResourceCost {
    const out: CampaignResourceCost = {};
    for (const node of nodes) {
        const currentLevel = getNodeLevel(tree.id, node.id, researchTrees, researchNodeLevels);
        addCostsInto(out, getResearchNodePurchaseCost(node, currentLevel));
    }
    return out;
}

/** Sum researched-node costs, counting only Purchased levels. */
export function sumResearchedCosts(
    tree: ResearchTreeDef,
    researchTrees: Record<string, string[]> | undefined,
    researchNodeLevels: ResearchNodeLevels | undefined,
    researchSources?: ResearchNodeSources,
): CampaignResourceCost {
    const out: CampaignResourceCost = {};
    for (const node of tree.nodes) {
        const level = getNodeLevel(tree.id, node.id, researchTrees, researchNodeLevels);
        if (level <= 0) continue;
        const sources = getNodeResearchSources(
            tree.id,
            node.id,
            researchTrees,
            researchNodeLevels,
            researchSources,
        );
        addCostsInto(out, sumNodeTotalSpentCost(node, level, sources));
    }
    return out;
}

export function subtractCosts(resources: CampaignResources, costs: CampaignResourceCost): CampaignResources {
    const out: CampaignResources = { ...resources };
    for (const [k, v] of Object.entries(costs)) {
        const key = k as CampaignResourceKey;
        out[key] = (out[key] ?? 0) - (v ?? 0);
    }
    return out;
}

export function meetsRequirement(req: Requirement, ctx: ResearchContext, researched: Record<string, Set<string>>): boolean {
    switch (req.type) {
        case 'accountKnowledge':
            return !!ctx.account.knowledge?.[req.key];
        case 'campaignResourceMin':
            return (ctx.campaignResources[req.resource] ?? 0) >= req.min;
        case 'characterHasEquippedItem':
            return ctx.character.equipment.includes(req.itemId);
        case 'characterHasCore':
            return getCoreFromEquipment(ctx.character.equipment) !== null;
        case 'characterHasTrait':
            return ctx.character.traits.includes(req.trait);
        case 'anyResearched': {
            const set = researched[req.treeId] ?? new Set<string>();
            return req.nodeIds.some((nodeId) => set.has(nodeId));
        }
        case 'notResearched': {
            const set = researched[req.treeId] ?? new Set<string>();
            return !set.has(req.nodeId);
        }
        case 'missionReward':
            return false;
        default:
            return false;
    }
}

export function meetsAll(requirements: Requirement[], ctx: ResearchContext, researched: Record<string, Set<string>>): boolean {
    for (const req of requirements) {
        if (!meetsRequirement(req, ctx, researched)) return false;
    }
    return true;
}

export function prereqClosure(tree: ResearchTreeDef, nodeId: string): string[] {
    const byId = nodeById(tree);
    const out: string[] = [];
    const seen = new Set<string>();

    const visit = (id: string) => {
        if (seen.has(id)) return;
        seen.add(id);
        const n = byId[id];
        if (!n) return;
        for (const p of n.prereqNodeIds) visit(p);
        out.push(id);
    };

    visit(nodeId);
    return out;
}

export function sortNodesDeterministic(nodes: ResearchNodeDef[]): ResearchNodeDef[] {
    return [...nodes].sort((a, b) => {
        if (a.order !== b.order) return a.order - b.order;
        return a.id.localeCompare(b.id);
    });
}

export function computeEffectiveResourcesForTree(tree: ResearchTreeDef, ctx: ResearchContext): CampaignResources {
    const costs = sumResearchedCosts(
        tree,
        ctx.character.researchTrees,
        ctx.character.researchNodeLevels,
        ctx.character.researchSources,
    );
    return subtractCosts(ctx.campaignResources, costs);
}

/** Campaign resources remaining after costs of researched nodes in every tree. */
export function computeEffectiveResources(ctx: ResearchContext): CampaignResources {
    const costs: CampaignResourceCost = {};
    for (const tree of RESEARCH_TREES) {
        addCostsInto(
            costs,
            sumResearchedCosts(
                tree,
                ctx.character.researchTrees,
                ctx.character.researchNodeLevels,
                ctx.character.researchSources,
            ),
        );
    }
    return subtractCosts(ctx.campaignResources, costs);
}

function requirementsForPurchaseCheck(
    requirements: Requirement[],
    options: { skipMissionRewardCheck?: boolean },
    node?: ResearchNodeDef,
): Requirement[] {
    if (!options.skipMissionRewardCheck) return requirements;
    return requirements.filter((req) => {
        if (req.type === 'missionReward') return false;
        if (
            node
            && req.type === 'characterHasEquippedItem'
            && nodeGrantsEquippedItem(node, req.itemId)
        ) {
            return false;
        }
        return true;
    });
}

export function canResearchNode(
    tree: ResearchTreeDef,
    nodeId: string,
    ctx: ResearchContext,
    options: CanResearchNodeOptions = {},
): { ok: boolean; missing: string[] } {
    const byId = nodeById(tree);
    const node = byId[nodeId];
    if (!node) return { ok: false, missing: ['unknown_node'] };
    if (isDraftResearchNode(node)) return { ok: false, missing: ['draft_node'] };
    if (isDisabledResearchNode(node) && !options.includeDisabled) {
        return { ok: false, missing: [DISABLED_RESEARCH_MISSING] };
    }

    const researchedForTree = getResearchedSet(ctx.character, tree.id);
    const researched: Record<string, Set<string>> = Object.fromEntries(
        Object.entries(ctx.character.researchTrees ?? {}).map(([tid, ids]) => [tid, new Set(ids)]),
    );
    const currentLevel = getNodeLevel(
        tree.id,
        nodeId,
        ctx.character.researchTrees,
        ctx.character.researchNodeLevels,
    );
    const maxLevels = getNodeMaxLevels(node);

    // Already at max level — cannot research further.
    if (currentLevel >= maxLevels) {
        return { ok: false, missing: ['already_researched'] };
    }

    // Leveling an already-unlocked node: only check one more level of cost + node requirements.
    const isLevelUp = currentLevel > 0;

    const closureIds = isLevelUp ? [nodeId] : prereqClosure(tree, nodeId);
    const closureNodes = closureIds.map((id) => byId[id]).filter(Boolean) as ResearchNodeDef[];
    const neededNodes = isLevelUp
        ? [node]
        : closureNodes.filter((n) => !researchedForTree.has(n.id));

    // exclusivity checks — exclusiveWithNodeIds are matched against researched nodes in ANY tree
    // (starting weapons live in separate trees but conflict with each other).
    const allResearchedAcrossTrees = collectResearchedNodeIds(ctx.character.researchTrees);
    const allWillBeResearched = new Set<string>([...closureIds, ...allResearchedAcrossTrees]);
    for (const n of closureNodes) {
        for (const ex of n.exclusiveWithNodeIds) {
            if (allWillBeResearched.has(ex)) {
                return { ok: false, missing: ['exclusive_conflict'] };
            }
        }
    }

    // Requirements: treat campaignResourceMin against effective resources (after already-researched)
    const effective = computeEffectiveResourcesForTree(tree, ctx);
    const ctxEffective: ResearchContext = { ...ctx, campaignResources: effective };

    // Rank gate: core-tree nodes need a tree level of (rank - 10).
    const treeLevel = getCharacterTreeLevel(ctx.character, tree);
    for (const n of neededNodes) {
        // The target node is bought at its next level; auto-researched prereqs at their first.
        const buyLevel = n.id === nodeId ? currentLevel + 1 : 1;
        if (requiredTreeLevelForNode(tree, n, buyLevel) > treeLevel) {
            return { ok: false, missing: ['tree_level_too_low'] };
        }
    }

    // Requirements must hold for each node to be researched (and the target node)
    for (const n of neededNodes) {
        const purchaseReqs = requirementsForPurchaseCheck(n.requirements, options, n);
        if (!meetsAll(purchaseReqs, ctxEffective, researched)) {
            const onlyMissionRewardBlocked =
                n.requirements.some((req) => req.type === 'missionReward') &&
                meetsAll(
                    requirementsForPurchaseCheck(n.requirements, { skipMissionRewardCheck: true }, n),
                    ctxEffective,
                    researched,
                );
            return {
                ok: false,
                missing: [onlyMissionRewardBlocked ? MISSION_REWARD_MISSING : 'requirements_not_met'],
            };
        }
    }

    // Cost must be affordable with effective resources.
    // First unlock may include prereq nodes; level-ups only pay this node's cost once.
    if (!options.skipCostCheck) {
        const costTotal = isLevelUp
            ? getResearchNodePurchaseCost(node, currentLevel)
            : sumPurchaseCostsForNodes(
                tree,
                neededNodes,
                ctx.character.researchTrees,
                ctx.character.researchNodeLevels,
            );
        for (const [k, v] of Object.entries(costTotal)) {
            const key = k as CampaignResourceKey;
            if ((effective[key] ?? 0) < (v ?? 0)) {
                return { ok: false, missing: [`insufficient_${key}`] };
            }
        }
    }

    return { ok: true, missing: [] };
}

/** Admin Shift+click grant: any non-draft node below max level, ignoring availability. */
export function canAdminGrantResearchNode(
    tree: ResearchTreeDef,
    nodeId: string,
    ctx: ResearchContext,
): { ok: boolean; missing: string[] } {
    const node = nodeById(tree)[nodeId];
    if (!node) return { ok: false, missing: ['unknown_node'] };
    if (isDraftResearchNode(node)) return { ok: false, missing: ['draft_node'] };
    const currentLevel = getNodeLevel(
        tree.id,
        nodeId,
        ctx.character.researchTrees,
        ctx.character.researchNodeLevels,
    );
    if (currentLevel >= getNodeMaxLevels(node)) {
        return { ok: false, missing: ['already_researched'] };
    }
    return { ok: true, missing: [] };
}

/**
 * Applies a tree's researched `replaceEquippedItem` effects (core swaps only) to the character's equipment.
 * Research never grants or swaps weapons.
 */
export function applyResearchEffects(tree: ResearchTreeDef, ctx: ResearchContext): { equipment: string[] } {
    const researchedSet = getResearchedSet(ctx.character, tree.id);
    const researchedNodes = sortNodesDeterministic(tree.nodes.filter((n) => researchedSet.has(n.id)));

    let equipment = [...ctx.character.equipment];

    const applyEffect = (effect: ResearchEffect) => {
        if (effect.type === 'replaceEquippedItem') {
            const hasFrom = equipment.includes(effect.fromItemId);
            if (hasFrom) {
                equipment = equipment.filter((id) => id !== effect.fromItemId);
                if (!equipment.includes(effect.toItemId)) equipment.push(effect.toItemId);
            }
        }
    };

    for (const node of researchedNodes) {
        for (const eff of node.effects) {
            applyEffect(eff);
        }
    }

    return { equipment };
}

/**
 * Follows `from → to` replacements until a fixed point (e.g. `0104→0110→0113` resolves to `0113`).
 * Cycle-guarded; result is deduplicated, preserving first-seen order.
 */
export function applyCardReplacements(cards: string[], replacements: Map<string, string>): string[] {
    const out: string[] = [];
    for (const card of cards) {
        let current = card;
        const seen = new Set<string>([current]);
        while (replacements.has(current)) {
            const next = replacements.get(current)!;
            if (seen.has(next)) break;
            seen.add(next);
            current = next;
        }
        if (!out.includes(current)) out.push(current);
    }
    return out;
}

/** Optional filter so card-effect helpers can run per phase (e.g. bound weapon trees vs the rest). */
export type TreePredicate = (tree: ResearchTreeDef) => boolean;

/**
 * Returns card IDs to add directly to the unit's ability list from `addCard` effects in researched nodes.
 * Applied after equipment-based abilities are collected when building the battle deck.
 */
export function getDirectCardsFromResearch(
    researchTrees: Record<string, string[]> | undefined,
    treePredicate?: TreePredicate,
): string[] {
    const trees = researchTrees ?? {};
    const cards: string[] = [];
    for (const tree of RESEARCH_TREES) {
        if (treePredicate && !treePredicate(tree)) continue;
        const researchedSet = new Set(trees[tree.id] ?? []);
        const researchedNodes = sortNodesDeterministic(tree.nodes.filter((n) => researchedSet.has(n.id)));
        for (const node of researchedNodes) {
            for (const eff of node.effects) {
                if (eff.type === 'addCard' && !cards.includes(eff.cardId)) {
                    cards.push(eff.cardId);
                }
            }
        }
    }
    return cards;
}

/**
 * Returns card IDs to strip from the unit's assembled ability list from `removeCard` effects
 * in researched nodes. Applied after equipment/addCard cards are collected, before replaceCard.
 */
export function getRemovedCardsFromResearch(
    researchTrees: Record<string, string[]> | undefined,
    treePredicate?: TreePredicate,
): Set<string> {
    const trees = researchTrees ?? {};
    const cardIds = new Set<string>();
    for (const tree of RESEARCH_TREES) {
        if (treePredicate && !treePredicate(tree)) continue;
        const researchedSet = new Set(trees[tree.id] ?? []);
        const researchedNodes = sortNodesDeterministic(tree.nodes.filter((n) => researchedSet.has(n.id)));
        for (const node of researchedNodes) {
            for (const eff of node.effects) {
                if (eff.type === 'removeCard') {
                    cardIds.add(eff.cardId);
                }
            }
        }
    }
    return cardIds;
}

/**
 * Returns pet IDs granted by `grantPet` effects in researched nodes across all trees.
 * Call pre-battle to determine which pets to spawn alongside the player.
 */
export function getPetsFromResearch(
    researchTrees: Record<string, string[]> | undefined,
): string[] {
    const trees = researchTrees ?? {};
    const petIds: string[] = [];
    for (const tree of RESEARCH_TREES) {
        const researchedSet = new Set(trees[tree.id] ?? []);
        const researchedNodes = sortNodesDeterministic(tree.nodes.filter((n) => researchedSet.has(n.id)));
        for (const node of researchedNodes) {
            for (const eff of node.effects) {
                if (eff.type === 'grantPet' && !petIds.includes(eff.petId)) {
                    petIds.push(eff.petId);
                }
            }
        }
    }
    return petIds;
}

/**
 * Returns extra ability IDs granted to each pet kind by `grantPetAbility` research effects.
 * Merged into the pet's spawn ability list in BaseMissionDef (does not replace petDef.abilityIds).
 */
export function getPetAbilitiesFromResearch(
    researchTrees: Record<string, string[]> | undefined,
): Map<string, string[]> {
    const trees = researchTrees ?? {};
    const byPet = new Map<string, string[]>();
    for (const tree of RESEARCH_TREES) {
        const researchedSet = new Set(trees[tree.id] ?? []);
        const researchedNodes = sortNodesDeterministic(tree.nodes.filter((n) => researchedSet.has(n.id)));
        for (const node of researchedNodes) {
            for (const eff of node.effects) {
                if (eff.type !== 'grantPetAbility') continue;
                const list = byPet.get(eff.petId) ?? [];
                if (!list.includes(eff.abilityId)) {
                    list.push(eff.abilityId);
                }
                byPet.set(eff.petId, list);
            }
        }
    }
    return byPet;
}

/** Research effects that carry a per-resource amount, summed by {@link sumResourceEffectsFromResearch}. */
type ResourceAmountEffectType = 'grantMissionStartResource' | 'increaseResourceMax';

/** Sums `amount` per resourceId over every researched node's effects of the given type. */
function sumResourceEffectsFromResearch(
    researchTrees: Record<string, string[]> | undefined,
    effectType: ResourceAmountEffectType,
): Map<string, number> {
    const trees = researchTrees ?? {};
    const amounts = new Map<string, number>();
    for (const tree of RESEARCH_TREES) {
        const researchedSet = new Set(trees[tree.id] ?? []);
        const researchedNodes = sortNodesDeterministic(tree.nodes.filter((n) => researchedSet.has(n.id)));
        for (const node of researchedNodes) {
            for (const eff of node.effects) {
                if (eff.type !== effectType) continue;
                amounts.set(eff.resourceId, (amounts.get(eff.resourceId) ?? 0) + eff.amount);
            }
        }
    }
    return amounts;
}

/**
 * Returns battle-resource starting amounts from `grantMissionStartResource` effects.
 * Amounts for the same resourceId are summed across all researched nodes.
 */
export function getMissionStartResourcesFromResearch(
    researchTrees: Record<string, string[]> | undefined,
): Map<string, number> {
    return sumResourceEffectsFromResearch(researchTrees, 'grantMissionStartResource');
}

/** Returns battle-resource max increases from `increaseResourceMax` effects, summed per resourceId. */
export function getResourceMaxIncreasesFromResearch(
    researchTrees: Record<string, string[]> | undefined,
): Map<string, number> {
    return sumResourceEffectsFromResearch(researchTrees, 'increaseResourceMax');
}

/**
 * Returns sense grants from `grantSense` effects in researched nodes, in deterministic node order
 * (same order as {@link getMissionStartResourcesFromResearch}). Applied to the player unit at mission start.
 */
export function getSenseGrantsFromResearch(
    researchTrees: Record<string, string[]> | undefined,
): SenseGrant[] {
    const trees = researchTrees ?? {};
    const grants: SenseGrant[] = [];
    for (const tree of RESEARCH_TREES) {
        const researchedSet = new Set(trees[tree.id] ?? []);
        const researchedNodes = sortNodesDeterministic(tree.nodes.filter((n) => researchedSet.has(n.id)));
        for (const node of researchedNodes) {
            for (const eff of node.effects) {
                if (eff.type === 'grantSense') grants.push({ ...eff.grant });
            }
        }
    }
    return grants;
}

/**
 * Returns character keywords from `grantKeyword` effects in researched nodes, once each, in deterministic
 * node order. Applied to the player unit at mission start (`applyCharacterKeywordsAtMissionStart`).
 */
export function getKeywordsFromResearch(
    researchTrees: Record<string, string[]> | undefined,
): CharacterKeywordId[] {
    const trees = researchTrees ?? {};
    const keywords: CharacterKeywordId[] = [];
    for (const tree of RESEARCH_TREES) {
        const researchedSet = new Set(trees[tree.id] ?? []);
        const researchedNodes = sortNodesDeterministic(tree.nodes.filter((n) => researchedSet.has(n.id)));
        for (const node of researchedNodes) {
            for (const eff of node.effects) {
                if (eff.type === 'grantKeyword' && !keywords.includes(eff.keyword)) keywords.push(eff.keyword);
            }
        }
    }
    return keywords;
}

/**
 * Returns a map of cardId → replacement cardId based on all `replaceCard` effects in researched nodes.
 * Applied after equipment is resolved when building the battle deck.
 */
export function getCardReplacementsFromResearch(
    researchTrees: Record<string, string[]> | undefined,
    treePredicate?: TreePredicate,
): Map<string, string> {
    const trees = researchTrees ?? {};
    const replacements = new Map<string, string>();
    for (const tree of RESEARCH_TREES) {
        if (treePredicate && !treePredicate(tree)) continue;
        const researchedSet = new Set(trees[tree.id] ?? []);
        const researchedNodes = sortNodesDeterministic(tree.nodes.filter((n) => researchedSet.has(n.id)));
        for (const node of researchedNodes) {
            for (const eff of node.effects) {
                if (eff.type === 'replaceCard') {
                    replacements.set(eff.fromCardId, eff.toCardId);
                }
            }
        }
    }
    return replacements;
}

/**
 * Returns nodes the character has not yet fully researched and are structurally available:
 * all prereqNodeIds are satisfied, no exclusive node has been researched, and all
 * research-state requirements (anyResearched / notResearched) pass. External
 * requirements (accountKnowledge, equipment, costs) are ignored — no context needed.
 *
 * Multi-level nodes remain available until their purchased level reaches `levels`.
 *
 * @param researchedTrees  researchTrees map from CampaignCharacter
 * @param options.treeId   optional: restrict to one tree
 * @param options.tier     optional: restrict to one display tier
 * @param options.researchNodeLevels  optional: level counts for multi-level nodes
 */
export function getAvailableResearchNodes(
    researchedTrees: Record<string, string[]> | undefined,
    options: { treeId?: string; tier?: number; researchNodeLevels?: ResearchNodeLevels } = {},
): ResearchNodeDef[] {
    const { treeId, tier, researchNodeLevels } = options;
    const trees = researchedTrees ?? {};

    const treesToSearch = treeId
        ? RESEARCH_TREES.filter((t) => t.id === treeId)
        : RESEARCH_TREES;

    const allResearched: Record<string, Set<string>> = {};
    for (const tree of RESEARCH_TREES) {
        allResearched[tree.id] = new Set(trees[tree.id] ?? []);
    }
    const allResearchedNodeIds = collectResearchedNodeIds(trees);

    const result: ResearchNodeDef[] = [];

    for (const tree of treesToSearch) {
        const researchedSet = allResearched[tree.id];

        for (const node of tree.nodes) {
            if (isDraftResearchNode(node) || isDisabledResearchNode(node)) continue;
            const currentLevel = getNodeLevel(tree.id, node.id, trees, researchNodeLevels);
            const maxLevels = getNodeMaxLevels(node);
            if (currentLevel >= maxLevels) continue;
            if (tier !== undefined && node.tier !== tier) continue;

            if (node.exclusiveWithNodeIds.some((exId) => allResearchedNodeIds.has(exId))) continue;
            // Prereqs only required for first unlock; level-ups skip prereq re-check beyond presence
            if (currentLevel === 0 && !node.prereqNodeIds.every((prereqId) => researchedSet.has(prereqId))) {
                continue;
            }

            const researchReqsMet = node.requirements.every((req) => {
                if (req.type === 'anyResearched') {
                    const set = allResearched[req.treeId] ?? new Set<string>();
                    return req.nodeIds.some((nid) => set.has(nid));
                }
                if (req.type === 'notResearched') {
                    const set = allResearched[req.treeId] ?? new Set<string>();
                    return !set.has(req.nodeId);
                }
                return true;
            });
            if (!researchReqsMet) continue;

            result.push(node);
        }
    }

    return result;
}


function scaleAbilityResearchModifierByLevel(
    modifier: AbilityResearchModifier,
    level: number,
    maxLevels: number,
): AbilityModifier {
    const { abilitySpecification: _spec, ...fields } = modifier;
    const scaled: AbilityModifier = { ...fields };
    if (fields.comboMax !== undefined) {
        // Template comboMax is `{Combo N}` per rank: the chain allows N * level + 1 casts total
        // (Rapid Throw's 1 gives level + 1; Flurry's 2 at rank 1 gives 3, i.e. {Combo 2}).
        scaled.comboMax = fields.comboMax * level + 1;
    }
    if (fields.maxUsesFlat !== undefined) {
        // Template maxUsesFlat is the per-rank unit; total grows by that much each rank.
        scaled.maxUsesFlat = fields.maxUsesFlat * level;
    }
    if (fields.roundRecoveryFlat !== undefined) {
        // Per-rank unit, like maxUsesFlat.
        scaled.roundRecoveryFlat = fields.roundRecoveryFlat * level;
    }
    if (fields.rangeMult !== undefined) {
        scaled.rangeMult = DEFAULT_PASSIVE_MULT + getMultBonusAtLevel(fields.rangeMult, level, maxLevels);
    }
    if (fields.areaMult !== undefined) {
        scaled.areaMult = DEFAULT_PASSIVE_MULT + getMultBonusAtLevel(fields.areaMult, level, maxLevels);
    }
    if (fields.lengthMult !== undefined) {
        scaled.lengthMult = DEFAULT_PASSIVE_MULT + getMultBonusAtLevel(fields.lengthMult, level, maxLevels);
    }
    if (fields.widthMult !== undefined) {
        scaled.widthMult = DEFAULT_PASSIVE_MULT + getMultBonusAtLevel(fields.widthMult, level, maxLevels);
    }
    if (fields.repeatCountFlat !== undefined) {
        // Per-rank unit, like maxUsesFlat.
        scaled.repeatCountFlat = fields.repeatCountFlat * level;
    }
    if (fields.packCountFlat !== undefined) {
        // Per-rank unit, like maxUsesFlat.
        scaled.packCountFlat = fields.packCountFlat * level;
    }
    if (fields.tileAreaRadiusFlat !== undefined) {
        scaled.tileAreaRadiusFlat = fields.tileAreaRadiusFlat * level;
    }
    if (fields.maxTargetsFlat !== undefined) {
        // Per-rank unit, like repeatCountFlat.
        scaled.maxTargetsFlat = fields.maxTargetsFlat * level;
    }
    if (fields.shieldFlat !== undefined) {
        // Per-rank unit, like repeatCountFlat.
        scaled.shieldFlat = fields.shieldFlat * level;
    }
    if (fields.shieldHitsFlat !== undefined) {
        // Per-rank unit, like repeatCountFlat.
        scaled.shieldHitsFlat = fields.shieldHitsFlat * level;
    }
    if (fields.triggerCapFlat !== undefined) {
        // Per-rank unit, like shieldHitsFlat.
        scaled.triggerCapFlat = fields.triggerCapFlat * level;
    }
    if (fields.resourceGainFlat !== undefined) {
        scaled.resourceGainFlat = getAddAtLevel(fields.resourceGainFlat, level, maxLevels);
    }
    if (fields.resourceCostFlat !== undefined) {
        scaled.resourceCostFlat = getAddAtLevel(fields.resourceCostFlat, level, maxLevels);
    }
    return scaled;
}

/**
 * Computes per-ability modifiers from all researched nodes across all trees.
 * Values from multiple nodes are merged additively. Call once at unit creation and store
 * the result on the unit — research does not change mid-battle.
 *
 * @param getTagsForAbility  Optional: maps abilityId → tags. Required to resolve tag-based specs.
 * @param unitAbilityIds     Optional: the unit's ability IDs. Required to resolve tag-based specs.
 */
export function computeAbilityModifiersFromResearch(
    researchTrees: Record<string, string[]> | undefined,
    getTagsForAbility?: (abilityId: string) => readonly string[],
    unitAbilityIds?: string[],
    researchNodeLevels?: ResearchNodeLevels,
): Record<string, AbilityModifier> {
    const trees = researchTrees ?? {};
    const result: Record<string, AbilityModifier> = {};
    for (const tree of RESEARCH_TREES) {
        const researchedNodes = sortNodesDeterministic(
            tree.nodes.filter((n) => getNodeLevel(tree.id, n.id, trees, researchNodeLevels) > 0),
        );
        for (const node of researchedNodes) {
            const level = getNodeLevel(tree.id, node.id, trees, researchNodeLevels);
            for (const modifier of node.abilityResearchModifiers ?? []) {
                const spec = modifier.abilitySpecification;
                const scaled = scaleAbilityResearchModifierByLevel(modifier, level, getNodeMaxLevels(node));
                for (const abilityId of resolveSpecifiedAbilityIds(spec, getTagsForAbility, unitAbilityIds)) {
                    const entry = result[abilityId] ?? (result[abilityId] = {});
                    mergeAbilityModifierInto(entry, scaled);
                }
            }
        }
    }
    return result;
}

/**
 * Applies all trees' core `replaceEquippedItem` swaps (matches Character Editor layered research effects).
 * Use when building battle deck item lists from persisted equipment plus `researchTrees`.
 * Weapon research never changes equipment.
 */
export function mergeBattleEquipmentIdsFromResearch(
    equipmentIds: string[],
    researchTrees: Record<string, string[]> | undefined,
): { equipmentIds: string[] } {
    const trees = researchTrees ?? {};
    let equipment = [...equipmentIds];
    const dummyAccount = { id: 0, name: '', role: 'user' as const, fire: 0, water: 0, earth: 0, air: 0 };
    for (const tree of RESEARCH_TREES) {
        const character = fromCampaignCharacterData({
            id: '__research_merge',
            equipment,
            knowledge: {},
            traits: [],
            portraitId: '',
            battleChipDetails: {},
            campaignId: '',
            missionId: '',
            researchTrees: trees,
        });
        const ctx: ResearchContext = {
            account: dummyAccount as AccountState,
            character,
            campaignResources: { ...ZERO_CAMPAIGN_RESOURCES },
        };
        const applied = applyResearchEffects(tree, ctx);
        equipment = applied.equipment;
    }
    return { equipmentIds: equipment };
}

