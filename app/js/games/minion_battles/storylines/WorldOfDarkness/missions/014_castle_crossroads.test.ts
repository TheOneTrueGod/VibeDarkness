/**
 * The Crossroads: from a campfire at the crossing into the great hall, then a horde through the hall's doors.
 */
import { describe, it, expect } from 'vitest';
import { GameEngine } from '../../../game/GameEngine';
import { resetGameObjectIdCounter } from '../../../game/GameObject';
import { FIXED_DT, ROUND_DURATION } from '../../../game/gameConstants';
import { UnitTag } from '../../../game/units/unitTag';
import { TerrainManager } from '../../../terrain/TerrainManager';
import { CELL_SIZE, type TerrainGrid } from '../../../terrain/TerrainGrid';
import { TERRAIN_PROPERTIES, TerrainType } from '../../../terrain/TerrainType';
import { ENEMY_DARK_WOLF, ENEMY_HUSK, ENEMY_SWARMLING, ENEMY_THORNBINDER } from '../../../constants/enemyConstants';
import { SNAPJAW_ID } from '../../../card_defs/16_enemy_garden_heart/gardenHeartConstants';
import { getDoodadDef } from '../../../game/doodads/doodadDefs';
import { SEGMENT_61_46_GREAT_HALL } from '../MapSegments/castle/61_46_great_hall';
import { SEGMENT_61_47_CROSSROADS } from '../MapSegments/castle/61_47_crossroads';
import { registerWorldOfDarknessSegments } from '../registerSegments';
import type { SpawnRect } from '../../types';
import type { Unit } from '../../../game/units/Unit';
import '../../../abilities/AbilityRegistry';
import {
    CASTLE_CROSSROADS,
    CROSSROADS_CAMPFIRE_CELL,
    CROSSROADS_DOOR_CRYSTAL_CELLS,
    CROSSROADS_ELIMINATE_OBJECTIVE_ID,
    CROSSROADS_ENTER_HALL_OBJECTIVE_ID,
    CROSSROADS_HALL_CENTRE,
    CROSSROADS_HALL_LIGHTS_FLICKER_SECONDS,
    CROSSROADS_HORDE,
    CROSSROADS_HORDE_CLUSTERS,
    CROSSROADS_HORDE_DOORS,
    CROSSROADS_SURVIVE_HORDE_OBJECTIVE_ID,
    CROSSROADS_TREE_CRYSTAL_CELLS,
    CROSSROADS_WOLF_INTERVAL_ROUNDS,
} from './014_castle_crossroads';

registerWorldOfDarknessSegments();

type Cell = { col: number; row: number };

function startBattle(heroes = 1): GameEngine {
    resetGameObjectIdCounter(1);
    const engine = new GameEngine();
    engine.prepareForNewGame({ localPlayerId: 'p1', randomSeed: 7 });
    const terrainManager = new TerrainManager(CASTLE_CROSSROADS.createTerrain());
    const composed = CASTLE_CROSSROADS.composeMap();
    CASTLE_CROSSROADS.initializeGameState(engine, {
        playerUnits: Array.from({ length: heroes }, (_, i) => ({ playerId: `p${i + 1}`, name: `P${i + 1}`, portraitId: 'warrior' })),
        localPlayerId: 'p1',
        eventBus: engine.eventBus,
        equippedItemsByPlayer: Object.fromEntries(Array.from({ length: heroes }, (_, i) => [`p${i + 1}`, ['004']])),
        terrainManager,
        terrainSegmentPOIs: composed?.pois,
        terrainSegmentZones: composed?.zones,
    });
    engine.registerBattleObjectives(CASTLE_CROSSROADS.battleObjectives);
    return engine;
}

function step(engine: GameEngine): void {
    (engine as unknown as { fixedUpdate(dt: number): void }).fixedUpdate(FIXED_DT);
    const waiting = engine.waitingForOrders;
    if (!waiting) return;
    for (const waiter of waiting.waiters) {
        if (engine.state.orderMgr.hasAnyPendingOrderForUnit(waiter.unitId, waiting.atTick)) continue;
        engine.state.orderMgr.queueOrder(waiting.atTick, { unitId: waiter.unitId, abilityId: 'wait', targets: [], endTurn: true });
    }
    engine.tryResumeParallel();
}

function runSeconds(engine: GameEngine, seconds: number, onTick?: () => void): void {
    for (let i = 0; i < Math.round(seconds / FIXED_DT); i++) {
        step(engine);
        onTick?.();
    }
}

