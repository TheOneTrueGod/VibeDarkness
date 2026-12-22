/**
 * Every director a mission may declare (`MissionBattleConfig.directors`), and the built-in director types.
 * Add a new director type here: its config to `DirectorConfig`, its def to `BUILTIN_DIRECTOR_TYPES`.
 */

import { CHESS_BOARD_DIRECTOR, type ChessBoardDirectorConfig } from './chessBoard/chessBoardDirector';
import { CRYSTAL_AMBUSH_DIRECTOR, type CrystalAmbushDirectorConfig } from './courtCrystals/crystalAmbushDirector';
import { CRYSTAL_PATTERN_DIRECTOR, type CrystalPatternDirectorConfig } from './courtCrystals/crystalPatternDirector';
import type { DirectorDef } from './directorTypes';
import {
    ORDERED_ACTIVATION_DIRECTOR,
    type OrderedActivationDirectorConfig,
} from './orderedActivation/orderedActivationDirector';
import { RESPAWNER_DIRECTOR, type RespawnerDirectorConfig } from './respawner/respawnerDirector';

export type DirectorConfig =
    | ChessBoardDirectorConfig
    | OrderedActivationDirectorConfig
    | RespawnerDirectorConfig
    | CrystalPatternDirectorConfig
    | CrystalAmbushDirectorConfig;

/** Importing this list is what registers the built-in types (`defineDirectorType` runs at module load). */
export const BUILTIN_DIRECTOR_TYPES: readonly DirectorDef<any, any>[] = [
    CHESS_BOARD_DIRECTOR,
    ORDERED_ACTIVATION_DIRECTOR,
    RESPAWNER_DIRECTOR,
    CRYSTAL_PATTERN_DIRECTOR,
    CRYSTAL_AMBUSH_DIRECTOR,
];
