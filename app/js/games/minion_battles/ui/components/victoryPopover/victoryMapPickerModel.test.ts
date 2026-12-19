import { describe, expect, it } from 'vitest';
import type { MissionResult } from '../../../../../types';
import type { StorylineDef } from '../../../storylines/types';
import { STORYLINES } from '../../../storylines/index';
import {
    findVictoryMapPicker,
    victoryNextMissionChoices,
    withVictory,
} from './victoryMapPickerModel';

/**
 * Linear chapter `line` (start -> l2), then branching chapter `fork`:
 * hub -> left -> leftEnd, hub -> right, hub -> detour (side), left -> gate (also from right).
 */
const STORY: StorylineDef = {
    id: 'test_story',
    title: 'Test',
    startMissionId: 'start',
    edges: [
        { fromMissionId: 'start', result: 'victory', toMissionId: 'l2' },
        { fromMissionId: 'l2', result: 'victory', toMissionId: 'hub' },
        { fromMissionId: 'hub', result: 'victory', toMissionId: 'left' },
        { fromMissionId: 'hub', result: 'victory', toMissionId: 'right' },
        { fromMissionId: 'hub', result: 'victory', toMissionId: 'detour', isSideMission: true },
        { fromMissionId: 'left', result: 'victory', toMissionId: 'leftEnd' },
        { fromMissionId: 'right', result: 'victory', toMissionId: 'gate' },
        { fromMissionId: 'left', result: 'victory', toMissionId: 'gate' },
    ],
    chapters: [
        { id: 'line', numeral: 'I', title: 'Line', missionIds: ['start', 'l2'] },
        {
            id: 'fork',
            numeral: 'II',
            title: 'Fork',
            unlockAfterMissionId: 'l2',
            victoryNextPicker: 'missionMap',
            missionIds: ['hub', 'detour', 'left', 'leftEnd', 'right', 'gate'],
        },
    ],
} as StorylineDef;

const won = (...ids: string[]): MissionResult[] => ids.map((missionId) => ({ missionId, result: 'victory' }));

describe('findVictoryMapPicker', () => {
    it('finds missions only in chapters that opt in', () => {
        expect(findVictoryMapPicker([STORY], 'hub')?.chapter.id).toBe('fork');
        expect(findVictoryMapPicker([STORY], 'start')).toBeNull();
        expect(findVictoryMapPicker([STORY], 'nowhere')).toBeNull();
    });

    it('is on for at least one real chapter, and off for the first mission of the campaign', () => {
        const optedIn = STORYLINES.flatMap((s) => (s.chapters ?? []).filter((c) => c.victoryNextPicker === 'missionMap'));
        expect(optedIn.length).toBeGreaterThan(0);
        const first = STORYLINES[0]!;
        expect(findVictoryMapPicker(STORYLINES, first.startMissionId)).toBeNull();
    });
});

describe('victoryNextMissionChoices', () => {
    const target = (missionId: string) => findVictoryMapPicker([STORY], missionId)!;

    it('offers every mission the win opens, its own followers first in edge order', () => {
        // The hub win is not saved yet: the picker counts it anyway.
        expect(victoryNextMissionChoices(target('hub'), won('start', 'l2'))).toEqual(['left', 'right', 'detour']);
    });

    it('keeps open missions from other branches after a dead end', () => {
        const results = won('start', 'l2', 'hub', 'left');
        expect(victoryNextMissionChoices(target('leftEnd'), results)).toEqual(['detour', 'right', 'gate']);
    });

    it('puts the just-won mission\'s followers ahead of older open missions', () => {
        const results = won('start', 'l2', 'hub');
        expect(victoryNextMissionChoices(target('left'), results)).toEqual(['leftEnd', 'gate', 'detour', 'right']);
    });

    it('drops won missions, and is empty once the chapter is done', () => {
        const all = won('start', 'l2', 'hub', 'detour', 'left', 'leftEnd', 'right');
        expect(victoryNextMissionChoices(target('gate'), all)).toEqual([]);
    });
});

describe('withVictory', () => {
    it('adds the win once', () => {
        expect(withVictory(won('a'), 'b')).toEqual(won('a', 'b'));
        expect(withVictory(won('a'), 'a')).toEqual(won('a'));
    });
});
