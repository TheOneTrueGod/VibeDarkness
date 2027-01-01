import { describe, expect, it } from 'vitest';
import type { Unit } from '../units/Unit';
import { CELL_SIZE } from '../../terrain/TerrainGrid';
import { BOARD_MOVESETS } from './boardMovesets';
import { boundedBoardRules, buildBoardView } from './boardView';
import { generateBoardMoves, revalidateBoardMove, squareName, type BoardPieceSnapshot } from './boardMoves';
import { chooseBoardMove, pickBoardActivations } from './boardMoveChoice';
import { CHESS_OPENINGS, resolveOpeningMove } from './boardOpenings';
import type { BoardBounds, BoardCell, BoardMovesetId } from './boardTypes';

const BOARD: BoardBounds = { col: 10, row: 10, files: 8, ranks: 8 };

let nextId = 0;
function fakeUnit(cell: BoardCell, teamId: 'enemy' | 'player'): Unit {
    return {
        id: `u${nextId++}`,
        teamId,
        x: cell.col * CELL_SIZE + CELL_SIZE / 2,
        y: cell.row * CELL_SIZE + CELL_SIZE / 2,
        isAlive: () => true,
        isUntargetable: () => false,
        isInvincible: () => false,
        tags: [],
        components: new Map(),
    } as unknown as Unit;
}

/** Board cell by algebraic square (a8 top left). */
function sq(name: string): BoardCell {
    return { col: BOARD.col + name.charCodeAt(0) - 97, row: BOARD.row + BOARD.ranks - Number(name.slice(1)) };
}

function piece(id: BoardMovesetId, at: string, hasMoved = false): BoardPieceSnapshot {
    return { cell: sq(at), moveset: BOARD_MOVESETS[id], forward: { dc: 0, dr: 1 }, hasMoved };
}

function viewFor(mover: Unit, others: Unit[], strikeMargin = 1) {
    return buildBoardView({ mover, units: [mover, ...others], ...boundedBoardRules(BOARD, strikeMargin, () => true) });
}

const dests = (moves: { to: BoardCell }[]) => moves.map((m) => squareName(BOARD, m.to)).sort();

describe('generateBoardMoves', () => {
    it('slides a rook until something blocks it, and captures the first hostile on a line', () => {
        const rook = fakeUnit(sq('d4'), 'enemy');
        const ally = fakeUnit(sq('d6'), 'enemy');
        const hero = fakeUnit(sq('g4'), 'player');
        const moves = generateBoardMoves(viewFor(rook, [ally, hero]), piece('rook', 'd4'));
        expect(dests(moves)).toEqual(['a4', 'b4', 'c4', 'd1', 'd2', 'd3', 'd5', 'e4', 'f4', 'g4'].sort());
        const capture = moves.find((m) => m.strike);
        expect(capture?.notation).toBe('Rxg4');
        expect(capture?.path.map((c) => squareName(BOARD, c))).toEqual(['e4', 'f4', 'g4']);
    });

    it('leaps a knight over pieces in between', () => {
        const knight = fakeUnit(sq('b8'), 'enemy');
        const blockers = ['a7', 'b7', 'c7', 'd7'].map((s) => fakeUnit(sq(s), 'enemy'));
        const moves = generateBoardMoves(viewFor(knight, blockers, 0), piece('knight', 'b8'));
        expect(dests(moves)).toEqual(['a6', 'c6']);
        expect(moves.find((m) => squareName(BOARD, m.to) === 'c6')?.notation).toBe('Nc6');
    });

    it('steps a pawn forward, doubles on its first move and captures diagonally only', () => {
        const pawn = fakeUnit(sq('e7'), 'enemy');
        const heroAhead = fakeUnit(sq('e5'), 'player');
        const heroDiag = fakeUnit(sq('d6'), 'player');
        const moves = generateBoardMoves(viewFor(pawn, [heroAhead, heroDiag]), piece('pawn', 'e7'));
        // e5 is taken by a hero: no double step onto it, and pawns never capture forward.
        expect(dests(moves)).toEqual(['d6', 'e6']);
        expect(moves.find((m) => m.strike)?.notation).toBe('exd6');
        const moved = generateBoardMoves(viewFor(pawn, []), piece('pawn', 'e7', true));
        expect(dests(moved)).toEqual(['e6']);
    });

    it('strikes a hostile standing in the ring round the board from the last square before it', () => {
        const rook = fakeUnit(sq('h5'), 'enemy');
        const heroInMoat = fakeUnit({ col: BOARD.col + 8, row: sq('h5').row }, 'player');
        const capture = generateBoardMoves(viewFor(rook, [heroInMoat]), piece('rook', 'h5')).find((m) => m.strike);
        expect(capture).toBeDefined();
        expect(capture!.to).toEqual(sq('h5'));
        expect(capture!.strike).toEqual({ col: BOARD.col + 8, row: sq('h5').row });
        // Without the strike ring the hero is out of reach.
        expect(generateBoardMoves(viewFor(rook, [heroInMoat], 0), piece('rook', 'h5')).some((m) => m.strike)).toBe(false);
    });
});

