/**
 * Chess Board director on a real GameEngine. Pieces carry the `boardPiece` component with an UNREGISTERED move
 * ability, so an activated move is telegraphed and then dropped at its due time: these tests watch the director's
 * choices (`board_piece_activated`), not the Board Move cast.
 */
import { describe, expect, it } from 'vitest';
import { GameEngine } from '../../GameEngine';
import { resetGameObjectIdCounter } from '../../GameObject';
import { FIXED_DT } from '../../gameConstants';
import { Unit } from '../../units/Unit';
import { attachComponent, componentSpec } from '../../units/components/unitComponent';
import { BOARD_PIECE_COMPONENT, boardPieceStateOf } from '../../units/components/boardPiece';
import type { BoardBounds, BoardCell, BoardMovePlan, BoardMovesetId } from '../../boardPieces/boardTypes';
import { cellCentre, unitCell } from '../../boardPieces/boardView';
import { TerrainGrid, CELL_SIZE } from '../../../terrain/TerrainGrid';
import { TerrainManager } from '../../../terrain/TerrainManager';
import { TerrainType } from '../../../terrain/TerrainType';
import { CHESS_KING_LAST_STAND } from '../../../constants/enemyConstants';
import { setBattleVariable } from '../../battleVariables';
import { CHESS_BOARD_DIRECTOR, getChessBoardDirectorState, setChessBoardTempo, type ChessBoardDirectorConfig } from './chessBoardDirector';

const BOARD: BoardBounds = { col: 4, row: 4, files: 8, ranks: 8 };
const DIRECTOR_ID = 'board';
const NO_MOVE_ABILITY = 'test_board_move_not_registered';

/** Board cell by algebraic square (a8 top left). */
function sq(name: string): BoardCell {
    return { col: BOARD.col + name.charCodeAt(0) - 97, row: BOARD.row + BOARD.ranks - Number(name.slice(1)) };
}

function makeEngine(): GameEngine {
    resetGameObjectIdCounter(1);
    const engine = new GameEngine();
    const terrainManager = new TerrainManager(new TerrainGrid(20, 20, CELL_SIZE, TerrainType.Grass));
    engine.prepareForNewGame({ localPlayerId: 'p1', randomSeed: 7, terrainManager });
    engine.isPaused = false;
    return engine;
}

function addUnit(engine: GameEngine, opts: { id: string; cell: BoardCell; teamId: string; ownerId: string }): Unit {
    const { x, y } = cellCentre(opts.cell);
    const unit = new Unit({
        id: opts.id,
        x,
        y,
        hp: 100,
        maxHp: 100,
        speed: 0,
        teamId: opts.teamId as Unit['teamId'],
        ownerId: opts.ownerId,
        characterId: 'swarmling',
        name: opts.id,
        abilities: [],
    });
    unit.moveJitter = 0;
    engine.state.unitManager.addUnit(unit);
    return unit;
}

/** The party's hero (keeps the battle from ending in defeat). Off the board unless placed. */
function addHero(engine: GameEngine, cell: BoardCell = { col: 1, row: 18 }): Unit {
    return addUnit(engine, { id: 'hero', cell, teamId: 'player', ownerId: 'p1' });
}

function addPiece(engine: GameEngine, id: string, moveset: BoardMovesetId, at: BoardCell | string): Unit {
    const cell = typeof at === 'string' ? sq(at) : at;
    const unit = addUnit(engine, { id, cell, teamId: 'enemy', ownerId: 'ai' });
    attachComponent(unit, componentSpec(BOARD_PIECE_COMPONENT, { moveset, moveAbilityId: NO_MOVE_ABILITY }));
    return unit;
}

function addDirector(engine: GameEngine, config: Partial<ChessBoardDirectorConfig> = {}): void {
    engine.directorManager.add({ type: 'chessBoard', id: DIRECTOR_ID, board: BOARD, ...config });
}

interface Activation {
    unitId: string;
    plan: BoardMovePlan;
    gameTime: number;
}

function recordActivations(engine: GameEngine): Activation[] {
    const out: Activation[] = [];
    engine.eventBus.on('board_piece_activated', (e) => out.push({ unitId: e.unitId, plan: e.plan, gameTime: engine.gameTime }));
    return out;
}

