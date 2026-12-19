import React, { useMemo, useState } from 'react';
import VictoryMapPicker from '../../../../../games/minion_battles/ui/components/victoryPopover/VictoryMapPicker';
import VictoryPopover from '../../../../../games/minion_battles/ui/components/victoryPopover/VictoryPopover';
import { findVictoryMapPicker } from '../../../../../games/minion_battles/ui/components/victoryPopover/victoryMapPickerModel';
import { fromCampaignCharacterData } from '../../../../../games/minion_battles/character_defs/CampaignCharacter';
import { WorldOfDarknessStoryline } from '../../../../../games/minion_battles/storylines/WorldOfDarkness/WorldOfDarkness';
import { MISSION_MAP } from '../../../../../games/minion_battles/storylines/index';
import { controlBoolean, controlString, type StorybookEntry } from '../storybookTypes';

/** Chapter III wins before each `won` option (chapters I and II are always won). */
const PRIOR_CH3_WINS: Record<string, string[]> = {
    east_of_the_cave: ['campsite_ch3'],
    the_castle_courtyard: ['campsite_ch3', 'east_of_the_cave'],
    kennels_and_range: ['campsite_ch3', 'east_of_the_cave', 'the_castle_courtyard'],
    garden_heart: ['campsite_ch3', 'east_of_the_cave', 'the_castle_courtyard', 'overgrown_garden'],
    castle_crossroads: ['campsite_ch3', 'east_of_the_cave', 'the_castle_courtyard', 'kennels_and_range'],
    chapel_wing: ['campsite_ch3', 'east_of_the_cave', 'the_castle_courtyard', 'castle_crossroads'],
};

function wonBefore(won: string): string[] {
    const ids: string[] = [];
    for (const chapter of WorldOfDarknessStoryline.chapters ?? []) {
        if (chapter.id === 'wod_ch3') break;
        if (!chapter.adminOnly) ids.push(...chapter.missionIds);
    }
    return [...ids, ...(PRIOR_CH3_WINS[won] ?? [])];
}

function VictoryMapPickerPreview({ won, host, popover }: { won: string; host: boolean; popover: boolean }) {
    const [picked, setPicked] = useState<string | null>(null);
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
                    // The win itself is left out, as when the popover opens before it is saved.
                    [WorldOfDarknessStoryline.id]: wonBefore(won).map((missionId) => ({ missionId, result: 'victory' })),
                },
            }),
        [won],
    );
    const target = findVictoryMapPicker([WorldOfDarknessStoryline], won);
    if (!target) return <p className="text-sm text-muted">{won} is not in a chapter with a victory map picker.</p>;
    const picker = (
        <VictoryMapPicker
            target={target}
            character={character}
            canChoose={host}
            onChoose={(id) => setPicked(MISSION_MAP[id]?.name ?? id)}
            onReturnToMap={() => setPicked('Mission Map')}
            waitingSlot={
                <button type="button" className="cursor-not-allowed rounded bg-gray-600 px-5 py-2 font-medium text-gray-400" disabled>
                    Waiting for host…
                </button>
            }
        />
    );
    const pickedLine = picked ? <p className="text-sm text-primary">Picked: {picked}</p> : null;
    if (popover) {
        return (
            <>
                {pickedLine}
                <VictoryPopover
                    missionRewards={null}
                    objectives={[{ id: 'win', label: `Win ${MISSION_MAP[won]?.name ?? won}` }]}
                    onClose={() => {}}
                    isHost={host}
                    nextMissionPicker={picker}
                />
            </>
        );
    }
    return (
        <div className="flex flex-col gap-3">
            {pickedLine}
            {/* The popover footer's width and padding. */}
            <div className="w-[min(860px,94vw)] rounded-lg border border-border-custom bg-surface-light px-5 py-3">{picker}</div>
        </div>
    );
}

/** The victory popover's next-mission picker on the chapter III castle map (`victoryNextPicker: 'missionMap'`). */
export const VICTORY_MAP_PICKER_STORY: StorybookEntry = {
    id: 'victory-map-picker',
    name: 'Victory Map Picker',
    description:
        'After a win in a branching chapter (chapter III, the castle), the victory popover shows the chapter map with every mission the party can play next ringed, plus the same list beside it. `won` is the mission just won, `host=0` shows a non-host waiting for the host, `popover=1` shows it inside the whole victory popover.',
    controls: [
        {
            kind: 'select',
            id: 'won',
            label: 'Mission just won',
            options: Object.keys(PRIOR_CH3_WINS).map((id) => ({ value: id, label: MISSION_MAP[id]?.name ?? id })),
            defaultValue: 'the_castle_courtyard',
        },
        { kind: 'toggle', id: 'host', label: 'Host (can pick)', defaultValue: true },
        { kind: 'toggle', id: 'popover', label: 'In the victory popover', defaultValue: false },
    ],
    render: (values) => (
        <VictoryMapPickerPreview
            won={controlString(values, 'won')}
            host={controlBoolean(values, 'host')}
            popover={controlBoolean(values, 'popover')}
        />
    ),
};
