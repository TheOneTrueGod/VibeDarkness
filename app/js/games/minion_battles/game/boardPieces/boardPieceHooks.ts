/**
 * `boardPiece` component hooks (state in `units/components/boardPiece.ts`). `tick` runs once per simulation tick in
 * the nest phase and plays every activated move that is due:
 *
 * - a piece that died or is held (stunned, pushed, flung, burrowed: `Unit.isFreeToAct`) loses the move it is showing,
 *   at once; one cut short mid-move stands on the nearest free square;
 * - the move is re-checked against the board as it is now (`revalidateBoardMove`): a slide stops on the first
 *   hostile that stepped into its path and strikes it, or short of anything else now in the way;
 * - then the piece casts its move ability (`moveAbilityId`) with the plan in `activeMove`, targets
 *   `[landing cell centre, struck cell centre]`, and `board_piece_moved` is emitted.
 *
 * `activeMove` is cleared once the cast is over, so a checkpoint never carries a stale one. A piece with a
 * `promotesTo` is promoted here (`boardPromotion.ts`), and one with a
 * `lastStand` runs it from here too (`boardLastStand.ts`, which also registers its lethal-damage guard).
 */

import type { UnitComponentHooks } from '../units/components/unitComponentHooks';
import { boardPieceOptionsOf, boardPieceStateOf } from '../units/components/boardPiece';
import { getAbility } from '../../abilities/AbilityRegistry';
import { grantAbilityUses } from '../../abilities/abilityUses';
import { executeUnitAbility } from '../units/unitAbilityLifecycle';
import type { ResolvedTarget } from '../types';
import { getBoardMoveset } from './boardMovesets';
import { settleOnGrid } from '../units/gridBound';
import { buildBoardView, cellCentre, unitCell } from './boardView';
import { moveNotation, revalidateBoardMove } from './boardMoves';
import { cancelBoardPieceActivation, isPlayingBoardMove } from './boardPieceActivation';
import { sameCell, type BoardMovePlan } from './boardTypes';
import { tickBoardLastStand } from './boardLastStand';
import { tickBoardPromotion } from './boardPromotion';

/** Order targets for a Board Move cast: where it lands, then what it strikes (the landing cell for a quiet move). */
export function boardMoveTargets(plan: BoardMovePlan): ResolvedTarget[] {
    return [
        { type: 'pixel', position: cellCentre(plan.to) },
        { type: 'pixel', position: cellCentre(plan.strike ?? plan.to) },
    ];
}

export const BOARD_PIECE_HOOKS: UnitComponentHooks = {
    tick(ctx) {
        for (const unit of ctx.units) {
            const state = boardPieceStateOf(unit);
            if (!state) continue;
            if (state.activeMove && !isPlayingBoardMove(unit)) {
                const wasCutShort = !sameCell(unitCell(unit), state.activeMove.to);
                state.activeMove = null;
                if (wasCutShort && unit.isAlive() && !unit.knockback && !unit.hoverFlight) settleOnGrid(unit, ctx.engine);
            }
            // A last stand plays its own moves (it activates them here; they play below once due).
            tickBoardLastStand(unit, ctx);
            tickBoardPromotion(unit, ctx);
            const pending = state.pending;
            if (!pending) continue;
            if (!unit.isFreeToAct()) {
                cancelBoardPieceActivation(ctx.engine, unit);
                continue;
            }
            if (ctx.gameTime < pending.executeAt || isPlayingBoardMove(unit)) continue;
            const options = boardPieceOptionsOf(unit);
            const moveset = getBoardMoveset(options?.moveset);
            const ability = options ? getAbility(options.moveAbilityId) : undefined;
            state.pending = null;
            if (!options || !moveset || !ability) continue;

            // Occupancy only: squares were decided when the move was planned.
            const view = buildBoardView({ mover: unit, units: ctx.units, isSquare: () => true });
            let plan = revalidateBoardMove(view, pending.plan, moveset.leaps);
            if (!plan) continue;
            if (!plan.notation) plan = { ...plan, notation: moveNotation(pending.bounds, moveset, plan) };

            state.activeMove = plan;
            state.hasMoved = true;
            grantAbilityUses(unit, ability.id, 1);
            executeUnitAbility(unit, ability, boardMoveTargets(plan), ctx.engine);
            ctx.eventBus.emit('board_piece_moved', { unitId: unit.id, plan });
        }
    },
};
