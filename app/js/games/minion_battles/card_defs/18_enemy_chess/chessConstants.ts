/**
 * Chess enemy family (group 18): shared ids, numbers and the look of each travel style. The rules engine is
 * `game/boardPieces/` (see `./AGENTS.md`).
 */

import { AbilityGroupId, formatGroupId } from '../AbilityGroupId';
import type { BoardTravelStyle } from '../../game/boardPieces/boardTypes';
import type { KinematicEase, KinematicHopProfile } from '../../abilities/CastBehaviours/kinematicTravelMath';

const GROUP = formatGroupId(AbilityGroupId.EnemyChess);

/** Board Move: plays a board piece's activated move (cast by the `boardPiece` component, never by AI choice). */
export const BOARD_MOVE_ABILITY_ID = `${GROUP}01`;

/** Damage a piece deals to each hostile on a square it strikes. */
export const CHESS_STRIKE_DAMAGE = 4;
/** Knockback tier of a strike, away along the move. */
export const CHESS_STRIKE_KNOCKBACK_TIER = 2;

// ---- Board Move timeline (seconds on the piece's local clock) ----
// It lands, and strikes, 0.3 s after it sets off. With the forecast before it (`BOARD_PIECE_ACTIVATION_LEAD_SEC`) that is 0.6 s.
/** The piece wakes and leaves its square. */
export const BOARD_MOVE_LIFT_SEC = 0.05;
/** Square to square. */
export const BOARD_MOVE_TRAVEL_SEC = 0.25;
/** Landing settle (and the lunge of a strike from the board's edge). */
export const BOARD_MOVE_SETTLE_SEC = 0.2;
export const BOARD_MOVE_TRAVEL_START = BOARD_MOVE_LIFT_SEC;
export const BOARD_MOVE_TRAVEL_END = BOARD_MOVE_LIFT_SEC + BOARD_MOVE_TRAVEL_SEC;
/** Whole cast. */
export const BOARD_MOVE_TOTAL_SEC = BOARD_MOVE_TRAVEL_END + BOARD_MOVE_SETTLE_SEC;

/** Render-only lunge (px) toward a struck cell the piece does not land on (a hero in the moat). */
export const BOARD_MOVE_LUNGE_PX = 16;

/** How each travel style moves the piece (the rules are the moveset's; this is only the look). */
export interface BoardTravelLook {
    ease: KinematicEase;
    hop: { heightPx: number; profile: KinematicHopProfile } | null;
    /** `path`: through every square passed. `destination`: straight to the end (a leap over what is between). */
    waypoints: 'path' | 'destination';
}

export const BOARD_TRAVEL_LOOKS: Readonly<Record<BoardTravelStyle, BoardTravelLook>> = {
    /** Pawn, king: a short heavy hop onto each square. */
    step: { ease: 'easeInOutQuad', hop: { heightPx: 10, profile: 'hopPerSegment' }, waypoints: 'path' },
    /** Rook: grinds along the board throwing sparks. */
    slide: { ease: 'easeInOutCubic', hop: null, waypoints: 'path' },
    /** Knight: a high spinning arc over everything between. */
    leap: { ease: 'easeInOutSine', hop: { heightPx: 46, profile: 'arc' }, waypoints: 'destination' },
    /** Bishop, queen: floats just above the board, leaving afterimages. */
    glide: { ease: 'easeInOutCubic', hop: { heightPx: 7, profile: 'hover' }, waypoints: 'path' },
};
