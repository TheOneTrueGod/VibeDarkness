import React from 'react';
import { controlBoolean, controlNumber, controlString, type StorybookEntry } from '../storybook/storybookTypes';
import { ConceptPage, conceptSections } from './ConceptPage';
import type { BossConcept } from './conceptTypes';

/** The party size a link asks for, or the usual one. */
function partySize(sizes: readonly number[], asked: string): number {
    return sizes.find((n) => String(n) === asked) ?? sizes[0];
}

/** How much of a concept is in the game. */
function builtLabel({ built, missions }: BossConcept): string {
    if (built) return 'Built.';
    const done = missions.filter((m) => m.status === 'built').length;
    return done > 0 ? `${done} of ${missions.length} missions built.` : 'Idea, not in the game.';
}

/** The Storybook entry for one concept. Every view is a link: `?section=map&map=after`, `?section=demos&freeze=1&at=40`, `?players=2`. */
export function bossConceptEntry(concept: BossConcept): StorybookEntry {
    return {
        id: concept.id,
        name: concept.name,
        description: `${builtLabel(concept)} ${concept.wing}`,
        controls: [
            { kind: 'select', id: 'section', label: 'Section', options: conceptSections(concept), defaultValue: 'overview' },
            { kind: 'range', id: 'speed', label: 'Demo speed', min: 0.25, max: 2, step: 0.25, defaultValue: 1, unit: 'x' },
            { kind: 'toggle', id: 'freeze', label: 'Freeze demos', defaultValue: false },
            { kind: 'range', id: 'at', label: 'Frozen at', min: 0, max: 100, defaultValue: 40, unit: '%' },
            ...(concept.parties ? [{ kind: 'state', id: 'players', defaultValue: String(concept.parties[0]) } as const] : []),
            { kind: 'state', id: 'map', defaultValue: '' },
            { kind: 'state', id: 'scene', defaultValue: '' },
            { kind: 'state', id: 'picks', defaultValue: '' },
        ],
        render: (values, setValue) => (
            <ConceptPage
                concept={concept}
                section={controlString(values, 'section')}
                mapId={controlString(values, 'map')}
                sceneId={controlString(values, 'scene')}
                picks={controlString(values, 'picks')}
                freezeAt={controlBoolean(values, 'freeze') ? controlNumber(values, 'at') / 100 : null}
                speed={controlNumber(values, 'speed')}
                players={concept.parties ? partySize(concept.parties, controlString(values, 'players')) : undefined}
                onPlayers={(n) => setValue('players', String(n))}
                onSection={(id) => setValue('section', id)}
                onMap={(id) => setValue('map', id)}
                onScene={(id) => setValue('scene', id)}
                onPicks={(v) => setValue('picks', v)}
            />
        ),
    };
}
