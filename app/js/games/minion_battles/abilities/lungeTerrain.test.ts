import { describe, expect, it } from 'vitest';
import { clampLungeToTerrain } from './lungeTerrain';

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
