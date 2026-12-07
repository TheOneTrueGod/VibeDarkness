import { describe, expect, it } from 'vitest';
import type { QuestRunState, QuestSlotBank } from '../../../../storylines/questTypes';
import { SWARMLING_SOURCE } from '../../../../storylines/WorldOfDarkness/quests/swarmling_source';
import { CRYSTAL_CORRUPTION_QUEST } from '../../../../storylines/WorldOfDarkness/quests/crystal_corruption';
import { CIRCLE_R, questBankPips, questPipPositions } from './missionMapHelpers';

const STEPS = SWARMLING_SOURCE.slots.length;

function dedicatedBank(questDefId: string): QuestSlotBank {
    return { id: 'bank', requiredClears: 1, filters: {}, questDefId };
}

function run(currentSlotIndex: number): QuestRunState {
    return {
        runId: 'r',
        questDefId: SWARMLING_SOURCE.id,
        runSeed: 1,
        status: 'active',
        currentSlotIndex,
        resolvedSlots: [],
        questCharacter: { sourceCharacterId: 'c', equipment: [], selectedAbilityIds: [] },
    };
}

describe('quest bank progress pips', () => {
    it('counts a multi-mission quest by its finished missions', () => {
        const bank = dedicatedBank(SWARMLING_SOURCE.id);
        expect(STEPS).toBeGreaterThan(1);
        expect(questBankPips(bank, 0, [], null)).toEqual({ done: 0, total: STEPS });
        expect(questBankPips(bank, 0, [], run(1))).toEqual({ done: 1, total: STEPS });
        expect(questBankPips(bank, 1, [{ questDefId: SWARMLING_SOURCE.id, result: 'victory' }], null))
            .toEqual({ done: STEPS, total: STEPS });
    });

    it('draws no pips for a single-mission quest', () => {
        expect(CRYSTAL_CORRUPTION_QUEST.slots).toHaveLength(1);
        expect(questBankPips(dedicatedBank(CRYSTAL_CORRUPTION_QUEST.id), 0, [], null)).toBeNull();
    });

    it('counts a quest board by its required clears', () => {
        const board: QuestSlotBank = { id: 'board', requiredClears: 3, filters: {} };
        expect(questBankPips(board, 5, [], null)).toEqual({ done: 3, total: 3 });
        expect(questBankPips({ ...board, requiredClears: 1 }, 0, [], null)).toBeNull();
    });

    it('lays pips out symmetrically on an arc above the node', () => {
        const pips = questPipPositions(4);
        expect(pips.every((p) => p.y < -CIRCLE_R)).toBe(true);
        expect(pips[0]!.x).toBeCloseTo(-pips[3]!.x);
        expect(pips[0]!.y).toBeCloseTo(pips[3]!.y);
        expect(pips[0]!.x).toBeLessThan(pips[1]!.x);
    });
});
