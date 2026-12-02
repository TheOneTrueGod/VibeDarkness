import { describe, expect, it } from 'vitest';
import { ENEMY_DARK_WOLF, ENEMY_HUSK } from '../../constants/enemyConstants';
import type { UnitAIContext } from '../../game/units/unitAI/contextTypes';
import { collectHuskPatrolShapes } from './missionOverlayShapes';

function husk(waypoints: { x: number; y: number }[]): { characterId: string; aiContext: UnitAIContext } {
    return { characterId: ENEMY_HUSK.characterId, aiContext: { aiTree: 'sentryPatrol', waypoints } };
}

describe('collectHuskPatrolShapes', () => {
    it('draws a back-and-forth as one segment and closes a longer loop', () => {
        const start = { x: 10, y: 20 };
        const end = { x: 50, y: 20 };
        const bend = { x: 50, y: 80 };
        const shapes = collectHuskPatrolShapes([
            husk([start, end]),
            husk([start, end, bend]),
            { characterId: ENEMY_DARK_WOLF.characterId, aiContext: { aiTree: 'sentryPatrol', waypoints: [start, end] } },
            husk([start]),
        ]);
        expect(shapes).toHaveLength(2);
        expect(shapes.every((s) => s.layer === 'huskPatrols')).toBe(true);
        expect(shapes[0]!.geometry).toEqual({ type: 'path', points: [start, end] });
        expect(shapes[1]!.geometry).toEqual({ type: 'path', points: [start, end, bend, start] });
    });
});
