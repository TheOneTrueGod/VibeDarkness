/**
 * Character art URLs, keyed by sprite key. The one place unit art is imported.
 *
 * - `UnitDefEntry.sprite` points at one of these (Bestiary, timeline icons).
 * - `UnitDefEntry.characterSpriteKey` names one of these keys for the in-battle texture; several
 *   defs may share a key (e.g. `displacer_clone` reuses `displacer_spirit`).
 * - `AssetRegistry` preloads a texture per entry, so adding art here is the only wiring needed.
 */

import slime from '../../../assets/characters/slime.svg';
import wolfHead from '../../../assets/characters/dark_animals/wolf-head.svg';
import wolfHowl from '../../../assets/characters/dark_animals/wolf-howl.svg';
import boar from '../../../assets/characters/dark_animals/boar.svg';
import swarmling from '../../../assets/characters/dark_animals/swarmling.svg';
import swarmNest from '../../../assets/characters/dark_animals/swarm_nest.svg';
import displacerSpirit from '../../../assets/characters/dark_animals/displacer_spirit.svg';
import raven from '../../../assets/characters/dark_animals/raven.svg';
import thornbinder from '../../../assets/characters/thornbinder.svg';
import lanternite from '../../../assets/characters/lanternite.svg';
import lanterniteNest from '../../../assets/characters/lanternite_nest.svg';
import curlingVines from '../../../assets/characters/curling_vines.svg';
import dog from '../../../assets/characters/dog.png';
import husk from '../../../assets/characters/husk.svg';
import ironWarden from '../../../assets/characters/iron_warden.svg';
import headWarden from '../../../assets/characters/head_warden.svg';
import courtMagician from '../../../assets/characters/court_magician.svg';
import courtCrystal from '../../../assets/characters/court_crystal.svg';
import jailor from '../../../assets/characters/jailor.svg';
import cellRat from '../../../assets/characters/cell_rat.svg';
import gaolStake from '../../../assets/characters/gaol_stake.svg';
import fallenKing from '../../../assets/characters/fallen_king.svg';
import kingsGhost from '../../../assets/characters/kings_ghost.svg';
import chessPawn from '../../../assets/characters/chess/pawn.svg';
import chessKnight from '../../../assets/characters/chess/knight.svg';
import chessBishop from '../../../assets/characters/chess/bishop.svg';
import chessRook from '../../../assets/characters/chess/rook.svg';
import chessQueen from '../../../assets/characters/chess/queen.svg';
import chessKing from '../../../assets/characters/chess/king.svg';

export const UNIT_SPRITE_URLS = {
    slime,
    dark_wolf: wolfHead,
    alpha_wolf: wolfHowl,
    boar,
    swarmling,
    swarm_nest: swarmNest,
    displacer_spirit: displacerSpirit,
    raven,
    thornbinder,
    lanternite,
    lanternite_nest: lanterniteNest,
    curling_vines: curlingVines,
    dog,
    husk,
    iron_warden: ironWarden,
    head_warden: headWarden,
    court_magician: courtMagician,
    court_crystal: courtCrystal,
    jailor,
    cell_rat: cellRat,
    gaol_stake: gaolStake,
    fallen_king: fallenKing,
    kings_ghost: kingsGhost,
    chess_pawn: chessPawn,
    chess_knight: chessKnight,
    chess_bishop: chessBishop,
    chess_rook: chessRook,
    chess_queen: chessQueen,
    chess_king: chessKing,
} as const;

export type UnitSpriteKey = keyof typeof UNIT_SPRITE_URLS;
