/**
 * Quest slot bank unlock / eligibility / join-fill / mission gate tests.
 */

import { describe, expect, it } from 'vitest';
import type { MissionResult } from '../../../types';
import {
    countQuestBankClears,
    getEligibleQuestsForBank,
    getOptionalEligibleQuests,
    getQuestBankVictorySlots,
    getUnlockedMissionIds,
    getUnlockedQuestSlotBanks,
    isQuestBankRequiredClearsSatisfied,
    isQuestSlotBankUnlocked,
    listQuestVictoryResults,
    placeQuestResultOnMap,
    questMatchesFilters,
    bankAcceptsQuest,
    isDedicatedQuestBank,
} from './unlock';
import type { QuestDef, QuestResult, QuestSlotBank } from './questTypes';
import type { StorylineDef } from './types';
import {
    WOD_EXAMPLE_QUEST_BANK,
    WOD_EXAMPLE_QUEST_BANK_ID,
    WOD_EXAMPLE_QUEST_BANK_REQUIRED_CLEARS,
    WOD_SWARMLING_SOURCE_BANK,
    WOD_SCAVENGE_THE_PLAINS_BANK,
    WOD_INVESTIGATE_THE_WILDLIFE_BANK,
    WOD_POST_CORE_QUEST_BANK_2,
    WOD_POST_CORE_QUEST_BANK_2_ID,
    WOD_POST_CORE_QUEST_BANK_3,
    WOD_POST_CORE_QUEST_BANK_3_ID,
    WOD_SOUTH_GATE_SWARM_BANK,
    WOD_CRYSTAL_CORRUPTION_BANK,
    WOD_FORAGE_THE_GARDEN_BANK,
    WOD_SURFACE_QUEST_FILTERS,
    WorldOfDarknessStoryline,
} from './WorldOfDarkness/WorldOfDarkness';
import { SWARMLING_SOURCE } from './WorldOfDarkness/quests/swarmling_source';
import { SOUTH_GATE_SWARM_QUEST } from './WorldOfDarkness/quests/south_gate_swarm';
import { CRYSTAL_CORRUPTION_QUEST } from './WorldOfDarkness/quests/crystal_corruption';
import { SCAVENGE_THE_PLAINS } from './WorldOfDarkness/quests/scavenge_the_plains';
import { INVESTIGATE_THE_WILDLIFE } from './WorldOfDarkness/quests/investigate_the_wildlife';
import {
    WOD_CH2_MAP_X_COL0,
    WOD_CH2_MAP_X_COL1,
    WOD_CH2_MAP_X_COL2,
    WOD_CH2_MAP_X_COL3,
    WOD_CH2_MAP_Y_ROW0,
    WOD_CH2_MAP_Y_ROW1,
    WOD_CH2_MAP_Y_SIDE_QUEST_ROW,
} from './WorldOfDarkness/chapter2Map';
import { LOCATION_PLAINS_TAG } from './WorldOfDarkness/questMissions/questMissionConstants';
import { CAMPSITE_CH2_FIRST_MISSION_ID } from './WorldOfDarkness/questMissions/campsite';
import { WOD_CH0_MAP_X_COL2, WOD_CH0_MAP_Y_ROW1 } from './WorldOfDarkness/chapter0Map';

const CAMPAIGN_ID = 'world_of_darkness';

const OTHER_PLACEHOLDER_QUEST: QuestDef = {
    id: 'other_placeholder_quest',
    title: 'Other placeholder',
    campaignId: CAMPAIGN_ID,
    tags: ['placeholder'],
    slots: [{ kind: 'fixed', missionId: 'dark_awakening' }],
};

const NON_MATCHING_QUEST: QuestDef = {
    id: 'story_only_quest',
    title: 'Story only',
    campaignId: CAMPAIGN_ID,
    tags: ['story'],
    slots: [{ kind: 'fixed', missionId: 'dark_awakening' }],
};

const REGION_QUEST: QuestDef = {
    id: 'region_quest',
    title: 'Region quest',
    campaignId: CAMPAIGN_ID,
    tags: ['placeholder'],
    regionIds: ['north'],
    slots: [{ kind: 'fixed', missionId: 'dark_awakening' }],
};