const cellOf = (u: Unit): Cell => ({ col: Math.floor(u.x / CELL_SIZE), row: Math.floor(u.y / CELL_SIZE) });
const heroes = (engine: GameEngine) => engine.units.filter((u) => u.teamId === 'player');
const inRect = (c: Cell, r: SpawnRect) => c.col >= r.minCol && c.col <= r.maxCol && c.row >= r.minRow && c.row <= r.maxRow;
const passable = (grid: TerrainGrid, c: Cell) => TERRAIN_PROPERTIES[grid.get(c.col, c.row)].passable;

function walkable(grid: TerrainGrid, from: Cell, to: Cell): boolean {
    const seen = new Set<string>([`${from.col},${from.row}`]);
    const queue: Cell[] = [from];
    for (let i = 0; i < queue.length; i++) {
        const { col, row } = queue[i]!;
        if (col === to.col && row === to.row) return true;
        for (const [dc, dr] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
            const next = { col: col + dc, row: row + dr };
            const key = `${next.col},${next.row}`;
            if (next.col < 0 || next.row < 0 || next.col >= grid.width || next.row >= grid.height) continue;
            if (seen.has(key) || !passable(grid, next)) continue;
            seen.add(key);
            queue.push(next);
        }
    }
    return false;
}

/** Heroes can't die here, so the objective chain is what is tested. */
function makeHeroesInvincible(engine: GameEngine): void {
    for (const h of heroes(engine)) h.tags = [...h.tags, UnitTag.Invincible];
}

function moveHeroesIntoHallCentre(engine: GameEngine): void {
    heroes(engine).forEach((h, i) => {
        h.x = (CROSSROADS_HALL_CENTRE.col + (i % 4) + 0.5) * CELL_SIZE;
        h.y = (CROSSROADS_HALL_CENTRE.row + Math.floor(i / 4) + 0.5) * CELL_SIZE;
        h.clearMovement();
    });
}

