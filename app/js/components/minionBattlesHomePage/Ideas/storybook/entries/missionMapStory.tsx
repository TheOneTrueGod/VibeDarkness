import React, { useMemo } from 'react';
import MissionMapTab from '../../../../../games/minion_battles/ui/components/CharacterEditor/MissionMapTab';
import { fromCampaignCharacterData } from '../../../../../games/minion_battles/character_defs/CampaignCharacter';
import { WorldOfDarknessStoryline } from '../../../../../games/minion_battles/storylines/WorldOfDarkness/WorldOfDarkness';
import MissionMapBackdrop from '../../../../../games/minion_battles/ui/components/CharacterEditor/MissionMap/MissionMapBackdrop';
import { findMissionMapBackdrop } from '../../../../../games/minion_battles/ui/components/CharacterEditor/MissionMap/missionMapBackdropModel';
import { THE_CASTLE_COURTYARD_MISSION_ID } from '../../../../../games/minion_battles/storylines/WorldOfDarkness/missions/012_the_castle_courtyard';
import { isSideMissionId } from '../../../../../games/minion_battles/storylines/unlock';
import { controlBoolean, controlString, type StorybookEntry } from '../storybookTypes';

/** Missions won before chapter III, and the chapter III opening up to the courtyard (its side missions left open). */
function wonMissionIds(progress: string): string[] {
    const chapters = WorldOfDarknessStoryline.chapters ?? [];
    const ids: string[] = [];
    for (const chapter of chapters) {
        if (chapter.id === 'wod_ch3') {
            if (progress === 'courtyard') {
                const end = chapter.missionIds.indexOf(THE_CASTLE_COURTYARD_MISSION_ID) + 1;
                ids.push(
                    ...chapter.missionIds
                        .slice(0, end)
                        .filter((id) => !isSideMissionId(id, [WorldOfDarknessStoryline])),
                );
            }
            if (progress === 'all') ids.push(...chapter.missionIds);
            break;
        }
        if (!chapter.adminOnly) ids.push(...chapter.missionIds);
    }
    return ids;
}

function MissionMapPreview({ progress, admin, backdropOf }: { progress: string; admin: boolean; backdropOf: string }) {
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
    const target = backdropOf ? findMissionMapBackdrop([WorldOfDarknessStoryline], backdropOf) : null;
    if (target) {
        return (
            <div className="relative h-[80vh] w-full max-w-6xl overflow-hidden rounded-lg border border-border-custom bg-black">
                <MissionMapBackdrop target={target} character={character} />
            </div>
        );
    }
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
        'The character Mission Map, opening on chapter III (The Lonely Castle). Mouse wheel zooms toward the cursor, click and drag pans. E.g. ?progress=courtyard wins the chapter up to the courtyard; ?admin=1 adds the fog of war toggle; ?backdrop=the_castle_courtyard shows the story / Prepare backdrop of that mission.',
    controls: [
        {
            kind: 'select',
            id: 'progress',
            label: 'Progress',
            options: [
                { value: 'start', label: 'Chapter III unlocked' },
                { value: 'courtyard', label: 'Courtyard won' },
                { value: 'all', label: 'Every mission won' },
            ],
            defaultValue: 'courtyard',
        },
        { kind: 'toggle', id: 'admin', label: 'Admin', defaultValue: false },
        {
            kind: 'select',
            id: 'backdrop',
            label: 'Show as backdrop',
            options: [
                { value: '', label: 'No (the map tab)' },
                { value: 'east_of_the_cave', label: 'East of the Cave' },
                { value: 'the_castle_courtyard', label: 'The Castle Courtyard' },
            ],
            defaultValue: '',
        },
    ],
    render: (values) => (
        <MissionMapPreview
            progress={controlString(values, 'progress')}
            admin={controlBoolean(values, 'admin')}
            backdropOf={controlString(values, 'backdrop')}
        />
    ),
};
