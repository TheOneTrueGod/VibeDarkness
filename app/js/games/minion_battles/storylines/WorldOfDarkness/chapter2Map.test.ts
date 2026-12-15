/**
 * Chapter 2 Mission Map grid: the questline snakes over two rows; one side quest sits in a box
 * left of Displacer.
 */

import { describe, expect, it } from 'vitest';
import {
    WOD_CH2_MAP_COL_SPACING,
    WOD_CH2_MAP_ROW_SPACING,
    WOD_CH2_MAP_X_COL0,
    WOD_CH2_MAP_X_COL1,
    WOD_CH2_MAP_X_COL2,
    WOD_CH2_MAP_X_COL3,
    WOD_CH2_MAP_Y_ROW0,
    WOD_CH2_MAP_Y_ROW1,
    WOD_CH2_MAP_Y_ROW2,
    WOD_CH2_MAP_Y_ROW3,
    WOD_CH2_SIDE_QUEST_REGION,
} from './chapter2Map';
import {
    WOD_INVESTIGATE_THE_WILDLIFE_BANK,
    WOD_HUNT_THE_BOAR_BANK,
    WOD_FORAGE_THE_PLAINS_BANK,
    WOD_SOUTH_GATE_SWARM_BANK,
    WOD_CRYSTAL_CORRUPTION_BANK,
    WOD_SCAVENGE_THE_PLAINS_BANK,
    WOD_SWARMLING_SOURCE_BANK,
    WorldOfDarknessStoryline,
} from './WorldOfDarkness';
import { WOD_CH0_MAP_X_COL0, WOD_CH0_MAP_X_COL1, WOD_CH0_MAP_X_COL2, WOD_CH0_MAP_Y_ROW0, WOD_CH0_MAP_Y_ROW1 } from './chapter0Map';
import { COURT_MAGICIAN_MISSION } from './missions/013_court_magician';
import { CAMPSITE, CAMPSITE_2, CAMPSITE_CH2_FIRST } from './questMissions/campsite';
import { CRYSTAL_CORRUPTION } from './missions/004b_crystal_corruption';
import { DISPLACER } from './missions/006d_displacer';
import { THORNBINDER_ARENA } from './missions/006b_thornbinder_arena';
import { SOUTH_GATE_SWARM } from './missions/006c_south_gate_swarm';
import { EMBER_THRESHOLD } from './missions/007_ember_threshold';
import { THORN_MARCH } from './missions/008_thorn_march';
import { getQuestDef } from '../questRegistry';
import { resolveQuestSlots } from '../questSlotResolve';
import { isQuestSlotBankUnlocked } from '../unlock';
import { THE_CIRCLE } from './missions/010_circle_arena';

