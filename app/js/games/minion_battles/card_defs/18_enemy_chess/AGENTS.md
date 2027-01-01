# Chess enemy family (group 18)

The Great Hall's chess army: enemy board pieces that move square to square like chess pieces. Design record: `docs/plans/chess-board-great-hall.md`.

- **Rules engine** (movesets, move generation and choice, the activation entry point, the telegraph and move visuals): `game/boardPieces/` (see its `AGENTS.md`). Piece state is the `boardPiece` unit component (`game/units/components/boardPiece.ts`).
- **This folder** holds the content side: `chessConstants.ts` (ids, strike damage and knockback, the Board Move timeline, `BOARD_TRAVEL_LOOKS`: how each `BoardTravelStyle` moves) and the abilities.
- **Board Move (`1801`)** plays one move: lift, travel (`CastBehaviours.KinematicTravel`, never knockback: pieces are structures), land, strike, settle. The battle runs on meanwhile (no Time Stop), so a hero can still step off the struck square. It reads the plan from `boardPieceStateOf(caster).activeMove` (else its two pixel targets: landing, struck cell) and is cast only by the `boardPiece` component (`grantAbilityUses` + `executeUnitAbility`); its `aiSettings.canUse` is always false so AI choice never picks it.
- A new kind of piece is a moveset entry plus a unit def; a new travel look is a `BoardTravelStyle` plus a `BOARD_TRAVEL_LOOKS` entry and its visuals in `boardPieceVfx.ts`.
