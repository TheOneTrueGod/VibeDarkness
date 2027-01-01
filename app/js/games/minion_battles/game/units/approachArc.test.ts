/** Units that come at their target in a curve: king's ghosts, on real terrain, walked by the movement tick. */
import { afterEach, describe, expect, it } from 'vitest';
import '../../abilities/AbilityRegistry';
import { ENEMY_KING_GHOST } from '../../card_defs/21_enemy_king/kingConstants';
import { ENEMY_CELL_RAT } from '../../constants/enemyConstants';
import type { EnemySpawnDef } from '../../storylines/types';
import { CELL_SIZE } from '../../terrain/TerrainGrid';
import { TerrainType } from '../../terrain/TerrainType';
import { buildTinyBattleEngine, spawnTinyPlayerUnit, TINY_BATTLE_PLAYER_ID } from '../../testing/harness/buildTinyBattleEngine';
import type { GameEngine } from '../GameEngine';
import { createUnitFromSpawnConfig } from './index';
import type { Unit } from './Unit';
import { setUnitMovement, updateUnit } from './unitMovementTick';

const DT = 1 / 60;
/** On the middle of cells, 400 px apart along a row. */
const FROM = { x: 100, y: 420 };
const TO = { x: 500, y: 420 };

const engines: GameEngine[] = [];
afterEach(() => {
    for (const engine of engines.splice(0)) engine.destroy();
});

function chase(spawn: EnemySpawnDef, moveJitter: number, walls: readonly (readonly [number, number])[] = []): { off: number[]; length: number; left: number; inWall: boolean } {
    const engine = buildTinyBattleEngine({ gridW: 20, gridH: 20, localPlayerId: TINY_BATTLE_PLAYER_ID });
    engines.push(engine);
    for (const [col, row] of walls) engine.terrainManager!.grid.set(col, row, TerrainType.Rock);
    engine.terrainManager!.clearPathCache();
    const hero = spawnTinyPlayerUnit(engine, { playerId: TINY_BATTLE_PLAYER_ID, ...TO, abilities: [] });
    const unit: Unit = createUnitFromSpawnConfig({ ...spawn, ...FROM, ownerId: 'ai' }, engine.eventBus, engine);
    engine.addUnit(unit, 'initialGameSpawn');
    unit.moveJitter = moveJitter;
    const cell = { col: Math.floor(TO.x / CELL_SIZE), row: Math.floor(TO.y / CELL_SIZE) };
    setUnitMovement(unit, [cell], hero.id, engine.gameTick);
    const off: number[] = [];
    let length = 0;
    let inWall = false;
    for (let i = 0; i < 60 * 30 && unit.movement; i++) {
        const before = { x: unit.x, y: unit.y };
        updateUnit(unit, DT, engine);
        length += Math.hypot(unit.x - before.x, unit.y - before.y);
        off.push(unit.y - FROM.y);
        inWall ||= !engine.terrainManager!.isPassable(unit.x, unit.y);
    }
    return { off, length, left: Math.hypot(unit.x - hero.x, unit.y - hero.y), inWall };
}

const farthest = (off: readonly number[]): number => off.reduce((most, px) => (Math.abs(px) > Math.abs(most) ? px : most), 0);

describe('coming in a curve', () => {
    it('bends a ghost to its own side, and still brings it to its target', () => {
        const [one, other, straight] = [chase(ENEMY_KING_GHOST, 0.2), chase(ENEMY_KING_GHOST, 0.7), chase(ENEMY_CELL_RAT, 0.2)];
        for (const way of [one, other]) {
            expect(Math.abs(farthest(way.off))).toBeGreaterThan(CELL_SIZE);
            // At the hero, and without walking round in circles.
            expect(way.left).toBeLessThan(2 * CELL_SIZE);
            expect(way.length).toBeLessThan(1.4 * 400);
        }
        expect(Math.sign(farthest(one.off))).toBe(-Math.sign(farthest(other.off)));
        expect(Math.abs(farthest(straight.off))).toBeLessThan(CELL_SIZE / 2);
    });

    it('bends further the further its jitter is through its side', () => {
        const bends = [0.05, 0.25, 0.45].map((jitter) => Math.abs(farthest(chase(ENEMY_KING_GHOST, jitter).off)));
        expect(bends[1]).toBeGreaterThan(bends[0]!);
        expect(bends[2]).toBeGreaterThan(bends[1]!);
    });

    it('goes straight where the curve would lead into a wall', () => {
        // A corridor one cell wide.
        const walls = Array.from({ length: 12 }, (_, i) => [[i + 1, 9], [i + 1, 11]] as const).flat();
        const { inWall, left } = chase(ENEMY_KING_GHOST, 0.45, walls);
        expect(inWall).toBe(false);
        expect(left).toBeLessThan(2 * CELL_SIZE);
    });
});
