/**
 * Camera with a bottom inset: UI covers the bottom of the canvas and the camera works in the area above it.
 */
import { describe, expect, it } from 'vitest';
import { Camera } from './Camera';

const VIEW_W = 800;
const VIEW_H = 600;
const INSET = 176;
const WORLD_W = 4000;
const WORLD_H = 3000;

function makeCamera(inset = INSET): Camera {
    const camera = new Camera(VIEW_W, VIEW_H, WORLD_W, WORLD_H);
    camera.setViewportInsets({ bottom: inset });
    return camera;
}

describe('Camera with no inset', () => {
    it('matches the plain viewport-centre formulas at every zoom', () => {
        for (const zoom of Camera.ZOOM_LEVELS) {
            const camera = makeCamera(0);
            camera.setZoomLevel(zoom);
            camera.snapTo(1800, 1400);
            expect(camera.clearHeight).toBe(VIEW_H);
            expect(camera.worldToScreen(1900, 1500)).toEqual({
                x: (1900 - 1800) * zoom + VIEW_W / 2,
                y: (1500 - 1400) * zoom + VIEW_H / 2,
            });
            expect(camera.screenToWorld(100, 50)).toEqual({
                x: (100 - VIEW_W / 2) / zoom + 1800,
                y: (50 - VIEW_H / 2) / zoom + 1400,
            });
        }
    });
});

describe('Camera with a bottom inset', () => {
    it('keeps worldToScreen and screenToWorld inverses', () => {
        const camera = makeCamera();
        camera.setZoomLevel(1.5);
        const screen = camera.worldToScreen(2123, 1456);
        const world = camera.screenToWorld(screen.x, screen.y);
        expect(world.x).toBeCloseTo(2123);
        expect(world.y).toBeCloseTo(1456);
    });

    it('snaps the target to the middle of the clear area', () => {
        const camera = makeCamera();
        camera.snapTo(1800, 1400);
        expect(camera.worldToScreen(1800, 1400)).toEqual({ x: VIEW_W / 2, y: (VIEW_H - INSET) / 2 });
    });

    it('follows a target that has gone under the covered strip', () => {
        const camera = makeCamera();
        const startY = camera.y;
        // Inside the full viewport's middle half, below the clear area's.
        const target = camera.screenToWorld(VIEW_W / 2, (VIEW_H - INSET) * 0.75 + 20);
        camera.centerOn(target.x, target.y);
        expect(camera.y).toBeGreaterThan(startY);
    });

    it('keeps the zoom pivot fixed', () => {
        const camera = makeCamera();
        const before = camera.screenToWorld(300, 200);
        camera.zoomIn(300, 200);
        const after = camera.screenToWorld(300, 200);
        expect(after.x).toBeCloseTo(before.x);
        expect(after.y).toBeCloseTo(before.y);
    });

    it('lets the bottom of the map be brought above the covered strip', () => {
        const covered = makeCamera();
        const plain = makeCamera(0);
        covered.snapTo(2000, 100000);
        plain.snapTo(2000, 100000);
        // The same buffer beyond the map, measured from the clear area's bottom edge.
        const bufferBelowMap = VIEW_H - plain.worldToScreen(2000, WORLD_H).y;
        expect(covered.worldToScreen(2000, WORLD_H).y).toBe(VIEW_H - INSET - bufferBelowMap);
    });

    it('only re-clamps when the inset changes, without moving back to a target', () => {
        const camera = makeCamera(0);
        camera.panBy(250, -130);
        const { x, y } = camera;
        camera.setViewportInsets({ bottom: INSET });
        expect({ x: camera.x, y: camera.y }).toEqual({ x, y });
    });
});
