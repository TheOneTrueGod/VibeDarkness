/**
 * boardPiece fallback tree: a board piece with no director activates itself on its own cadence; a directed piece
 * or a busy one never does. Plus the chess defs' shared shape (structure, tag, component, inside a cell).
 */
import { describe, it, expect } from 'vitest';
import { Unit } from '../../Unit';
import type { AIContext } from '../types';
import { createAINav, getUnitAITree, runUnitAI } from '../index';
import { BOARD_PIECE_AI_TREE, boardForwardToward, runBoardPieceSoloTurn } from './index';
import { TerrainGrid, CELL_SIZE } from '../../../../terrain/TerrainGrid';
import { TerrainManager } from '../../../../terrain/TerrainManager';
import { TerrainType } from '../../../../terrain/TerrainType';
import { WORLD_WIDTH, WORLD_HEIGHT } from '../../../GameEngine';
import {
    BOARD_PIECE_ACTIVATION_LEAD_SEC,
    BOARD_PIECE_COMPONENT,
    BOARD_PIECE_SOLO_INTERVAL_SEC,
    boardPieceOptionsOf,
    boardPieceStateOf,
} from '../../components/boardPiece';
import type { BoardMovePlan } from '../../../boardPieces/boardTypes';
import { cellCentre } from '../../../boardPieces/boardView';
import { getDefaultRadius, getUnitDefEntry, type UnitDefId } from '../../unit_defs/unitDef';
import { UnitTag } from '../../unitTag';
import { CHESS_PIECE_TEMPLATES } from '../../../../constants/enemyConstants';
import { BOARD_MOVE_ABILITY_ID } from '../../../../card_defs/18_enemy_chess/chessConstants';

function piece(characterId: string, col: number, row: number, jitter = 0.5): Unit {
    const at = cellCentre({ col, row });
    const unit = new Unit({
        id: `${characterId}_${col}_${row}`,
        x: at.x,
        y: at.y,
        hp: 30,
        maxHp: 30,
        speed: 0,
        teamId: 'enemy',
        ownerId: 'ai',
        characterId,
        name: characterId,
        abilities: [],
        radius: 18,
        unitAITreeId: 'boardPiece',
    });
    unit.moveJitter = jitter;
    return unit;
}

function hero(col: number, row: number): Unit {
    const at = cellCentre({ col, row });
    return new Unit({
        id: 'hero',
        x: at.x,
        y: at.y,
        hp: 50,
        maxHp: 50,
        speed: 90,
        teamId: 'player',
        ownerId: 'p1',
        characterId: 'player',
        name: 'Hero',
        abilities: [],
        radius: 16,
    });
}

interface Activation {
    unit: Unit;
    plan: BoardMovePlan;
    leadSec: number;
}

function makeContext(units: Unit[], gameTime: number, activations: Activation[]): AIContext {
    const terrainManager = new TerrainManager(new TerrainGrid(40, 30, CELL_SIZE, TerrainType.Grass));
    return {
        gameTick: Math.round(gameTime * 60),
        gameTime,
        getUnit: (id) => units.find((u) => u.id === id),
        getUnits: () => units,
        getSpecialTiles: () => [],
        getAliveDefendPoints: () => [],
        getLightSources: () => [],
        terrainManager,
        nav: createAINav(() => terrainManager),
        queueOrder: () => {},
        emitTurnEnd: () => {},
        generateRandomInteger: (min) => min,
        WORLD_WIDTH,
        WORLD_HEIGHT,
        hasLineOfSight: () => true,
        cancelActiveAbility: () => {},
        activateBoardPiece: (unit, plan, leadSec) => {
            activations.push({ unit, plan, leadSec });
            return true;
        },
    };
}

