import { describe, expect, it } from 'vitest';
import { Camera } from './Camera';

/** 800x600 viewport in a 4000x3000 world, camera starting at (2000, 1500). */
function makeCamera(): Camera {
    return new Camera(800, 600, 4000, 3000);
}

function follow(camera: Camera, x: number, y: number, seconds: number, fps: number): void {
    for (let i = 0; i < Math.round(seconds * fps); i++) camera.followLocked(x, y, 1 / fps);
}

describe('Camera.followLocked', () => {
    it('moves toward a target that centerOn would leave inside its dead zone', () => {
        const locked = makeCamera();
        const deadZone = makeCamera();
        locked.followLocked(2050, 1520, 1 / 60);
        deadZone.centerOn(2050, 1520);
        expect(deadZone.x).toBe(2000);
        expect(deadZone.y).toBe(1500);
        expect(locked.x).toBeGreaterThan(2000);
        expect(locked.x).toBeLessThan(2050);
        expect(locked.y).toBeGreaterThan(1500);
        expect(locked.y).toBeLessThan(1520);
    });

    it('covers the same distance at any frame rate', () => {
        const slow = makeCamera();
        const fast = makeCamera();
        follow(slow, 2300, 1700, 0.2, 30);
        follow(fast, 2300, 1700, 0.2, 120);
        expect(slow.x).toBeCloseTo(fast.x, 6);
        expect(slow.y).toBeCloseTo(fast.y, 6);
    });

    it('ends up centred on the target', () => {
        const camera = makeCamera();
        follow(camera, 2300, 1700, 1, 60);
        expect(camera.x).toBeCloseTo(2300, 2);
        expect(camera.y).toBeCloseTo(1700, 2);
    });

    it('does not move when no time has passed', () => {
        const camera = makeCamera();
        camera.followLocked(2300, 1700, 0);
        expect(camera.x).toBe(2000);
        expect(camera.y).toBe(1500);
    });

    it('stays within the camera bounds', () => {
        const camera = makeCamera();
        const bounded = makeCamera();
        bounded.snapTo(-5000, -5000);
        follow(camera, -5000, -5000, 2, 60);
        expect(camera.x).toBe(bounded.x);
        expect(camera.y).toBe(bounded.y);
    });
});
