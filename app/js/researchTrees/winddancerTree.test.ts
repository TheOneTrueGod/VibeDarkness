import { describe, expect, it } from 'vitest';
import { CORE_ITEM_IDS } from '../games/minion_battles/character_defs/items';
import { resolveCharacterLoadout } from '../games/minion_battles/character_defs/characterLoadout';
import {
    GALE_SPIN_ABILITY_ID,
    SWIFT_DASH_ABILITY_ID,
    WHIRLING_EDGE_ABILITY_ID,
    WIND_BLADE_ABILITY_ID,
    WIND_SLASH_ABILITY_ID,
} from '../games/minion_battles/card_defs/17_winddancer_core/winddancerConstants';
import { MISSION_REWARD_REQUIREMENT, PassiveStatKey } from './types';
import { computePassiveBonuses } from './passiveBonuses';
import { getResearchTree } from './list';
import {
    CORE_RESEARCH_TOTAL_SLACK,
    interpolatedCoreResearchTotal,
    minCoreResearchAttunement,
    minCoreResearchVigor,
    remainingAfterCoreFloors,
    researchResourceTotal,
} from './researchCostPolicy';
import {
    WINDDANCER_CORE_MAX_HEALTH_PENALTY,
    WINDDANCER_CORE_MOVEMENT_PENALTY,
    WINDDANCER_NODE_CORE,
    WINDDANCER_NODE_GALE_SPIN,
    WINDDANCER_NODE_SWIFT_DASH,
    WINDDANCER_NODE_WHIRLING_EDGE,
    WINDDANCER_TREE_ID,
    winddancerTree,
} from './trees/winddancer';

const EQUIPMENT = [CORE_ITEM_IDS.WinddancerCore];

function node(id: string) {
    const found = winddancerTree.nodes.find((n) => n.id === id);
    if (!found) throw new Error(`missing node ${id}`);
    return found;
}

describe('Winddancer research tree', () => {
    it('is registered as a core tree', () => {
        expect(getResearchTree(WINDDANCER_TREE_ID)).toBe(winddancerTree);
        expect(winddancerTree.theme).toBe('winddancer');
        expect(winddancerTree.tags).toContain('core');
    });

    it('core node needs the core item and swaps in from every other core', () => {
        const core = node(WINDDANCER_NODE_CORE);
        expect(core.requirements).toEqual(
            expect.arrayContaining([
                MISSION_REWARD_REQUIREMENT,
                { type: 'characterHasEquippedItem', itemId: CORE_ITEM_IDS.WinddancerCore },
            ]),
        );
        const otherCores = Object.values(CORE_ITEM_IDS).filter((id) => id !== CORE_ITEM_IDS.WinddancerCore);
        for (const fromItemId of otherCores) {
            expect(core.effects).toContainEqual({
                type: 'replaceEquippedItem',
                fromItemId,
                toItemId: CORE_ITEM_IDS.WinddancerCore,
            });
        }
    });

    it('core node grants Wind Blade and Wind Slash and keeps Dodge', () => {
        const without = resolveCharacterLoadout(EQUIPMENT, {});
        expect(without.abilityIds).toContain('0101');
        expect(without.abilityIds).not.toContain(WIND_BLADE_ABILITY_ID);
        const loadout = resolveCharacterLoadout(EQUIPMENT, { [WINDDANCER_TREE_ID]: [WINDDANCER_NODE_CORE] });
        expect(loadout.abilityIds).toContain(WIND_BLADE_ABILITY_ID);
        expect(loadout.abilityIds).toContain(WIND_SLASH_ABILITY_ID);
        expect(loadout.abilityIds).toContain('0101');
        expect(loadout.abilityIds).not.toContain(SWIFT_DASH_ABILITY_ID);
    });

    it('core node lowers max health and max Movement Points', () => {
        const bonuses = computePassiveBonuses({ [WINDDANCER_TREE_ID]: [WINDDANCER_NODE_CORE] });
        expect(bonuses[PassiveStatKey.MaxHealth]?.add).toBe(-WINDDANCER_CORE_MAX_HEALTH_PENALTY);
        expect(bonuses[PassiveStatKey.MaxMovementPoints]?.add).toBe(-WINDDANCER_CORE_MOVEMENT_PENALTY);
        expect(WINDDANCER_CORE_MOVEMENT_PENALTY).toBe(1);
    });

    it('Swift Dash adds the card alongside Dodge', () => {
        const loadout = resolveCharacterLoadout(EQUIPMENT, {
            [WINDDANCER_TREE_ID]: [WINDDANCER_NODE_CORE, WINDDANCER_NODE_SWIFT_DASH],
        });
        expect(loadout.abilityIds).toContain(SWIFT_DASH_ABILITY_ID);
        expect(loadout.abilityIds).toContain('0101');
    });

    it.each([
        [WINDDANCER_NODE_SWIFT_DASH, SWIFT_DASH_ABILITY_ID],
        [WINDDANCER_NODE_GALE_SPIN, GALE_SPIN_ABILITY_ID],
        [WINDDANCER_NODE_WHIRLING_EDGE, WHIRLING_EDGE_ABILITY_ID],
    ])('%s requires the core and adds card %s', (nodeId, cardId) => {
        const n = node(nodeId);
        expect(n.prereqNodeIds).toEqual([WINDDANCER_NODE_CORE]);
        expect(n.requirements).toContainEqual({
            type: 'anyResearched',
            treeId: WINDDANCER_TREE_ID,
            nodeIds: [WINDDANCER_NODE_CORE],
        });
        expect(n.effects).toContainEqual({ type: 'addCard', cardId });
        expect(n.modifiesAbility).toEqual({ from: cardId, to: cardId });
        const loadout = resolveCharacterLoadout(EQUIPMENT, {
            [WINDDANCER_TREE_ID]: [WINDDANCER_NODE_CORE, nodeId],
        });
        expect(loadout.abilityIds).toContain(cardId);
    });

    it('costs satisfy the core research policy and lean toward Vigor', () => {
        for (const n of winddancerTree.nodes) {
            const tier = n.tier as number;
            expect(n.cost.attunement ?? 0, n.id).toBeGreaterThanOrEqual(minCoreResearchAttunement(tier));
            expect(n.cost.vigor ?? 0, n.id).toBeGreaterThanOrEqual(minCoreResearchVigor(tier));
            const total = researchResourceTotal(n.cost);
            expect(Math.abs(total - interpolatedCoreResearchTotal(tier)), n.id).toBeLessThanOrEqual(
                CORE_RESEARCH_TOTAL_SLACK,
            );
            const remaining = remainingAfterCoreFloors(n.cost, tier);
            expect(remaining.vigor, n.id).toBeGreaterThanOrEqual(remaining.attunement);
            expect(remaining.vigor, n.id).toBeGreaterThanOrEqual(remaining.metal);
        }
    });
});