function victoryMission(missionId: string): MissionResult {
    return { missionId, result: 'victory' };
}

function bankVictory(questDefId: string, bankId: string): QuestResult {
    return {
        questDefId,
        result: 'victory',
        placement: 'bank',
        bankId,
    };
}

describe('WorldOfDarkness post–Core Awakening quest bank', () => {
    it('is attached to the storyline as a side-quest picker with requiredClears = 1', () => {
        expect(WorldOfDarknessStoryline.questSlotBanks).toEqual([
            WOD_SWARMLING_SOURCE_BANK,
            WOD_SCAVENGE_THE_PLAINS_BANK,
            WOD_INVESTIGATE_THE_WILDLIFE_BANK,
            WOD_SOUTH_GATE_SWARM_BANK,
            WOD_CRYSTAL_CORRUPTION_BANK,
            WOD_EXAMPLE_QUEST_BANK,
            WOD_POST_CORE_QUEST_BANK_2,
            WOD_POST_CORE_QUEST_BANK_3,
            WOD_FORAGE_THE_GARDEN_BANK,
        ]);
        expect(WOD_EXAMPLE_QUEST_BANK.requiredClears).toBe(WOD_EXAMPLE_QUEST_BANK_REQUIRED_CLEARS);
        expect(WOD_EXAMPLE_QUEST_BANK_REQUIRED_CLEARS).toBe(1);
        expect(WOD_EXAMPLE_QUEST_BANK.isSideQuest).toBe(true);
        expect(WOD_EXAMPLE_QUEST_BANK.unlockAfterMissionId).toBe('core_awakening');
        expect(WOD_EXAMPLE_QUEST_BANK.questDefId).toBeUndefined();
        expect(WOD_EXAMPLE_QUEST_BANK.mapPosition).toEqual({
            x: WOD_CH2_MAP_X_COL0,
            y: WOD_CH2_MAP_Y_ROW0,
        });
    });

    it('pins Swarmling Source and Investigate the Wildlife as side-quest-row nodes; Scavenge the Plains sits in Chapter 0', () => {
        expect(isDedicatedQuestBank(WOD_SWARMLING_SOURCE_BANK)).toBe(true);
        expect(WOD_SWARMLING_SOURCE_BANK.questDefId).toBe(SWARMLING_SOURCE.id);
        expect(WOD_SWARMLING_SOURCE_BANK.mapPosition).toEqual({
            x: WOD_CH2_MAP_X_COL0,
            y: WOD_CH2_MAP_Y_SIDE_QUEST_ROW,
        });
        expect(isDedicatedQuestBank(WOD_SCAVENGE_THE_PLAINS_BANK)).toBe(true);
        expect(WOD_SCAVENGE_THE_PLAINS_BANK.questDefId).toBe(SCAVENGE_THE_PLAINS.id);
        expect(WOD_SCAVENGE_THE_PLAINS_BANK.mapPosition).toEqual({
            x: WOD_CH0_MAP_X_COL2,
            y: WOD_CH0_MAP_Y_ROW1,
        });
        expect(isDedicatedQuestBank(WOD_INVESTIGATE_THE_WILDLIFE_BANK)).toBe(true);
        expect(WOD_INVESTIGATE_THE_WILDLIFE_BANK.questDefId).toBe(INVESTIGATE_THE_WILDLIFE.id);
        expect(WOD_INVESTIGATE_THE_WILDLIFE_BANK.mapPosition).toEqual({
            x: WOD_CH2_MAP_X_COL1,
            y: WOD_CH2_MAP_Y_SIDE_QUEST_ROW,
        });
        expect(WOD_EXAMPLE_QUEST_BANK.filters).toEqual(WOD_SURFACE_QUEST_FILTERS);
        expect(WOD_EXAMPLE_QUEST_BANK.filters.excludeQuestDefIds).toEqual([SCAVENGE_THE_PLAINS.id]);
        expect(SWARMLING_SOURCE.tags).toContain(LOCATION_PLAINS_TAG);
        expect(SCAVENGE_THE_PLAINS.tags).toContain(LOCATION_PLAINS_TAG);
        expect(INVESTIGATE_THE_WILDLIFE.tags).toContain(LOCATION_PLAINS_TAG);
    });

    it('unlocks the first picker and every side quest but Investigate the Wildlife on core_awakening', () => {
        expect(isQuestSlotBankUnlocked(WOD_EXAMPLE_QUEST_BANK, [])).toBe(false);
        expect(
            isQuestSlotBankUnlocked(WOD_EXAMPLE_QUEST_BANK, [victoryMission('core_awakening')]),
        ).toBe(true);
        expect(
            getUnlockedQuestSlotBanks(WorldOfDarknessStoryline, [victoryMission('core_awakening')]),
        ).toEqual([
            WOD_SWARMLING_SOURCE_BANK,
            WOD_SCAVENGE_THE_PLAINS_BANK,
            WOD_SOUTH_GATE_SWARM_BANK,
            WOD_CRYSTAL_CORRUPTION_BANK,
            WOD_EXAMPLE_QUEST_BANK,
        ]);
    });

    it('opens Investigate the Wildlife only once Swarmling Source is cleared', () => {
        expect(WOD_INVESTIGATE_THE_WILDLIFE_BANK.unlockAfterQuestBankId).toBe(WOD_SWARMLING_SOURCE_BANK.id);
        const banks = WorldOfDarknessStoryline.questSlotBanks ?? [];
        const afterCore = [victoryMission('core_awakening')];
        expect(isQuestSlotBankUnlocked(WOD_INVESTIGATE_THE_WILDLIFE_BANK, afterCore, [], banks)).toBe(false);
        // Clearing another side quest does not open it.
        const otherCleared = [bankVictory(SOUTH_GATE_SWARM_QUEST.id, WOD_SOUTH_GATE_SWARM_BANK.id)];
        expect(isQuestSlotBankUnlocked(WOD_INVESTIGATE_THE_WILDLIFE_BANK, afterCore, otherCleared, banks)).toBe(false);
        const swarmlingCleared = [bankVictory(SWARMLING_SOURCE.id, WOD_SWARMLING_SOURCE_BANK.id)];
        expect(isQuestSlotBankUnlocked(WOD_INVESTIGATE_THE_WILDLIFE_BANK, afterCore, swarmlingCleared, banks)).toBe(true);
        expect(
            getUnlockedQuestSlotBanks(WorldOfDarknessStoryline, afterCore, swarmlingCleared),
        ).toContain(WOD_INVESTIGATE_THE_WILDLIFE_BANK);
    });

    it('pins South Gate Swarm and Crystal Corruption as side quests; both fill Surface Quests', () => {
        expect(WOD_SOUTH_GATE_SWARM_BANK.questDefId).toBe(SOUTH_GATE_SWARM_QUEST.id);
        expect(WOD_SOUTH_GATE_SWARM_BANK.mapPosition!.y).toBe(WOD_CH2_MAP_Y_SIDE_QUEST_ROW);
        expect(WOD_CRYSTAL_CORRUPTION_BANK.questDefId).toBe(CRYSTAL_CORRUPTION_QUEST.id);
        expect(WOD_CRYSTAL_CORRUPTION_BANK.mapPosition!.y).toBe(WOD_CH2_MAP_Y_SIDE_QUEST_ROW);
        expect(bankAcceptsQuest(WOD_EXAMPLE_QUEST_BANK, CRYSTAL_CORRUPTION_QUEST)).toBe(true);
        expect(bankAcceptsQuest(WOD_EXAMPLE_QUEST_BANK, SOUTH_GATE_SWARM_QUEST)).toBe(true);
        const cleared = [
            bankVictory(CRYSTAL_CORRUPTION_QUEST.id, WOD_CRYSTAL_CORRUPTION_BANK.id),
            bankVictory(SOUTH_GATE_SWARM_QUEST.id, WOD_SOUTH_GATE_SWARM_BANK.id),
        ];
        expect(countQuestBankClears(WOD_POST_CORE_QUEST_BANK_3, cleared)).toBe(2);
        expect(countQuestBankClears(WOD_EXAMPLE_QUEST_BANK, [cleared[1]!])).toBe(1);
    });

    it('chains the second and third Surface Quests pickers on the campsite after the previous one', () => {
        expect(WOD_POST_CORE_QUEST_BANK_2.id).toBe(WOD_POST_CORE_QUEST_BANK_2_ID);
        // Chained through the campsite (which is gated on the previous picker), so the map line runs campsite → picker.
        expect(WOD_POST_CORE_QUEST_BANK_2.unlockAfterMissionId).toBe(CAMPSITE_CH2_FIRST_MISSION_ID);
        expect(WOD_POST_CORE_QUEST_BANK_2.unlockAfterQuestBankId).toBeUndefined();
        expect(WOD_POST_CORE_QUEST_BANK_2.requiredClears).toBe(2);
        expect(WOD_POST_CORE_QUEST_BANK_2.mapPosition).toEqual({
            x: WOD_CH2_MAP_X_COL2,
            y: WOD_CH2_MAP_Y_ROW0,
        });
        expect(WOD_POST_CORE_QUEST_BANK_2.filters).toEqual(WOD_SURFACE_QUEST_FILTERS);
        expect(WOD_POST_CORE_QUEST_BANK_3.id).toBe(WOD_POST_CORE_QUEST_BANK_3_ID);
        expect(WOD_POST_CORE_QUEST_BANK_3.unlockAfterMissionId).toBe('campsite');
        expect(WOD_POST_CORE_QUEST_BANK_3.requiredClears).toBe(3);
        expect(WOD_POST_CORE_QUEST_BANK_3.mapPosition).toEqual({
            x: WOD_CH2_MAP_X_COL3,
            y: WOD_CH2_MAP_Y_ROW1,
        });
        expect(WOD_POST_CORE_QUEST_BANK_3.filters).toEqual(WOD_SURFACE_QUEST_FILTERS);
        const afterCore = [victoryMission('core_awakening')];
        const banks = WorldOfDarknessStoryline.questSlotBanks ?? [];
        expect(isQuestSlotBankUnlocked(WOD_POST_CORE_QUEST_BANK_2, afterCore, [], banks)).toBe(false);
        const bank1Cleared = [bankVictory(SWARMLING_SOURCE.id, WOD_EXAMPLE_QUEST_BANK_ID)];
        // Surface Quests 2 waits for the campsite after picker 1, even once picker 1 is full.
        expect(
            isQuestSlotBankUnlocked(WOD_POST_CORE_QUEST_BANK_2, afterCore, bank1Cleared, banks),
        ).toBe(false);
        expect(
            isQuestSlotBankUnlocked(
                WOD_POST_CORE_QUEST_BANK_2,
                [...afterCore, victoryMission(CAMPSITE_CH2_FIRST_MISSION_ID)],
                bank1Cleared,
                banks,
            ),
        ).toBe(true);
        // Picker 3 still waits for the campsite after picker 2.
        expect(
            isQuestSlotBankUnlocked(WOD_POST_CORE_QUEST_BANK_3, afterCore, bank1Cleared, banks),
        ).toBe(false);
        expect(
            isQuestSlotBankUnlocked(
                WOD_POST_CORE_QUEST_BANK_3,
                [...afterCore, victoryMission('campsite')],
                bank1Cleared,
                banks,
            ),
        ).toBe(true);
    });
});

