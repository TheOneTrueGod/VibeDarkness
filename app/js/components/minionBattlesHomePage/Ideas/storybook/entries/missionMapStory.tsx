import React, { useMemo } from 'react';
import MissionMapTab from '../../../../../games/minion_battles/ui/components/CharacterEditor/MissionMapTab';
import { fromCampaignCharacterData } from '../../../../../games/minion_battles/character_defs/CampaignCharacter';
import { WorldOfDarknessStoryline } from '../../../../../games/minion_battles/storylines/WorldOfDarkness/WorldOfDarkness';
import { controlBoolean, controlString, type StorybookEntry } from '../storybookTypes';

/** Missions won before chapter III, and the chapter III opening up to the courtyard. */
function wonMissionIds(progress: string): string[] {
    const chapters = WorldOfDarknessStoryline.chapters ?? [];
    const ids: string[] = [];
    for (const chapter of chapters) {
        if (chapter.id === 'wod_ch3') {
            if (progress === 'courtyard') ids.push(...chapter.missionIds.slice(0, 3));
            break;
        }
        if (!chapter.adminOnly) ids.push(...chapter.missionIds);
    }
    return ids;
}

function MissionMapPreview({ progress, admin }: { progress: string; admin: boolean }) {
    const character = useMemo(
        () =>
            fromCampaignCharacterData({
                id: 'storybook_character',
                equipment: [],
                knowledge: {},
                traits: [],
                portraitId: 'portrait_a',
                battleChipDetails: {},
                campaignId: WorldOfDarknessStoryline.id,
                missionId: '',
                missionResults: {
                    [WorldOfDarknessStoryline.id]: wonMissionIds(progress).map((missionId) => ({ missionId, result: 'victory' })),
                },
            }),
        [progress],
    );
    return (
        <div className="h-[80vh] w-full max-w-6xl rounded-lg border border-border-custom bg-dark-900/60">
            <MissionMapTab character={character} isAdmin={admin} onStartMission={() => {}} onStartQuest={() => {}} />
        </div>
    );
}

/** The character Mission Map (`MissionMapTab`) on the World of Darkness campaign, opening on chapter III. */
export const MISSION_MAP_STORY: StorybookEntry = {
    id: 'mission-map',
    name: 'Mission Map',
    description:
        'The character Mission Map, opening on chapter III (The Lonely Castle). Mouse wheel zooms toward the cursor, click and drag pans. E.g. ?progress=courtyard wins the chapter up to the courtyard.',
    controls: [
        {
            kind: 'select',
            id: 'progress',
            label: 'Progress',
            options: [
                { value: 'start', label: 'Chapter III unlocked' },
                { value: 'courtyard', label: 'Courtyard won' },
            ],
            defaultValue: 'courtyard',
        },
        { kind: 'toggle', id: 'admin', label: 'Admin', defaultValue: false },
    ],
    render: (values) => (
        <MissionMapPreview progress={controlString(values, 'progress')} admin={controlBoolean(values, 'admin')} />
    ),
};
