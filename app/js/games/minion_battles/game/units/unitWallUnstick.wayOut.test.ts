/** Which way a unit that ended up in a wall is bounced out of it, on full engine ticks. */
import { afterEach, describe, expect, it } from 'vitest';
import {
    buildTinyBattleEngine,
    spawnTinyPlayerUnit,
    TINY_BATTLE_PLAYER_ID,
} from '../../testing/harness/buildTinyBattleEngine';
import { resolveParallelOrderPause } from '../../testing/runner/SimulationRunner';
import { CELL_SIZE } from '../../terrain/TerrainGrid';
import { TerrainType } from '../../terrain/TerrainType';
import type { GameEngine } from '../GameEngine';
import type { Unit } from './Unit';

const GRID = 14;
const WALL_COL = 6;
const HERO_HP = 100;
/** `tickControlledSlingshot`. */
const BOUNCE_DAMAGE = 5;

const engines: GameEngine[] = [];
afterEach(() => {
    for (const engine of engines.splice(0)) engine.destroy();
});

/** A wall `cols` wide from the top of the map to the bottom, and a hero on its right edge. */
function setup(cols: number): { engine: GameEngine; hero: Unit } {
    const engine = buildTinyBattleEngine({ gridW: GRID, gridH: GRID, localPlayerId: TINY_BATTLE_PLAYER_ID });
    engines.push(engine);
    for (let row = 0; row < GRID; row++) {
        for (let i = 0; i < cols; i++) engine.terrainManager!.grid.set(WALL_COL - i, row, TerrainType.Rock);
    }
    const hero = spawnTinyPlayerUnit(engine, {
        playerId: TINY_BATTLE_PLAYER_ID,
        x: (WALL_COL + 1) * CELL_SIZE,
        y: 7.5 * CELL_SIZE,
        abilities: [],
    });
    hero.maxHp = HERO_HP;
    hero.hp = HERO_HP;
    return { engine, hero };
}

function step(engine: GameEngine, seconds: number): void {
    for (let i = 0; i < Math.round(seconds * 60); i++) {
        resolveParallelOrderPause(engine);
        engine.stepSimulationFixedTicks(1);
    }
}

/** Put them into the wall from where they stand, and let the wall do what it does. */
function shoveIn(engine: GameEngine, hero: Unit, dx: number, dy: number): void {
    step(engine, 0.1);
    hero.x += dx;
    hero.y += dy;
    expect(engine.terrainManager!.isPassable(hero.x, hero.y)).toBe(false);
    step(engine, 2);
}

describe('wall unstick: the way out', () => {
    it('who slips into a wall while going along it comes straight out, not along the inside of it', () => {
        const { engine, hero } = setup(2);
        // Further along the wall than into it: the way back points up the wall.
        shoveIn(engine, hero, -2, 3);
        expect(hero.x).toBeGreaterThan((WALL_COL + 1) * CELL_SIZE);
        expect(hero.hp).toBe(HERO_HP - BOUNCE_DAMAGE);
    });

    it('comes out on the side they went in, also when the other side is nearer', () => {
        const { engine, hero } = setup(3);
        shoveIn(engine, hero, -2.5 * CELL_SIZE, 0);
        expect(hero.x).toBeGreaterThan((WALL_COL + 1) * CELL_SIZE);
    });
});