describe('dedicated quest banks', () => {
    const pool = [SWARMLING_SOURCE, SCAVENGE_THE_PLAINS, INVESTIGATE_THE_WILDLIFE, OTHER_PLACEHOLDER_QUEST];

    it('accepts only the pinned quest', () => {
        expect(bankAcceptsQuest(WOD_SWARMLING_SOURCE_BANK, SWARMLING_SOURCE)).toBe(true);
        expect(bankAcceptsQuest(WOD_SWARMLING_SOURCE_BANK, SCAVENGE_THE_PLAINS)).toBe(false);
        expect(bankAcceptsQuest(WOD_SCAVENGE_THE_PLAINS_BANK, SCAVENGE_THE_PLAINS)).toBe(true);
        expect(bankAcceptsQuest(WOD_SCAVENGE_THE_PLAINS_BANK, SWARMLING_SOURCE)).toBe(false);
        expect(bankAcceptsQuest(WOD_INVESTIGATE_THE_WILDLIFE_BANK, INVESTIGATE_THE_WILDLIFE)).toBe(true);
        expect(bankAcceptsQuest(WOD_INVESTIGATE_THE_WILDLIFE_BANK, SCAVENGE_THE_PLAINS)).toBe(false);
        expect(bankAcceptsQuest(WOD_EXAMPLE_QUEST_BANK, SWARMLING_SOURCE)).toBe(true);
        expect(bankAcceptsQuest(WOD_EXAMPLE_QUEST_BANK, SCAVENGE_THE_PLAINS)).toBe(false);
        expect(bankAcceptsQuest(WOD_EXAMPLE_QUEST_BANK, INVESTIGATE_THE_WILDLIFE)).toBe(true);
        expect(bankAcceptsQuest(WOD_EXAMPLE_QUEST_BANK, OTHER_PLACEHOLDER_QUEST)).toBe(false);
    });

    it('lists only the pinned uncleared quest as eligible', () => {
        expect(
            getEligibleQuestsForBank(
                WOD_SWARMLING_SOURCE_BANK,
                CAMPAIGN_ID,
                [],
                pool,
            ).map((q) => q.id),
        ).toEqual([SWARMLING_SOURCE.id]);
        expect(
            getEligibleQuestsForBank(
                WOD_SCAVENGE_THE_PLAINS_BANK,
                CAMPAIGN_ID,
                [],
                pool,
            ).map((q) => q.id),
        ).toEqual([SCAVENGE_THE_PLAINS.id]);
        expect(
            getEligibleQuestsForBank(
                WOD_INVESTIGATE_THE_WILDLIFE_BANK,
                CAMPAIGN_ID,
                [],
                pool,
            ).map((q) => q.id),
        ).toEqual([INVESTIGATE_THE_WILDLIFE.id]);
        expect(
            getEligibleQuestsForBank(
                WOD_EXAMPLE_QUEST_BANK,
                CAMPAIGN_ID,
                [],
                pool,
            ).map((q) => q.id).sort(),
        ).toEqual([SWARMLING_SOURCE.id, INVESTIGATE_THE_WILDLIFE.id].sort());
    });

    it('join-fills the dedicated bank before the Surface Quests picker', () => {
        const placement = placeQuestResultOnMap(
            { questDefId: SWARMLING_SOURCE.id, result: 'victory' },
            [
                WOD_SWARMLING_SOURCE_BANK,
                WOD_SCAVENGE_THE_PLAINS_BANK,
                WOD_INVESTIGATE_THE_WILDLIFE_BANK,
                WOD_EXAMPLE_QUEST_BANK,
            ],
            [],
            SWARMLING_SOURCE,
        );
        expect(placement).toEqual({
            placement: 'bank',
            bankId: WOD_SWARMLING_SOURCE_BANK.id,
        });
    });

    it('credits Surface Quests when a matching quest is cleared on a dedicated node', () => {
        const results = [bankVictory(SWARMLING_SOURCE.id, WOD_SWARMLING_SOURCE_BANK.id)];
        expect(countQuestBankClears(WOD_EXAMPLE_QUEST_BANK, results)).toBe(1);
        expect(isQuestBankRequiredClearsSatisfied(WOD_EXAMPLE_QUEST_BANK, results)).toBe(true);
        expect(getQuestBankVictorySlots(WOD_EXAMPLE_QUEST_BANK, results).map((r) => r.questDefId)).toEqual([
            SWARMLING_SOURCE.id,
        ]);
        expect(countQuestBankClears(WOD_SWARMLING_SOURCE_BANK, results)).toBe(1);
        expect(countQuestBankClears(WOD_SCAVENGE_THE_PLAINS_BANK, results)).toBe(0);
    });
});

