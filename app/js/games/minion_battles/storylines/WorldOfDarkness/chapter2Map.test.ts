/**
 * Chapter 2 Mission Map grid: Ember / Thorn March left the map; remaining chain slid clockwise.
 */

import { describe, expect, it } from 'vitest';
import {
    WOD_CH2_MAP_COL_SPACING,
    WOD_CH2_MAP_DIVIDER_OFFSET,
    WOD_CH2_MAP_ROW_SPACING,
    WOD_CH2_MAP_SIDE_QUEST_OFFSET,
    WOD_CH2_MAP_X_COL0,
    WOD_CH2_MAP_X_COL1,
    WOD_CH2_MAP_X_COL2,
    WOD_CH2_MAP_X_COL3,
    WOD_CH2_MAP_Y_ROW0,
    WOD_CH2_MAP_Y_ROW1,
    WOD_CH2_MAP_Y_SIDE_QUEST_DIVIDER,
    WOD_CH2_MAP_Y_SIDE_QUEST_ROW,
} from './chapter2Map';
import {
    WOD_INVESTIGATE_THE_WILDLIFE_BANK,
    WOD_POST_CORE_QUEST_BANK_2,
    WOD_POST_CORE_QUEST_BANK_3,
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
import { THE_CIRCLE } from './missions/010_circle_arena';

describe('chapter 2 mission map grid', () => {
    it('keeps 220px column spacing and tightened row spacing', () => {
        expect(WOD_CH2_MAP_X_COL1 - WOD_CH2_MAP_X_COL0).toBe(WOD_CH2_MAP_COL_SPACING);
        expect(WOD_CH2_MAP_X_COL2 - WOD_CH2_MAP_X_COL1).toBe(WOD_CH2_MAP_COL_SPACING);
        expect(WOD_CH2_MAP_X_COL3 - WOD_CH2_MAP_X_COL2).toBe(WOD_CH2_MAP_COL_SPACING);
        expect(WOD_CH2_MAP_Y_ROW1 - WOD_CH2_MAP_Y_ROW0).toBe(WOD_CH2_MAP_ROW_SPACING);
        expect(WOD_CH2_MAP_ROW_SPACING).toBe(110);
        expect(WOD_CH2_MAP_Y_SIDE_QUEST_DIVIDER - WOD_CH2_MAP_Y_ROW1).toBe(WOD_CH2_MAP_DIVIDER_OFFSET);
        expect(WOD_CH2_MAP_Y_SIDE_QUEST_ROW - WOD_CH2_MAP_Y_ROW1).toBe(WOD_CH2_MAP_SIDE_QUEST_OFFSET);
        expect(WOD_CH2_MAP_DIVIDER_OFFSET).toBe(80);
        expect(WOD_CH2_MAP_SIDE_QUEST_OFFSET).toBe(160);
    });

    it('snakes the questline: row 0 left to right, then wraps to row 1 moving left', () => {
        expect(WOD_SWARMLING_SOURCE_BANK.mapPosition).toEqual({ x: WOD_CH2_MAP_X_COL0, y: WOD_CH2_MAP_Y_ROW0 });
        expect(CAMPSITE_CH2_FIRST.mapPosition).toEqual({ x: WOD_CH2_MAP_X_COL1, y: WOD_CH2_MAP_Y_ROW0 });
        expect(WOD_POST_CORE_QUEST_BANK_2.mapPosition).toEqual({ x: WOD_CH2_MAP_X_COL2, y: WOD_CH2_MAP_Y_ROW0 });
        expect(CAMPSITE.mapPosition).toEqual({ x: WOD_CH2_MAP_X_COL3, y: WOD_CH2_MAP_Y_ROW0 });
        expect(WOD_POST_CORE_QUEST_BANK_3.mapPosition).toEqual({ x: WOD_CH2_MAP_X_COL3, y: WOD_CH2_MAP_Y_ROW1 });
        expect(CAMPSITE_2.mapPosition).toEqual({ x: WOD_CH2_MAP_X_COL2, y: WOD_CH2_MAP_Y_ROW1 });
        expect(DISPLACER.mapPosition).toEqual({ x: WOD_CH2_MAP_X_COL1, y: WOD_CH2_MAP_Y_ROW1 });
    });

    it('puts dedicated side quests one column in from each edge, so the long titles fit', () => {
        const row = [
            WOD_CRYSTAL_CORRUPTION_BANK,
            WOD_SOUTH_GATE_SWARM_BANK,
            WOD_INVESTIGATE_THE_WILDLIFE_BANK,
        ];
        const cols = [WOD_CH2_MAP_X_COL1, WOD_CH2_MAP_X_COL2, WOD_CH2_MAP_X_COL3];
        row.forEach((bank, i) => {
            expect(bank.mapPosition).toEqual({ x: cols[i], y: WOD_CH2_MAP_Y_SIDE_QUEST_ROW });
        });
        // Not gated on Swarmling Source, so the map draws no line up to that node.
        expect(WOD_INVESTIGATE_THE_WILDLIFE_BANK.unlockAfterQuestBankId).toBeUndefined();
        const ch2 = WorldOfDarknessStoryline.chapters!.find((c) => c.id === 'wod_ch2')!;
        expect(ch2.questBankIds).toEqual([
            WOD_SWARMLING_SOURCE_BANK.id,
            ...row.map((b) => b.id),
            WOD_POST_CORE_QUEST_BANK_2.id,
            WOD_POST_CORE_QUEST_BANK_3.id,
        ]);
        expect(WOD_CH2_MAP_Y_SIDE_QUEST_DIVIDER).toBeGreaterThan(WOD_CH2_MAP_Y_ROW1);
        expect(WOD_CH2_MAP_Y_SIDE_QUEST_DIVIDER).toBeLessThan(WOD_CH2_MAP_Y_SIDE_QUEST_ROW);
        expect(WorldOfDarknessStoryline.chapters![1].mapDividers).toEqual([
            { y: WOD_CH2_MAP_Y_SIDE_QUEST_DIVIDER, label: 'Side Quests', nodeKind: 'sideQuest' },
        ]);
    });

    it('chains each node on the previous one', () => {
        const edges = WorldOfDarknessStoryline.edges ?? [];
        expect(WOD_SWARMLING_SOURCE_BANK.unlockAfterMissionId).toBe('core_awakening');
        expect(edges.find((e) => e.toMissionId === CAMPSITE_CH2_FIRST.missionId)?.requiresQuestBankId).toBe(WOD_SWARMLING_SOURCE_BANK.id);
        expect(WOD_POST_CORE_QUEST_BANK_2.unlockAfterMissionId).toBe(CAMPSITE_CH2_FIRST.missionId);
        expect(edges.map((e) => e.toMissionId)).not.toContain('campsite_3');
        expect(edges.map((e) => e.toMissionId)).not.toContain('campsite_4');
        expect(edges.find((e) => e.toMissionId === 'campsite')?.requiresQuestBankId).toBe(WOD_POST_CORE_QUEST_BANK_2.id);
        expect(WOD_POST_CORE_QUEST_BANK_3.unlockAfterMissionId).toBe('campsite');
        expect(edges.find((e) => e.toMissionId === 'campsite_2')?.requiresQuestBankId).toBe(WOD_POST_CORE_QUEST_BANK_3.id);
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
