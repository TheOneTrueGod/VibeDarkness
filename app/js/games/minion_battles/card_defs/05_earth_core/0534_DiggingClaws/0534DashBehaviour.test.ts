import { describe, expect, it } from 'vitest';
import '../../../abilities/AbilityRegistry';
import { DiggingClawsAbility } from './0534Ability';
import { buildTinyBattleEngine, placePlayerAndDummy, TINY_BATTLE_PLAYER_ID } from '../../../testing/harness/buildTinyBattleEngine';
import { Movement } from '../../../resources/Movement';
import { TerrainType } from '../../../terrain/TerrainType';
import { castToEnd, timingsFor } from '../earthCoreTestHelpers';
import { Rock } from '../../../resources/Rock';
import { resolveParallelOrderPause } from '../../../testing/runner/SimulationRunner';
import type { TerrainAccessId } from '../../../terrain/TerrainType';
import { DIGGING_CLAWS_ROCK_GAIN_PER_TILE, DIGGING_CLAWS_THROW_USES_PER_TILE } from '../earthCoreConstants';

const P = TINY_BATTLE_PLAYER_ID;
const CELL = 40;
const ROW = 5;
const centre = (col: number) => ({ x: col * CELL + 20, y: ROW * CELL + 20 });

/**
 * A Digging Claws caster at col 2 with spent rock throws, `wall` terrain on cols 4-5 of row 5, and
 * a dash toward col 7 (past the 120 px reach, so the dash runs its full length unless stopped).
 */
function dashAt(wall: TerrainType, terrainAccess: TerrainAccessId[] = []) {
    const engine = buildTinyBattleEngine({ gridW: 14, gridH: 10, localPlayerId: P, grass: true });
    const tm = engine.terrainManager!;
    for (const col of [4, 5]) tm.grid.set(col, ROW, wall);
    const { player } = placePlayerAndDummy(engine, {
        playerId: P,
        playerWorld: centre(2),
        dummyWorld: { x: 12 * CELL + 20, y: 1 * CELL + 20 },
        abilities: ['0534', 'throw_rock', 'throw_charged_rock'],
        terrainAccess,
    });
    player.attachResource(new Movement(), engine.eventBus);
    player.attachResource(new Rock(), engine.eventBus);
    const startX = player.x;
    engine.state.orderMgr.applyOrder({ unitId: player.id, abilityId: '0534', targets: [{ type: 'pixel', position: centre(7) }] });
    // The first tick runs round-start recovery (refilling every use) and starts the dash, which has not
    // reached the wall yet: spend the throws after it.
    engine.stepSimulationFixedTicks(1);
    for (const id of ['throw_rock', 'throw_charged_rock']) {
        player.abilityRuntime[id]!.maxUses = 5;
        player.abilityRuntime[id]!.currentUses = 0;
    }
    for (let i = 0; i < 25 && player.activeAbilities.length > 0; i++) {
        resolveParallelOrderPause(engine);
        engine.stepSimulationFixedTicks(1);
    }
    return { engine, tm, player, startX };
}

describe('Digging Claws on the Dash behaviour', () => {
    it('is declarative: a Dash on the dash window', () => {
        expect(timingsFor(DiggingClawsAbility).find((i) => i.id === 'dash')?.behaviour).toBeDefined();
    });

    it('breaks every rock tile it enters, banking rock and restoring a use of each rock throw per tile', () => {
        const { tm, player, startX } = dashAt(TerrainType.Rock);
        expect(player.x - startX).toBeGreaterThan(110);
        for (const col of [4, 5]) expect(tm.getEffectiveTerrainType(col, ROW)).toBe(TerrainType.Gravel);
        expect(tm.isPassable(player.x, player.y)).toBe(true);
        expect(player.getResource('rock')!.current).toBe(2 * DIGGING_CLAWS_ROCK_GAIN_PER_TILE);
        expect(player.abilityRuntime['throw_rock']!.currentUses).toBe(2 * DIGGING_CLAWS_THROW_USES_PER_TILE);
        expect(player.abilityRuntime['throw_charged_rock']!.currentUses).toBe(2 * DIGGING_CLAWS_THROW_USES_PER_TILE);
    });

    it('stops at Brick it has no access to, leaving the brick intact and granting nothing', () => {
        const { tm, player } = dashAt(TerrainType.Brick);
        // Stopped at the brick face (col 4 starts at x=160), never inside it.
        expect(player.x).toBeLessThanOrEqual(4 * CELL);
        for (const col of [4, 5]) {
            expect(tm.getEffectiveTerrainType(col, ROW)).toBe(TerrainType.Brick);
            expect(tm.getRockHealth(col, ROW)).toBe(tm.getRockMaxHealth(col, ROW));
        }
        expect(player.getResource('rock')!.current).toBe(0);
        expect(player.abilityRuntime['throw_rock']!.currentUses).toBe(0);
    });

    it('breaks through Brick like rock for a caster with brick access', () => {
        const { tm, player, startX } = dashAt(TerrainType.Brick, ['brick']);
        expect(player.x - startX).toBeGreaterThan(110);
        for (const col of [4, 5]) expect(tm.getEffectiveTerrainType(col, ROW)).toBe(TerrainType.Gravel);
        expect(player.getResource('rock')!.current).toBe(2 * DIGGING_CLAWS_ROCK_GAIN_PER_TILE);
    });

    it('still dashes through rock with the original wiring (regression)', () => {
        const engine = buildTinyBattleEngine({ gridW: 14, gridH: 10, localPlayerId: P, grass: true });
        const tm = engine.terrainManager!;
        for (const col of [4, 5]) tm.grid.set(col, 5, TerrainType.Rock);
        const { player } = placePlayerAndDummy(engine, {
            playerId: P,
            playerWorld: { x: 2 * CELL + 20, y: 5 * CELL + 20 },
            dummyWorld: { x: 12 * CELL + 20, y: 1 * CELL + 20 },
            abilities: ['0534'],
        });
        player.attachResource(new Movement(), engine.eventBus);
        const startX = player.x;
        castToEnd(engine, player, '0534', [{ type: 'pixel', position: { x: 7 * CELL + 20, y: 5 * CELL + 20 } }], 25);
        expect(Math.abs(player.x - startX)).toBeGreaterThan(80);
        for (const col of [4, 5]) {
            const floor = tm.getFloorTile(col, 5);
            const intact = floor?.destructible ? floor.destructible.health : undefined;
            const cracked = floor !== null && (floor.terrainType === TerrainType.Gravel || (intact !== undefined && intact < floor.destructible!.maxHealth));
            expect(cracked).toBe(true);
        }
    });
});
