# The Great Hall: the sentient chessboard

Set-piece battle for mission `015_great_hall`: the party enters a walled checkerboard room (segment `61_45_chasm_bridge`) from the south; a black chess army of 16 enemy pieces holds the north ranks. Win by clearing the board (every piece dead).

## Rules

- Every `moveIntervalSec` (default 1 s, world time) the **Chess Board director** activates `piecesPerActivation` (default 1) pieces. An activated piece telegraphs its move for `activationLeadSec` (default 0.3 s, world time), then plays it: it lands and strikes 0.3 s later.
- A move is chess-legal for the piece. If a piece has a line onto a hostile (a hero), it captures: it moves onto the hero's square and **strikes** it (4 damage, knockback). Otherwise it repositions: opening-book moves first (Sicilian Dragon, King's Indian, ...), then "closer to the heroes" heuristics.
- The battle runs on while a piece plays its move. (Until 2027-01-01 time stopped for everything except that piece; removed because the constant pauses got in the way.)
- A pawn that reaches the last row becomes a queen with full health (`boardPromotion.ts`).
- Pieces always stand on a cell centre (`UnitTag.GridBound`). A push moves them whole squares, and a blocked one stops short while both take bump damage; Force Push drops them on the nearest free square; a stun or push cancels the move they are showing. Rook, queen and king resist one tier of knockback. (First version: `UnitTag.Structure`, never moved by force.)
- Without a director (a piece placed in any other mission), each piece's own `boardPiece` AI tree activates it every few seconds with the same move rules on the open map.

## Engine pieces (reusable)

| Piece | Where | Owner |
|---|---|---|
| Board types, movesets (chess presets as data), board view, move generation, move choice, opening books | `game/boardPieces/` | orchestrator (done) |
| `boardPiece` unit component (pending move, active move, hasMoved, forward, directorId, nextSoloAt) | `game/units/components/boardPiece.ts` | orchestrator (done) |
| `activateBoardPiece(engine, unit, plan, leadSec, bounds?)`: the one entry point; emits `board_piece_activated`, calls `spawnBoardPieceActivationVfx` | `game/boardPieces/boardPieceActivation.ts` | orchestrator (done) |
| Component tick: plays a due move by casting `options.moveAbilityId` with `boardMoveTargets(plan)` = `[landing cell centre, struck cell centre]` (pixel targets) and `state.activeMove = plan`; emits `board_piece_moved` | `game/boardPieces/boardPieceHooks.ts` | orchestrator (done) |
| Activation telegraph VFX | `game/boardPieces/boardPieceVfx.ts` | Board Move agent |
| Board Move ability `1801` (group `EnemyChess = 18`, folder `card_defs/18_enemy_chess/`): lift, travel by `moveset.travel` (`step`/`slide`/`leap`/`glide`), land, strike; reusable CastBehaviours for kinematic grid travel and a time-stop window (the latter no longer used here) | `card_defs/18_enemy_chess/`, `abilities/CastBehaviours/` | Board Move agent |
| Six unit defs (`chess_pawn`, `chess_knight`, `chess_bishop`, `chess_rook`, `chess_queen`, `chess_king`), `UnitTag.BoardPiece`, art, spawn templates, `boardPiece` fallback AI tree, AbilityTest scenario | `game/units/...`, `constants/enemyConstants.ts`, `assets/characters/chess/` | Units agent |
| Directors: `DirectorManager` on `GameState` (ticked, serialized), mission `directors` config, `chessBoard` director type | `game/directors/` | Director agent |
| Room terrain, chessboard doodads, dark crystal lights, mission | segment `61_45`, `game/doodads/`, `015_great_hall.ts` | Map agent, then orchestrator |

## Plan shape

`BoardMovePlan { from, to, strike?, path, notation }`: `to` is where the piece ends; `strike` the cell it hits (a capture); `path` the squares passed (excluding `from`, including `to`; just `[to]` for a leap). A hostile on a strike-only cell (the moat ring) is struck from the last square before it (or in place for leapers/pawns): then `to !== strike`.

## Clocks

Director cadence, activation lead and the fallback cadence are world time (`engine.gameTime`): a Time Stop holds them. The Board Move cast runs on the piece's local clock.
