/**
 * The Great Hall: one walled room around an 8x8 chessboard, lit by dark crystals in the wall along its edge.
 */
import { describe, it, expect } from 'vitest';
import { GameEngine } from '../../../game/GameEngine';
import { resetGameObjectIdCounter } from '../../../game/GameObject';
import { DarknessLevel } from '../../../game/darknessLevels';
import { CHESS_SQUARE_DARK_ID, CHESS_SQUARE_LIGHT_ID } from '../../../game/doodads/checkerboard';
import { IRON_BARS_DOODAD_ID } from '../../../game/doodads/doodadDefs';
import { TerrainManager } from '../../../terrain/TerrainManager';
import { TERRAIN_PROPERTIES, TerrainType } from '../../../terrain/TerrainType';
import type { TerrainGrid } from '../../../terrain/TerrainGrid';
import { SEGMENT_61_45_CHASM_BRIDGE } from '../MapSegments/castle/61_45_chasm_bridge';
import { registerWorldOfDarknessSegments } from '../registerSegments';
import { castlePoi, castlePoiCell } from './castle/castleMission';
import {
    GREAT_HALL,
    GREAT_HALL_BOARD_FILES,
    GREAT_HALL_GATE_CELLS,
    GREAT_HALL_BOARD_LIGHTS,
    GREAT_HALL_BOARD_RANKS,
    GREAT_HALL_BOARD_TOP_LEFT,
    GREAT_HALL_CLEAR_BOARD_OBJECTIVE_ID,
    GREAT_HALL_FOLLOW_KING_OBJECTIVE_ID,
    GREAT_HALL_NORTH_EXIT,
    GREAT_HALL_NORTH_GATE_CELLS,
} from './015_great_hall';
import { CELL_SIZE } from '../../../terrain/TerrainGrid';
import { departureOf } from '../../../game/units/components/departure';
import '../../../abilities/AbilityRegistry';
import { FIXED_DT } from '../../../game/gameConstants';
import { UnitTag } from '../../../game/units/unitTag';
import { boardPieceOptionsOf, boardPieceStateOf } from '../../../game/units/components/boardPiece';
import { cellCentre, unitCell } from '../../../game/boardPieces/boardView';
import type { Unit } from '../../../game/units/Unit';
import { CHESS_STRIKE_DAMAGE } from '../../../card_defs/18_enemy_chess/chessConstants';
import { GREAT_HALL_BOARD_DIRECTOR_ID } from './015_great_hall';
import { getChessBoardDirectorState } from '../../../game/directors/chessBoard/chessBoardDirector';

registerWorldOfDarknessSegments();

type Cell = { col: number; row: number };

const BOARD_CELLS: Cell[] = Array.from({ length: GREAT_HALL_BOARD_RANKS }, (_, rank) =>
    Array.from({ length: GREAT_HALL_BOARD_FILES }, (_, file) => ({
        col: GREAT_HALL_BOARD_TOP_LEFT.col + file,
        row: GREAT_HALL_BOARD_TOP_LEFT.row + rank,
    })),
).flat();

/** Lowest light a board square may have: medium light or better. */
const MIN_BOARD_LIGHT = DarknessLevel.MEDIUM_LIGHT_MIN;

function startBattle(): GameEngine {
    resetGameObjectIdCounter(1);
    const engine = new GameEngine();
    engine.prepareForNewGame({ localPlayerId: 'p1', randomSeed: 7 });
    const terrainManager = new TerrainManager(GREAT_HALL.createTerrain());
    const composed = GREAT_HALL.composeMap();
    GREAT_HALL.initializeGameState(engine, {
        playerUnits: [{ playerId: 'p1', name: 'P1', portraitId: 'warrior' }],
        localPlayerId: 'p1',
        eventBus: engine.eventBus,
        equippedItemsByPlayer: { p1: ['004'] },
        terrainManager,
        terrainSegmentPOIs: composed?.pois,
        terrainSegmentZones: composed?.zones,
    });
    engine.registerBattleObjectives(GREAT_HALL.battleObjectives);
    return engine;
}

const passable = (grid: TerrainGrid, c: Cell) => TERRAIN_PROPERTIES[grid.get(c.col, c.row)].passable;

