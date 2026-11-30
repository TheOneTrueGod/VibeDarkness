/**
 * Build a mission-configured GameEngine from a serialized battle snapshot.
 *
 * One recipe for every path that restores a battle from saved state: desync resync,
 * in-memory ITS restore and the battle replay viewer. Terrain comes from the mission
 * (with the snapshot's home-base context); level events, triggers, light config and the
 * ninjutsu fallback are re-applied because they are mission config, not serialized state.
 */
import type { IBaseMissionDef } from '../storylines/BaseMissionDef';
import { terrainContextFromSnapshot } from '../storylines/homeBase';
import type { HomeResolveContext } from '../storylines/homeBase';
import { TerrainManager } from '../terrain/TerrainManager';
import type { TerrainGrid } from '../terrain/TerrainGrid';
import { GameEngine } from './GameEngine';
import { PLAYER_CHARACTER_ID } from './units/unit_defs/unitDef';
import type { GameEngineFromJSONOpts, SerializedGameState } from './types';

export function segmentRestoreOpts(
    mission: IBaseMissionDef,
    ctx?: HomeResolveContext,
): Pick<GameEngineFromJSONOpts, 'segmentIds' | 'segmentPlacements' | 'segmentNetwork'> {
    const composed = mission.composeMap(ctx);
    if (composed) {
        return { segmentPlacements: composed.placements, segmentNetwork: composed.network };
    }
    return { segmentIds: mission.segmentIds };
}

/** Swap player-unit portraits for the ones the snapshot recorded per owner (`characterPortraitIds`). */
export function applyPlayerPortraitOverrides(engine: GameEngine, portraitIds: Record<string, string> | undefined): void {
    if (!portraitIds) return;
    for (const unit of engine.units) {
        if (unit.characterId === PLAYER_CHARACTER_ID && unit.isPlayerControlled() && portraitIds[unit.ownerId]) {
            unit.portraitId = portraitIds[unit.ownerId];
        }
    }
}

/** {@link applyPlayerPortraitOverrides} with the portrait map read off a serialized snapshot. */
export function applySnapshotPortraitOverrides(engine: GameEngine, snapshot: SerializedGameState): void {
    const raw = snapshot as unknown as Record<string, unknown>;
    const portraitIds = (raw.characterPortraitIds ?? raw.character_portrait_ids) as Record<string, string> | undefined;
    applyPlayerPortraitOverrides(engine, portraitIds);
}

export interface MissionEngineFromSnapshot {
    engine: GameEngine;
    terrainManager: TerrainManager;
    terrainGrid: TerrainGrid;
}

export function buildMissionEngineFromSnapshot(
    mission: IBaseMissionDef,
    snapshot: SerializedGameState,
    localPlayerId: string,
    opts?: Pick<GameEngineFromJSONOpts, 'checkpointRuntimeFingerprintHex' | 'inferMissingOrderPause'>,
): MissionEngineFromSnapshot {
    const terrainCtx = terrainContextFromSnapshot(snapshot as unknown as Record<string, unknown>);
    const terrainGrid = mission.createTerrain(terrainCtx);
    const terrainManager = new TerrainManager(terrainGrid);
    const engine = GameEngine.fromJSON(snapshot, localPlayerId, terrainManager, {
        ...opts,
        ...segmentRestoreOpts(mission, terrainCtx),
    });
    // Fallback for snapshots predating ninjutsu serialization: re-init from mission config.
    if (!engine.state.ninjutsuManager) {
        engine.initNinjutsu(mission.ninjutsuPools);
    }
    engine.setMissionLightConfig(mission.lightLevelEnabled ?? true, mission.globalLightLevel ?? 0);
    if (mission.levelEvents && mission.levelEvents.length > 0) {
        engine.setLevelEvents(mission.levelEvents);
    }
    engine.setTriggers(mission.triggers ?? []);
    return { engine, terrainManager, terrainGrid };
}