describe('The Crossroads', () => {
    it('is the great hall over the crossroads, with no courtyard', () => {
        expect(CASTLE_CROSSROADS.segmentIds).toEqual([SEGMENT_61_46_GREAT_HALL.id, SEGMENT_61_47_CROSSROADS.id]);
        expect(CASTLE_CROSSROADS.mapLayout).toEqual([
            [{ kind: 'segment', id: SEGMENT_61_46_GREAT_HALL.id }],
            [{ kind: 'segment', id: SEGMENT_61_47_CROSSROADS.id }],
        ]);
        expect(CASTLE_CROSSROADS.exitCell).toBeNull();
    });

    it('has small pools in the great hall corners and water at the crossroads', () => {
        const water = (terrain: TerrainType[][]) =>
            terrain.flatMap((row, r) => row.map((t, c) => ({ c, r, t }))).filter(({ t }) =>
                t === TerrainType.Water || t === TerrainType.ShallowWater || t === TerrainType.DeepWater,
            );
        const hallWater = water(SEGMENT_61_46_GREAT_HALL.terrain);
        for (const side of [hallWater.filter((w) => w.c < 11), hallWater.filter((w) => w.c >= 11)]) {
            expect(side.length).toBeGreaterThan(0);
            const cols = side.map((w) => w.c);
            const rows = side.map((w) => w.r);
            expect(Math.max(...cols) - Math.min(...cols)).toBeLessThan(3);
            expect(Math.max(...rows) - Math.min(...rows)).toBeLessThan(3);
            // Bottom corner.
            expect(Math.min(...rows)).toBeGreaterThanOrEqual(15);
        }
        expect(water(SEGMENT_61_47_CROSSROADS.terrain).length).toBeGreaterThan(0);
    });

    it('starts the party round a campfire in the middle of the crossing', () => {
        const engine = startBattle(4);
        const fire = engine.specialTiles.find((t) => t.defId === 'Campfire');
        expect(fire && { col: fire.col, row: fire.row }).toEqual(CROSSROADS_CAMPFIRE_CELL);
        for (const h of heroes(engine)) {
            const c = cellOf(h);
            expect(c).not.toEqual(CROSSROADS_CAMPFIRE_CELL);
            expect(Math.max(Math.abs(c.col - CROSSROADS_CAMPFIRE_CELL.col), Math.abs(c.row - CROSSROADS_CAMPFIRE_CELL.row))).toBe(1);
        }
    });

    it('sets dormant crystals in the crossroads trees and either side of the hall door, on top of the wall crystals', () => {
        const engine = startBattle();
        const crystals = engine.specialTiles.filter((t) => t.defId === 'WallCrystal');
        const grid = CASTLE_CROSSROADS.createTerrain();
        // One each side of the doorway, set in its wall.
        const [left, right] = CROSSROADS_DOOR_CRYSTAL_CELLS;
        expect(left!.row).toBe(right!.row);
        expect(left!.col).toBeLessThan(CROSSROADS_CAMPFIRE_CELL.col);
        expect(right!.col).toBeGreaterThan(CROSSROADS_CAMPFIRE_CELL.col);
        for (const cell of CROSSROADS_DOOR_CRYSTAL_CELLS) expect(grid.get(cell.col, cell.row)).toBe(TerrainType.Brick);
        for (const cell of [...CROSSROADS_TREE_CRYSTAL_CELLS, ...CROSSROADS_DOOR_CRYSTAL_CELLS]) {
            const tile = crystals.find((t) => t.col === cell.col && t.row === cell.row);
            expect(tile, `${cell.col},${cell.row}`).toBeDefined();
            expect(tile!.dormant).toBe(true);
        }
        expect(crystals.length).toBeGreaterThan(CROSSROADS_TREE_CRYSTAL_CELLS.length + CROSSROADS_DOOR_CRYSTAL_CELLS.length);
    });

    it('waits with two Thornbinders in the doorway, two wolf stacks and a Snapjaw in each bush by the north road', () => {
        const engine = startBattle();
        const of = (id: string) => engine.units.filter((u) => u.isAlive() && u.characterId === id);
        const thornbinders = of(ENEMY_THORNBINDER.characterId);
        expect(thornbinders).toHaveLength(2);
        // The hall's south door is the last row of the hall (the crossroads starts below it).
        for (const t of thornbinders) expect(cellOf(t).row).toBe(21);
        const wolves = of(ENEMY_DARK_WOLF.characterId);
        expect(wolves).toHaveLength(2);
        for (const w of wolves) expect(w.stackSize).toBe(2);
        const snapjaws = of(SNAPJAW_ID);
        expect(snapjaws).toHaveLength(2);
        for (const s of snapjaws) expect(cellOf(s).row).toBeGreaterThanOrEqual(22);
    });

    it('furnishes the great hall with doodads on their own ground', () => {
        const engine = startBattle();
        const grid = CASTLE_CROSSROADS.createTerrain();
        expect(engine.doodads.length).toBeGreaterThan(0);
        for (const d of engine.doodads) {
            expect(getDoodadDef(d.defId), d.defId).toBeDefined();
            expect(d.row).toBeLessThan(22);
            // Tables and banners sit on walls; the runner on the aisle's floor.
            expect(passable(grid, d), `${d.defId} ${d.col},${d.row}`).toBe(d.defId === 'HallRunner');
        }
    });

    it('has tables of stone in the hall, but Brick under every crystal there', () => {
        const engine = startBattle();
        const terrain = engine.terrainManager!;
        const typeAt = ({ col, row }: Cell) => terrain.getEffectiveTerrainType(col, row);
        const crystals = engine.specialTiles.filter((t) => t.defId === 'WallCrystal' && t.row < 22);
        const isCrystal = (cell: Cell) => crystals.some((c) => c.col === cell.col && c.row === cell.row);
        const tables = engine.doodads.filter((d) => /^(Feast|High)Table/.test(d.defId) && !isCrystal(d));
        expect(tables.length).toBeGreaterThan(0);
        for (const table of tables) expect(typeAt(table), `${table.col},${table.row}`).toBe(TerrainType.Rock);
        for (const crystal of crystals) expect(typeAt(crystal), `${crystal.col},${crystal.row}`).toBe(TerrainType.Brick);
    });

    it('can walk from the campfire to the middle of the hall and to every horde door', () => {
        const grid = CASTLE_CROSSROADS.createTerrain();
        const start = { col: CROSSROADS_CAMPFIRE_CELL.col, row: CROSSROADS_CAMPFIRE_CELL.row + 1 };
        expect(walkable(grid, start, CROSSROADS_HALL_CENTRE)).toBe(true);
        for (const [name, rect] of Object.entries(CROSSROADS_HORDE_DOORS)) {
            const open: Cell[] = [];
            for (let col = rect.minCol; col <= rect.maxCol; col++) {
                for (let row = rect.minRow; row <= rect.maxRow; row++) if (passable(grid, { col, row })) open.push({ col, row });
            }
            expect(open.length, name).toBeGreaterThanOrEqual(6);
            expect(walkable(grid, start, open[0]!), name).toBe(true);
        }
    });

    it('flickers every crystal in the great hall on once the party enters it, and leaves the crossroads dark', () => {
        const engine = startBattle();
        makeHeroesInvincible(engine);
        const crystals = () => engine.specialTiles.filter((t) => t.defId === 'WallCrystal' && t.hp > 0);
        const inHall = () => crystals().filter((t) => t.row < 22);
        const inCrossroads = () => crystals().filter((t) => t.row >= 22);
        expect(inHall().length).toBeGreaterThan(2);
        expect(inHall().every((t) => t.dormant)).toBe(true);

        let woken = 0;
        engine.eventBus.on('special_tile_activated', () => { woken++; });
        moveHeroesIntoHallCentre(engine);
        runSeconds(engine, 0.3);
        expect(engine.isObjectiveCompleted(CROSSROADS_ENTER_HALL_OBJECTIVE_ID)).toBe(true);
        // Mid-flicker: they come on one by one, not all at once.
        expect(inHall().some((t) => t.dormant)).toBe(true);

        runSeconds(engine, CROSSROADS_HALL_LIGHTS_FLICKER_SECONDS + 1);
        expect(inHall().filter((t) => t.dormant)).toEqual([]);
        expect(woken).toBe(inHall().length);
        expect(inCrossroads().every((t) => t.dormant)).toBe(true);
    });

    it('raises wolves until the hall is entered, then sends the horde through the west, north and east doors', () => {
        const engine = startBattle();
        makeHeroesInvincible(engine);
        const wolfIds = () => new Set(engine.units.filter((u) => u.characterId === ENEMY_DARK_WOLF.characterId).map((u) => u.id));
        const openingWolves = wolfIds().size;

        runSeconds(engine, (2 * CROSSROADS_WOLF_INTERVAL_ROUNDS + 0.2) * ROUND_DURATION);
        expect(wolfIds().size).toBeGreaterThan(openingWolves);
        expect(engine.isObjectiveCompleted(CROSSROADS_ENTER_HALL_OBJECTIVE_ID)).toBe(false);

        // Count every unit that appears from the moment the heroes walk in.
        const seen = new Set(engine.units.map((u) => u.id));
        const hordeSpawns: { unit: Unit; cell: Cell }[] = [];
        const noteNew = () => {
            for (const u of engine.units) {
                if (seen.has(u.id)) continue;
                seen.add(u.id);
                hordeSpawns.push({ unit: u, cell: cellOf(u) });
            }
        };
        moveHeroesIntoHallCentre(engine);
        runSeconds(engine, 0.1, noteNew);
        expect(engine.isObjectiveCompleted(CROSSROADS_ENTER_HALL_OBJECTIVE_ID)).toBe(true);
        expect(engine.isObjectiveCompleted(CROSSROADS_SURVIVE_HORDE_OBJECTIVE_ID)).toBe(false);
        const wolvesAtHall = wolfIds();

        runSeconds(engine, CROSSROADS_HORDE.durationSeconds + 1, noteNew);
        // Wolves stopped with the hall.
        runSeconds(engine, CROSSROADS_WOLF_INTERVAL_ROUNDS * ROUND_DURATION + 0.5, noteNew);
        expect([...wolfIds()].filter((id) => !wolvesAtHall.has(id))).toEqual([]);

        const horde = hordeSpawns.filter(({ unit }) =>
            unit.characterId === ENEMY_HUSK.characterId || unit.characterId === ENEMY_SWARMLING.characterId,
        );
        const perDoor = CROSSROADS_HORDE_CLUSTERS.flat().reduce((n, e) => n + (e.spawnCount ?? 1), 0);
        expect(horde).toHaveLength(3 * perDoor);
        for (const rect of Object.values(CROSSROADS_HORDE_DOORS)) {
            expect(horde.filter(({ cell }) => inRect(cell, rect))).toHaveLength(perDoor);
        }
        expect(engine.isObjectiveCompleted(CROSSROADS_SURVIVE_HORDE_OBJECTIVE_ID)).toBe(true);
        expect(engine.isObjectiveCompleted(CROSSROADS_ELIMINATE_OBJECTIVE_ID)).toBe(false);

        // Eliminate them: the last objective is every enemy dead.
        for (const u of engine.units) if (u.teamId === 'enemy' && u.isAlive()) u.takeDamage(u.hp + 9999, null, engine.eventBus);
        runSeconds(engine, 0.5);
        expect(engine.isObjectiveCompleted(CROSSROADS_ELIMINATE_OBJECTIVE_ID)).toBe(true);
    });
});
