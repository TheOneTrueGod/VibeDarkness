# Board pieces (`game/boardPieces/`)

Units that move square to square like chess pieces: the Great Hall's chess army is the first user. Rules are data (movesets), so a new grid-moving enemy is a moveset entry plus a unit def, not new code. Design record: `docs/plans/chess-board-great-hall.md`.

| File | Owns |
|------|------|
| `boardTypes.ts` | `BoardCell`, `BoardMovesetDef`, `BoardMovePlan` (`from`, `to`, `strike?`, `path`, `notation`), `BoardBounds`, `BoardTravelStyle`. No engine imports. |
| `boardMovesets.ts` | `BOARD_MOVESETS`: the chess presets (vectors, slide limit, leaps, pawn rules, travel look, AI weights). |
| `boardView.ts` | `BoardView` (squares, strike-only cells, occupancy, hostiles) and `buildBoardView`; `boundedBoardRules` for a board with a strike ring round it. |
| `boardMoves.ts` | `generateBoardMoves` (chess-legal moves and captures), `revalidateBoardMove` (re-check at play time), notation. |
| `boardMoveChoice.ts` | `chooseBoardMove` (capture first, else advance with a threat bonus and seeded jitter) and `pickBoardActivations` for directors (captures, opening book, quiet moves; reserved squares); `chooseFleeMove` (the quiet move furthest from the threats). |
| `boardOpenings.ts` | `CHESS_OPENINGS` (Black's moves of a few openings) and `resolveOpeningMove`. |
| `boardPieceSnapshot.ts` | `boardPieceSnapshot(unit)`: a live unit as the move generator sees it. |
| `boardPieceActivation.ts` | `activateBoardPiece`: the one entry point that drives a piece (telegraph now, play `leadSec` world seconds later). `isBoardPieceBusy`. |
| `boardPieceHooks.ts` | The `boardPiece` component tick: plays due moves by casting the def's `moveAbilityId` with `activeMove` set. |
| `boardFormation.ts` | `placeBoardFormation`: slots relative to an anchor and its facing (`BoardFormationSlot`), exact squares first, blocked ones to the nearest free square (so it fits in a corner). |
| `boardLastStand.ts` | `BoardLastStandDef` runtime: a lethal-damage guard (`registerLethalDamageGuard` in `units/unitDamage.ts`) leaves the piece on 1 HP, then it turns invulnerable, plays N flee moves in a row and spawns its formation (`board_piece_last_stand`, `board_piece_reinforced`). Run from the component tick; works with or without a director. The king's is `CHESS_KING_LAST_STAND`. |
| `boardPieceVfx.ts` | Activation telegraph and Board Move visuals (lift, travel by style, landing, strike, notation); painters in `game/effect_defs/boardPieceEffects.ts`. |

State lives on the unit: the `boardPiece` component (`game/units/components/boardPiece.ts`), declared on a def with `componentSpec(BOARD_PIECE_COMPONENT, { moveset, moveAbilityId })`.

## Rules

- **Two steps.** Activate (pick a move, telegraph it, `board_piece_activated`), then play it `leadSec` later (`board_piece_moved`, the move ability casts). Whoever activates (a director, or the piece's own `boardPiece` AI tree) only picks the move.
- **Occupancy** is read from unit centres. A hostile on a cell can be captured; anything else blocks. Pending destinations of other pieces are reserved so two activations never pick one square.
- **Strike-only cells** (a ring round a bounded board) can be struck but not entered: a slider strikes from the last square before them, a leaper or pawn from where it stands (`to !== strike`).
- **Play-time re-check:** a slide stops on the first hostile that stepped into its path and strikes it, or short of anything else now in the way; a leap onto a now-taken square is called off. A piece that died or is held (`controlled`) when its move is due loses it.
- **Clocks:** activation lead and every cadence are world time (`gameTime`), so a Time Stop holds them. The move cast is the piece's own clock.
- **Determinism:** choice randomness comes only from the RNG passed in (the engine's seeded one).
- **Pieces are structures:** their defs carry `UnitTag.Structure` (never pushed or knocked back); they move only by their move ability and always end on a cell centre.
