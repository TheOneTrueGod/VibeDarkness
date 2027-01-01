import { describe, expect, it } from 'vitest';
import { groupLightsByState } from './BossLightsBar';

describe('groupLightsByState', () => {
    it('puts unlit crystals left, lit ones in the middle and taken ones right, keeping every crystal', () => {
        expect(groupLightsByState(['taken', 'lit', 'unlit', 'lit', 'taken', 'unlit']))
            .toEqual(['unlit', 'unlit', 'lit', 'lit', 'taken', 'taken']);
        expect(groupLightsByState([])).toEqual([]);
    });
});
