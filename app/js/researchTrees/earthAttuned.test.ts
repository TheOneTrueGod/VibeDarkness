import { describe, expect, it } from 'vitest';
import '../games/minion_battles/abilities/AbilityRegistry';
import { computePassiveBonuses } from './passiveBonuses';
import { computeAbilityModifiersFromResearch } from './evaluator';
import { PassiveStatKey, type AbilityModifier } from './types';
import { EARTH_NODE_EARTH_CORE, EARTH_TREE_ID, earthTree } from './trees/earth';
import {
    EARTH_ATTUNED_CLAW_USES,
    TRAINING_NODE_EARTH_ATTUNED,
    TRAINING_TREE_ID,
    trainingTree,
} from './trees/training';
import { CORE_ITEM_IDS } from '../games/minion_battles/character_defs/items';
import { Unit } from '../games/minion_battles/game/units/Unit';
import {
    applyAbilityResearchModifiersToRuntime,
    getAbilityUseConfig,
    initializeAbilityRuntimeForUnit,
    tickAbilityRecovery,
} from '../games/minion_battles/abilities/abilityUses';
import { ROUND_DURATION } from '../games/minion_battles/game/gameConstants';

const CLAW_IDS = ['0111', '0534'] as const;

function makeClawUnit(abilityId: string, modifiers: Record<string, AbilityModifier>): Unit {
    const unit = new Unit({
        id: 'u', x: 0, y: 0, hp: 50, speed: 100, teamId: 'player', ownerId: 'p1',
        characterId: 'player', name: 'U', abilities: [abilityId],
    });
    unit.abilityModifiers = modifiers;
    initializeAbilityRuntimeForUnit(unit);
    applyAbilityResearchModifiersToRuntime(unit, modifiers);
    return unit;
}

describe('Earth Attuned research', () => {
    it('is a single-level Training node gated on the Earth Core, drawn in Earth chrome', () => {
        expect(earthTree.nodes.some((n) => n.id === TRAINING_NODE_EARTH_ATTUNED)).toBe(false);
        const node = trainingTree.nodes.find((n) => n.id === TRAINING_NODE_EARTH_ATTUNED);
        expect(node?.levels ?? 1).toBe(1);
        expect(node?.levelTiers).toBeUndefined();
        expect(node?.chromeTreeId).toBe(EARTH_TREE_ID);
        expect(node?.requirements).toEqual(expect.arrayContaining([
            { type: 'characterHasEquippedItem', itemId: CORE_ITEM_IDS.EarthCore },
            { type: 'anyResearched', treeId: EARTH_TREE_ID, nodeIds: [EARTH_NODE_EARTH_CORE] },
        ]));
    });

    it('does not grant movement (the Earth Core item does)', () => {
        const bag = computePassiveBonuses({ [TRAINING_TREE_ID]: [TRAINING_NODE_EARTH_ATTUNED] });
        expect(bag[PassiveStatKey.MaxMovementPoints]).toBeUndefined();
        expect(bag[PassiveStatKey.MovementRegenPerRound]).toBeUndefined();
    });

    it('gives Bone Claws and Digging Claws +1 max use', () => {
        const mods = computeAbilityModifiersFromResearch({ [TRAINING_TREE_ID]: [TRAINING_NODE_EARTH_ATTUNED] });
        for (const id of CLAW_IDS) {
            expect(mods[id]?.maxUsesFlat).toBe(EARTH_ATTUNED_CLAW_USES);
        }
    });
});

describe('Bone Claws / Digging Claws recovery', () => {
    it('Earth Attuned adds a max use and recovers one more use over a round', () => {
        for (const id of CLAW_IDS) {
            const baseMax = getAbilityUseConfig(id).maxUses;
            const unit = makeClawUnit(id, { [id]: { maxUsesFlat: 1 } });
            const runtime = unit.abilityRuntime[id]!;
            expect(runtime.maxUses).toBe(baseMax + 1);

            runtime.currentUses = 0;
            tickAbilityRecovery(unit, ROUND_DURATION);
            expect(runtime.currentUses).toBe(baseMax + 1);
        }
    });
});
