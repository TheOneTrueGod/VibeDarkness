import { describe, expect, it } from 'vitest';
import { getSideMissionIds } from '../../unlock';
import { WorldOfDarknessStoryline } from '../WorldOfDarkness';
import { minigameRewardDelta } from '../../../minigames/minigameRewards';
import { EAST_OF_THE_CAVE_MISSION_ID } from './011_east_of_the_cave';
import { createFishingBoard } from '../../../minigames/fishing/fishingBoard';
import { minigameSeed } from '../../../minigames/minigameRandom';
import {
    GO_FISHING,
    GO_FISHING_LARGE_FISH_HUNGER,
    GO_FISHING_MISSION_ID,
    GO_FISHING_SMALL_FISH_HUNGER,
} from './011b_go_fishing';

describe('Go Fishing', () => {
    it('is a side mission unlocked by East of the Cave, listed in chapter 3', () => {
        expect(getSideMissionIds(EAST_OF_THE_CAVE_MISSION_ID, [WorldOfDarknessStoryline])).toContain(GO_FISHING_MISSION_ID);
        const ch3 = WorldOfDarknessStoryline.chapters?.find((c) => c.id === 'wod_ch3');
        expect(ch3?.missionIds).toContain(GO_FISHING_MISSION_ID);
        // Continue after East of the Cave still goes to the courtyard: the main edge comes first.
        const fromEast = (WorldOfDarknessStoryline.edges ?? []).filter((e) => e.fromMissionId === EAST_OF_THE_CAVE_MISSION_ID);
        expect(fromEast[0]?.toMissionId).not.toBe(GO_FISHING_MISSION_ID);
    });

    it('plays a fishing minigame in place of a battle, after its story', () => {
        expect(GO_FISHING.minigame?.kind).toBe('fishing');
        expect(GO_FISHING.preMissionStory?.phrases.length).toBeGreaterThan(0);
        expect(GO_FISHING.mapPosition).toBeDefined();
    });

    it('scatters half large and half small fish, and pays more for a large one', () => {
        const def = GO_FISHING.minigame!;
        const board = createFishingBoard(def, minigameSeed(GO_FISHING_MISSION_ID, def));
        const large = board.fish.filter((f) => f.size === 'large');
        const small = board.fish.filter((f) => f.size === 'small');
        expect(large.length).toBe(small.length);
        expect(large.length).toBeGreaterThan(0);
        expect(minigameRewardDelta(def, large[0]!.points)).toEqual({ hunger: GO_FISHING_LARGE_FISH_HUNGER });
        expect(minigameRewardDelta(def, small[0]!.points)).toEqual({ hunger: GO_FISHING_SMALL_FISH_HUNGER });
    });

    it('never pays more than every fish on the board is worth', () => {
        const def = GO_FISHING.minigame!;
        const all = createFishingBoard(def, minigameSeed(GO_FISHING_MISSION_ID, def)).fish.reduce((n, f) => n + f.points, 0);
        expect(minigameRewardDelta(def, 1000)).toEqual({ hunger: all });
    });
});
