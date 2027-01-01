/**
 * Camera moves for a scene (`engine.isSceneActive`): glide to whoever is speaking (or to the echo), stay on them until
 * the scene is over, and then glide back. The player cannot move the camera meanwhile. View state, never serialized.
 */
import type { Camera } from './Camera';
import { findEchoSpot } from './effect_defs/echoEffects';
import { findSpeakingUnitId } from './effect_defs/speechEffects';
import type { GameEngine } from './GameEngine';

/** Share of the gap closed, per second: about half a second for most of the way. */
const GLIDE_RATE = 5;
const BACK_THERE_PX = 2;

interface Spot {
    x: number;
    y: number;
}

/** A scene that is playing. `focus`: who to show now, null while there is nobody (the camera stays where it is). */
export interface SceneView {
    focus: Spot | null;
}

/** The scene this battle is playing, if any. */
export function sceneViewOf(engine: GameEngine): SceneView | null {
    if (!engine.isSceneActive) return null;
    const speakerId = findSpeakingUnitId(engine.effects);
    const speaker = speakerId !== null ? engine.getUnit(speakerId) : undefined;
    return { focus: speaker ?? findEchoSpot(engine.effects) };
}

export class SceneCamera {
    private cameFrom: Spot | null = null;

    /**
     * One frame. `playerMoves`: the player pans by hand. It does nothing during a scene, and cancels the way back after
     * it. True while this moves the camera, so the normal follow should wait.
     */
    update(camera: Camera, scene: SceneView | null, playerMoves: boolean, dt: number): boolean {
        if (scene) {
            this.cameFrom ??= { x: camera.x, y: camera.y };
            if (scene.focus) camera.followLocked(scene.focus.x, scene.focus.y, dt, GLIDE_RATE);
            return true;
        }
        const back = this.cameFrom;
        if (!back) return false;
        if (playerMoves) {
            this.cameFrom = null;
            return false;
        }
        camera.followLocked(back.x, back.y, dt, GLIDE_RATE);
        if (Math.hypot(camera.x - back.x, camera.y - back.y) <= BACK_THERE_PX) this.cameFrom = null;
        return true;
    }
}
