/**
 * Chapter 3 Mission Map scale: the castle is drawn at half the panel width so the south
 * entrance fits, with nodes staying on the rooms they already sit on.
 */
import { describe, expect, it } from 'vitest';
import { buildMissionMapLayout } from '../../ui/components/CharacterEditor/MissionMap/missionMapLayout';
import { getCampaignChapters } from '../unlock';
import { WOD_CH3_MAP_SCALE } from './chapter3Map';
import { WorldOfDarknessStoryline } from './WorldOfDarkness';

describe('chapter 3 mission map scale', () => {
    it('draws the castle at half panel width', () => {
        const chapters = getCampaignChapters(WorldOfDarknessStoryline, { isAdmin: true });
        const ch3 = chapters.find((c) => c.id === 'wod_ch3');
        expect(ch3?.mapScale).toBe(WOD_CH3_MAP_SCALE);
        expect(WOD_CH3_MAP_SCALE).toBe(0.5);

        const layout = buildMissionMapLayout(WorldOfDarknessStoryline, chapters, ch3 ?? null, true);
        expect(layout.mapScale).toBe(WOD_CH3_MAP_SCALE);
    });
});
