/** Lanternite death: its torch goes out, its body stays, and nothing takes its place. */

import type { ScenarioDefinition } from '../../types';
import {
    buildTinyBattleEngine,
    MOVE_ONLY_ABILITY_ID,
    TINY_BATTLE_PLAYER_ID,
    spawnTinyPlayerUnit,
} from '../../harness/buildTinyBattleEngine';
import { createUnitFromSpawnConfig } from '../../../game/units/index';
import { LightSource } from '../../../game/lightSources/LightSource';
import {
    LANTERNITE_TORCH_LIGHT,
    LANTERNITE_TORCH_RADIUS_TILES,
} from '../../../game/lanternite/lanternitePulse';
import { applyAdminCommand } from '../../../game/admin/applyAdminCommand';

const P = TINY_BATTLE_PLAYER_ID;
const CELL = 40;
const GRID_W = 10;
const GRID_H = 10;
const CHECK_AT_SECONDS = 4;

const LANTERNITE_X = 3 * CELL + CELL / 2;
const LANTERNITE_Y = 3 * CELL + CELL / 2;
const PLAYER_X = 7 * CELL + CELL / 2;
const PLAYER_Y = 7 * CELL + CELL / 2;

// Build a zigzag path along row 7 so the player keeps moving (prevents idle exit).
function buildPlayerPath(): { col: number; row: number }[] {
    const row = 7;
    const path: { col: number; row: number }[] = [];
    for (let col = 7; col >= 0; col--) path.push({ col, row });
    for (let col = 0; col <= GRID_W - 1; col++) path.push({ col, row });
    for (let col = GRID_W - 1; col >= 0; col--) path.push({ col, row });
    return path;
}

export const lanterniteDeathBehaviorsScenario: ScenarioDefinition = {
    id: 'lanternite_death_behaviors',
    title: 'Lanternite death: torch goes out, a corpse stays, and no replacement spawns',
    category: 'general',
    generalSection: 'Lanternites',
    maxDurationMs: (CHECK_AT_SECONDS + 1) * 1000,

    buildEngine() {
        const engine = buildTinyBattleEngine({ gridW: GRID_W, gridH: GRID_H, localPlayerId: P });

        spawnTinyPlayerUnit(engine, {
            playerId: P,
            x: PLAYER_X,
            y: PLAYER_Y,
            abilities: [],
        });

        const lanternite = createUnitFromSpawnConfig(
            {
                id: 'test_lanternite_free',
                characterId: 'lanternite',
                name: 'Lanternite',
                x: LANTERNITE_X,
                y: LANTERNITE_Y,
                teamId: 'allied',
                ownerId: 'ai',
                abilities: [],
            },
            engine.eventBus,
            engine,
        );
        engine.addUnit(lanternite, 'initialGameSpawn');

        // Simulate the torch light source the lanternite would have in a real mission.
        engine.addLightSource(
            new LightSource({
                id: `lantern_torch_${lanternite.id}`,
                x: lanternite.x,
                y: lanternite.y,
                lightAmount: LANTERNITE_TORCH_LIGHT,
                radius: LANTERNITE_TORCH_RADIUS_TILES,
                followUnitId: lanternite.id,
                decay: {
                    roundCreated: 0,
                    initialLightAmount: LANTERNITE_TORCH_LIGHT,
                    initialRadius: LANTERNITE_TORCH_RADIUS_TILES,
                    roundsTotal: 999,
                },
            }),
        );

        // Kill the lanternite — its component's onDeath removes the torch.
        applyAdminCommand(engine, {
            commandId: 'test_kill_1',
            issuerPlayerId: 'admin',
            command: { kind: 'killUnit', unitId: lanternite.id },
        });

        return engine;
    },

    getInitialOrders(engine) {
        const player = engine.getLocalPlayerUnit()!;
        return [{ unitId: player.id, abilityId: MOVE_ONLY_ABILITY_ID, targets: [], movePath: buildPlayerPath() }];
    },

    assertPass(engine) {
        if (engine.gameTime < CHECK_AT_SECONDS) return false;
        // Deactivated on death and cleaned up by LightSourceManager.
        const torch = engine.lightSources.find((ls: LightSource) => ls.id === 'lantern_torch_test_lanternite_free');
        if (torch !== undefined) return false;

        return engine.getCorpse('test_lanternite_free') !== undefined
            && !engine.units.some((u) => u.characterId === 'lanternite');
    },

    failureMessage(engine) {
        const torch = engine.lightSources.find((ls: LightSource) => ls.id === 'lantern_torch_test_lanternite_free');
        const aliveLanternites = engine.units.filter((u) => u.characterId === 'lanternite' && u.isAlive());
        return (
            `torch still present=${torch !== undefined}` +
            ` | aliveLanternites=${aliveLanternites.length}` +
            ` | gameTime=${engine.gameTime.toFixed(2)}`
        );
    },
};
