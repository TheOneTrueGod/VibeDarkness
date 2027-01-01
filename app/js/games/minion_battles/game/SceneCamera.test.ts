import { describe, expect, it } from 'vitest';
import { Camera } from './Camera';
import { SceneCamera } from './SceneCamera';

const DT = 1 / 60;
const START = { x: 1000, y: 1000 };
const FAR = { x: 1000, y: 300 };

function make() {
    const camera = new Camera(800, 600, 3000, 3000);
    camera.snapTo(START.x, START.y);
    return { camera, scene: new SceneCamera() };
}
const frames = (n: number, run: () => void) => { for (let i = 0; i < n; i++) run(); };

describe('SceneCamera', () => {
    it('glides until a speaker off screen is in view, then back when the scene is over', () => {
        const { camera, scene } = make();
        expect(camera.worldToScreen(FAR.x, FAR.y).y).toBeLessThan(0);
        frames(180, () => scene.update(camera, FAR, false, DT));
        const shown = camera.worldToScreen(FAR.x, FAR.y);
        expect(shown.y).toBeGreaterThanOrEqual(150);
        expect(shown.y).toBeLessThan(300); // No further than needed.
        frames(300, () => scene.update(camera, null, false, DT));
        expect(Math.hypot(camera.x - START.x, camera.y - START.y)).toBeLessThanOrEqual(2);
        expect(scene.update(camera, null, false, DT)).toBe(false);
    });

    it('stays put for a speaker who is in view', () => {
        const { camera, scene } = make();
        frames(60, () => scene.update(camera, { x: 1100, y: 950 }, false, DT));
        expect({ x: camera.x, y: camera.y }).toEqual(START);
    });

    it('lets go for good once the player moves the camera', () => {
        const { camera, scene } = make();
        frames(30, () => scene.update(camera, FAR, false, DT));
        expect(scene.update(camera, FAR, true, DT)).toBe(false);
        const left = { x: camera.x, y: camera.y };
        expect(scene.update(camera, null, false, DT)).toBe(false);
        expect({ x: camera.x, y: camera.y }).toEqual(left);
    });
});
