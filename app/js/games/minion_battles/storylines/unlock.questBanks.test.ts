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
    WOD_SWARMLING_SOURCE_BANK,
    WOD_SCAVENGE_THE_PLAINS_BANK,
    WOD_INVESTIGATE_THE_WILDLIFE_BANK,
    WOD_SOUTH_GATE_SWARM_BANK,
    WOD_CRYSTAL_CORRUPTION_BANK,
    WOD_FORAGE_THE_GARDEN_BANK,
    WOD_PICK_THE_ORCHARD_BANK,
    WOD_RAID_THE_ICE_HOUSE_BANK,
    WorldOfDarknessStoryline,
} from './WorldOfDarkness/WorldOfDarkness';
import { SWARMLING_SOURCE } from './WorldOfDarkness/quests/swarmling_source';
import { SOUTH_GATE_SWARM_QUEST } from './WorldOfDarkness/quests/south_gate_swarm';
import { CRYSTAL_CORRUPTION_QUEST } from './WorldOfDarkness/quests/crystal_corruption';
import { SCAVENGE_THE_PLAINS } from './WorldOfDarkness/quests/scavenge_the_plains';
import { INVESTIGATE_THE_WILDLIFE } from './WorldOfDarkness/quests/investigate_the_wildlife';
import {
    WOD_CH2_MAP_X_COL0,
    WOD_CH2_MAP_X_COL2,
    WOD_CH2_MAP_X_COL3,
    WOD_CH2_MAP_Y_ROW0,
    WOD_CH2_MAP_Y_ROW1,
} from './WorldOfDarkness/chapter2Map';
import { LOCATION_PLAINS_TAG } from './WorldOfDarkness/questMissions/questMissionConstants';
import {
    CAMPSITE_2_MISSION_ID,
    CAMPSITE_CH2_FIRST_MISSION_ID,
    CAMPSITE_MISSION_ID,
} from './WorldOfDarkness/questMissions/campsite';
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

