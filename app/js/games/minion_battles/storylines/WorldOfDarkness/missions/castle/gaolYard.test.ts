/**
 * The gaol yard, where the Jailor is fought: one closed square of open floor, everything the fight needs on it, rats
 * that come out of the grates, and light on every tile from the first size of the yard to the last.
 */

import { afterEach, describe, expect, it } from 'vitest';
import { getClosingArea, closingAreaRect } from '../../../../game/arenas/closingAreaView';
import { DarknessLevel } from '../../../../game/darknessLevels';
import { getDoodadDef } from '../../../../game/doodads/doodadDefs';
import { GameEngine } from '../../../../game/GameEngine';
import { resetGameObjectIdCounter } from '../../../../game/GameObject';
import { doodadCells } from '../../../../game/managers/DoodadManager';
import { grateSpots, RATS_PER_GRATE } from '../../../../card_defs/19_enemy_jailor/1913_OpenTheCells/1913Ability';
import {
    JAILOR_CHARACTER_ID,
    JAILOR_RAT_PACKS,
    YARD_STEPS,
    YARD_TILES,
} from '../../../../card_defs/19_enemy_jailor/jailorConstants';
import { CELL_SIZE, type TerrainGrid } from '../../../../terrain/TerrainGrid';
import { TerrainManager } from '../../../../terrain/TerrainManager';
import { TERRAIN_PROPERTIES, TerrainType } from '../../../../terrain/TerrainType';
import { resolveParallelOrderPause } from '../../../../testing/runner/SimulationRunner';
import { registerWorldOfDarknessSegments } from '../../registerSegments';
import { ROYAL_BEDCHAMBER } from '../028_royal_bedchamber';
import {
    GAOL_YARD_AREA,
    GAOL_YARD_ENTRY_CELL,
    GAOL_YARD_GRATES,
    GAOL_YARD_POST_CELLS,
    JAILOR_START_CELL,
} from './gaolYardLayout';

registerWorldOfDarknessSegments();

type Cell = { col: number; row: number };

const TICKS_PER_SEC = 60;
const key = ({ col, row }: Cell): string => `${col},${row}`;
const isOpen = (grid: TerrainGrid, { col, row }: Cell): boolean => TERRAIN_PROPERTIES[grid.get(col, row)].passable;

function cellsOf({ col, row, cols, rows }: { col: number; row: number; cols: number; rows: number }): Cell[] {
    return Array.from({ length: cols * rows }, (_, i) => ({ col: col + (i % cols), row: row + Math.floor(i / cols) }));
}

/** The cells inside the bars right now. */
function liveCells(engine: GameEngine): Cell[] {
    const { x, y, w, h } = getClosingArea(engine)!.rect;
    return cellsOf({ col: x / CELL_SIZE, row: y / CELL_SIZE, cols: w / CELL_SIZE, rows: h / CELL_SIZE });
}

const grateCells = (grate: (typeof GAOL_YARD_GRATES)[number]): Cell[] =>
    cellsOf({ ...grate, cols: grate.runs === 'eastWest' ? 2 : 1, rows: grate.runs === 'eastWest' ? 1 : 2 });

const engines: GameEngine[] = [];
afterEach(() => {
    for (const engine of engines.splice(0)) engine.destroy();
});

function startFight(playerCount = 1): GameEngine {
    resetGameObjectIdCounter(1);
    const engine = new GameEngine();
    engines.push(engine);
    engine.prepareForNewGame({ localPlayerId: 'p1', randomSeed: 7 });
    const playerIds = Array.from({ length: playerCount }, (_, i) => `p${i + 1}`);
    const composed = ROYAL_BEDCHAMBER.composeMap();
    ROYAL_BEDCHAMBER.initializeGameState(engine, {
        playerUnits: playerIds.map((playerId) => ({ playerId, name: playerId, portraitId: 'warrior' })),
        localPlayerId: 'p1',
        eventBus: engine.eventBus,
        equippedItemsByPlayer: Object.fromEntries(playerIds.map((id) => [id, ['004']])),
        terrainManager: new TerrainManager(ROYAL_BEDCHAMBER.createTerrain()),
        terrainSegmentPOIs: composed?.pois,
        terrainSegmentZones: composed?.zones,
    });
    engine.registerBattleObjectives(ROYAL_BEDCHAMBER.battleObjectives ?? []);
    return engine;
}

const jailorOf = (engine: GameEngine) => engine.units.find((u) => u.characterId === JAILOR_CHARACTER_ID)!;

/** Runs the fight with the heroes kept alive until the yard is `tilesAcross` wide and its bars stand still. */
function runUntilYardIs(engine: GameEngine, tilesAcross: number, withinSec: number): void {
    for (let tick = 0; tick < withinSec * TICKS_PER_SEC; tick++) {
        const yard = getClosingArea(engine)!;
        if (yard.rect.w === tilesAcross * CELL_SIZE && !yard.closingTo) return;
        for (const unit of engine.units) if (unit.teamId === 'player') unit.hp = unit.maxHp;
        resolveParallelOrderPause(engine);
        engine.stepSimulationFixedTicks(1);
    }
    throw new Error(`the yard is not ${tilesAcross} tiles across after ${withinSec} s`);
}

function darkCells(engine: GameEngine, cells: readonly Cell[]): string[] {
    engine.applyInstantLightingPass();
    return cells
        .filter(({ col, row }) => (engine.getLightAt(col, row) ?? 0) < DarknessLevel.BRIGHT_LIGHT)
        .map((c) => `${key(c)}: ${engine.getLightAt(c.col, c.row)}`);
}

