import { describe, expect, it } from 'vitest';
import { getCampaignChapters } from '../../../../storylines/unlock';
import { WorldOfDarknessStoryline } from '../../../../storylines/WorldOfDarkness/WorldOfDarkness';
import { buildMissionMapLayout } from './missionMapLayout';
import { buildMissionMapFog, revealedMapNodeKeys } from './missionMapFog';

describe('mission map fog', () => {
    it('reveals completed and next-up nodes only', () => {
        const revealed = revealedMapNodeKeys(['won', 'next', 'later'], new Set(['won']), new Set(['next', 'elsewhere']));
        expect([...revealed]).toEqual(['won', 'next']);
    });

    it('always reveals the fog\'s alwaysRevealed nodes', () => {
        const revealed = revealedMapNodeKeys(['first', 'later'], new Set(), new Set(), ['first']);
        expect([...revealed]).toEqual(['first']);
    });

    it('clears a node\'s reveal areas, or a square around it when it has none', () => {
        const area = { x: 1, y: 2, width: 3, height: 4 };
        const fog = buildMissionMapFog(
            { defaultRevealSize: 10, revealAreas: { a: [area] } },
            new Map([['a', { x: 0, y: 0 }], ['b', { x: 20, y: 30 }], ['hidden', { x: 90, y: 90 }]]),
            new Set(['a', 'b']),
        );
        expect(fog.holes).toEqual([area, { x: 15, y: 25, width: 10, height: 10 }]);
        expect(fog.opacity).toBeLessThan(1);
    });

    it('clears every chapter node\'s own spot when that node is revealed', () => {
        const chapters = getCampaignChapters(WorldOfDarknessStoryline, {});
        for (const chapter of chapters.filter((c) => c.mapFog)) {
            const { posMap, fog: def } = buildMissionMapLayout(WorldOfDarknessStoryline, chapters, chapter, false);
            for (const [key, pos] of posMap) {
                const { holes } = buildMissionMapFog(def!, posMap, new Set([key]));
                const covered = holes.some((h) => pos.x >= h.x && pos.x <= h.x + h.width && pos.y >= h.y && pos.y <= h.y + h.height);
                expect(covered, key).toBe(true);
            }
            // Reveal entries must name nodes that are on this chapter's map.
            for (const key of Object.keys(def!.revealAreas ?? {})) expect(posMap.has(key), key).toBe(true);
        }
    });
});
