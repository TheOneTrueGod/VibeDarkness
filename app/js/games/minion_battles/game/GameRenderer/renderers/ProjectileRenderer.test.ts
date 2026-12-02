import { describe, expect, it, vi } from 'vitest';
import { Container } from 'pixi.js';
import type { Projectile } from '../../projectiles/Projectile';
import type { AssetRegistry } from '../AssetRegistry';

vi.mock('../../projectiles/projectile_defs', () => ({
    getProjectileDef: () => ({
        createVisual: () => new Container(),
        updateVisual: () => {},
    }),
}));

import { ProjectileRenderer } from './ProjectileRenderer';

function fakeProjectile(radius: number): Projectile {
    return { id: 'p1', projectileType: 'any', x: 0, y: 0, active: true, radius, rotationSpeed: 0, rotation: 0 } as unknown as Projectile;
}

describe('ProjectileRenderer scaling', () => {
    it('scales a visual by how much the radius changed since it was drawn', () => {
        const layer = new Container();
        const renderer = new ProjectileRenderer(layer, {} as AssetRegistry);
        const proj = fakeProjectile(10);
        renderer.render([proj], 0);
        expect(layer.children[0].scale.x).toBeCloseTo(1);

        (proj as { radius: number }).radius = 30;
        renderer.render([proj], 0);
        expect(layer.children[0].scale.x).toBeCloseTo(3);
    });

    it('does not scale again when the visual is first drawn after the radius grew', () => {
        // E.g. the tab was hidden while the projectile flew and grew, so the first render sees the big radius.
        const layer = new Container();
        const renderer = new ProjectileRenderer(layer, {} as AssetRegistry);
        renderer.render([fakeProjectile(30)], 0);
        expect(layer.children[0].scale.x).toBeCloseTo(1);
    });
});
