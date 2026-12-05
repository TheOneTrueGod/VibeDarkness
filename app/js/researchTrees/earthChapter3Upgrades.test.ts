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
import { resolveCharacterLoadout } from '../games/minion_battles/character_defs/characterLoadout';
import {
    CAMPSITE_CH3_RESEARCH_MAX_TIER,
    CAMPSITE_CH3_RESEARCH_MIN_TIER,
    CAMPSITE_CH3_CROSSROADS,
} from '../games/minion_battles/storylines/WorldOfDarkness/questMissions/campsite';
import { resolveResearchRewardSlots } from '../games/minion_battles/storylines/researchRewardSlots';
import { CORE_ITEM_IDS } from '../games/minion_battles/character_defs/items';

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

function campsiteSlots() {
    return CAMPSITE_CH3_CROSSROADS.postMissionStory!.phrases.flatMap((phrase) =>
        phrase.type === 'choice' ? phrase.researchRewardSlots ?? [] : [],
    );
}

function offeredIds(researched: string[], seeds: number): Set<string> {
    const seen = new Set<string>();
    const slots = campsiteSlots();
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
    it('are rank 12 core nodes, so the chapter 3 research campsites can offer them', () => {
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

    it.each([
        { nodeId: EARTH_NODE_TOMB_WALL, baseCardId: '0530', wallCardId: '0539', research: [EARTH_NODE_EARTH_CORE, EARTH_NODE_STONE_TOMB] },
        { nodeId: EARTH_NODE_SLIDE_WALL, baseCardId: '0537', wallCardId: '0538', research: [EARTH_NODE_EARTH_CORE] },
    ])('$nodeId replaces card $baseCardId with its own wall card $wallCardId, and modifies neither', ({ nodeId, baseCardId, wallCardId, research }) => {
        const entry = node(nodeId);
        expect(entry.effects).toEqual([{ type: 'replaceCard', fromCardId: baseCardId, toCardId: wallCardId }]);
        expect(entry.abilityResearchModifiers ?? []).toEqual([]);

        const equipment = [CORE_ITEM_IDS.EarthCore];
        const without = resolveCharacterLoadout(equipment, { [EARTH_TREE_ID]: research });
        expect(without.abilityIds).toContain(baseCardId);
        expect(without.abilityIds).not.toContain(wallCardId);

        // The base card leaves the bar but stays owned, so the wall card's mode strip can swap to it.
        const withNode = resolveCharacterLoadout(equipment, { [EARTH_TREE_ID]: [...research, nodeId] });
        expect(withNode.abilityIds).toContain(wallCardId);
        expect(withNode.abilityIds).not.toContain(baseCardId);
        expect(withNode.replacedCardIds).toContain(baseCardId);
    });

    it('shows up among chapter 3 campsite research offers once its prerequisites are owned', () => {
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