describe('questMatchesFilters', () => {
    it('requires all filter tags and respects excludeQuestDefIds', () => {
        expect(questMatchesFilters(SWARMLING_SOURCE, { tags: ['placeholder'] })).toBe(true);
        expect(questMatchesFilters(SWARMLING_SOURCE, { tags: ['placeholder', 'missing'] })).toBe(
            false,
        );
        expect(
            questMatchesFilters(SWARMLING_SOURCE, {
                tags: ['placeholder'],
                excludeQuestDefIds: [SWARMLING_SOURCE.id],
            }),
        ).toBe(false);
    });

    it('requires overlapping regionIds when filter lists regions', () => {
        expect(questMatchesFilters(REGION_QUEST, { regionIds: ['north'] })).toBe(true);
        expect(questMatchesFilters(REGION_QUEST, { regionIds: ['south'] })).toBe(false);
        expect(questMatchesFilters(SWARMLING_SOURCE, { regionIds: ['north'] })).toBe(false);
    });
});

describe('getOptionalEligibleQuests / victory helpers', () => {
    const pool = [SWARMLING_SOURCE, OTHER_PLACEHOLDER_QUEST, NON_MATCHING_QUEST];

    it('lists uncleared campaign quests for the optional/side outlet', () => {
        const optional = getOptionalEligibleQuests(CAMPAIGN_ID, [], pool);
        expect(optional.map((q) => q.id).sort()).toEqual(
            [SWARMLING_SOURCE.id, OTHER_PLACEHOLDER_QUEST.id, NON_MATCHING_QUEST.id].sort(),
        );
    });

    it('excludes victory-cleared quests from optional list', () => {
        const optional = getOptionalEligibleQuests(
            CAMPAIGN_ID,
            [{ questDefId: SWARMLING_SOURCE.id, result: 'victory', placement: 'optional' }],
            pool,
        );
        expect(optional.map((q) => q.id).sort()).toEqual(
            [OTHER_PLACEHOLDER_QUEST.id, NON_MATCHING_QUEST.id].sort(),
        );
    });

    it('lists bank victory slots and victory results for map markers', () => {
        const bank = WOD_EXAMPLE_QUEST_BANK;
        const results = [
            bankVictory(SWARMLING_SOURCE.id, bank.id),
            {
                questDefId: NON_MATCHING_QUEST.id,
                result: 'victory' as const,
                placement: 'optional' as const,
            },
        ];
        expect(getQuestBankVictorySlots(bank, results).map((r) => r.questDefId)).toEqual([
            SWARMLING_SOURCE.id,
        ]);
        expect(listQuestVictoryResults(results).map((r) => r.questDefId).sort()).toEqual(
            [SWARMLING_SOURCE.id, NON_MATCHING_QUEST.id].sort(),
        );
    });
});

