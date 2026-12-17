/**
 * Every director a mission may declare (`MissionBattleConfig.directors`), and the built-in director types.
 * Add a new director type here: its config to `DirectorConfig`, its def to `BUILTIN_DIRECTOR_TYPES`.
 */

import { CHESS_BOARD_DIRECTOR, type ChessBoardDirectorConfig } from './chessBoard/chessBoardDirector';
import type { DirectorDef } from './directorTypes';

export type DirectorConfig = ChessBoardDirectorConfig;

/** Importing this list is what registers the built-in types (`defineDirectorType` runs at module load). */
export const BUILTIN_DIRECTOR_TYPES: readonly DirectorDef<any, any>[] = [CHESS_BOARD_DIRECTOR];
