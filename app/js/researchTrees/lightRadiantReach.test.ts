import { describe, expect, it } from 'vitest';
import '../games/minion_battles/abilities/AbilityRegistry';
import { ImbuedBatAbility } from '../games/minion_battles/card_defs/08_light_core/0803_ImbuedBat/0803Ability';
import { LIGHT_RADIANT_REACH_MACE_DAMAGE_ADD } from './trees/light';
import { computeAbilityModifiersFromResearch } from './evaluator';
import { IMBUED_BAT_ABILITY_ID } from '../games/minion_battles/card_defs/08_light_core/0803_ImbuedBat/0803Constants';
import {
    LIGHT_NODE_IMBUEMENT,
    LIGHT_NODE_RADIANT_REACH,
    LIGHT_RADIANT_REACH_LEVELS,
    LIGHT_RADIANT_REACH_RANGE_MULT,
    LIGHT_TREE_ID,
    lightTree,
} from './trees/light';

describe('Radiant Reach research', () => {
    it('is a two-rank Light Imbuement upgrade that targets Imbued Bat', () => {
        const node = lightTree.nodes.find((n) => n.id === LIGHT_NODE_RADIANT_REACH);
        expect(node?.levels).toBe(LIGHT_RADIANT_REACH_LEVELS);
        expect(node?.prereqNodeIds).toEqual([LIGHT_NODE_IMBUEMENT]);
        expect(node?.abilityResearchModifiers?.[0]?.abilitySpecification).toEqual({
            type: 'abilityId',
            abilityId: IMBUED_BAT_ABILITY_ID,
        });
        expect(node?.abilityResearchModifiers?.[0]?.rangeMult).toBe(LIGHT_RADIANT_REACH_RANGE_MULT);
    });

    it('scales Imbued Bat rangeMult to half the bonus at rank 1 and double at max rank', () => {
        const rank1Mult = 1 + (LIGHT_RADIANT_REACH_RANGE_MULT - 1) / LIGHT_RADIANT_REACH_LEVELS;
        const trees = { [LIGHT_TREE_ID]: [LIGHT_NODE_RADIANT_REACH] };
        const rank1 = computeAbilityModifiersFromResearch(
            trees,
            undefined,
            undefined,
            { [LIGHT_TREE_ID]: { [LIGHT_NODE_RADIANT_REACH]: 1 } },
        );
        expect(rank1[IMBUED_BAT_ABILITY_ID]?.rangeMult).toBe(rank1Mult);

        const rankMax = computeAbilityModifiersFromResearch(
            trees,
            undefined,
            undefined,
            { [LIGHT_TREE_ID]: { [LIGHT_NODE_RADIANT_REACH]: LIGHT_RADIANT_REACH_LEVELS } },
        );
        expect(rankMax[IMBUED_BAT_ABILITY_ID]?.rangeMult).toBe(LIGHT_RADIANT_REACH_RANGE_MULT);
    });
});

describe('Radiant Reach mace damage', () => {
    it('raises the Imbued Mace hit to 12 from rank 1, and leaves the light arc at 8', () => {
        const research = (rank: number | null) => ({
            researchTrees: { [LIGHT_TREE_ID]: rank ? [LIGHT_NODE_IMBUEMENT, LIGHT_NODE_RADIANT_REACH] : [LIGHT_NODE_IMBUEMENT] },
            researchNodeLevels: rank ? { [LIGHT_TREE_ID]: { [LIGHT_NODE_RADIANT_REACH]: rank } } : {},
        });
        const without = ImbuedBatAbility.getTooltipText(research(null)).join(' ');
        expect(without).toMatch(/Deal \{8\} damage .* deals \{8\} damage/);
        for (const rank of [1, LIGHT_RADIANT_REACH_LEVELS]) {
            const text = ImbuedBatAbility.getTooltipText(research(rank)).join(' ');
            expect(text).toMatch(/Deal \{12\} damage .* deals \{8\} damage/);
        }
        expect(8 + LIGHT_RADIANT_REACH_MACE_DAMAGE_ADD).toBe(12);
    });
});
