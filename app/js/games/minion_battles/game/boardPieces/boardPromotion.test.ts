/** A real chess pawn on a tiny board: promoted on its last row, whoever put it there, and the same unit afterwards. */
import { afterEach, describe, expect, it } from 'vitest';
import { applyDirectionalKnockback, knockbackCtxFromEngine } from '../../crowdControl/knockbackKeywords';
import { CHESS_PIECE_TEMPLATES } from '../../constants/enemyConstants';
import { buildTinyBattleEngine, spawnTinyPlayerUnit, TINY_BATTLE_PLAYER_ID } from '../../testing/harness/buildTinyBattleEngine';
import { resolveParallelOrderPause } from '../../testing/runner/SimulationRunner';
import type { GameEngine } from '../GameEngine';
import { createUnitFromSpawnConfig } from '../units';
import { boardPieceOptionsOf, boardPieceStateOf } from '../units/components/boardPiece';
import { Unit } from '../units/Unit';
import { getDefaultHp, getDefaultRadius } from '../units/unit_defs/unitDef';
import { UnitTag } from '../units/unitTag';
import { activateBoardPiece } from './boardPieceActivation';
import type { BoardMovesetId } from './boardTypes';
import { cellCentre, unitCell } from './boardView';
import '../../card_defs';

const BOARD = { col: 3, row: 1, files: 8, ranks: 6 };
const LAST_ROW = BOARD.row + BOARD.ranks - 1;

let engine: GameEngine;

function start(): Unit {
    engine = buildTinyBattleEngine({ gridW: 16, gridH: 10, localPlayerId: TINY_BATTLE_PLAYER_ID, grass: true });
    return spawnTinyPlayerUnit(engine, { playerId: TINY_BATTLE_PLAYER_ID, ...cellCentre({ col: 1, row: 8 }), abilities: [] });
}

function piece(moveset: BoardMovesetId, row: number, hp?: number): Unit {
    const at = cellCentre({ col: 5, row });
    const unit = createUnitFromSpawnConfig({ ...CHESS_PIECE_TEMPLATES[moveset], ...at, ownerId: 'ai', hp }, engine.eventBus, engine);
    engine.addUnit(unit, 'initialGameSpawn');
    Object.assign(boardPieceStateOf(unit)!, { bounds: BOARD, forward: { dc: 0, dr: 1 }, directorId: 'board' });
    return unit;
}

function tick(n: number): void {
    for (let i = 0; i < n; i++) {
        resolveParallelOrderPause(engine);
        engine.stepSimulationFixedTicks(1);
    }
}

afterEach(() => engine.destroy());

describe('promotion', () => {
    it('makes a queen of a pawn that steps onto the last row', () => {
        start();
        const pawn = piece('pawn', LAST_ROW - 1);
        const from = { col: 5, row: LAST_ROW - 1 };
        const to = { col: 5, row: LAST_ROW };
        tick(1);
        expect(pawn.characterId).toBe('chess_pawn');
        pawn.hp = 3;
        const changes: unknown[] = [];
        engine.eventBus.on('unit_transformed', (e) => changes.push(e));
        activateBoardPiece(engine, pawn, { from, to, path: [to], notation: '' }, 0);
        tick(60);

        const queen = engine.getUnit(pawn.id)!;
        expect(queen).toBe(pawn);
        expect(changes).toEqual([{ unitId: pawn.id, fromCharacterId: 'chess_pawn', characterId: 'chess_queen' }]);
        expect(unitCell(queen)).toEqual(to);
        expect(boardPieceOptionsOf(queen)?.moveset).toBe('queen');
        expect(boardPieceStateOf(queen)).toMatchObject({ directorId: 'board', bounds: BOARD });
        expect([queen.hp, queen.maxHp]).toEqual([getDefaultHp('chess_queen'), getDefaultHp('chess_queen')]);
        expect(queen.radius).toBe(getDefaultRadius('chess_queen', 0));
        expect(queen.knockbackResistance).toBe(1);
        expect(queen.tags).toEqual(expect.arrayContaining([UnitTag.GridBound, UnitTag.BoardPiece]));

        const restored = Unit.fromJSON(JSON.parse(JSON.stringify(queen.toJSON())), engine.eventBus);
        expect(boardPieceOptionsOf(restored)?.moveset).toBe('queen');
        expect(boardPieceStateOf(restored)?.directorId).toBe('board');
    });

    it('promotes a pawn that was pushed there, once it has come to rest', () => {
        const hero = start();
        const pawn = piece('pawn', LAST_ROW - 1);
        applyDirectionalKnockback(pawn, 2, { x: 0, y: 1 }, { unitId: hero.id, abilityId: 'x' }, knockbackCtxFromEngine(engine));
        tick(5);
        expect(pawn.characterId).toBe('chess_pawn');
        tick(60);
        expect(pawn.characterId).toBe('chess_queen');
        expect({ x: pawn.x, y: pawn.y }).toEqual(cellCentre({ col: 5, row: LAST_ROW }));
    });

    it('gives a weakened pawn a queen weakened as much', () => {
        start();
        const pawn = piece('pawn', LAST_ROW, getDefaultHp('chess_pawn') / 2);
        tick(2);
        expect(pawn.maxHp).toBe(getDefaultHp('chess_queen') / 2);
    });

    it('is for pawns only', () => {
        start();
        const rook = piece('rook', LAST_ROW);
        tick(5);
        expect(rook.characterId).toBe('chess_rook');
    });
});
