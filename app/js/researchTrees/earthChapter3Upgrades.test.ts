import { describe, expect, it } from 'vitest';
import { getResearchNodeTags } from './types';
import { earthTree } from './trees/earth';
import {
    EARTH_CHAPTER3_UPGRADE_TIER,
    EARTH_NODE_CLAW_HURL,
    EARTH_NODE_EARTH_CORE,
    EARTH_NODE_GATHER_STONE,
    EARTH_NODE_GATHER_STONE_RUBBLE_STRIKE,
    EARTH_NODE_SLIDE_WALL,
    EARTH_NODE_STONE_TOMB,
    EARTH_NODE_TOMB_WALL,
    EARTH_TREE_ID,
} from './trees/earth';
import {
    ROCK_SLIDE_ROCK_COST,
    ROCK_SLIDE_WALL_ROCK_COST_FLAT,
    STONE_TOMB_ROCK_COST,
    STONE_TOMB_WALL_ROCK_COST_FLAT,
} from '../games/minion_battles/card_defs/05_earth_core/earthCoreConstants';
import {
    CAMPSITE_CH3_RESEARCH_MAX_TIER,
    CAMPSITE_CH3_RESEARCH_MIN_TIER,
    CAMPSITE_CH3_TRAINING,
} from '../games/minion_battles/storylines/WorldOfDarkness/questMissions/campsite';
import { resolveResearchRewardSlots } from '../games/minion_battles/storylines/researchRewardSlots';
import { CORE_ITEM_IDS } from '../games/minion_battles/character_defs/items';
import { computeAbilityModifiersFromResearch } from './evaluator';

const CHAPTER3_UPGRADES = [
    EARTH_NODE_GATHER_STONE_RUBBLE_STRIKE,
    EARTH_NODE_TOMB_WALL,
    EARTH_NODE_SLIDE_WALL,
    EARTH_NODE_CLAW_HURL,
] as const;

function node(id: string) {
    const found = earthTree.nodes.find((entry) => entry.id === id);
    if (!found) throw new Error(`missing earth node ${id}`);
    return found;
}

function trainingSlots() {
    return CAMPSITE_CH3_TRAINING.postMissionStory!.phrases.flatMap((phrase) =>
        phrase.type === 'choice' ? phrase.researchRewardSlots ?? [] : [],
    );
}

function offeredIds(researched: string[], seeds: number): Set<string> {
    const seen = new Set<string>();
    const slots = trainingSlots();
    for (let i = 0; i < seeds; i++) {
        for (const row of resolveResearchRewardSlots(
            slots,
            { [EARTH_TREE_ID]: researched },
            [CORE_ITEM_IDS.EarthCore],
            `earth-ch3-${i}`,
        )) {
            if (row.action.type === 'grant_research_to_player') seen.add(row.action.nodeId);
        }
    }
    return seen;
}

describe('Earth chapter 3 upgrades', () => {
    it('are rank 12 core nodes, so the chapter 3 training campsite can offer them', () => {
        expect(EARTH_CHAPTER3_UPGRADE_TIER).toBeGreaterThanOrEqual(CAMPSITE_CH3_RESEARCH_MIN_TIER);
        expect(EARTH_CHAPTER3_UPGRADE_TIER).toBeLessThanOrEqual(CAMPSITE_CH3_RESEARCH_MAX_TIER);
        for (const id of CHAPTER3_UPGRADES) {
            const entry = node(id);
            expect(entry.disabled, id).not.toBe(true);
            expect(entry.tier, id).toBe(EARTH_CHAPTER3_UPGRADE_TIER);
            expect(getResearchNodeTags(earthTree, entry), id).toContain('core');
        }
        expect(node(EARTH_NODE_GATHER_STONE_RUBBLE_STRIKE).prereqNodeIds).toEqual([EARTH_NODE_GATHER_STONE]);
        expect(node(EARTH_NODE_TOMB_WALL).prereqNodeIds).toEqual([EARTH_NODE_STONE_TOMB]);
        expect(node(EARTH_NODE_SLIDE_WALL).prereqNodeIds).toEqual([EARTH_NODE_EARTH_CORE]);
        expect(node(EARTH_NODE_CLAW_HURL).prereqNodeIds).toEqual([EARTH_NODE_EARTH_CORE]);
    });

    it('charges extra rock for the wall upgrades: half again for Tomb Wall, 2 in all for Impact Wall', () => {
        expect(STONE_TOMB_WALL_ROCK_COST_FLAT).toBe(STONE_TOMB_ROCK_COST / 2);
        expect(ROCK_SLIDE_ROCK_COST + ROCK_SLIDE_WALL_ROCK_COST_FLAT).toBe(2);
        expect(node(EARTH_NODE_TOMB_WALL).abilityResearchModifiers?.[0]?.resourceCostFlat)
            .toBe(STONE_TOMB_WALL_ROCK_COST_FLAT);
        expect(node(EARTH_NODE_SLIDE_WALL).abilityResearchModifiers?.[0]?.resourceCostFlat)
            .toBe(ROCK_SLIDE_WALL_ROCK_COST_FLAT);
    });

    it('Impact Wall gives Rock Slide one more use per round', () => {
        const mods = computeAbilityModifiersFromResearch({ [EARTH_TREE_ID]: [EARTH_NODE_SLIDE_WALL] }, undefined, ['0537']);
        expect(mods['0537']?.maxUsesFlat).toBe(1);
        expect(mods['0537']?.roundRecoveryFlat).toBe(1);
    });

    it('shows up among chapter 3 training-camp offers once its prerequisites are owned', () => {
        const withPrereqs = offeredIds(
            [EARTH_NODE_EARTH_CORE, EARTH_NODE_STONE_TOMB, EARTH_NODE_GATHER_STONE],
            400,
        );
        for (const id of CHAPTER3_UPGRADES) expect(withPrereqs.has(id), id).toBe(true);

        const coreOnly = offeredIds([EARTH_NODE_EARTH_CORE], 400);
        expect(coreOnly.has(EARTH_NODE_SLIDE_WALL)).toBe(true);
        expect(coreOnly.has(EARTH_NODE_CLAW_HURL)).toBe(true);
        expect(coreOnly.has(EARTH_NODE_TOMB_WALL)).toBe(false);
        expect(coreOnly.has(EARTH_NODE_GATHER_STONE_RUBBLE_STRIKE)).toBe(false);
    });
});
