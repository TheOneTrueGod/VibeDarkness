import { describe, expect, it } from 'vitest';
import { applyPassiveBonusToBase } from './passiveBonuses';
import {
    canLevelUpNode,
    computePassiveBonuses,
    DEFAULT_PASSIVE_MULT,
    getAddAtLevel,
    getNodeLevel,
    getNonZeroPassiveBonusRows,
    getOutgoingDamageMultiplier,
    getPerLevelAdd,
} from './passiveBonuses';
import {
    TRAINING_HEALTHY_LEVELS,
    TRAINING_HEALTHY_MAX_HEALTH_ADD,
    TRAINING_MIGHTY_DAMAGE_MULT_AT_MAX,
    TRAINING_MIGHTY_VIGOR_COST,
    TRAINING_MIGHTY_LEVELS,
    TRAINING_MIGHTY_METAL_COST,
    TRAINING_NODE_HEALTHY,
    TRAINING_NODE_MIGHTY,
    TRAINING_TREE_ID,
    trainingTree,
} from './trees/training';
import { canResearchNode, getAvailableResearchNodes } from './evaluator';
import { fromCampaignCharacterData } from '../games/minion_battles/character_defs/CampaignCharacter';
import type { AccountState, CampaignResources } from '../types';
import type { ResearchNodeDef } from './types';

describe('passiveBonuses helpers', () => {
    it('spreads add across levels with floor', () => {
        expect(getPerLevelAdd(TRAINING_HEALTHY_MAX_HEALTH_ADD, TRAINING_HEALTHY_LEVELS)).toBe(20);
        expect(getAddAtLevel(TRAINING_HEALTHY_MAX_HEALTH_ADD, 1, TRAINING_HEALTHY_LEVELS)).toBe(20);
        expect(getAddAtLevel(TRAINING_HEALTHY_MAX_HEALTH_ADD, 5, TRAINING_HEALTHY_LEVELS)).toBe(100);
    });

    it('aggregates Healthy maxHealth by level', () => {
        const trees = { [TRAINING_TREE_ID]: [TRAINING_NODE_HEALTHY] };
        const levels = { [TRAINING_TREE_ID]: { [TRAINING_NODE_HEALTHY]: 3 } };
        const bonuses = computePassiveBonuses(trees, levels);
        expect(bonuses.maxHealth?.add).toBe(60);
        expect(bonuses.maxHealth?.mult).toBe(DEFAULT_PASSIVE_MULT);
    });

    it('aggregates Mighty as +2 Attack per level', () => {
        const trees = { [TRAINING_TREE_ID]: [TRAINING_NODE_MIGHTY] };
        const levels = { [TRAINING_TREE_ID]: { [TRAINING_NODE_MIGHTY]: 2 } };
        const bonuses = computePassiveBonuses(trees, levels);
        expect(bonuses.attack?.add).toBe(4);
        expect(bonuses.all_damage).toBeUndefined();
        // Each Attack point is +10% damage dealt.
        expect(getOutgoingDamageMultiplier(bonuses)).toBeCloseTo(1.4);
    });

    it('turns max-level Mighty into a x2 damage multiplier', () => {
        const trees = { [TRAINING_TREE_ID]: [TRAINING_NODE_MIGHTY] };
        const levels = { [TRAINING_TREE_ID]: { [TRAINING_NODE_MIGHTY]: TRAINING_MIGHTY_LEVELS } };
        expect(getOutgoingDamageMultiplier(computePassiveBonuses(trees, levels))).toBeCloseTo(
            TRAINING_MIGHTY_DAMAGE_MULT_AT_MAX,
        );
    });

    it('stacks Attack additively with all_damage mult', () => {
        expect(getOutgoingDamageMultiplier({ all_damage: { add: 0, mult: 1.2 }, attack: { add: 3, mult: 1 } })).toBeCloseTo(1.5);
        expect(getOutgoingDamageMultiplier(undefined)).toBe(DEFAULT_PASSIVE_MULT);
    });

    it('prices Mighty in metal and Vigor per level', () => {
        const node = trainingTree.nodes.find((n) => n.id === TRAINING_NODE_MIGHTY);
        expect(node?.cost).toEqual({
            metal: TRAINING_MIGHTY_METAL_COST,
            vigor: TRAINING_MIGHTY_VIGOR_COST,
        });
    });

    it('stacks add and mult across nodes', () => {
        const trees = {
            [TRAINING_TREE_ID]: [TRAINING_NODE_HEALTHY, TRAINING_NODE_MIGHTY],
        };
        const levels = {
            [TRAINING_TREE_ID]: {
                [TRAINING_NODE_HEALTHY]: 5,
                [TRAINING_NODE_MIGHTY]: 5,
            },
        };
        const bonuses = computePassiveBonuses(trees, levels);
        expect(bonuses.maxHealth?.add).toBe(100);
        expect(bonuses.attack?.add).toBe(10);
        const rows = getNonZeroPassiveBonusRows(bonuses);
        expect(rows.map((r) => r.key).sort()).toEqual(['attack', 'maxHealth']);
    });

    it('reads level from researchTrees presence when levels map missing', () => {
        expect(
            getNodeLevel(TRAINING_TREE_ID, TRAINING_NODE_HEALTHY, {
                [TRAINING_TREE_ID]: [TRAINING_NODE_HEALTHY],
            }, undefined),
        ).toBe(1);
    });
});

