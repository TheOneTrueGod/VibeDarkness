/**
 * Lighting scenario for the tile darkness field.
 *
 * Scenario A - tile_darkness_shadow: a darkened tile between a light source and a far tile dims the far
 * tile. The control is a second engine with the same layout and no darkness; both grids are settled with
 * `applyInstantLightingPass` (the animated grid would take several real seconds to ease in), and the
 * scenario reads `engine.getLightAt` on each.
 */

import type { ScenarioDefinition } from '../../types';
import type { GameEngine } from '../../../game/GameEngine';
import {
    buildTinyBattleEngine,
    spawnTinyPlayerUnit,
    TINY_BATTLE_PLAYER_ID,
} from '../../harness/buildTinyBattleEngine';
import { LightSource } from '../../../game/lightSources/LightSource';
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

const CLEAR_ROUND_MS = 10_000;
/** Two darkened tiles the same distance from two lights, far apart from each other. */
const DAY_TILE = { col: 3, row: 1 };
const FIRE_TILE = { col: 3, row: 7 };

/**
 * Scenario B - tile_darkness_daylight: DayLight clears a darkened tile over one round, and FireLight does not.
 * Runs the real round clock.
 */
export const tileDarknessDayLightScenario: ScenarioDefinition = {
    id: 'tile_darkness_daylight',
    title: 'Tile darkness: a round of DayLight clears a darkened tile, FireLight does not',
    category: 'general',
    generalSection: SECTION,
    renderLighting: true,
    maxDurationMs: CLEAR_ROUND_MS + 2000,

    buildEngine() {
        const engine = buildTinyBattleEngine({ gridW: GRID_W, gridH: 9, localPlayerId: P });
        spawnTinyPlayerUnit(engine, { playerId: P, ...worldCenter(10, 4), abilities: [] });
        for (const [tile, lightType] of [[DAY_TILE, 'DayLight'], [FIRE_TILE, 'FireLight']] as const) {
            engine.addLightSource(new LightSource({
                ...worldCenter(tile.col - 2, tile.row),
                lightAmount: 3,
                radius: 3,
                lightType,
                decay: { roundCreated: 0, initialLightAmount: 3, initialRadius: 3, roundsTotal: 999 },
            }));
        }
        engine.setMissionLightConfig(true, 0);
        for (const tile of [DAY_TILE, FIRE_TILE]) engine.addTileDarkness(tile.col, tile.row, 1);
        engine.applyInstantLightingPass();
        return engine;
    },

    getInitialOrders(engine) {
        return [{ unitId: engine.getLocalPlayerUnit()!.id, abilityId: 'wait', targets: [] }];
    },

    assertPass(engine) {
        return engine.getTileDarkness(DAY_TILE.col, DAY_TILE.row) === 0 && engine.getTileDarkness(FIRE_TILE.col, FIRE_TILE.row) === 1;
    },

    failureMessage(engine) {
        return `in DayLight ${engine.getTileDarkness(DAY_TILE.col, DAY_TILE.row)} (expected 0), in FireLight ${engine.getTileDarkness(FIRE_TILE.col, FIRE_TILE.row)} (expected 1)`;
    },
};

export const TILE_DARKNESS_SCENARIOS: ScenarioDefinition[] = [tileDarknessShadowScenario, tileDarknessDayLightScenario];