describe('getEligibleQuestsForBank / requiredClears', () => {
    const bank: QuestSlotBank = {
        id: 'test_bank',
        requiredClears: 2,
        filters: { tags: ['placeholder'] },
    };
    const pool = [SWARMLING_SOURCE, OTHER_PLACEHOLDER_QUEST, NON_MATCHING_QUEST];

    it('lists filter-matching uncleared quests only', () => {
        const eligible = getEligibleQuestsForBank(bank, CAMPAIGN_ID, [], pool);
        expect(eligible.map((q) => q.id).sort()).toEqual(
            [SWARMLING_SOURCE.id, OTHER_PLACEHOLDER_QUEST.id].sort(),
        );
    });

    it('excludes already victory-cleared quests', () => {
        const eligible = getEligibleQuestsForBank(
            bank,
            CAMPAIGN_ID,
            [{ questDefId: SWARMLING_SOURCE.id, result: 'victory', placement: 'optional' }],
            pool,
        );
        expect(eligible.map((q) => q.id)).toEqual([OTHER_PLACEHOLDER_QUEST.id]);
    });

    it('requiredClears satisfied only after enough bank placements', () => {
        expect(isQuestBankRequiredClearsSatisfied(bank, [])).toBe(false);
        expect(
            isQuestBankRequiredClearsSatisfied(bank, [
                bankVictory(SWARMLING_SOURCE.id, bank.id),
            ]),
        ).toBe(false);
        expect(
            countQuestBankClears(bank, [
                bankVictory(SWARMLING_SOURCE.id, bank.id),
                bankVictory(OTHER_PLACEHOLDER_QUEST.id, bank.id),
            ]),
        ).toBe(2);
        expect(
            isQuestBankRequiredClearsSatisfied(bank, [
                bankVictory(SWARMLING_SOURCE.id, bank.id),
                bankVictory(OTHER_PLACEHOLDER_QUEST.id, bank.id),
            ]),
        ).toBe(true);
        // Optional placements do not count toward the bank.
        expect(
            isQuestBankRequiredClearsSatisfied(bank, [
                {
                    questDefId: SWARMLING_SOURCE.id,
                    result: 'victory',
                    placement: 'optional',
                },
                {
                    questDefId: OTHER_PLACEHOLDER_QUEST.id,
                    result: 'victory',
                    placement: 'optional',
                },
            ]),
        ).toBe(false);
    });
});

