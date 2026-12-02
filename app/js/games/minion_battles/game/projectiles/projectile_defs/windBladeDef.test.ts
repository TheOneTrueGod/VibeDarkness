import { describe, it, expect } from 'vitest';
import type { Graphics } from 'pixi.js';
import '../../../abilities/AbilityRegistry';
import { getProjectileDef } from './index';
import { defaultProjectileDef } from './defaultProjectileDef';
import { WIND_CRESCENT_PROJECTILE_TYPE, WIND_WHIRL_PROJECTILE_TYPE } from './windBladeDef';
import { WIND_SCATTER_EFFECT_TYPE } from '../../effects/windCut';
import type { Projectile } from '../Projectile';

function fakeProjectile(vx: number, vy: number): Projectile {
    return { radius: 6, velocityX: vx, velocityY: vy, x: 10, y: 20 } as unknown as Projectile;
}

describe('wind blade projectile defs', () => {
    it('registers both types', () => {
        expect(getProjectileDef(WIND_CRESCENT_PROJECTILE_TYPE)).not.toBe(defaultProjectileDef);
        expect(getProjectileDef(WIND_WHIRL_PROJECTILE_TYPE)).not.toBe(defaultProjectileDef);
        expect(getProjectileDef(WIND_CRESCENT_PROJECTILE_TYPE)).not.toBe(getProjectileDef(WIND_WHIRL_PROJECTILE_TYPE));
    });

    it('creates and updates both visuals without throwing', () => {
        for (const type of [WIND_CRESCENT_PROJECTILE_TYPE, WIND_WHIRL_PROJECTILE_TYPE]) {
            const def = getProjectileDef(type);
            const proj = fakeProjectile(100, 0);
            const visual = def.createVisual(proj);
            expect(() => def.updateVisual(visual, proj, 1.25)).not.toThrow();
        }
    });

    it('turns the crescent with its current velocity', () => {
        const def = getProjectileDef(WIND_CRESCENT_PROJECTILE_TYPE);
        const proj = fakeProjectile(100, 0);
        const visual = def.createVisual(proj);
        def.updateVisual(visual, proj, 0);
        expect(visual.rotation).toBeCloseTo(0);
        proj.velocityX = 0;
        proj.velocityY = 100;
        def.updateVisual(visual, proj, 0.1);
        expect(visual.rotation).toBeCloseTo(Math.PI / 2);
    });

    it('draws the whirl circle at the collision radius', () => {
        const def = getProjectileDef(WIND_WHIRL_PROJECTILE_TYPE);
        const radius = 12;
        const proj = { ...fakeProjectile(100, 0), radius } as Projectile;
        const visual = def.createVisual(proj);
        const glow = visual.children[0] as Graphics;
        const bounds = glow.getLocalBounds();
        expect(bounds.width).toBeCloseTo(radius * 2);
        expect(bounds.height).toBeCloseTo(radius * 2);
    });

    it('spins the whirl disc over time', () => {
        const def = getProjectileDef(WIND_WHIRL_PROJECTILE_TYPE);
        const proj = fakeProjectile(100, 0);
        const visual = def.createVisual(proj);
        def.updateVisual(visual, proj, 0.1);
        const a = visual.children[1].rotation;
        def.updateVisual(visual, proj, 0.2);
        expect(visual.children[1].rotation).not.toBe(a);
    });

    it('spawns a wind scatter at the projectile when it expires', () => {
        for (const type of [WIND_CRESCENT_PROJECTILE_TYPE, WIND_WHIRL_PROJECTILE_TYPE]) {
            const added: unknown[] = [];
            const proj = fakeProjectile(0, -100);
            getProjectileDef(type).onExpire?.(proj, { addEffect: (e) => added.push(e) });
            expect(added).toHaveLength(1);
            expect((added[0] as { effectType: string }).effectType).toBe(WIND_SCATTER_EFFECT_TYPE);
        }
    });
});