function step(engine: GameEngine): void {
    (engine as unknown as { fixedUpdate(dt: number): void }).fixedUpdate(FIXED_DT);
    const waiting = engine.waitingForOrders;
    if (waiting) {
        for (const waiter of waiting.waiters) {
            if (engine.state.orderMgr.hasAnyPendingOrderForUnit(waiter.unitId, waiting.atTick)) continue;
            engine.state.orderMgr.queueOrder(waiting.atTick, { unitId: waiter.unitId, abilityId: 'wait', targets: [], endTurn: true });
        }
        engine.tryResumeParallel();
    }
}

/** Step until world time reaches `t` (bounded, so a stall fails instead of hanging). */
function runUntilWorldTime(engine: GameEngine, t: number, maxTicks = 2000): void {
    for (let i = 0; i < maxTicks && engine.gameTime < t; i++) step(engine);
    expect(engine.gameTime).toBeGreaterThanOrEqual(t);
}

function runTicks(engine: GameEngine, n: number): void {
    const target = engine.gameTick + n;
    for (let i = 0; i < n * 4 + 20 && engine.gameTick < target; i++) step(engine);
}

describe('Chess Board director', () => {
    it('claims the AI pieces standing on the board and sets their forward', () => {
        const engine = makeEngine();
        addHero(engine);
        const onBoard = addPiece(engine, 'rook', 'rook', 'a8');
        const offBoard = addPiece(engine, 'stray', 'rook', { col: 15, row: 15 });
        addDirector(engine);
        expect(boardPieceStateOf(onBoard)).toMatchObject({ directorId: DIRECTOR_ID, forward: { dc: 0, dr: 1 } });
        expect(boardPieceStateOf(offBoard)?.directorId).toBeNull();

        // A piece placed on the board later joins on the next tick.
        const late = addPiece(engine, 'late', 'knight', 'b8');
        runTicks(engine, 1);
        expect(boardPieceStateOf(late)?.directorId).toBe(DIRECTOR_ID);
    });

    it('plays up the board when the army is at the bottom', () => {
        const engine = makeEngine();
        addHero(engine);
        const pawn = addPiece(engine, 'pawn', 'pawn', 'e2');
        addDirector(engine, { armyAtTop: false });
        expect(boardPieceStateOf(pawn)?.forward).toEqual({ dc: 0, dr: -1 });
    });

    it('activates one piece per interval of world time, and a Time Stop holds the cadence', () => {
        const engine = makeEngine();
        addHero(engine);
        addPiece(engine, 'r1', 'rook', 'a8');
        addPiece(engine, 'r2', 'rook', 'h8');
        addPiece(engine, 'n1', 'knight', 'b8');
        addDirector(engine, { openings: [] });
        const acts = recordActivations(engine);

        runUntilWorldTime(engine, 3.5);
        expect(acts).toHaveLength(3);
        for (let i = 0; i < acts.length; i++) expect(acts[i]!.gameTime).toBeCloseTo(i + 1, 1);
        // Never the same piece twice in a row.
        expect(new Set(acts.map((a) => a.unitId)).size).toBeGreaterThan(1);

        // Stop the world just before the next beat: no activation while it holds.
        runUntilWorldTime(engine, 3.9);
        const frozenAt = engine.gameTime;
        engine.startTimeStop({ durationTickSeconds: 1 });
        runTicks(engine, 50);
        expect(engine.gameTime).toBe(frozenAt);
        expect(acts).toHaveLength(3);
        runUntilWorldTime(engine, 4.2);
        expect(acts).toHaveLength(4);
    });

    it('activates two different pieces with different destinations when piecesPerActivation is 2', () => {
        const engine = makeEngine();
        addHero(engine, sq('e1'));
        addPiece(engine, 'r1', 'rook', 'a8');
        addPiece(engine, 'r2', 'rook', 'h8');
        addPiece(engine, 'q', 'queen', 'd8');
        addDirector(engine, { piecesPerActivation: 2, openings: [] });
        const acts = recordActivations(engine);

        runUntilWorldTime(engine, 1.2);
        expect(acts).toHaveLength(2);
        expect(acts[0]!.unitId).not.toBe(acts[1]!.unitId);
        expect(acts[0]!.plan.to).not.toEqual(acts[1]!.plan.to);
    });

    it('activates the piece with a line onto a hostile, and it captures', () => {
        const engine = makeEngine();
        const hero = addHero(engine, sq('a3'));
        addPiece(engine, 'n', 'knight', 'g8');
        addPiece(engine, 'b', 'bishop', 'c8');
        const rook = addPiece(engine, 'r', 'rook', 'a8');
        addDirector(engine);
        const acts = recordActivations(engine);

        runUntilWorldTime(engine, 1.2);
        expect(acts).toHaveLength(1);
        expect(acts[0]!.unitId).toBe(rook.id);
        expect(acts[0]!.plan.strike).toEqual(unitCell(hero));
    });

    it('plays its opening book when nothing can capture', () => {
        const engine = makeEngine();
        addHero(engine);
        const cPawn = addPiece(engine, 'c7', 'pawn', 'c7');
        addPiece(engine, 'd7', 'pawn', 'd7');
        addPiece(engine, 'g8', 'knight', 'g8');
        addDirector(engine, { openings: ['Sicilian Dragon'] });
        const acts = recordActivations(engine);

        runUntilWorldTime(engine, 2.2);
        expect(acts[0]).toMatchObject({ unitId: cPawn.id, plan: { to: sq('c5') } });
        // Second book move: d7d6.
        expect(acts[1]?.plan.to).toEqual(sq('d6'));
        expect(getChessBoardDirectorState(engine, DIRECTOR_ID)?.opening).toEqual({ name: 'Sicilian Dragon', next: 2 });
    });

    it('takes a new tempo at once', () => {
        const engine = makeEngine();
        addHero(engine);
        addPiece(engine, 'r1', 'rook', 'a8');
        addPiece(engine, 'r2', 'rook', 'h8');
        addPiece(engine, 'n1', 'knight', 'b8');
        addPiece(engine, 'n2', 'knight', 'g8');
        addDirector(engine, { moveIntervalSec: 5, openings: [] });
        const acts = recordActivations(engine);

        expect(setChessBoardTempo(engine, DIRECTOR_ID, { moveIntervalSec: 0.5, piecesPerActivation: 2 })).toBe(true);
        runUntilWorldTime(engine, 0.6);
        expect(acts).toHaveLength(2);
        expect(acts[0]!.gameTime).toBeCloseTo(0.5, 1);

        setChessBoardTempo(engine, DIRECTOR_ID, { piecesPerActivation: 1, activationLeadSec: 0.25 });
        runUntilWorldTime(engine, 1.1);
        expect(acts).toHaveLength(3);
        const unit = engine.getUnit(acts[2]!.unitId)!;
        const pending = boardPieceStateOf(unit)?.pending;
        expect(pending).toBeTruthy();
        expect(pending!.executeAt - pending!.activatedAt).toBeCloseTo(0.25, 6);
        expect(setChessBoardTempo(engine, 'missing', { moveIntervalSec: 1 })).toBe(false);
    });

    it('quickens for good once its variable is set, also after a checkpoint', () => {
        const engine = makeEngine();
        addHero(engine);
        addPiece(engine, 'r1', 'rook', 'a8');
        addDirector(engine, {
            moveIntervalSec: 5,
            activationLeadSec: 0.4,
            openings: [],
            quickens: { whenVariable: 'hurry', moveIntervalSec: 0.5, piecesPerActivation: 2 },
        });
        runTicks(engine, 2);
        const saved = CHESS_BOARD_DIRECTOR.toJSON(getChessBoardDirectorState(engine, DIRECTOR_ID)!);
        expect(CHESS_BOARD_DIRECTOR.fromJSON(saved)).toEqual(getChessBoardDirectorState(engine, DIRECTOR_ID));
        const tempo = () => {
            const { moveIntervalSec, activationLeadSec, piecesPerActivation } = getChessBoardDirectorState(engine, DIRECTOR_ID)!;
            return { moveIntervalSec, activationLeadSec, piecesPerActivation };
        };
        expect(tempo()).toEqual({ moveIntervalSec: 5, activationLeadSec: 0.4, piecesPerActivation: 1 });
        setBattleVariable(engine, 'hurry', 1);
        runTicks(engine, 2);
        expect(tempo()).toEqual({ moveIntervalSec: 0.5, activationLeadSec: 0.4, piecesPerActivation: 2 });
        setBattleVariable(engine, 'hurry', 0);
        runTicks(engine, 2);
        expect(tempo().moveIntervalSec).toBe(0.5);
    });

    it('escalates its tempo as the army falls, entering each stage once', () => {
        const engine = makeEngine();
        addHero(engine);
        const pieces = [
            addPiece(engine, 'r1', 'rook', 'a8'),
            addPiece(engine, 'r2', 'rook', 'h8'),
            addPiece(engine, 'n1', 'knight', 'b8'),
            addPiece(engine, 'n2', 'knight', 'g8'),
        ];
        addDirector(engine, {
            moveIntervalSec: 1,
            openings: [],
            escalation: [
                { clearedFraction: 0.75, moveIntervalSec: 0.5 },
                { clearedFraction: 0.5, piecesPerActivation: 2 },
            ],
        });
        const state = () => getChessBoardDirectorState(engine, DIRECTOR_ID)!;
        runTicks(engine, 2);
        expect(state().claimedCount).toBe(4);
        expect(state().piecesPerActivation).toBe(1);

        pieces[0]!.hp = 0;
        runTicks(engine, 2);
        expect(state().piecesPerActivation).toBe(1);
        pieces[1]!.hp = 0;
        runTicks(engine, 2);
        expect(state().piecesPerActivation).toBe(2);
        expect(state().moveIntervalSec).toBe(1);
        pieces[2]!.hp = 0;
        runTicks(engine, 2);
        expect(state().moveIntervalSec).toBe(0.5);
        expect(state().piecesPerActivation).toBe(2);
        expect(state().stagesEntered).toBe(2);

        // Reinforcements lower the cleared share, but a stage is never left.
        addPiece(engine, 'q1', 'queen', 'd8');
        addPiece(engine, 'p1', 'pawn', 'e7');
        runTicks(engine, 2);
        expect(state().claimedCount).toBe(6);
        expect(state().moveIntervalSec).toBe(0.5);
    });

    it('activates nothing while one of its pieces is in its last stand', () => {
        const engine = makeEngine();
        addHero(engine);
        const king = addPiece(engine, 'k1', 'king', 'e8');
        addPiece(engine, 'r1', 'rook', 'a8');
        addDirector(engine, { moveIntervalSec: 0.25, openings: [] });
        const acts = recordActivations(engine);
        boardPieceStateOf(king)!.lastStand = { stage: 'departing' };
        runUntilWorldTime(engine, 1);
        expect(acts).toHaveLength(0);
        boardPieceStateOf(king)!.lastStand = null;
        runUntilWorldTime(engine, 1.3);
        expect(acts.length).toBeGreaterThan(0);
    });

    it('runs a last stand without any director: castles, then leaves over the north once alone', () => {
        const engine = makeEngine();
        const hero = addHero(engine, { col: 10, row: 12 });
        const king = addUnit(engine, { id: 'k1', cell: { col: 10, row: 9 }, teamId: 'enemy', ownerId: 'ai' });
        attachComponent(
            king,
            componentSpec(BOARD_PIECE_COMPONENT, { moveset: 'king', moveAbilityId: NO_MOVE_ABILITY, lastStand: CHESS_KING_LAST_STAND }),
        );
        const pawn = addPiece(engine, 'p1', 'pawn', { col: 6, row: 6 });
        king.takeDamage(1000, hero.id, engine.eventBus);
        step(engine);
        expect(unitCell(king)).toEqual({ col: 6, row: 6 });
        expect(unitCell(pawn)).toEqual({ col: 10, row: 9 });
        expect(pawn.hp).toBe(100 - 15);

        pawn.hp = 0;
        step(engine);
        const startY = king.y;
        king.takeDamage(1000, hero.id, engine.eventBus);
        for (let i = 0; i < 2000 && king.active; i++) step(engine);
        expect(king.active).toBe(false);
        expect(king.hp).toBeGreaterThan(0);
        expect(king.y).toBeLessThan(startY);
    });

    it('finishes once its pieces are gone, and round-trips through a checkpoint', () => {
        const engine = makeEngine();
        addHero(engine);
        const rook = addPiece(engine, 'r1', 'rook', 'a8');
        addPiece(engine, 'n1', 'knight', 'b8');
        addDirector(engine, { moveIntervalSec: 0.5, activationLeadSec: 0.75 });
        runUntilWorldTime(engine, 0.6);

        const json = JSON.parse(JSON.stringify(engine.toJSON()));
        const restored = GameEngine.fromJSON(json, 'p1', engine.terrainManager, { inferMissingOrderPause: false });
        expect(restored.directorManager.toJSON()).toEqual(engine.directorManager.toJSON());
        expect(boardPieceStateOf(restored.getUnit(rook.id)!)?.directorId).toBe(DIRECTOR_ID);

        for (const u of engine.units) if (u.teamId === 'enemy') u.hp = 0;
        runTicks(engine, 2);
        expect(engine.directorManager.get(DIRECTOR_ID)?.finished).toBe(true);
    });
});
