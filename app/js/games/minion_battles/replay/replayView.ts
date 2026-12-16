/**
 * Renderer + camera for drawing a {@link Replay}'s engine on a `BattleCanvas`.
 *
 * One recipe for every replay screen (the in-battle Replay button and the Lobby Archive viewer):
 * terrain and mission lighting on a fresh renderer, a camera sized to the map that opens on the
 * viewing player's unit. The caller owns the renderer and destroys it when the view leaves.
 */
import { Camera } from '../game/Camera';
import { GameRenderer } from '../game/GameRenderer';
import type { GameEngine } from '../game/GameEngine';
import type { IBaseMissionDef } from '../storylines/BaseMissionDef';

export interface ReplayView {
    camera: Camera;
    renderer: GameRenderer;
}

export interface CreateReplayViewOpts {
    /** Start at this zoom level (e.g. the live battle's), else the camera default. */
    zoom?: number | null;
}

/** Null when the engine has no terrain (a replay engine is always built with one). */
export function createReplayView(
    engine: GameEngine,
    mission: IBaseMissionDef,
    opts?: CreateReplayViewOpts,
): ReplayView | null {
    const terrainManager = engine.terrainManager;
    if (!terrainManager) return null;
    const renderer = new GameRenderer();
    renderer.setTerrain(terrainManager);
    renderer.setMissionLightConfig(mission.lightLevelEnabled ?? true, mission.globalLightLevel ?? 0);
    const camera = new Camera(800, 600, terrainManager.grid.worldWidth, terrainManager.grid.worldHeight);
    if (opts?.zoom != null) camera.setZoomLevel(opts.zoom);
    // Open on the viewing player's unit; BattleCanvas then follows it like the live view.
    const localUnit = engine.getLocalPlayerUnit();
    if (localUnit) camera.snapTo(localUnit.x, localUnit.y);
    return { camera, renderer };
}
