import { describe, expect, it } from 'vitest';
import { computePassiveBonuses } from './passiveBonuses';
import { PassiveStatKey } from './types';
import { computeAbilityModifiersFromResearch } from './evaluator';
import { GATHER_LIGHT_ABILITY_ID, GATHER_LIGHT_WIDE_TAG } from '../games/minion_battles/card_defs/08_light_core/0804_GatherLight/0804Constants';
import { IMBUED_BAT_ABILITY_ID } from '../games/minion_battles/card_defs/08_light_core/0803_ImbuedBat/0803Constants';
import {
    LIGHT_CORE_FOLLOWUP_TIER,
    LIGHT_CORE_MAX_HEALTH_MULT,
    LIGHT_CORE_MOVEMENT_PENALTY,
    LIGHT_IMBUEMENT_TIER,
    LIGHT_NODE_CORE,
    LIGHT_NODE_GATHER_LIGHT,
    LIGHT_NODE_IMBUEMENT,
    LIGHT_TREE_ID,
    lightTree,
} from './trees/light';

describe('Gather Light research', () => {
    it('is a single-rank Light Core upgrade that widens the Gather Light patch', () => {
        const node = lightTree.nodes.find((n) => n.id === LIGHT_NODE_GATHER_LIGHT);
        expect(node?.tier).toBe(LIGHT_CORE_FOLLOWUP_TIER);
        expect(node?.levels).toBeUndefined();
        expect(node?.prereqNodeIds).toEqual([LIGHT_NODE_CORE]);
        expect(node?.effects).toEqual([]);
        expect(node?.abilityResearchModifiers?.[0]).toEqual({
            abilitySpecification: { type: 'abilityId', abilityId: GATHER_LIGHT_ABILITY_ID },
            addTags: [GATHER_LIGHT_WIDE_TAG],
        });
    });

    it('grants Gather Light from Light Core', () => {
        const core = lightTree.nodes.find((n) => n.id === LIGHT_NODE_CORE);
        expect(core?.effects).toEqual(
            expect.arrayContaining([{ type: 'addCard', cardId: GATHER_LIGHT_ABILITY_ID }]),
        );
    });

    it('Light Core grants +40% max health and -1 movement', () => {
        const core = lightTree.nodes.find((n) => n.id === LIGHT_NODE_CORE);
        expect(core?.passiveBonus).toEqual({
            [PassiveStatKey.MaxHealth]: { mult: LIGHT_CORE_MAX_HEALTH_MULT },
            [PassiveStatKey.MaxMovementPoints]: { add: -LIGHT_CORE_MOVEMENT_PENALTY },
            [PassiveStatKey.MovementRegenPerRound]: { add: -LIGHT_CORE_MOVEMENT_PENALTY },
        });
        const bonuses = computePassiveBonuses({ [LIGHT_TREE_ID]: [LIGHT_NODE_CORE] });
        expect(bonuses[PassiveStatKey.MaxHealth]?.mult).toBe(LIGHT_CORE_MAX_HEALTH_MULT);
        expect(bonuses[PassiveStatKey.MaxMovementPoints]?.add).toBe(-LIGHT_CORE_MOVEMENT_PENALTY);
        expect(bonuses[PassiveStatKey.MovementRegenPerRound]?.add).toBe(-LIGHT_CORE_MOVEMENT_PENALTY);
    });

    it('places Light Imbuement at tier 11 and grants only Imbued Bat', () => {
        const node = lightTree.nodes.find((n) => n.id === LIGHT_NODE_IMBUEMENT);
        expect(node?.tier).toBe(LIGHT_IMBUEMENT_TIER);
        expect(node?.effects).toEqual([{ type: 'addCard', cardId: IMBUED_BAT_ABILITY_ID }]);
    });

    it('adds the wide-patch tag to Gather Light once researched, and not before', () => {
        const owned = computeAbilityModifiersFromResearch({ [LIGHT_TREE_ID]: [LIGHT_NODE_GATHER_LIGHT] });
        expect(owned[GATHER_LIGHT_ABILITY_ID]?.addTags).toContain(GATHER_LIGHT_WIDE_TAG);
        expect(owned[GATHER_LIGHT_ABILITY_ID]?.resourceGainFlat).toBeUndefined();

        const without = computeAbilityModifiersFromResearch({ [LIGHT_TREE_ID]: [LIGHT_NODE_CORE] });
        expect(without[GATHER_LIGHT_ABILITY_ID]?.addTags ?? []).not.toContain(GATHER_LIGHT_WIDE_TAG);
    });
});
