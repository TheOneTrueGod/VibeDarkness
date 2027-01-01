import { describe, expect, it } from 'vitest';
import { Camera } from './Camera';
import { SceneCamera } from './SceneCamera';

const DT = 1 / 60;
const START = { x: 1000, y: 1000 };
const FAR = { x: 1000, y: 300 };
const NEAR = { x: 1100, y: 950 };
const distance = (a: { x: number; y: number }, b: { x: number; y: number }) => Math.hypot(a.x - b.x, a.y - b.y);

function make() {
    const camera = new Camera(800, 600, 3000, 3000);
    camera.snapTo(START.x, START.y);
    return { camera, scene: new SceneCamera() };
}
const frames = (n: number, run: () => void) => { for (let i = 0; i < n; i++) run(); };

describe('SceneCamera', () => {
    it.each([['off screen', FAR], ['in view already', NEAR]])('glides to a speaker who is %s, then back when the scene is over', (_name, speaker) => {
        const { camera, scene } = make();
        frames(180, () => scene.update(camera, { focus: speaker }, false, DT));
        expect(distance(camera, speaker)).toBeLessThan(2);
        frames(300, () => scene.update(camera, null, false, DT));
        expect(distance(camera, START)).toBeLessThanOrEqual(2);
        expect(scene.update(camera, null, false, DT)).toBe(false);
    });

    it('holds still while the scene has nobody to show', () => {
        const { camera, scene } = make();
        frames(180, () => scene.update(camera, { focus: FAR }, false, DT));
        const at = { x: camera.x, y: camera.y };
        frames(60, () => expect(scene.update(camera, { focus: null }, false, DT)).toBe(true));
        expect({ x: camera.x, y: camera.y }).toEqual(at);
    });

    it('does not let go for a player who pans during the scene, only on the way back', () => {
        const { camera, scene } = make();
        frames(180, () => expect(scene.update(camera, { focus: FAR }, true, DT)).toBe(true));
        expect(distance(camera, FAR)).toBeLessThan(2);
        frames(10, () => scene.update(camera, null, false, DT));
        const left = { x: camera.x, y: camera.y };
        expect(scene.update(camera, null, true, DT)).toBe(false);
        expect(scene.update(camera, null, false, DT)).toBe(false);
        expect({ x: camera.x, y: camera.y }).toEqual(left);
    });
});