describe('the gaol yard', () => {
    it('is a square of open floor in the middle of the four rooms, and nothing outside it is open', () => {
        const grid = ROYAL_BEDCHAMBER.createTerrain();
        const yard = cellsOf(GAOL_YARD_AREA);
        expect(yard).toHaveLength(YARD_TILES * YARD_TILES);
        expect(GAOL_YARD_AREA.col * 2 + GAOL_YARD_AREA.cols).toBe(grid.width);
        expect(GAOL_YARD_AREA.row * 2 + GAOL_YARD_AREA.rows).toBe(grid.height);
        const open = cellsOf({ col: 0, row: 0, cols: grid.width, rows: grid.height }).filter((c) => isOpen(grid, c));
        expect(new Set(open.map(key))).toEqual(new Set(yard.map(key)));
    });

    it('has room for the party at the bottom, the Jailor at the top, the grates and the posts', () => {
        const grid = ROYAL_BEDCHAMBER.createTerrain();
        const yard = new Set(cellsOf(GAOL_YARD_AREA).map(key));
        const jailorCell = { col: Math.floor(JAILOR_START_CELL.col), row: Math.floor(JAILOR_START_CELL.row) };
        for (const cell of [GAOL_YARD_ENTRY_CELL, jailorCell, ...GAOL_YARD_POST_CELLS, ...GAOL_YARD_GRATES.flatMap(grateCells)]) {
            expect(yard.has(key(cell)) && isOpen(grid, cell), key(cell)).toBe(true);
        }

        const engine = startFight(4);
        const middleY = getClosingArea(engine)!.centre.y;
        const heroes = engine.units.filter((u) => u.teamId === 'player');
        expect(heroes).toHaveLength(4);
        for (const hero of heroes) {
            expect(yard.has(key({ col: Math.floor(hero.x / CELL_SIZE), row: Math.floor(hero.y / CELL_SIZE) }))).toBe(true);
            expect(hero.y).toBeGreaterThan(middleY);
        }
        // He waits alone: rats, stakes and posts come later.
        expect(engine.units.filter((u) => u.teamId !== 'player').map((u) => u.characterId)).toEqual([JAILOR_CHARACTER_ID]);
        expect(jailorOf(engine).y).toBeLessThan(middleY);
    });

    it('keeps every post inside the bars at the smallest size of the yard', () => {
        const smallest = Math.min(...YARD_STEPS.map((s) => s.tilesAcross));
        const inset = (YARD_TILES - smallest) / 2;
        const last = new Set(
            cellsOf({ col: GAOL_YARD_AREA.col + inset, row: GAOL_YARD_AREA.row + inset, cols: smallest, rows: smallest }).map(key),
        );
        expect(GAOL_YARD_POST_CELLS.filter((c) => !last.has(key(c)))).toEqual([]);
    });

    it.each(JAILOR_RAT_PACKS)('has a grate where the rats come out on every side, below $healthBelow health', ({ healthBelow }) => {
        const closedBy = YARD_STEPS.filter((s) => s.healthBelow >= healthBelow);
        const tilesAcross = Math.min(YARD_TILES, ...closedBy.map((s) => s.tilesAcross));
        const rect = closingAreaRect(GAOL_YARD_AREA, (YARD_TILES - tilesAcross) / 2);
        const grates = new Set(GAOL_YARD_GRATES.flatMap(grateCells).map(key));
        const middle = { x: rect.x + rect.w / 2, y: rect.y + rect.h / 2 };
        // The rats pick the side farthest from the heroes: one hero beyond each side in turn sends them to all four.
        for (const [dx, dy] of [[0, 1], [0, -1], [1, 0], [-1, 0]] as const) {
            const hero = { x: middle.x + dx * rect.w, y: middle.y + dy * rect.h };
            for (const { x, y } of grateSpots(rect, [hero], RATS_PER_GRATE)) {
                const cell = key({ col: Math.floor(x / CELL_SIZE), row: Math.floor(y / CELL_SIZE) });
                expect(grates.has(cell), cell).toBe(true);
            }
        }
    });

    it('looks solid only where nobody can walk', () => {
        const grid = ROYAL_BEDCHAMBER.createTerrain();
        const flat = new Set(['HallRunner', 'YardDrain', 'ChainRing', 'RatGrate', 'ClawMarks', 'LoosePages']);
        const inTheWay = (ROYAL_BEDCHAMBER.doodads ?? [])
            .filter((d) => !flat.has(d.defId))
            .filter((d) => doodadCells(d, getDoodadDef(d.defId)!).some(([col, row]) => isOpen(grid, { col, row })));
        expect(inTheWay.map((d) => `${d.defId} ${key(d)}`)).toEqual([]);
    });

    it('is lit from wall to wall at the start', () => {
        const engine = startFight();
        expect(darkCells(engine, liveCells(engine))).toEqual([]);
    });

    it('is still lit from bar to bar once it has closed all the way and the posts are up', () => {
        const engine = startFight();
        const jailor = jailorOf(engine);
        const last = YARD_STEPS[YARD_STEPS.length - 1]!;
        jailor.hp = Math.floor(jailor.maxHp * last.healthBelow) - 1;
        runUntilYardIs(engine, last.tilesAcross, 40);
        for (const { col, row } of GAOL_YARD_POST_CELLS) engine.terrainManager!.replaceFloorTile(col, row, TerrainType.Brick);
        const posts = new Set(GAOL_YARD_POST_CELLS.map(key));
        const floor = liveCells(engine);
        expect(floor).toHaveLength(last.tilesAcross ** 2);
        expect(darkCells(engine, floor.filter((c) => !posts.has(key(c))))).toEqual([]);
    });
});
