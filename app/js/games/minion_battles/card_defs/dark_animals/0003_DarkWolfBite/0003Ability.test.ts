import { describe, expect, it } from 'vitest';
import type { IAbilityPreviewGraphics } from '../../../abilities/Ability';
import type { ActiveAbility } from '../../../game/types';
import { Unit } from '../../../game/units/Unit';
import { DarkWolfBiteAbility, DARK_WOLF_BITE_CAPSULE_RADIUS_MULTIPLIER } from './0003Ability';

function makeWolf(): Unit {
    return new Unit({
        id: 'wolf',
        x: 0,
        y: 0,
        hp: 12,
        speed: 120,
        teamId: 'enemy',
        ownerId: 'ai',
        characterId: 'dark_wolf',
        name: 'Wolf',
    });
}

/** Points of the telegraph polygon. A charge aimed along +x has its width on y. */
function recordTelegraph(): { gr: IAbilityPreviewGraphics; points: { x: number; y: number }[] } {
    const points: { x: number; y: number }[] = [];
    const gr: IAbilityPreviewGraphics = {
        clear() {},
        moveTo(x, y) { points.push({ x, y }); },
        lineTo(x, y) { points.push({ x, y }); },
        circle() {},
        fill() {},
        stroke() {},
    };
    return { gr, points };
}

function telegraphWidth(points: { x: number; y: number }[]): number {
    let minY = Infinity;
    let maxY = -Infinity;
    for (const p of points) {
        minY = Math.min(minY, p.y);
        maxY = Math.max(maxY, p.y);
    }
    return maxY - minY;
}

describe('Dark Wolf Bite charge indicator', () => {
    it('draws the windup capsule as wide as the attack (twice the hit radius)', () => {
        const wolf = makeWolf();
        const hitRadius = wolf.radius * DARK_WOLF_BITE_CAPSULE_RADIUS_MULTIPLIER;
        const { gr, points } = recordTelegraph();
        const active = {
            startTime: 0,
            castPayload: {
                targetId: '',
                targetX: 100,
                targetY: 0,
                lungeStartX: 0,
                lungeStartY: 0,
                chargeDirX: 1,
                chargeDirY: 0,
                hitTargetIds: [],
            },
        } as ActiveAbility;

        DarkWolfBiteAbility.renderActivePreview(gr, wolf, active, 0.4);

        expect(telegraphWidth(points)).toBeCloseTo(hitRadius * 2);
    });

    it('draws the aim capsule the same width as the windup', () => {
        const wolf = makeWolf();
        const hitRadius = wolf.radius * DARK_WOLF_BITE_CAPSULE_RADIUS_MULTIPLIER;
        const { gr, points } = recordTelegraph();

        DarkWolfBiteAbility.renderTargetingPreview!(gr, wolf, [], { x: 200, y: 0 }, []);

        expect(telegraphWidth(points)).toBeCloseTo(hitRadius * 2);
    });
});
