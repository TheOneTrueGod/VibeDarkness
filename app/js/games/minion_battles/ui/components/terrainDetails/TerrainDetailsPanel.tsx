import React, { useEffect, useState } from 'react';
import type { GameEngine } from '../../../game/GameEngine';
import { useCurrentUser } from '../../../../../user/useCurrentUser';
import { getTeamPerception } from '../../../game/visibility/teamPerception';
import TerrainDetailsView from './TerrainDetailsView';
import { buildTerrainDetails, type TerrainDetailsData, type TerrainDetailsSource } from './terrainDetailsModel';

/** How often the panel re-reads the engine while a tile is selected (layers expire and change). */
export const TERRAIN_DETAILS_POLL_MS = 250;

export interface TerrainDetailsPanelProps {
    getEngine: () => GameEngine | null;
    selectedTile: { col: number; row: number } | null;
    /** See `TerrainDetailsViewProps.hideHeader`. */
    hideHeader?: boolean;
}

/** Adapts a live engine to the panel's terrain source, or null before terrain is loaded. */
export function terrainDetailsSourceFromEngine(engine: GameEngine | null): TerrainDetailsSource | null {
    const tm = engine?.terrainManager;
    if (!engine || !tm) return null;
    const layers = engine.terrainLayers;
    const perception = getTeamPerception(engine, engine.getLocalPlayerTeamId());
    return {
        getTypeAt: (c, r) => tm.getEffectiveTerrainType(c, r),
        gridWidth: tm.grid.width,
        gridHeight: tm.grid.height,
        getGroundEffectAt: (c, r) => layers.getGroundEffectAt(c, r),
        getAirEffectAt: (c, r) => layers.getAirEffectAt(c, r),
        gameTime: engine.gameTime,
        getLightAt: (c, r) => engine.getLightAt(c, r),
        getDominantLightType: (c, r) => engine.getDominantLightType(c, r),
        isTileVisible: (c, r) =>
            c >= 0 && r >= 0 && c < perception.width && r < perception.height
                ? perception.visibleTiles[r * perception.width + c] === 1
                : false,
        getSpecialTilesAt: (c, r) => engine.specialTiles.filter((t) => t.col === c && t.row === r),
        specialTileHintContext: {
            dayLightDamageMultiplier: engine.worldModifierManager?.getDayLightDamageMultiplier(engine.roundNumber) ?? 1,
        },
    };
}

function readDetails(
    getEngine: () => GameEngine | null,
    tile: { col: number; row: number },
): TerrainDetailsData | null {
    const source = terrainDetailsSourceFromEngine(getEngine());
    return source ? buildTerrainDetails(source, tile.col, tile.row) : null;
}

/**
 * Battle-screen Terrain Details panel: polls the engine every {@link TERRAIN_DETAILS_POLL_MS} while a
 * tile is selected and shows it with {@link TerrainDetailsView}. Re-renders only when what it shows
 * changes (`TerrainDetailsData.signature`).
 */
export default function TerrainDetailsPanel({ getEngine, selectedTile, hideHeader }: TerrainDetailsPanelProps) {
    const { isAdmin } = useCurrentUser();
    const [details, setDetails] = useState<TerrainDetailsData | null>(null);
    const col = selectedTile?.col;
    const row = selectedTile?.row;

    useEffect(() => {
        if (col === undefined || row === undefined) {
            setDetails(null);
            return;
        }
        const tile = { col, row };
        const refresh = (): void => {
            const next = readDetails(getEngine, tile);
            setDetails((prev) => (prev && next && prev.signature === next.signature ? prev : next));
        };
        refresh();
        const timer = window.setInterval(refresh, TERRAIN_DETAILS_POLL_MS);
        return () => window.clearInterval(timer);
    }, [getEngine, col, row]);

    return <TerrainDetailsView details={details} isAdmin={isAdmin} hideHeader={hideHeader} />;
}