describe('revalidateBoardMove', () => {
    it('stops a slide on a hostile that stepped into its path and strikes it', () => {
        const rook = fakeUnit(sq('a1'), 'enemy');
        const plan = generateBoardMoves(viewFor(rook, []), piece('rook', 'a1')).find((m) => squareName(BOARD, m.to) === 'a6')!;
        const hero = fakeUnit(sq('a4'), 'player');
        const replay = revalidateBoardMove(viewFor(rook, [hero]), plan, false);
        expect(replay?.to).toEqual(sq('a4'));
        expect(replay?.strike).toEqual(sq('a4'));
    });

    it('stops short of a piece now in the way, and calls off a leap onto a taken square', () => {
        const rook = fakeUnit(sq('a1'), 'enemy');
        const plan = generateBoardMoves(viewFor(rook, []), piece('rook', 'a1')).find((m) => squareName(BOARD, m.to) === 'a6')!;
        const replay = revalidateBoardMove(viewFor(rook, [fakeUnit(sq('a5'), 'enemy')]), plan, false);
        expect(replay?.to).toEqual(sq('a4'));
        expect(replay?.strike).toBeUndefined();

        const knight = fakeUnit(sq('b8'), 'enemy');
        const jump = generateBoardMoves(viewFor(knight, []), piece('knight', 'b8')).find((m) => squareName(BOARD, m.to) === 'c6')!;
        expect(revalidateBoardMove(viewFor(knight, [fakeUnit(sq('c6'), 'enemy')]), jump, true)).toBeNull();
    });
});

describe('move choice', () => {
    const rng = (min: number) => min;

    it('always takes a capture when one is on', () => {
        const bishop = fakeUnit(sq('c8'), 'enemy');
        const hero = fakeUnit(sq('h3'), 'player');
        const best = chooseBoardMove(viewFor(bishop, [hero]), piece('bishop', 'c8'), rng);
        expect(best?.plan.strike).toEqual(sq('h3'));
    });

    it('activates the piece that can capture before any quiet move', () => {
        const rook = fakeUnit(sq('a8'), 'enemy');
        const knight = fakeUnit(sq('b8'), 'enemy');
        const hero = fakeUnit(sq('c6'), 'player');
        const picks = pickBoardActivations({
            candidates: [
                { unit: rook, snapshot: piece('rook', 'a8') },
                { unit: knight, snapshot: piece('knight', 'b8') },
            ],
            makeView: (mover, reserved) =>
                buildBoardView({ mover, units: [rook, knight, hero], ...boundedBoardRules(BOARD, 1, () => true), reserved }),
            count: 1,
            rng,
        });
        expect(picks).toHaveLength(1);
        expect(picks[0]!.unit).toBe(knight);
        expect(picks[0]!.plan.notation).toBe('Nxc6');
    });

    it('plays the opening book while nothing can capture, then gives each pick its own square', () => {
        const pawns = ['c7', 'd7'].map((s) => ({ unit: fakeUnit(sq(s), 'enemy'), snapshot: piece('pawn', s) }));
        const hero = fakeUnit(sq('e1'), 'player');
        const units = [...pawns.map((p) => p.unit), hero];
        const cursor = { line: CHESS_OPENINGS[0]!, next: 0, armyAtTop: true };
        const picks = pickBoardActivations({
            candidates: pawns,
            makeView: (mover, reserved) =>
                buildBoardView({ mover, units, ...boundedBoardRules(BOARD, 1, () => true), reserved }),
            count: 2,
            rng,
            opening: cursor,
        });
        // Sicilian Dragon: c7c5, then d7d6.
        expect(picks.map((p) => p.plan.notation)).toEqual(['c5', 'd6']);
        expect(picks.every((p) => p.fromBook)).toBe(true);
        expect(cursor.next).toBe(2);
    });

    it('takes a capture before the opening book, even with the piece that moved last', () => {
        const pawn = { unit: fakeUnit(sq('c7'), 'enemy'), snapshot: piece('pawn', 'c7') };
        const rook = { unit: fakeUnit(sq('h8'), 'enemy'), snapshot: piece('rook', 'h8') };
        const hero = fakeUnit(sq('h3'), 'player');
        const units = [pawn.unit, rook.unit, hero];
        const cursor = { line: CHESS_OPENINGS[0]!, next: 0, armyAtTop: true };
        const picks = pickBoardActivations({
            candidates: [pawn, rook],
            makeView: (mover, reserved) =>
                buildBoardView({ mover, units, ...boundedBoardRules(BOARD, 1, () => true), reserved }),
            count: 1,
            rng,
            opening: cursor,
            lastMovedUnitId: rook.unit.id,
        });
        expect(picks.map((p) => p.plan.notation)).toEqual(['Rxh3']);
        // The book move was not spent.
        expect(cursor.next).toBe(0);
    });

    it('resolves book squares for an army at the bottom by mirroring ranks', () => {
        expect(resolveOpeningMove(BOARD, 'e7e5', true)).toEqual({ from: sq('e7'), to: sq('e5') });
        expect(resolveOpeningMove(BOARD, 'e7e5', false)).toEqual({ from: sq('e2'), to: sq('e4') });
    });
});
