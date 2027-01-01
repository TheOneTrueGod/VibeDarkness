# Board pieces (`game/boardPieces/`)

Units that move square to square like chess pieces: the Great Hall's chess army is the first user. Rules are data (movesets), so a new grid-moving enemy is a moveset entry plus a unit def, not new code. Design record: `docs/plans/chess-board-great-hall.md`.

| File | Owns |
|------|------|
| `boardTypes.ts` | `BoardCell`, `BoardMovesetDef`, `BoardMovePlan` (`from`, `to`, `strike?`, `path`, `notation`), `BoardBounds`, `BoardTravelStyle`. No engine imports. |
| `boardMovesets.ts` | `BOARD_MOVESETS`: the chess presets (vectors, slide limit, leaps, pawn rules, travel look, AI weights). |
| `boardView.ts` | `BoardView` (squares, strike-only cells, occupancy, hostiles) and `buildBoardView`; `boundedBoardRules` for a board with a strike ring round it. |
| `boardMoves.ts` | `generateBoardMoves` (chess-legal moves and captures), `revalidateBoardMove` (re-check at play time), notation. |
| `boardMoveChoice.ts` | `chooseBoardMove` (capture first, else advance with a threat bonus and seeded jitter) and `pickBoardActivations` for directors (captures, opening book, quiet moves; reserved squares). |
| `boardOpenings.ts` | `CHESS_OPENINGS` (Black's moves of a few openings) and `resolveOpeningMove`. |
| `boardPieceSnapshot.ts` | `boardPieceSnapshot(unit)`: a live unit as the move generator sees it. |
| `boardPieceActivation.ts` | `activateBoardPiece`: the one entry point that drives a piece (telegraph now, play `leadSec` world seconds later). `isBoardPieceBusy`. |
| `boardPieceHooks.ts` | The `boardPiece` component tick: plays due moves by casting the def's `moveAbilityId` with `activeMove` set. |
| `boardLastStand.ts` | `BoardLastStandDef` runtime: a lethal-damage guard (`registerLethalDamageGuard` in `units/unitDamage.ts`) leaves the piece on 1 HP; while another piece of its side stands it castles (swaps squares, heals, the other pays) as often as it is defeated, and once alone it departs by air (`units/departure.ts`). Run from the component tick; works with or without a director. The king's is `CHESS_KING_LAST_STAND`. |
| `boardPromotion.ts` | `promotesTo` on a piece's `boardPiece` options: on the last row of its board it becomes that unit in place (`units/transformUnit.ts`), with full health, whether it stepped or was pushed there. Pawns become queens. Run from the component tick; an open map has no last row. |
| `boardPieceVfx.ts` | Activation telegraph and Board Move visuals (lift, travel by style, landing, strike, notation); painters in `game/effect_defs/boardPieceEffects.ts`. |

State lives on the unit: the `boardPiece` component (`game/units/components/boardPiece.ts`), declared on a def with `componentSpec(BOARD_PIECE_COMPONENT, { moveset, moveAbilityId })`.

## Rules

- **Two steps.** Activate (pick a move, telegraph it, `board_piece_activated`), then play it `leadSec` later (`board_piece_moved`, the move ability casts). Whoever activates (a director, or the piece's own `boardPiece` AI tree) only picks the move.
- **Occupancy** is read from unit centres (`claimedCell`). A hostile on a cell can be captured; anything else blocks. Pending destinations of other pieces are reserved so two activations never pick one square. A piece playing its move counts as standing on the square it is on its way to.
- **Strike-only cells** (a ring round a bounded board) can be struck but not entered: a slider strikes from the last square before them, a leaper or pawn from where it stands (`to !== strike`).
- **Play-time re-check:** a slide stops on the first hostile that stepped into its path and strikes it, or short of anything else now in the way; a leap onto a now-taken square is called off. A piece that died or is held loses it.
- **Clocks:** activation lead and every cadence are world time (`gameTime`), so a Time Stop holds them. The move cast is the piece's own clock.
- **Determinism:** choice randomness comes only from the RNG passed in (the engine's seeded one).
- **Pieces are grid-bound** (`UnitTag.GridBound`, rules in `game/units/gridBound.ts`, not specific to boards): always on a cell centre. A knockback moves one whole squares in one of 8 directions; blocked by a unit, rock or its board's edge it stops a square short and both sides take `GRID_BUMP_DAMAGE`. A flight (Force Push) comes down on the nearest free square. Nudges and grabs do nothing. `boardPiece.ts` tells those rules where the board ends and which square a moving piece has claimed.
- **Held pieces:** one that is stunned, pushed or flung (`Unit.isFreeToAct` is false) loses the move it is showing (`cancelBoardPieceActivation` takes the marks down) and counts as busy until it is over. Mid-move, the cast is interrupted and it stands on the nearest square of its path, or the nearest free one. A shove too short for a square holds nothing.
