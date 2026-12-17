/**
 * boardPiece tree AI context (the chess army and any other `boardPiece` unit). Board state lives on the unit's
 * `boardPiece` component, not here, so a director and the tree read the same thing.
 */

import type { UnitAIContextBase } from '../contextBase';

export type BoardPieceNodeId = 'boardPiece_hold';

export interface BoardPieceAITreeContext extends UnitAIContextBase {
    aiTree: 'boardPiece';
    aiState?: BoardPieceNodeId;
}
