/**
 * Camera moves for a scene (`engine.isSceneActive`): glide to whoever is speaking when they are not well in view, only
 * as far as needed, and back again once the scene is over. View state, never serialized.
 */
import type { Camera } from './Camera';

/** Share of the gap closed, per second: about half a second for most of the way. */
const GLIDE_RATE = 5;
/** A speaker this far from an edge of the clear area (share of its size) is well in view, words above the head included. */
const VIEW_MARGIN = 0.25;
const BACK_THERE_PX = 2;

export class SceneCamera {
    private cameFrom: { x: number; y: number } | null = null;

    /**
     * One frame. `focus` is who to show, null outside a scene. `playerMoves`: the player pans by hand, which wins and
     * also cancels the way back. True while this moves the camera, so the normal follow should wait.
     */
    update(camera: Camera, focus: { x: number; y: number } | null, playerMoves: boolean, dt: number): boolean {
        if (playerMoves) {
            this.cameFrom = null;
            return false;
        }
        if (focus) {
            this.cameFrom ??= { x: camera.x, y: camera.y };
            if (!isWellInView(camera, focus)) camera.followLocked(focus.x, focus.y, dt, GLIDE_RATE);
            return true;
        }
        const back = this.cameFrom;
        if (!back) return false;
        camera.followLocked(back.x, back.y, dt, GLIDE_RATE);
        if (Math.hypot(camera.x - back.x, camera.y - back.y) <= BACK_THERE_PX) this.cameFrom = null;
        return true;
    }
}

function isWellInView(camera: Camera, at: { x: number; y: number }): boolean {
    const screen = camera.worldToScreen(at.x, at.y);
    const marginX = camera.viewportWidth * VIEW_MARGIN;
    const marginY = camera.clearHeight * VIEW_MARGIN;
    return screen.x >= marginX && screen.x <= camera.viewportWidth - marginX
        && screen.y >= marginY && screen.y <= camera.clearHeight - marginY;
}