describe('placeQuestResultOnMap (join-fill)', () => {
    const bankA: QuestSlotBank = {
        id: 'bank_a',
        requiredClears: 1,
        filters: { tags: ['placeholder'] },
    };
    const bankB: QuestSlotBank = {
        id: 'bank_b',
        requiredClears: 2,
        filters: { tags: ['placeholder'] },
    };

    it('places into the first open matching bank', () => {
        const placement = placeQuestResultOnMap(
            { questDefId: SWARMLING_SOURCE.id, result: 'victory' },
            [bankA, bankB],
            [],
            SWARMLING_SOURCE,
        );
        expect(placement).toEqual({ placement: 'bank', bankId: bankA.id });
    });

    it('spills to optional when matching banks are full', () => {
        const existing = [bankVictory('already_filled', bankA.id)];
        const placement = placeQuestResultOnMap(
            { questDefId: SWARMLING_SOURCE.id, result: 'victory' },
            [bankA],
            existing,
            SWARMLING_SOURCE,
        );
        expect(placement).toEqual({ placement: 'optional' });
    });

    it('spills to optional when filters do not match', () => {
        const placement = placeQuestResultOnMap(
            { questDefId: NON_MATCHING_QUEST.id, result: 'victory' },
            [bankA],
            [],
            NON_MATCHING_QUEST,
        );
        expect(placement).toEqual({ placement: 'optional' });
    });

    it('keeps prior victory placement on re-clear', () => {
        const existing: QuestResult[] = [
            {
                questDefId: SWARMLING_SOURCE.id,
                result: 'victory',
                placement: 'bank',
                bankId: WOD_EXAMPLE_QUEST_BANK_ID,
            },
        ];
        const placement = placeQuestResultOnMap(
            { questDefId: SWARMLING_SOURCE.id, result: 'victory' },
            [bankA],
            existing,
            SWARMLING_SOURCE,
        );
        expect(placement).toEqual({
            placement: 'bank',
            bankId: WOD_EXAMPLE_QUEST_BANK_ID,
        });
    });

    it('fills bank_b when bank_a is full', () => {
        const existing = [bankVictory('filled_a', bankA.id)];
        const placement = placeQuestResultOnMap(
            { questDefId: OTHER_PLACEHOLDER_QUEST.id, result: 'victory' },
            [bankA, bankB],
            existing,
            OTHER_PLACEHOLDER_QUEST,
        );
        expect(placement).toEqual({ placement: 'bank', bankId: bankB.id });
    });
});

