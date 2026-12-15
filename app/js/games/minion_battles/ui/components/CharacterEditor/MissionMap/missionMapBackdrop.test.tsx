import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { STORYLINES } from '../../../../storylines/index';
import MissionMapBackdrop from './MissionMapBackdrop';
import { findMissionMapBackdrop } from './missionMapBackdropModel';

describe('mission map backdrop', () => {
    it('finds chapter III missions and its quest node, and nothing for earlier chapters', () => {
        expect(findMissionMapBackdrop(STORYLINES, 'east_of_the_cave')?.nodeKey).toBe('east_of_the_cave');
        expect(findMissionMapBackdrop(STORYLINES, 'quest_castle_herb_beds', 'forage_the_garden')?.nodeKey)
            .toBe('questBank:wod_forage_the_garden');
        expect(findMissionMapBackdrop(STORYLINES, 'dark_awakening')).toBeNull();
    });

    it('rings the current mission, showing it even with no progress', () => {
        const target = findMissionMapBackdrop(STORYLINES, 'the_castle_courtyard')!;
        const html = renderToStaticMarkup(<MissionMapBackdrop target={target} character={null} />);
        expect(html).toContain('MissionMapCurrentNode');
        expect(html).toContain('MissionMapFogLayer');
        expect(html).toContain('The Castle Courtyard');
    });
});
