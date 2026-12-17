/**
 * boardPiece UnitAITree: the fallback driver for board pieces (`game/boardPieces/`) when no director controls them.
 * Board pieces never walk; they move only through their `boardPiece` component (activate, then play the move).
 *
 * Each turn the piece ends its turn and does nothing more when a director drives it (`directorId` set) or a move
 * is waiting or playing. Otherwise it plays on its own cadence (world time): its first activation comes after
 * `soloIntervalSec * (0.5 + moveJitter)`, then one every `soloIntervalSec` (component options, default
 * `BOARD_PIECE_SOLO_INTERVAL_SEC`). On its turn it reads the open map as a board (every walkable cell is a square),
 * picks a move with the shared chooser (a capture when it has a line onto a hostile, else the best quiet move) and
 * activates it with `activationLeadSec` of telegraph. It sits still while no hostile is within its perception range.
 */

import type { Unit } from '../../Unit';
import type { AIContext, AINode, UnitAITree } from '../types';
import type { BoardPieceNodeId } from './context';
import { findEnemies } from '../utils';
import { getPerceptionRange } from '../../unit_defs/unitDef';
import {
    BOARD_PIECE_ACTIVATION_LEAD_SEC,
    BOARD_PIECE_SOLO_INTERVAL_SEC,
    boardPieceOptionsOf,
    boardPieceStateOf,
} from '../../components/boardPiece';
import { isBoardPieceBusy } from '../../../boardPieces/boardPieceActivation';
import { boardPieceSnapshot } from '../../../boardPieces/boardPieceSnapshot';
import { buildBoardView, cellCentre, unitCell, type BoardView } from '../../../boardPieces/boardView';
import { chooseBoardMove } from '../../../boardPieces/boardMoveChoice';
import type { BoardCell, BoardVector } from '../../../boardPieces/boardTypes';

export type { BoardPieceNodeId, BoardPieceAITreeContext } from './context';

/** Unit step along the dominant axis from `from` toward `to` (columns win a tie). */
export function boardForwardToward(from: BoardCell, to: BoardCell): BoardVector {
    const dc = to.col - from.col;
    const dr = to.row - from.row;
    if (Math.abs(dc) >= Math.abs(dr) && dc !== 0) return { dc: Math.sign(dc), dr: 0 };
    return { dc: 0, dr: dr === 0 ? 1 : Math.sign(dr) };
}

/** The open map as a board for `unit`: every walkable cell inside the world is a square. */
export function openMapBoardView(unit: Unit, context: AIContext): BoardView {
    const terrain = context.terrainManager;
    const isSquare = (c: BoardCell): boolean => {
        const p = cellCentre(c);
        if (p.x < 0 || p.y < 0 || p.x >= context.WORLD_WIDTH || p.y >= context.WORLD_HEIGHT) return false;
        return terrain?.isPassable?.(p.x, p.y) ?? true;
    };
    return buildBoardView({ mover: unit, units: context.getUnits(), isSquare });
}

/** Nearest hostile within the piece's perception range, or null. */
function nearestPerceivedHostile(unit: Unit, context: AIContext): Unit | null {
    const range = getPerceptionRange(unit.characterId);
    let best: Unit | null = null;
    let bestDist = Infinity;
    for (const u of findEnemies(unit, context.getUnits())) {
        const d = Math.hypot(u.x - unit.x, u.y - unit.y);
        if (d <= range && d < bestDist) {
            best = u;
            bestDist = d;
        }
    }
    return best;
}

/**
 * One fallback turn (without the turn end). True when it activated the piece. Exported for tests.
 */
export function runBoardPieceSoloTurn(unit: Unit, context: AIContext): boolean {
    const state = boardPieceStateOf(unit);
    if (!state || state.directorId != null || isBoardPieceBusy(unit) || !context.activateBoardPiece) return false;
    const options = boardPieceOptionsOf(unit);
    const interval = Math.max(0.1, options?.soloIntervalSec ?? BOARD_PIECE_SOLO_INTERVAL_SEC);
    if (state.nextSoloAt == null) {
        state.nextSoloAt = context.gameTime + interval * (0.5 + unit.moveJitter);
        return false;
    }
    if (context.gameTime < state.nextSoloAt) return false;
    state.nextSoloAt = context.gameTime + interval;

    const hostile = nearestPerceivedHostile(unit, context);
    if (!hostile) return false;
    if (!state.forward) state.forward = boardForwardToward(unitCell(unit), unitCell(hostile));

    const snapshot = boardPieceSnapshot(unit);
    if (!snapshot) return false;
    const move = chooseBoardMove(openMapBoardView(unit, context), snapshot, (min, max) =>
        context.generateRandomInteger(min, max),
    );
    if (!move) return false;
    return context.activateBoardPiece(unit, move.plan, options?.activationLeadSec ?? BOARD_PIECE_ACTIVATION_LEAD_SEC);
}

const boardPiece_hold: AINode<'boardPiece', BoardPieceNodeId> = {
    nodeId: 'boardPiece_hold',
    actions: {
        execute(unit: Unit, context: AIContext): void {
            runBoardPieceSoloTurn(unit, context);
            context.emitTurnEnd(unit.id);
        },
    },
    edges: [],
};

export const BOARD_PIECE_AI_TREE: UnitAITree<'boardPiece', BoardPieceNodeId> = {
    name: 'boardPiece',
    entryNodeId: 'boardPiece_hold',
    nodes: { boardPiece_hold },
};
