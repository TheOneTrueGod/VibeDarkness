/**
 * Every director a mission may declare (`MissionBattleConfig.directors`), and the built-in director types.
 * Add a new director type here: its config to `DirectorConfig`, its def to `BUILTIN_DIRECTOR_TYPES`.
 */

import { ARENA_FIRE_DIRECTOR, type ArenaFireDirectorConfig } from './arenaFire/arenaFireDirector';
import { CELL_RELEASE_DIRECTOR, type CellReleaseDirectorConfig } from './cellRelease/cellReleaseDirector';
import { CHESS_BOARD_DIRECTOR, type ChessBoardDirectorConfig } from './chessBoard/chessBoardDirector';
import { CLOSING_AREA_DIRECTOR, type ClosingAreaDirectorConfig } from './closingArea/closingAreaDirector';
import { CRYSTAL_AMBUSH_DIRECTOR, type CrystalAmbushDirectorConfig } from './courtCrystals/crystalAmbushDirector';
import { CRYSTAL_PATTERN_DIRECTOR, type CrystalPatternDirectorConfig } from './courtCrystals/crystalPatternDirector';
import type { DirectorDef } from './directorTypes';
import { GATE_DIRECTOR, type GateDirectorConfig } from './gate/gateDirector';
import {
    ORDERED_ACTIVATION_DIRECTOR,
    type OrderedActivationDirectorConfig,
} from './orderedActivation/orderedActivationDirector';
import { RESPAWNER_DIRECTOR, type RespawnerDirectorConfig } from './respawner/respawnerDirector';
import { SLOW_SECTION_DIRECTOR, type SlowSectionDirectorConfig } from './slowSection/slowSectionDirector';

export type DirectorConfig =
    | ChessBoardDirectorConfig
    | OrderedActivationDirectorConfig
    | RespawnerDirectorConfig
    | CrystalPatternDirectorConfig
    | CrystalAmbushDirectorConfig
    | ClosingAreaDirectorConfig
    | ArenaFireDirectorConfig
    | SlowSectionDirectorConfig
    | GateDirectorConfig
    | CellReleaseDirectorConfig;

/** Importing this list is what registers the built-in types (`defineDirectorType` runs at module load). */
export const BUILTIN_DIRECTOR_TYPES: readonly DirectorDef<any, any>[] = [
    CHESS_BOARD_DIRECTOR,
    ORDERED_ACTIVATION_DIRECTOR,
    RESPAWNER_DIRECTOR,
    CRYSTAL_PATTERN_DIRECTOR,
    CRYSTAL_AMBUSH_DIRECTOR,
    CLOSING_AREA_DIRECTOR,
    ARENA_FIRE_DIRECTOR,
    SLOW_SECTION_DIRECTOR,
    GATE_DIRECTOR,
    CELL_RELEASE_DIRECTOR,
];