/** True when `to` can be walked to from `from` (4-neighbour, passable cells). */
function walkable(grid: TerrainGrid, from: Cell, to: Cell): boolean {
    const inside = (c: Cell) => c.col >= 0 && c.row >= 0 && c.col < grid.width && c.row < grid.height;
    const seen = new Set<string>([`${from.col},${from.row}`]);
    const queue: Cell[] = [from];
    for (let i = 0; i < queue.length; i++) {
        const { col, row } = queue[i]!;
        if (col === to.col && row === to.row) return true;
        for (const [dc, dr] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
            const next = { col: col + dc, row: row + dr };
            const key = `${next.col},${next.row}`;
            if (!inside(next) || seen.has(key) || !passable(grid, next)) continue;
            seen.add(key);
            queue.push(next);
        }
    }
    return false;
}

describe('The Great Hall', () => {
    it('is one room: a walkable Dirt board walled in by brick right to its edge', () => {
        const grid = GREAT_HALL.createTerrain();
        expect(GREAT_HALL.segmentIds).toHaveLength(1);
        expect(BOARD_CELLS).toHaveLength(64);
        for (const cell of BOARD_CELLS) {
            expect(grid.get(cell.col, cell.row), `${cell.col},${cell.row}`).toBe(TerrainType.Dirt);
            expect(passable(grid, cell)).toBe(true);
        }
        const { col: c0, row: r0 } = GREAT_HALL_BOARD_TOP_LEFT;
        // Brick right against the board, open only where the corridors meet it.
        expect(grid.get(c0 - 1, r0 + 3)).toBe(TerrainType.Brick);
        expect(grid.get(c0 + GREAT_HALL_BOARD_FILES, r0 + 3)).toBe(TerrainType.Brick);
        // The corridor mouths are shut by Brick gates; the corridors beyond them stay floor.
        expect(grid.get(c0 + 3, r0 - 1)).toBe(TerrainType.Brick);
        expect(grid.get(c0 + 3, r0 + GREAT_HALL_BOARD_RANKS)).toBe(TerrainType.Brick);
        expect(grid.get(c0 + 3, r0 - 2)).toBe(TerrainType.Dirt);
        expect(grid.get(c0 + 3, r0 + GREAT_HALL_BOARD_RANKS + 1)).toBe(TerrainType.Dirt);
        expect(grid.get(c0, r0 + GREAT_HALL_BOARD_RANKS)).toBe(TerrainType.Brick);
        expect(passable(grid, { col: c0 - 2, row: r0 + 3 })).toBe(false);
    });

    it('lines the party up on the back rank, d1 outward', () => {
        const engine = startBattle();
        const backRank = GREAT_HALL_BOARD_TOP_LEFT.row + GREAT_HALL_BOARD_RANKS - 1;
        const spawns = GREAT_HALL.playerSpawnPoints ?? [];
        expect(spawns).toHaveLength(GREAT_HALL_BOARD_FILES);
        expect(spawns.every((c) => c.row === backRank)).toBe(true);
        expect(spawns.map((c) => c.col).sort((a, b) => a - b)).toEqual(BOARD_CELLS.filter((c) => c.row === backRank).map((c) => c.col));
        expect(spawns[0]).toEqual({ col: GREAT_HALL_BOARD_TOP_LEFT.col + 3, row: backRank });
        const hero = engine.units.find((u) => u.teamId === 'player')!;
        expect(Math.floor(hero.y / 40)).toBe(backRank);
        engine.destroy();
    });

    it('is playable from the Mission Map', () => {
        expect(GREAT_HALL.disabled).toBeFalsy();
    });

    it('shuts the party in with the board behind barred gates, and has no waves', () => {
        const grid = GREAT_HALL.createTerrain();
        const exit = castlePoiCell(GREAT_HALL.rooms, castlePoi(SEGMENT_61_45_CHASM_BRIDGE, '61_45_exit_north'));
        const entry = castlePoiCell(GREAT_HALL.rooms, castlePoi(SEGMENT_61_45_CHASM_BRIDGE, '61_45_entry_south'));
        expect(passable(grid, GREAT_HALL.entryCell)).toBe(true);
        expect(walkable(grid, GREAT_HALL.entryCell, exit)).toBe(false);
        expect(walkable(grid, GREAT_HALL.entryCell, entry)).toBe(false);
        // Only the board is reachable from the back rank.
        for (let row = 0; row < grid.height; row++) {
            for (let col = 0; col < grid.width; col++) {
                const onBoard = BOARD_CELLS.some((c) => c.col === col && c.row === row);
                if (passable(grid, { col, row })) expect(walkable(grid, GREAT_HALL.entryCell, { col, row }), `${col},${row}`).toBe(onBoard);
            }
        }
        // Each gate is Brick dressed as iron bars, flush against the board.
        const engine = startBattle();
        for (const cell of GREAT_HALL_GATE_CELLS) {
            expect(grid.get(cell.col, cell.row), `${cell.col},${cell.row}`).toBe(TerrainType.Brick);
            expect(BOARD_CELLS.some((c) => Math.abs(c.col - cell.col) + Math.abs(c.row - cell.row) === 1)).toBe(true);
            expect(engine.doodads.some((d) => d.defId === IRON_BARS_DOODAD_ID && d.col === cell.col && d.row === cell.row)).toBe(true);
        }
        engine.destroy();
        expect(GREAT_HALL.levelEvents.some((e) => e.type === 'continuousSpawn' || e.type === 'spawnWave')).toBe(false);
    });

    it('lays 64 chessboard squares alternating light and dark, the top-left one light', () => {
        const engine = startBattle();
        const squares = engine.doodads.filter((d) => d.defId === CHESS_SQUARE_LIGHT_ID || d.defId === CHESS_SQUARE_DARK_ID);
        expect(squares).toHaveLength(64);
        const at = new Map(squares.map((d) => [`${d.col},${d.row}`, d.defId]));
        expect(at.get(`${GREAT_HALL_BOARD_TOP_LEFT.col},${GREAT_HALL_BOARD_TOP_LEFT.row}`)).toBe(CHESS_SQUARE_LIGHT_ID);
        for (const cell of BOARD_CELLS) {
            const light = (cell.col - GREAT_HALL_BOARD_TOP_LEFT.col + cell.row - GREAT_HALL_BOARD_TOP_LEFT.row) % 2 === 0;
            expect(at.get(`${cell.col},${cell.row}`), `${cell.col},${cell.row}`).toBe(light ? CHESS_SQUARE_LIGHT_ID : CHESS_SQUARE_DARK_ID);
        }
        engine.destroy();
    });

    it('lights every board square with dark crystals set in the wall along its edge, and places no wall crystals', () => {
        const engine = startBattle();
        const grid = GREAT_HALL.createTerrain();
        for (const light of GREAT_HALL_BOARD_LIGHTS) {
            expect(grid.get(light.col, light.row)).toBe(TerrainType.Brick);
            // Touching a board square.
            const touches = BOARD_CELLS.some((c) => Math.abs(c.col - light.col) + Math.abs(c.row - light.row) === 1);
            expect(touches, `${light.col},${light.row}`).toBe(true);
            expect(light.emitsLight?.lightType).toBe('DarkLight');
        }
        expect(engine.specialTiles.map((t) => t.defId).sort()).toEqual(GREAT_HALL_BOARD_LIGHTS.map((t) => t.defId).sort());
        engine.applyInstantLightingPass();
        const dim = BOARD_CELLS.filter((c) => (engine.getLightAt(c.col, c.row) ?? -Infinity) < MIN_BOARD_LIGHT);
        expect(dim).toEqual([]);
        engine.destroy();
    });

    describe('the chess army', () => {
        /** Board cell of an algebraic square (a8 top left). */
        const sq = (name: string): Cell => ({
            col: GREAT_HALL_BOARD_TOP_LEFT.col + name.charCodeAt(0) - 97,
            row: GREAT_HALL_BOARD_TOP_LEFT.row + GREAT_HALL_BOARD_RANKS - Number(name.slice(1)),
        });
        const pieces = (engine: GameEngine) => engine.units.filter((u) => u.isAlive() && u.tags.includes(UnitTag.BoardPiece));
        const hero = (engine: GameEngine) => engine.units.find((u) => u.teamId === 'player')!;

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

        function runTicks(engine: GameEngine, ticks: number, onTick?: () => void): void {
            for (let i = 0; i < ticks; i++) {
                step(engine);
                onTick?.();
            }
        }

        function placeAt(unit: Unit, cell: Cell): void {
            const { x, y } = cellCentre(cell);
            unit.x = x;
            unit.y = y;
            unit.clearMovement();
        }

        const kingOf = (engine: GameEngine) => pieces(engine).find((u) => boardPieceOptionsOf(u)?.moveset === 'king')!;
        const pieceOn = (engine: GameEngine, square: string) =>
            pieces(engine).find((u) => unitCell(u).col === sq(square).col && unitCell(u).row === sq(square).row)!;
        const defeat = (engine: GameEngine, unit: Unit) => unit.takeDamage(unit.hp + 50, hero(engine).id, engine.eventBus);

        it('castles out of a killing blow: swaps squares, heals 30 and the other piece pays 15', () => {
            const engine = startBattle();
            engine.isPaused = false;
            step(engine);
            const king = kingOf(engine);
            const rook = pieceOn(engine, 'h8');
            for (const u of pieces(engine)) if (u !== king && u !== rook) u.hp = 0;
            step(engine);
            const kingAt = { x: king.x, y: king.y };
            const rookAt = { x: rook.x, y: rook.y };
            const rookHp = rook.hp;
            const before = pieces(engine).length;

            defeat(engine, king);
            expect(king.hp).toBe(1);
            step(engine);
            expect({ x: king.x, y: king.y }).toEqual(rookAt);
            expect({ x: rook.x, y: rook.y }).toEqual(kingAt);
            expect(king.hp).toBe(31);
            expect(rook.hp).toBe(rookHp - 15);
            expect(pieces(engine)).toHaveLength(before);

            // And again, every time he is defeated while one stands.
            defeat(engine, king);
            step(engine);
            expect(king.hp).toBe(31);
            expect({ x: king.x, y: king.y }).toEqual(kingAt);
        });

        it('flies off north when he is the last, then the gate opens and the party follows him out', () => {
            const engine = startBattle();
            engine.isPaused = false;
            step(engine);
            const king = kingOf(engine);
            for (const u of pieces(engine)) if (u !== king) u.hp = 0;
            step(engine);
            const gateDoodads = () =>
                engine.doodads.filter(
                    (d) => d.defId === IRON_BARS_DOODAD_ID && GREAT_HALL_NORTH_GATE_CELLS.some((c) => c.col === d.col && c.row === d.row),
                );
            const startY = king.y;

            defeat(engine, king);
            step(engine);
            expect(king.isAlive()).toBe(true);
            expect(hero(engine).tags).toContain(UnitTag.Cutscene);
            expect(gateDoodads()).toHaveLength(2);

            // A checkpoint mid-flight carries on.
            const restored = GameEngine.fromJSON(JSON.parse(JSON.stringify(engine.toJSON())), 'p1', engine.terrainManager!, {
                inferMissingOrderPause: false,
            });
            expect(departureOf(restored.getUnit(king.id)!)).toEqual(departureOf(king));

            let lastY = startY;
            for (let i = 0; i < 2400 && engine.getUnit(king.id); i++) {
                lastY = king.y;
                // No orders are answered: the flight must never stop to ask for one.
                (engine as unknown as { fixedUpdate(dt: number): void }).fixedUpdate(FIXED_DT);
                expect(engine.waitingForOrders).toBeNull();
            }
            expect(engine.getUnit(king.id)).toBeUndefined();
            expect(lastY).toBeLessThan(GREAT_HALL_NORTH_GATE_CELLS[0]!.row * CELL_SIZE);
            expect(pieces(engine)).toHaveLength(0);
            expect(hero(engine).tags).not.toContain(UnitTag.Cutscene);
            runTicks(engine, 5);
            expect(gateDoodads()).toHaveLength(0);
            for (const c of GREAT_HALL_NORTH_GATE_CELLS) expect(engine.terrainManager!.getEffectiveTerrainType(c.col, c.row)).toBe(TerrainType.Dirt);
            expect(engine.isObjectiveCompleted(GREAT_HALL_CLEAR_BOARD_OBJECTIVE_ID)).toBe(true);
            expect(engine.isObjectiveCompleted(GREAT_HALL_FOLLOW_KING_OBJECTIVE_ID)).toBe(false);

            placeAt(hero(engine), { col: GREAT_HALL_NORTH_EXIT.col, row: GREAT_HALL_NORTH_EXIT.row + 1 });
            runTicks(engine, 5);
            expect(engine.isObjectiveCompleted(GREAT_HALL_FOLLOW_KING_OBJECTIVE_ID)).toBe(true);
        });

        it('speeds the board up as it falls: two pieces a beat at half, a 0.7 s beat at three quarters', () => {
            const engine = startBattle();
            engine.isPaused = false;
            step(engine);
            const state = () => getChessBoardDirectorState(engine, GREAT_HALL_BOARD_DIRECTOR_ID)!;
            const army = pieces(engine).filter((u) => boardPieceOptionsOf(u)?.moveset === 'pawn' || boardPieceOptionsOf(u)?.moveset === 'knight' || boardPieceOptionsOf(u)?.moveset === 'bishop' || boardPieceOptionsOf(u)?.moveset === 'rook');
            expect(state().piecesPerActivation).toBe(1);
            army.slice(0, 8).forEach((u) => (u.hp = 0));
            step(engine);
            expect(state().piecesPerActivation).toBe(2);
            expect(state().moveIntervalSec).toBe(1);
            army.slice(8, 12).forEach((u) => (u.hp = 0));
            step(engine);
            expect(state().moveIntervalSec).toBeCloseTo(0.7);
            expect(state().piecesPerActivation).toBe(2);
        });

        it('stands sixteen black pieces on the top two ranks, all driven by the board director', () => {
            const engine = startBattle();
            engine.isPaused = false;
            step(engine);
            const army = pieces(engine);
            expect(army).toHaveLength(16);
            const at = new Map(army.map((u) => [`${unitCell(u).col},${unitCell(u).row}`, boardPieceOptionsOf(u)?.moveset]));
            const backRank = ['rook', 'knight', 'bishop', 'queen', 'king', 'bishop', 'knight', 'rook'];
            backRank.forEach((piece, file) => {
                const f = String.fromCharCode(97 + file);
                expect(at.get(`${sq(`${f}8`).col},${sq(`${f}8`).row}`)).toBe(piece);
                expect(at.get(`${sq(`${f}7`).col},${sq(`${f}7`).row}`)).toBe('pawn');
            });
            for (const u of army) {
                expect(u.tags).toContain(UnitTag.Structure);
                expect(boardPieceStateOf(u)?.directorId).toBe(GREAT_HALL_BOARD_DIRECTOR_ID);
                expect(boardPieceStateOf(u)?.forward).toEqual({ dc: 0, dr: 1 });
            }
            engine.destroy();
        });

        it("takes a hero standing in a piece's line: the world stops, the piece lands on its square and strikes", () => {
            const engine = startBattle();
            engine.isPaused = false;
            // c6 is in reach of b8's knight and the b7 and d7 pawns; a pawn (the cheaper piece) takes.
            const h = hero(engine);
            placeAt(h, sq('c6'));
            const hpBefore = h.hp;
            let sawTimeStop = false;
            engine.eventBus.on('time_stop_started', () => (sawTimeStop = true));
            const moved: string[] = [];
            const movers: { unitId: string; to: Cell }[] = [];
            engine.eventBus.on('board_piece_moved', (e) => {
                moved.push(e.plan.notation);
                movers.push({ unitId: e.unitId, to: e.plan.to });
            });
            runTicks(engine, Math.round(4 / FIXED_DT), () => {
                if (h.hp < hpBefore) return;
                // Hold the hero on its square until it is struck.
                placeAt(h, sq('c6'));
            });
            expect(moved[0]).toMatch(/^[bd]xc6$/);
            expect(sawTimeStop).toBe(true);
            expect(hpBefore - h.hp).toBe(CHESS_STRIKE_DAMAGE);
            const taker = engine.getUnit(movers[0]!.unitId)!;
            expect(boardPieceOptionsOf(taker)?.moveset).toBe('pawn');
            expect(movers[0]!.to).toEqual(sq('c6'));
            // Knocked off the square.
            expect(unitCell(h)).not.toEqual(sq('c6'));
            expect(engine.worldPace).toBe(1);
            engine.destroy();
        });

        it('keeps every piece on a cell centre between moves while the board plays on its own', () => {
            const engine = startBattle();
            engine.isPaused = false;
            const start = new Map(pieces(engine).map((u) => [u.id, `${u.x},${u.y}`]));
            runTicks(engine, Math.round(6 / FIXED_DT));
            const army = pieces(engine);
            expect(army.filter((u) => start.get(u.id) !== `${u.x},${u.y}`).length).toBeGreaterThanOrEqual(3);
            for (const u of army) {
                if (u.activeAbilities.length > 0) continue;
                const c = cellCentre(unitCell(u));
                expect([u.x, u.y]).toEqual([c.x, c.y]);
            }
            engine.destroy();
        });
    });
});