/** A one-clear plains quest picker that skips the two quests with their own questline nodes. */
const PLAINS_PICKER: QuestSlotBank = {
    id: 'test_plains_picker',
    requiredClears: 1,
    filters: {
        tags: [LOCATION_PLAINS_TAG],
        excludeQuestDefIds: [SCAVENGE_THE_PLAINS.id, SWARMLING_SOURCE.id],
    },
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

describe('WorldOfDarkness chapter 2 quest banks', () => {
    it('attaches every dedicated quest node to the storyline', () => {
        expect(WorldOfDarknessStoryline.questSlotBanks).toEqual([
            WOD_CRYSTAL_CORRUPTION_BANK,
            WOD_SCAVENGE_THE_PLAINS_BANK,
            WOD_INVESTIGATE_THE_WILDLIFE_BANK,
            WOD_SOUTH_GATE_SWARM_BANK,
            WOD_SWARMLING_SOURCE_BANK,
            WOD_FORAGE_THE_GARDEN_BANK,
            WOD_PICK_THE_ORCHARD_BANK,
            WOD_RAID_THE_ICE_HOUSE_BANK,
        ]);
        for (const bank of WorldOfDarknessStoryline.questSlotBanks ?? []) {
            expect(isDedicatedQuestBank(bank), bank.id).toBe(true);
        }
    });

    it('pins each node to its quest and map cell; Scavenge the Plains sits in Chapter 0', () => {
        expect(WOD_SWARMLING_SOURCE_BANK.questDefId).toBe(SWARMLING_SOURCE.id);
        expect(WOD_SWARMLING_SOURCE_BANK.mapPosition).toEqual({ x: WOD_CH2_MAP_X_COL2, y: WOD_CH2_MAP_Y_ROW0 });
        expect(WOD_CRYSTAL_CORRUPTION_BANK.questDefId).toBe(CRYSTAL_CORRUPTION_QUEST.id);
        expect(WOD_CRYSTAL_CORRUPTION_BANK.mapPosition).toEqual({ x: WOD_CH2_MAP_X_COL0, y: WOD_CH2_MAP_Y_ROW0 });
        expect(WOD_SOUTH_GATE_SWARM_BANK.questDefId).toBe(SOUTH_GATE_SWARM_QUEST.id);
        expect(WOD_SOUTH_GATE_SWARM_BANK.mapPosition).toEqual({ x: WOD_CH2_MAP_X_COL3, y: WOD_CH2_MAP_Y_ROW1 });
        expect(WOD_INVESTIGATE_THE_WILDLIFE_BANK.questDefId).toBe(INVESTIGATE_THE_WILDLIFE.id);
        expect(WOD_INVESTIGATE_THE_WILDLIFE_BANK.mapPosition).toEqual({ x: WOD_CH2_MAP_X_COL0, y: WOD_CH2_MAP_Y_ROW1 });
        expect(WOD_SCAVENGE_THE_PLAINS_BANK.questDefId).toBe(SCAVENGE_THE_PLAINS.id);
        expect(WOD_SCAVENGE_THE_PLAINS_BANK.mapPosition).toEqual({ x: WOD_CH0_MAP_X_COL2, y: WOD_CH0_MAP_Y_ROW1 });
    });

    it('unlocks Crystal Corruption and the side quest on core_awakening, but not the later questline nodes', () => {
        expect(isQuestSlotBankUnlocked(WOD_CRYSTAL_CORRUPTION_BANK, [])).toBe(false);
        expect(isQuestSlotBankUnlocked(WOD_CRYSTAL_CORRUPTION_BANK, [victoryMission('core_awakening')])).toBe(true);
        expect(WOD_INVESTIGATE_THE_WILDLIFE_BANK.unlockAfterQuestBankId).toBeUndefined();
        expect(
            getUnlockedQuestSlotBanks(WorldOfDarknessStoryline, [victoryMission('core_awakening')]),
        ).toEqual([
            WOD_CRYSTAL_CORRUPTION_BANK,
            WOD_SCAVENGE_THE_PLAINS_BANK,
            WOD_INVESTIGATE_THE_WILDLIFE_BANK,
            // Parked in Chapter 0 with no requirement: always open.
            WOD_FORAGE_THE_GARDEN_BANK,
            WOD_RAID_THE_ICE_HOUSE_BANK,
        ]);
    });

    it('opens Swarmling Source after the first campsite and South Gate Swarm after the second', () => {
        const afterCore = [victoryMission('core_awakening')];
        const banks = WorldOfDarknessStoryline.questSlotBanks ?? [];
        const crystalCleared = [bankVictory(CRYSTAL_CORRUPTION_QUEST.id, WOD_CRYSTAL_CORRUPTION_BANK.id)];
        // Swarmling Source waits for the campsite after Crystal Corruption, even once that quest is cleared.
        expect(isQuestSlotBankUnlocked(WOD_SWARMLING_SOURCE_BANK, afterCore, crystalCleared, banks)).toBe(false);
        expect(
            isQuestSlotBankUnlocked(
                WOD_SWARMLING_SOURCE_BANK,
                [...afterCore, victoryMission(CAMPSITE_CH2_FIRST_MISSION_ID)],
                crystalCleared,
                banks,
            ),
        ).toBe(true);
        expect(isQuestSlotBankUnlocked(WOD_SOUTH_GATE_SWARM_BANK, afterCore, crystalCleared, banks)).toBe(false);
        expect(
            isQuestSlotBankUnlocked(
                WOD_SOUTH_GATE_SWARM_BANK,
                [...afterCore, victoryMission(CAMPSITE_MISSION_ID)],
                crystalCleared,
                banks,
            ),
        ).toBe(true);
    });

    it('unlocks each campsite only once the questline node before it is cleared', () => {
        const done = [
            victoryMission('core_awakening'),
            victoryMission(CAMPSITE_CH2_FIRST_MISSION_ID),
            victoryMission(CAMPSITE_MISSION_ID),
        ];
        const swarmling = bankVictory(SWARMLING_SOURCE.id, WOD_SWARMLING_SOURCE_BANK.id);
        const crystal = bankVictory(CRYSTAL_CORRUPTION_QUEST.id, WOD_CRYSTAL_CORRUPTION_BANK.id);
        const southGate = bankVictory(SOUTH_GATE_SWARM_QUEST.id, WOD_SOUTH_GATE_SWARM_BANK.id);
        const unlocked = (results: QuestResult[]) => getUnlockedMissionIds(WorldOfDarknessStoryline, done, results);
        expect(unlocked([crystal]).has(CAMPSITE_CH2_FIRST_MISSION_ID)).toBe(true);
        expect(unlocked([crystal]).has(CAMPSITE_MISSION_ID)).toBe(false);
        expect(unlocked([crystal, swarmling]).has(CAMPSITE_MISSION_ID)).toBe(true);
        expect(unlocked([crystal, swarmling]).has(CAMPSITE_2_MISSION_ID)).toBe(false);
        expect(unlocked([crystal, swarmling, southGate]).has(CAMPSITE_2_MISSION_ID)).toBe(true);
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
        expect(bankAcceptsQuest(PLAINS_PICKER, SWARMLING_SOURCE)).toBe(false);
        expect(bankAcceptsQuest(PLAINS_PICKER, SCAVENGE_THE_PLAINS)).toBe(false);
        expect(bankAcceptsQuest(PLAINS_PICKER, INVESTIGATE_THE_WILDLIFE)).toBe(true);
        expect(bankAcceptsQuest(PLAINS_PICKER, OTHER_PLACEHOLDER_QUEST)).toBe(false);
    });

    it('lists only the pinned uncleared quest as eligible', () => {
        expect(
            getEligibleQuestsForBank(WOD_SWARMLING_SOURCE_BANK, CAMPAIGN_ID, [], pool).map((q) => q.id),
        ).toEqual([SWARMLING_SOURCE.id]);
        expect(
            getEligibleQuestsForBank(WOD_SCAVENGE_THE_PLAINS_BANK, CAMPAIGN_ID, [], pool).map((q) => q.id),
        ).toEqual([SCAVENGE_THE_PLAINS.id]);
        expect(
            getEligibleQuestsForBank(WOD_INVESTIGATE_THE_WILDLIFE_BANK, CAMPAIGN_ID, [], pool).map((q) => q.id),
        ).toEqual([INVESTIGATE_THE_WILDLIFE.id]);
        expect(
            getEligibleQuestsForBank(PLAINS_PICKER, CAMPAIGN_ID, [], pool).map((q) => q.id).sort(),
        ).toEqual([INVESTIGATE_THE_WILDLIFE.id]);
    });

    it('join-fills the dedicated bank before a matching picker', () => {
        const placement = placeQuestResultOnMap(
            { questDefId: SWARMLING_SOURCE.id, result: 'victory' },
            [
                WOD_SWARMLING_SOURCE_BANK,
                WOD_SCAVENGE_THE_PLAINS_BANK,
                WOD_INVESTIGATE_THE_WILDLIFE_BANK,
                PLAINS_PICKER,
            ],
            [],
            SWARMLING_SOURCE,
        );
        expect(placement).toEqual({
            placement: 'bank',
            bankId: WOD_SWARMLING_SOURCE_BANK.id,
        });
    });

    it('credits a matching picker when a quest is cleared on a dedicated node', () => {
        const investigate = [bankVictory(INVESTIGATE_THE_WILDLIFE.id, WOD_INVESTIGATE_THE_WILDLIFE_BANK.id)];
        expect(countQuestBankClears(PLAINS_PICKER, investigate)).toBe(1);
        expect(isQuestBankRequiredClearsSatisfied(PLAINS_PICKER, investigate)).toBe(true);
        expect(getQuestBankVictorySlots(PLAINS_PICKER, investigate).map((r) => r.questDefId)).toEqual([
            INVESTIGATE_THE_WILDLIFE.id,
        ]);
        const swarmling = [bankVictory(SWARMLING_SOURCE.id, WOD_SWARMLING_SOURCE_BANK.id)];
        expect(countQuestBankClears(PLAINS_PICKER, swarmling)).toBe(0);
        expect(countQuestBankClears(WOD_SWARMLING_SOURCE_BANK, swarmling)).toBe(1);
        expect(countQuestBankClears(WOD_SCAVENGE_THE_PLAINS_BANK, swarmling)).toBe(0);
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
        const bank = PLAINS_PICKER;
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
                bankId: PLAINS_PICKER.id,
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
            bankId: PLAINS_PICKER.id,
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