describe('leveled research availability', () => {
    const healthy = trainingTree.nodes.find((n) => n.id === TRAINING_NODE_HEALTHY) as ResearchNodeDef;

    it('keeps Healthy available until max levels', () => {
        const trees = { [TRAINING_TREE_ID]: [TRAINING_NODE_HEALTHY] };
        const levels = { [TRAINING_TREE_ID]: { [TRAINING_NODE_HEALTHY]: 2 } };
        expect(canLevelUpNode(healthy, TRAINING_TREE_ID, trees, levels)).toBe(true);
        const available = getAvailableResearchNodes(trees, { treeId: TRAINING_TREE_ID, researchNodeLevels: levels });
        expect(available.some((n) => n.id === TRAINING_NODE_HEALTHY)).toBe(true);
    });

    it('hides Healthy at max level', () => {
        const trees = { [TRAINING_TREE_ID]: [TRAINING_NODE_HEALTHY] };
        const levels = { [TRAINING_TREE_ID]: { [TRAINING_NODE_HEALTHY]: TRAINING_HEALTHY_LEVELS } };
        expect(canLevelUpNode(healthy, TRAINING_TREE_ID, trees, levels)).toBe(false);
        const available = getAvailableResearchNodes(trees, { treeId: TRAINING_TREE_ID, researchNodeLevels: levels });
        expect(available.some((n) => n.id === TRAINING_NODE_HEALTHY)).toBe(false);
    });

    it('canResearchNode allows level-up under max when resources allow', () => {
        const character = fromCampaignCharacterData({
            id: 'c1',
            equipment: ['007'], // BasicCore — may not match CORE_ITEM_IDS; skip req via test setup
            knowledge: {},
            traits: [],
            portraitId: '',
            battleChipDetails: {},
            campaignId: '',
            missionId: '',
            researchTrees: { [TRAINING_TREE_ID]: [TRAINING_NODE_HEALTHY] },
            researchNodeLevels: { [TRAINING_TREE_ID]: { [TRAINING_NODE_HEALTHY]: 1 } },
        });
        // Equip whatever Healthy requires + grant Research knowledge.
        const reqItem = healthy.requirements.find((r) => r.type === 'characterHasEquippedItem');
        const itemId = reqItem && reqItem.type === 'characterHasEquippedItem' ? reqItem.itemId : '007';
        const charWithItem = fromCampaignCharacterData({
            ...character.toJSON(),
            equipment: [itemId],
            researchTrees: character.researchTrees,
            researchNodeLevels: character.researchNodeLevels,
        });
        const ctx = {
            account: {
                id: 1,
                name: 't',
                role: 'user' as const,
                fire: 0,
                water: 0,
                earth: 0,
                air: 0,
                knowledge: { Research: {} },
            } satisfies AccountState,
            character: charWithItem,
            campaignResources: { vigor: 100, metal: 0, population: 0, attunement: 0 } as CampaignResources,
        };
        const check = canResearchNode(trainingTree, TRAINING_NODE_HEALTHY, ctx);
        expect(check.ok).toBe(true);
    });
});

describe('applyPassiveBonusToBase float error', () => {
    it('floors a percent result that float error leaves just under a whole number (90 x 1.4 = 126)', () => {
        expect(applyPassiveBonusToBase(50, { add: 40, mult: 1.4 })).toBe(126);
        expect(applyPassiveBonusToBase(50, { add: 120, mult: 1.4 })).toBe(238);
    });
});