describe('mission gated by quest bank (requiresQuestBankId)', () => {
    const gatedStoryline: StorylineDef = {
        id: 'gated_test',
        title: 'Gated',
        startMissionId: 'm1',
        edges: [
            { fromMissionId: 'm1', result: 'victory', toMissionId: 'm2' },
            {
                fromMissionId: 'm2',
                result: 'victory',
                toMissionId: 'm3',
                requiresQuestBankId: 'gate_bank',
            },
        ],
        questSlotBanks: [
            {
                id: 'gate_bank',
                unlockAfterMissionId: 'm2',
                requiredClears: 2,
                filters: { tags: ['placeholder'] },
            },
        ],
    };

    it('does not unlock gated mission until requiredClears are met', () => {
        const missionResults: MissionResult[] = [
            victoryMission('m1'),
            victoryMission('m2'),
        ];
        expect(getUnlockedMissionIds(gatedStoryline, missionResults, [])).toEqual(
            new Set(['m1', 'm2']),
        );
        expect(
            getUnlockedMissionIds(gatedStoryline, missionResults, [
                bankVictory('q1', 'gate_bank'),
            ]),
        ).toEqual(new Set(['m1', 'm2']));
        expect(
            getUnlockedMissionIds(gatedStoryline, missionResults, [
                bankVictory('q1', 'gate_bank'),
                bankVictory('q2', 'gate_bank'),
            ]),
        ).toEqual(new Set(['m1', 'm2', 'm3']));
    });
});
