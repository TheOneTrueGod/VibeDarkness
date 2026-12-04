import React from 'react';
import StoryFloatingActions from '../../../../../games/minion_battles/ui/pages/preMissionStory/StoryFloatingActions';
import { controlBoolean, type StorybookEntry } from '../storybookTypes';

/** The floating Back / Next buttons of mission dialogue (`StoryFloatingActions`), centred as in the story screen. */
export const STORY_BUTTONS_STORY: StorybookEntry = {
    id: 'story-buttons',
    name: 'Story Buttons',
    description:
        'Mission dialogue Back / Next. A hidden button keeps its space, so toggling either never moves the other. E.g. ?back=0 hides Back, ?next=0 hides Next.',
    controls: [
        { kind: 'toggle', id: 'back', label: 'Back shown', defaultValue: true },
        { kind: 'toggle', id: 'next', label: 'Next shown', defaultValue: true },
    ],
    render: (values) => (
        <div className="flex w-full max-w-2xl justify-center rounded-lg border border-border-custom bg-dark-900/60 py-6">
            <StoryFloatingActions
                canGoBack={controlBoolean(values, 'back')}
                onBack={() => {}}
                showNext={controlBoolean(values, 'next')}
                onNext={() => {}}
            />
        </div>
    ),
};
