/**
 * The basic enemy projectile: the small, slightly translucent purple bolt shot by the slime (0001),
 * the Displacer Spirit (0017) and the familiar raven (1410). A "basic projectile attack" means this
 * size and look. Pass both to `CastBehaviours.ProjectileLaunch()`:
 * `.withRadius(BASIC_PROJECTILE_RADIUS).withSpriteConfig(BASIC_PROJECTILE_SPRITE_CONFIG)`.
 */

import { DIRECTIONAL_ORB_LOOK } from './directionalOrb';
import type { SpriteProjectileConfig } from './types';

/** Collision radius (px). */
export const BASIC_PROJECTILE_RADIUS = 2.5;

const FRAME_URLS = [1, 2, 3, 4].map(
    (n) => new URL(`../../../assets/projectiles/slime_spit_f${n}.svg`, import.meta.url).href,
);

/** Drawn size is `scale`; keep it in step with {@link BASIC_PROJECTILE_RADIUS}. */
export const BASIC_PROJECTILE_SPRITE_CONFIG: SpriteProjectileConfig = {
    sprite: { fps: 8, scale: 0.25, frameFiles: FRAME_URLS },
    loop: true,
    ...DIRECTIONAL_ORB_LOOK,
};
