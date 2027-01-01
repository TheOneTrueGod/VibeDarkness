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
import { EDGE_VOLLEYS_DIRECTOR, type EdgeVolleysDirectorConfig } from './edgeVolleys/edgeVolleysDirector';
import { FLOOR_TRIGGERS_DIRECTOR, type FloorTriggersDirectorConfig } from './floorTriggers/floorTriggersDirector';
import { GATE_DIRECTOR, type GateDirectorConfig } from './gate/gateDirector';
import { LIGHT_PATH_DIRECTOR, type LightPathDirectorConfig } from './lightPath/lightPathDirector';
import { NIGHTFALL_DIRECTOR, type NightfallDirectorConfig } from './nightfall/nightfallDirector';
import {
    ORDERED_ACTIVATION_DIRECTOR,
    type OrderedActivationDirectorConfig,
} from './orderedActivation/orderedActivationDirector';
import { PACKS_DIRECTOR, type PacksDirectorConfig } from './packs/packsDirector';
import { RESPAWNER_DIRECTOR, type RespawnerDirectorConfig } from './respawner/respawnerDirector';
import { ROUNDS_DIRECTOR, type RoundsDirectorConfig } from './rounds/roundsDirector';
import { SHELTER_STRIKE_DIRECTOR, type ShelterStrikeDirectorConfig } from './shelterStrike/shelterStrikeDirector';
import { SLOW_SECTION_DIRECTOR, type SlowSectionDirectorConfig } from './slowSection/slowSectionDirector';
import { WALL_TRAPS_DIRECTOR, type WallTrapsDirectorConfig } from './wallTraps/wallTrapsDirector';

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
    | CellReleaseDirectorConfig
    | FloorTriggersDirectorConfig
    | WallTrapsDirectorConfig
    | PacksDirectorConfig
    | ShelterStrikeDirectorConfig
    | RoundsDirectorConfig
    | NightfallDirectorConfig
    | EdgeVolleysDirectorConfig
    | LightPathDirectorConfig;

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
    FLOOR_TRIGGERS_DIRECTOR,
    WALL_TRAPS_DIRECTOR,
    PACKS_DIRECTOR,
    SHELTER_STRIKE_DIRECTOR,
    ROUNDS_DIRECTOR,
    NIGHTFALL_DIRECTOR,
    EDGE_VOLLEYS_DIRECTOR,
    LIGHT_PATH_DIRECTOR,
];
