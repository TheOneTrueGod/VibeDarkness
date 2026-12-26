import { describe, expect, it } from 'vitest';
import type { Unit } from '../game/units/Unit';
import type { AbilityStatic } from './Ability';
import { clampLungeToTerrain } from './lungeTerrain';
import { advanceWindupLunge } from './WindupLunge';

describe('clampLungeToTerrain', () => {
    // A wall's corner at (1400, 680): the straight way past it is inside the wall for less than two pixels.
    const terrainManager = { isPassable: (x: number, y: number) => !(x < 1400 && y >= 680) };
    const caster = { x: 1405.619, y: 682.157, radius: 22 };

    const lungeToward = (aim: { x: number; y: number }) => {
        const length = Math.hypot(aim.x - caster.x, aim.y - caster.y);
        const dirX = (aim.x - caster.x) / length;
        const dirY = (aim.y - caster.y) / length;
        return { dirX, dirY, allowed: clampLungeToTerrain(caster, { terrainManager }, dirX, dirY, 38) };
    };

    it('never lets a lunge cut through the corner of a wall', () => {
        const { dirX, dirY, allowed } = lungeToward({ x: 1252.029, y: 637 });
        for (let d = 0; d <= allowed; d += 0.1) {
            expect(terrainManager.isPassable(caster.x + dirX * d, caster.y + dirY * d)).toBe(true);
        }
    });

    it('leaves a lunge that clears the corner alone', () => {
        expect(lungeToward({ x: caster.x, y: 500 }).allowed).toBeCloseTo(38);
    });
});

describe('advanceWindupLunge', () => {
    it('never puts anybody into a wall, not even where one is thinner than a pixel', () => {
        // Between two of the pixels the clamp looks at.
        const terrainManager = { isPassable: (x: number) => !(x > 5.3 && x < 5.7) };
        const unit = { x: 0, y: 0, radius: 0, invalidateMovementPath: () => {}, claimAbilityMovement: () => {} } as unknown as Unit;
        const ability = { lunge: { distance: 20 }, getRange: () => ({ minRange: 0, maxRange: 30 }) } as unknown as AbilityStatic;
        const payload = { lungeStartX: 0, lungeStartY: 0, lungeTargetX: 40, lungeTargetY: 0, effectiveLungeDistance: 20 };
        const engine = { getUnit: () => undefined, terrainManager };
        for (let time = 0; time <= 1; time += 0.005) {
            advanceWindupLunge(unit, payload as never, ability, time, 1, engine as never);
            expect(terrainManager.isPassable(unit.x)).toBe(true);
        }
        expect(unit.x).toBeGreaterThan(19);
    });
});