describe('boardPiece fallback tree', () => {
    it('is registered', () => {
        expect(getUnitAITree('boardPiece')).toBe(BOARD_PIECE_AI_TREE);
    });

    it('activates an undirected piece after its jittered first delay, then every solo interval', () => {
        const rook = piece('chess_rook', 5, 5, 0.5);
        const units = [rook, hero(5, 12)];
        const acts: Activation[] = [];
        // First turn only schedules: interval * (0.5 + jitter) = one interval.
        runUnitAI(rook, BOARD_PIECE_AI_TREE, makeContext(units, 0, acts));
        expect(boardPieceStateOf(rook)!.nextSoloAt).toBeCloseTo(BOARD_PIECE_SOLO_INTERVAL_SEC);
        runUnitAI(rook, BOARD_PIECE_AI_TREE, makeContext(units, BOARD_PIECE_SOLO_INTERVAL_SEC - 0.1, acts));
        expect(acts).toHaveLength(0);

        runUnitAI(rook, BOARD_PIECE_AI_TREE, makeContext(units, BOARD_PIECE_SOLO_INTERVAL_SEC, acts));
        expect(acts).toHaveLength(1);
        expect(acts[0]!.leadSec).toBe(BOARD_PIECE_ACTIVATION_LEAD_SEC);
        expect(boardPieceStateOf(rook)!.nextSoloAt).toBeCloseTo(BOARD_PIECE_SOLO_INTERVAL_SEC * 2);
    });

    it('captures along a line onto a hostile', () => {
        const rook = piece('chess_rook', 5, 5);
        const h = hero(5, 9);
        boardPieceStateOf(rook)!.nextSoloAt = 0;
        const acts: Activation[] = [];
        expect(runBoardPieceSoloTurn(rook, makeContext([rook, h], 0, acts))).toBe(true);
        expect(acts[0]!.plan.strike).toEqual({ col: 5, row: 9 });
    });

    it('uses the def options for its cadence and lead', () => {
        const knight = piece('chess_knight', 5, 5);
        // Replace (not mutate) the instance's options: the def's options object is shared by every knight.
        const instance = knight.components.get(BOARD_PIECE_COMPONENT.id)!;
        instance.options = { ...boardPieceOptionsOf(knight)!, soloIntervalSec: 2, activationLeadSec: 0.25 };
        boardPieceStateOf(knight)!.nextSoloAt = 0;
        const acts: Activation[] = [];
        runBoardPieceSoloTurn(knight, makeContext([knight, hero(9, 9)], 0, acts));
        expect(acts[0]!.leadSec).toBe(0.25);
        expect(boardPieceStateOf(knight)!.nextSoloAt).toBe(2);
    });

    it('never self-activates while a director drives it', () => {
        const bishop = piece('chess_bishop', 5, 5);
        boardPieceStateOf(bishop)!.directorId = 'chessBoard';
        const units = [bishop, hero(8, 8)];
        const acts: Activation[] = [];
        for (let t = 0; t < 20; t += 0.5) runUnitAI(bishop, BOARD_PIECE_AI_TREE, makeContext(units, t, acts));
        expect(acts).toHaveLength(0);
        expect(boardPieceStateOf(bishop)!.nextSoloAt).toBeNull();
    });

    it('waits while a move is pending', () => {
        const rook = piece('chess_rook', 5, 5);
        const state = boardPieceStateOf(rook)!;
        state.nextSoloAt = 0;
        state.pending = {
            plan: { from: { col: 5, row: 5 }, to: { col: 5, row: 6 }, path: [{ col: 5, row: 6 }], notation: '' },
            activatedAt: 0,
            executeAt: 1,
        };
        const acts: Activation[] = [];
        expect(runBoardPieceSoloTurn(rook, makeContext([rook, hero(5, 9)], 0.5, acts))).toBe(false);
        expect(acts).toHaveLength(0);
        expect(state.nextSoloAt).toBe(0);
    });

    it('holds still with no hostile in perception range', () => {
        const rook = piece('chess_rook', 1, 1);
        boardPieceStateOf(rook)!.nextSoloAt = 0;
        const acts: Activation[] = [];
        expect(runBoardPieceSoloTurn(rook, makeContext([rook, hero(39, 29)], 0, acts))).toBe(false);
        expect(acts).toHaveLength(0);
    });

    it('points a pawn at the nearest hostile along the dominant axis and advances', () => {
        const pawn = piece('chess_pawn', 5, 5);
        boardPieceStateOf(pawn)!.nextSoloAt = 0;
        const acts: Activation[] = [];
        runBoardPieceSoloTurn(pawn, makeContext([pawn, hero(6, 11)], 0, acts));
        expect(boardPieceStateOf(pawn)!.forward).toEqual({ dc: 0, dr: 1 });
        expect(acts[0]!.plan.to.col).toBe(5);
        expect(acts[0]!.plan.to.row).toBeGreaterThan(5);
    });

    it('boardForwardToward picks the dominant axis', () => {
        expect(boardForwardToward({ col: 0, row: 0 }, { col: -5, row: 2 })).toEqual({ dc: -1, dr: 0 });
        expect(boardForwardToward({ col: 0, row: 0 }, { col: 1, row: -4 })).toEqual({ dc: 0, dr: -1 });
    });
});

describe('chess piece defs', () => {
    it.each(Object.entries(CHESS_PIECE_TEMPLATES))('%s is an unpushable board piece inside one cell', (moveset, spawn) => {
        const def = getUnitDefEntry(spawn.characterId as UnitDefId)!;
        expect(def.tags).toEqual(expect.arrayContaining([UnitTag.Structure, UnitTag.BoardPiece]));
        expect(def.speed).toBe(0);
        expect(spawn.unitAITreeId).toBe('boardPiece');
        expect(getDefaultRadius(spawn.characterId, 99)).toBeLessThan(CELL_SIZE / 2);
        const spec = def.components?.find((c) => c.type === BOARD_PIECE_COMPONENT);
        expect(spec?.options).toMatchObject({ moveset, moveAbilityId: BOARD_MOVE_ABILITY_ID });
    });
});
