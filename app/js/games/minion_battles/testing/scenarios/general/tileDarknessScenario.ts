/**
 * Lighting scenarios for the tile darkness field and the Light Core's carried light.
 *
 * Scenario A - tile_darkness_shadow: a darkened tile between a light source and a far tile dims the far
 * tile. The control is a second engine with the same layout and no darkness; both grids are settled with
 * `applyInstantLightingPass` (the animated grid would take several real seconds to ease in), and the
 * scenario reads `engine.getLightAt` on each.
 *
 * Scenario B - light_core_carried_light: a Light Core player in a dark map lights its own tile to 2+.
 */

import type { ScenarioDefinition } from '../../types';
import type { GameEngine } from '../../../game/GameEngine';
import {
    buildTinyBattleEngine,
    placePlayerFromLoadout,
    spawnTinyPlayerUnit,
    TINY_BATTLE_PLAYER_ID,
} from '../../harness/buildTinyBattleEngine';
import { LightSource } from '../../../game/lightSources/LightSource';
import { CORE_ITEM_IDS } from '../../../character_defs/items';
import { LIGHT_NODE_CORE, LIGHT_TREE_ID } from '../../../../../researchTrees/trees/light';
import { LIGHT_CORE_CARRIED_LIGHT_AMOUNT } from '../../../character_defs/items/core/017_core_light';
import { CELL_SIZE } from '../../../terrain/TerrainGrid';

const P = TINY_BATTLE_PLAYER_ID;
const SECTION = 'Lighting';

function worldCenter(col: number, row: number): { x: number; y: number } {
    return { x: col * CELL_SIZE + CELL_SIZE / 2, y: row * CELL_SIZE + CELL_SIZE / 2 };
}

const GRID_W = 14;
const GRID_H = 7;
const SOURCE = { col: 2, row: 3 };
const DARK_TILE = { col: 5, row: 3, amount: 2 };
/** Same row, behind the darkened tile. */
const FAR_TILE = { col: 8, row: 3 };
/** Same row, between the source and the darkened tile: unaffected. */
const NEAR_TILE = { col: 3, row: 3 };
const SOURCE_AMOUNT = 6;
const SOURCE_RADIUS = 1;

function buildShadowEngine(withDarkness: boolean): GameEngine {
    const engine = buildTinyBattleEngine({ gridW: GRID_W, gridH: GRID_H, localPlayerId: P });
    spawnTinyPlayerUnit(engine, { playerId: P, ...worldCenter(1, 1), abilities: [] });
    const pos = worldCenter(SOURCE.col, SOURCE.row);
    engine.addLightSource(new LightSource({
        x: pos.x,
        y: pos.y,
        lightAmount: SOURCE_AMOUNT,
        radius: SOURCE_RADIUS,
        decay: { roundCreated: 0, initialLightAmount: SOURCE_AMOUNT, initialRadius: SOURCE_RADIUS, roundsTotal: 999 },
    }));
    engine.setMissionLightConfig(true, 0);
    if (withDarkness) engine.addTileDarkness(DARK_TILE.col, DARK_TILE.row, DARK_TILE.amount);
    engine.applyInstantLightingPass();
    return engine;
}

let controlEngine: GameEngine | null = null;

function lightAt(engine: GameEngine, tile: { col: number; row: number }): number {
    return engine.getLightAt(tile.col, tile.row) ?? NaN;
}

export const tileDarknessShadowScenario: ScenarioDefinition = {
    id: 'tile_darkness_shadow',
    title: 'Tile darkness: a darkened tile dims the tiles behind it, not the ones in front',
    category: 'general',
    generalSection: SECTION,
    renderLighting: true,
    maxDurationMs: 2000,

    buildEngine() {
        controlEngine = buildShadowEngine(false);
        return buildShadowEngine(true);
    },

    getInitialOrders(engine) {
        const player = engine.getLocalPlayerUnit()!;
        return [{ unitId: player.id, abilityId: 'wait', targets: [] }];
    },

    assertPass(engine) {
        if (!controlEngine) return false;
        const controlFar = lightAt(controlEngine, FAR_TILE);
        // The control must actually reach the far tile, or "lower" proves nothing.
        if (!(controlFar > 0)) return false;
        return (
            lightAt(engine, FAR_TILE) < controlFar &&
            lightAt(engine, NEAR_TILE) === lightAt(controlEngine, NEAR_TILE)
        );
    },

    failureMessage(engine) {
        return [
            `far tile=${lightAt(engine, FAR_TILE)} (control ${controlEngine ? lightAt(controlEngine, FAR_TILE) : 'missing'}, expected lower)`,
            `near tile=${lightAt(engine, NEAR_TILE)} (control ${controlEngine ? lightAt(controlEngine, NEAR_TILE) : 'missing'}, expected equal)`,
        ].join('; ');
    },
};

const CORE_PLAYER_TILE = { col: 4, row: 3 };

export const lightCoreCarriedLightScenario: ScenarioDefinition = {
    id: 'light_core_carried_light',
    title: 'Light Core: the wearer lights their own tile to brightness 2 in a dark map',
    category: 'general',
    generalSection: SECTION,
    renderLighting: true,
    maxDurationMs: 2000,

    buildEngine() {
        const engine = buildTinyBattleEngine({ gridW: 9, gridH: 7, localPlayerId: P });
        engine.setMissionLightConfig(true, 0);
        // Carried lights spawn only through the loadout path, not `spawnTinyPlayerUnit`.
        placePlayerFromLoadout(engine, {
            playerId: P,
            world: worldCenter(CORE_PLAYER_TILE.col, CORE_PLAYER_TILE.row),
            equipment: [CORE_ITEM_IDS.LightCore],
            researchTrees: { [LIGHT_TREE_ID]: [LIGHT_NODE_CORE] },
        });
        engine.applyInstantLightingPass();
        return engine;
    },

    getInitialOrders(engine) {
        const player = engine.getLocalPlayerUnit()!;
        return [{ unitId: player.id, abilityId: 'wait', targets: [] }];
    },

    assertPass(engine) {
        return lightAt(engine, CORE_PLAYER_TILE) >= LIGHT_CORE_CARRIED_LIGHT_AMOUNT;
    },

    failureMessage(engine) {
        return `player tile light=${lightAt(engine, CORE_PLAYER_TILE)} (expected >= ${LIGHT_CORE_CARRIED_LIGHT_AMOUNT})`;
    },
};

export const TILE_DARKNESS_SCENARIOS: ScenarioDefinition[] = [tileDarknessShadowScenario, lightCoreCarriedLightScenario];
