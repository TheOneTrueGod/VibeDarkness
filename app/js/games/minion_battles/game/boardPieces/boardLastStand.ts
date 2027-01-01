/**
 * A board piece's last stand (`BoardPieceOptions.lastStand`, data in `BoardLastStandDef`):
 *
 * 1. **Guard.** A hit that would kill the piece leaves it at 1 HP (`registerLethalDamageGuard`); the next tick answers.
 * 2. **Castle**, while another board piece of its side lives: they trade squares, it heals and the other pays for it.
 *    The partner is the one standing furthest from the enemy. Pieces on the move are waited for.
 *    `board_piece_castled` is emitted and the stand is over, ready for the next killing blow.
 * 3. **Leave**, once it is the last: it departs by air over the far end of its board (`units/departure.ts`).
 */

import { CELL_SIZE } from '../../terrain/TerrainGrid';
import type { Unit } from '../units/Unit';
import type { UnitComponentContext } from '../units/components/unitComponentHooks';
import { boardPieceOptionsOf, boardPieceStateOf, isBoardPiece, type BoardPieceState } from '../units/components/boardPiece';
import { registerLethalDamageGuard, applyDamageToUnitDetailed } from '../units/unitDamage';
import { startDeparture } from '../units/departure';
import { areEnemies } from '../teams';
import type { BoardCastleDef, BoardLastStandDef } from './boardTypes';
import { cancelBoardPieceActivation, isPlayingBoardMove } from './boardPieceActivation';
import { spawnBoardLandingVfx, spawnBoardNotationVfx } from './boardPieceVfx';

registerLethalDamageGuard((unit) => {
    const state = boardPieceStateOf(unit);
    if (!boardPieceOptionsOf(unit)?.lastStand || !state) return false;
    state.lastStand ??= { stage: 'triggered' };
    return true;
});

/** Between two squares: playing a move, pushed or flung. */
function isOnTheWay(unit: Unit): boolean {
    return isPlayingBoardMove(unit) || unit.isInKnockback() || unit.isInHoverFlight();
}

/** The other living board pieces of its side. */
function fellowPieces(unit: Unit, units: readonly Unit[]): Unit[] {
    return units.filter((u) => u !== unit && u.isAlive() && u.teamId === unit.teamId && isBoardPiece(u));
}

/** The piece furthest from any enemy (the first of equals). */
function safest(unit: Unit, pieces: readonly Unit[], units: readonly Unit[]): Unit | undefined {
    const threats = units.filter((u) => u.isAlive() && areEnemies(unit.teamId, u.teamId));
    const room = (piece: Unit) => Math.min(Infinity, ...threats.map((t) => Math.hypot(t.x - piece.x, t.y - piece.y)));
    return [...pieces].sort((a, b) => room(b) - room(a))[0];
}

function castle(unit: Unit, partner: Unit, def: BoardCastleDef, ctx: UnitComponentContext): void {
    // Telegraphed moves were planned from the old squares.
    for (const piece of [unit, partner]) {
        cancelBoardPieceActivation(ctx.engine, piece);
        piece.clearMovement();
    }
    const from = { x: unit.x, y: unit.y };
    unit.x = partner.x;
    unit.y = partner.y;
    partner.x = from.x;
    partner.y = from.y;

    unit.hp = Math.min(unit.getEffectiveMaxHp(), unit.hp + def.heal);
    const cost = Math.min(partner.getEffectiveMaxHp(), Math.round(def.heal * def.partnerCostShare));
    applyDamageToUnitDetailed(partner, cost, unit.id, ctx.eventBus, { ignoreTargetModifiers: true });

    spawnBoardLandingVfx(ctx.engine, unit, { x: unit.x, y: unit.y });
    spawnBoardLandingVfx(ctx.engine, partner, { x: partner.x, y: partner.y });
    spawnBoardNotationVfx(ctx.engine, unit, def.shout, true);
    ctx.eventBus.emit('board_piece_castled', { unitId: unit.id, partnerId: partner.id });
}

/** Where it flies to: over the middle of its board's far (north) edge. */
function exitPoint(unit: Unit, state: BoardPieceState, def: BoardLastStandDef): { x: number; y: number } {
    const board = state.bounds;
    if (!board) return { x: unit.x, y: unit.y - def.exitRows * CELL_SIZE };
    return { x: (board.col + board.files / 2) * CELL_SIZE, y: (board.row - def.exitRows) * CELL_SIZE };
}

/** Answer a refused killing blow. No-op for a piece without one waiting. */
export function tickBoardLastStand(unit: Unit, ctx: UnitComponentContext): void {
    const state = boardPieceStateOf(unit);
    const def = boardPieceOptionsOf(unit)?.lastStand;
    if (!state || !def || state.lastStand?.stage !== 'triggered') return;
    if (!unit.isAlive() || isOnTheWay(unit)) return;

    const fellows = fellowPieces(unit, ctx.units);
    if (fellows.length === 0) {
        cancelBoardPieceActivation(ctx.engine, unit);
        state.lastStand = { stage: 'departing' };
        startDeparture(ctx.engine, unit, def.exit, exitPoint(unit, state, def));
        return;
    }
    const still = fellows.filter((u) => !isOnTheWay(u));
    const partner = safest(unit, still, ctx.units);
    if (!partner) return;
    state.lastStand = null;
    castle(unit, partner, def.castle, ctx);
}
