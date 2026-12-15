/** Fog of war on the character Mission Map: who gets the toggle. (Clicking it: the `mission-map` Storybook entry.) */
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it } from 'vitest';
import { fromCampaignCharacterData } from '../../../character_defs/CampaignCharacter';
import { WorldOfDarknessStoryline } from '../../../storylines/WorldOfDarkness/WorldOfDarkness';
import MissionMapTab from './MissionMapTab';

const chapters = WorldOfDarknessStoryline.chapters!;
const character = fromCampaignCharacterData({
    id: 'c',
    equipment: [],
    knowledge: {},
    traits: [],
    portraitId: 'portrait_a',
    battleChipDetails: {},
    campaignId: WorldOfDarknessStoryline.id,
    missionId: '',
    missionResults: {
        [WorldOfDarknessStoryline.id]: chapters
            .slice(0, 2)
            .flatMap((c) => c.missionIds.map((missionId) => ({ missionId, result: 'victory' }))),
    },
});

const renderMap = (isAdmin: boolean): string =>
    // Chapter III is the newest unlocked chapter; admins would otherwise land elsewhere.
    renderToStaticMarkup(
        <MemoryRouter initialEntries={[{ pathname: '/', state: { missionMapChapterId: 'wod_ch3' } }]}>
            <MissionMapTab character={character} isAdmin={isAdmin} onStartMission={() => {}} />
        </MemoryRouter>,
    );

describe('MissionMapTab fog of war', () => {
    it('is on for players, with no toggle', () => {
        const html = renderMap(false);
        expect(html).toContain('MissionMapFogLayer');
        expect(html).not.toContain('MissionMapFogToggle');
    });

    it('starts on for admins, with the toggle', () => {
        const html = renderMap(true);
        expect(html).toContain('MissionMapFogLayer');
        expect(html).toContain('MissionMapFogToggle');
    });
});

describe('MissionMapTab next in line', () => {
    it('shows the mission after a won one, even in a chapter still locked for the character', () => {
        const skippedAhead = fromCampaignCharacterData({
            ...character.toJSON(),
            missionResults: {
                [WorldOfDarknessStoryline.id]: [{ missionId: 'campsite_ch3', result: 'victory' }],
            },
        });
        const html = renderToStaticMarkup(
            <MemoryRouter initialEntries={[{ pathname: '/', state: { missionMapChapterId: 'wod_ch3' } }]}>
                <MissionMapTab character={skippedAhead} isAdmin onStartMission={() => {}} />
            </MemoryRouter>,
        );
        expect(html).toContain('East of the Cave');
        expect(html).not.toContain('The Castle Courtyard');
    });
});