describe('chapter 2 mission map grid', () => {
    it('spaces columns and rows evenly', () => {
        expect(WOD_CH2_MAP_X_COL1 - WOD_CH2_MAP_X_COL0).toBe(WOD_CH2_MAP_COL_SPACING);
        expect(WOD_CH2_MAP_X_COL2 - WOD_CH2_MAP_X_COL1).toBe(WOD_CH2_MAP_COL_SPACING);
        expect(WOD_CH2_MAP_X_COL3 - WOD_CH2_MAP_X_COL2).toBe(WOD_CH2_MAP_COL_SPACING);
        expect(WOD_CH2_MAP_Y_ROW1 - WOD_CH2_MAP_Y_ROW0).toBe(WOD_CH2_MAP_ROW_SPACING);
    });

    it('snakes the questline: row 0 left to right, then wraps to row 1 moving left', () => {
        expect(WOD_CRYSTAL_CORRUPTION_BANK.mapPosition).toEqual({ x: WOD_CH2_MAP_X_COL0, y: WOD_CH2_MAP_Y_ROW0 });
        expect(CAMPSITE_CH2_FIRST.mapPosition).toEqual({ x: WOD_CH2_MAP_X_COL1, y: WOD_CH2_MAP_Y_ROW0 });
        expect(WOD_SWARMLING_SOURCE_BANK.mapPosition).toEqual({ x: WOD_CH2_MAP_X_COL2, y: WOD_CH2_MAP_Y_ROW0 });
        expect(CAMPSITE.mapPosition).toEqual({ x: WOD_CH2_MAP_X_COL3, y: WOD_CH2_MAP_Y_ROW0 });
        expect(WOD_SOUTH_GATE_SWARM_BANK.mapPosition).toEqual({ x: WOD_CH2_MAP_X_COL3, y: WOD_CH2_MAP_Y_ROW1 });
        expect(CAMPSITE_2.mapPosition).toEqual({ x: WOD_CH2_MAP_X_COL2, y: WOD_CH2_MAP_Y_ROW1 });
        expect(DISPLACER.mapPosition).toEqual({ x: WOD_CH2_MAP_X_COL1, y: WOD_CH2_MAP_Y_ROW1 });
    });

    it('puts Investigate the Wildlife in a labelled Side Quest box left of Displacer', () => {
        const pos = WOD_INVESTIGATE_THE_WILDLIFE_BANK.mapPosition!;
        expect(pos).toEqual({ x: WOD_CH2_MAP_X_COL0, y: WOD_CH2_MAP_Y_ROW1 });
        expect(pos.x).toBeLessThan(DISPLACER.mapPosition!.x);
        // Not gated on Crystal Corruption, so the map draws no line up to that node.
        expect(WOD_INVESTIGATE_THE_WILDLIFE_BANK.unlockAfterQuestBankId).toBeUndefined();
        const box = WOD_CH2_SIDE_QUEST_REGION;
        expect(box.label).toBe('Side Quest');
        expect(box.nodeKind).toBeUndefined();
        // The box holds the node, stays inside its own column and below row 0.
        expect(box.x).toBeLessThan(pos.x);
        expect(box.x + box.width).toBeGreaterThan(pos.x);
        expect(box.x + box.width).toBeLessThan((WOD_CH2_MAP_X_COL0 + WOD_CH2_MAP_X_COL1) / 2);
        expect(box.y).toBeLessThan(pos.y);
        expect(box.y + box.height).toBeGreaterThan(pos.y);
        expect(box.y).toBeGreaterThan(WOD_CH2_MAP_Y_ROW0);
        const ch2 = WorldOfDarknessStoryline.chapters!.find((c) => c.id === 'wod_ch2')!;
        expect(ch2.mapRegions).toEqual([box]);
        expect(ch2.mapDividers).toBeUndefined();
        expect(ch2.questBankIds).toEqual([
            WOD_CRYSTAL_CORRUPTION_BANK.id,
            WOD_SWARMLING_SOURCE_BANK.id,
            WOD_SOUTH_GATE_SWARM_BANK.id,
            WOD_INVESTIGATE_THE_WILDLIFE_BANK.id,
            WOD_HUNT_THE_BOAR_BANK.id,
            WOD_FORAGE_THE_PLAINS_BANK.id,
        ]);
    });

    it('offers optional side quests that grant food, inside the Side Quest box, never gating the main path', () => {
        const box = WOD_CH2_SIDE_QUEST_REGION;
        const edges = WorldOfDarknessStoryline.edges ?? [];
        const ch2 = WorldOfDarknessStoryline.chapters!.find((c) => c.id === 'wod_ch2')!;
        const foodBanks = [
            { bank: WOD_INVESTIGATE_THE_WILDLIFE_BANK, y: WOD_CH2_MAP_Y_ROW1 },
            { bank: WOD_HUNT_THE_BOAR_BANK, y: WOD_CH2_MAP_Y_ROW2 },
            { bank: WOD_FORAGE_THE_PLAINS_BANK, y: WOD_CH2_MAP_Y_ROW3 },
        ];
        for (const { bank, y } of foodBanks) {
            expect(bank.isSideQuest).toBe(true);
            expect(bank.mapPosition).toEqual({ x: WOD_CH2_MAP_X_COL0, y });
            expect(bank.mapPosition!.y).toBeGreaterThan(box.y);
            expect(bank.mapPosition!.y).toBeLessThan(box.y + box.height);
            expect(ch2.questBankIds).toContain(bank.id);
            expect(WorldOfDarknessStoryline.questSlotBanks).toContain(bank);
            const quest = getQuestDef(bank.questDefId!)!;
            expect(quest.completionRewards?.resourceDelta?.hunger).toBeGreaterThan(0);
            // Every slot resolves, and no main-path edge requires the side quest.
            expect(resolveQuestSlots(quest, { runSeed: 1 })).toHaveLength(quest.slots.length);
            expect(edges.some((e) => e.requiresQuestBankId === bank.id)).toBe(false);
            expect(isQuestSlotBankUnlocked(bank, [])).toBe(false);
            expect(isQuestSlotBankUnlocked(bank, [{ missionId: 'core_awakening', result: 'victory' } as never])).toBe(true);
        }
    });

    it('chains each node on the previous one', () => {
        const edges = WorldOfDarknessStoryline.edges ?? [];
        expect(WOD_CRYSTAL_CORRUPTION_BANK.unlockAfterMissionId).toBe('core_awakening');
        expect(edges.find((e) => e.toMissionId === CAMPSITE_CH2_FIRST.missionId)?.requiresQuestBankId).toBe(WOD_CRYSTAL_CORRUPTION_BANK.id);
        expect(WOD_SWARMLING_SOURCE_BANK.unlockAfterMissionId).toBe(CAMPSITE_CH2_FIRST.missionId);
        expect(edges.map((e) => e.toMissionId)).not.toContain('campsite_3');
        expect(edges.map((e) => e.toMissionId)).not.toContain('campsite_4');
        expect(edges.find((e) => e.toMissionId === 'campsite')?.requiresQuestBankId).toBe(WOD_SWARMLING_SOURCE_BANK.id);
        expect(WOD_SOUTH_GATE_SWARM_BANK.unlockAfterMissionId).toBe('campsite');
        expect(edges.find((e) => e.toMissionId === 'campsite_2')?.requiresQuestBankId).toBe(WOD_SOUTH_GATE_SWARM_BANK.id);
        expect(edges.map((e) => e.toMissionId)).not.toContain('south_gate_swarm');
    });

    it('puts the unused missions in the admin-only Chapter 0, not chapter 2', () => {
        const ch0 = WorldOfDarknessStoryline.chapters!.find((c) => c.id === 'wod_ch0')!;
        expect(ch0.adminOnly).toBe(true);
        expect(ch0.numeral).toBe('0');
        expect(ch0.missionIds).toEqual(['thornbinder_arena', 'south_gate_swarm', 'crystal_corruption', 'the_circle', 'court_magician']);
        const ch2 = WorldOfDarknessStoryline.chapters!.find((c) => c.id === 'wod_ch2')!.missionIds;
        for (const id of ch0.missionIds) expect(ch2).not.toContain(id);
        const targets = (WorldOfDarknessStoryline.edges ?? []).map((e) => e.toMissionId);
        for (const id of ch0.missionIds) expect(targets).not.toContain(id);
    });

    it('parks Scavenge the Plains in Chapter 0, not chapter 2', () => {
        const ch0 = WorldOfDarknessStoryline.chapters!.find((c) => c.id === 'wod_ch0')!;
        const ch2 = WorldOfDarknessStoryline.chapters!.find((c) => c.id === 'wod_ch2')!;
        expect(ch0.questBankIds).toEqual([WOD_SCAVENGE_THE_PLAINS_BANK.id]);
        expect(ch2.questBankIds).not.toContain(WOD_SCAVENGE_THE_PLAINS_BANK.id);
        expect(WOD_SCAVENGE_THE_PLAINS_BANK.mapPosition).toEqual({ x: WOD_CH0_MAP_X_COL2, y: WOD_CH0_MAP_Y_ROW1 });
    });

    it('lays Chapter 0 out: Thornbinder, South Gate and the Court Magician on row 0, the rest on row 1', () => {
        expect(THORNBINDER_ARENA.mapPosition).toEqual({ x: WOD_CH0_MAP_X_COL0, y: WOD_CH0_MAP_Y_ROW0 });
        expect(SOUTH_GATE_SWARM.mapPosition).toEqual({ x: WOD_CH0_MAP_X_COL1, y: WOD_CH0_MAP_Y_ROW0 });
        expect(CRYSTAL_CORRUPTION.mapPosition).toEqual({ x: WOD_CH0_MAP_X_COL0, y: WOD_CH0_MAP_Y_ROW1 });
        expect(THE_CIRCLE.mapPosition).toEqual({ x: WOD_CH0_MAP_X_COL1, y: WOD_CH0_MAP_Y_ROW1 });
        expect(COURT_MAGICIAN_MISSION.mapPosition).toEqual({ x: WOD_CH0_MAP_X_COL2, y: WOD_CH0_MAP_Y_ROW0 });
    });

    it('keeps Thornbinder Arena disabled', () => {
        expect(THORNBINDER_ARENA.disabled).toBe(true);
    });

    it('removes Ember at the Threshold and Thorn March from the map', () => {
        expect(EMBER_THRESHOLD.mapPosition).toBeUndefined();
        expect(THORN_MARCH.mapPosition).toBeUndefined();
    });
});
