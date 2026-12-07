import React from 'react';
import PreMissionStoryLayout from '../../../../../games/minion_battles/ui/pages/preMissionStory/PreMissionStoryLayout';
import { STORY_BACKGROUND_SETS, STORY_BACKGROUNDS } from '../../../../../games/minion_battles/assets/story';
import { REST_SPOT_BACKGROUND } from '../../../../../storylines/worldOfDarkness/chapter2.script';
import {
    storyBackgroundSeed,
    storyPhraseBackground,
} from '../../../../../games/minion_battles/ui/pages/preMissionStory/storyPhraseBackground';
import type { StoryBackgroundFit } from '../../../../../games/minion_battles/storylines/storyTypes';
import { controlString, type StorybookEntry } from '../storybookTypes';

/** Image options: the rest-spot set by name, a story backdrop, and `lobby` (the rest spot's per-lobby pick). */
const IMAGE_OPTIONS: Record<string, string> = {
    fireMetal: STORY_BACKGROUND_SETS.restSpot[0],
    mountainLake: STORY_BACKGROUND_SETS.restSpot[1],
    ruins: STORY_BACKGROUND_SETS.restSpot[2],
    river: STORY_BACKGROUND_SETS.restSpot[3],
    campfire: STORY_BACKGROUNDS.campfire,
};

const SIZES: Record<string, { width: number; height: number }> = {
    /** Centre wider than 4:3, as on a desktop screen. */
    wide: { width: 1500, height: 760 },
    /** Centre taller than 4:3, so a landscape image shows bars above and below. */
    tall: { width: 1150, height: 1000 },
};

/** The story screen's centre backdrop (`PreMissionStoryLayout`), cropped (`cover`) or whole over a blur (`letterbox`). */
export const STORY_BACKDROPS_STORY: StorybookEntry = {
    id: 'story-backdrops',
    name: 'Story Backdrops',
    description:
        'Story phrase backdrops in the story layout. `letterbox` shows the whole image over a blurred copy (landscape spans the width, portrait the height). E.g. ?image=lobby&lobby=abc shows the rest spot a lobby id picks.',
    controls: [
        {
            kind: 'select',
            id: 'image',
            label: 'Image',
            options: [
                { value: 'lobby', label: 'Rest spot (lobby pick)' },
                { value: 'fireMetal', label: 'Rest: Fire Metal' },
                { value: 'mountainLake', label: 'Rest: Mountain Lake' },
                { value: 'ruins', label: 'Rest: Ruins' },
                { value: 'river', label: 'Rest: River' },
                { value: 'campfire', label: 'Campfire' },
            ],
            defaultValue: 'lobby',
        },
        {
            kind: 'select',
            id: 'fit',
            label: 'Fit',
            options: [
                { value: 'letterbox', label: 'Letterbox' },
                { value: 'cover', label: 'Cover' },
            ],
            defaultValue: 'letterbox',
        },
        {
            kind: 'select',
            id: 'size',
            label: 'Screen',
            options: [
                { value: 'wide', label: 'Wide' },
                { value: 'tall', label: 'Tall' },
            ],
            defaultValue: 'wide',
        },
        { kind: 'search', id: 'lobby', label: 'Lobby id', placeholder: 'lobby id', defaultValue: 'lobby-1' },
    ],
    render: (values) => {
        const image = controlString(values, 'image');
        const picked =
            image === 'lobby'
                ? storyPhraseBackground(
                      { type: 'dialogue', ...REST_SPOT_BACKGROUND },
                      storyBackgroundSeed(controlString(values, 'lobby'), 'campsite'),
                  )?.url
                : IMAGE_OPTIONS[image];
        const size = SIZES[controlString(values, 'size')] ?? SIZES.wide;
        return (
            <div className="overflow-hidden rounded-lg border border-border-custom" style={size}>
                <PreMissionStoryLayout
                    backgroundImage={picked}
                    backgroundFit={controlString(values, 'fit') as StoryBackgroundFit}
                    bgOpacity={1}
                    contentJustify="end"
                >
                    <div className="pb-4 text-center text-white">You have found a rest spot</div>
                </PreMissionStoryLayout>
            </div>
        );
    },
};
