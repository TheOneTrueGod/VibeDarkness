/**
 * The Long Walk - Chapter 3, second mission of the prison wing. From the portcullis (58_46) round by the south, through
 * the drain room and up the long lane beside the open cells (58_45) to the winch room and the door into the cell block.
 * The walls campsite unlocks after it (as after the east wall walk).
 *
 * Its one new thing: the floor and the walls. Arrow slits, pale stones that set them off and iron rings do what they do
 * to anybody, so the party can turn them on the rats that keep coming, on the husks and on the Warden. Three sets of bars
 * are in the way, each held by a winch that has to be stood at while the rats come.
 *
 * What is where, the lamps, the gates, the traps and the packs are in `castle/longWalkLayout.ts`; the numbers of the
 * traps in `card_defs/20_castle_traps/trapConstants.ts`; the Warden in `card_defs/12_enemy_warden/`. Here: who is there
 * when the party arrives, and what sets the rest off.
 *
 * The mission id is from before this part of the castle was a prison.
 */

import { chapter3Scripts } from '../../../../../storylines/worldOfDarkness/chapter3.script';
import { WARDEN_CALL_VARIABLE } from '../../../card_defs/12_enemy_warden/wardenConstants';
import { ENEMY_CELL_RAT, ENEMY_IRON_WARDEN } from '../../../constants/enemyConstants';
import type { CellArea } from '../../../game/directors/gate/gateDirector';
import type { TriggerDef, TriggerEvent } from '../../../game/triggers/triggerTypes';
import { ObjectiveType } from '../../objectiveTypes';
import type { BattleObjectiveDef } from '../../types';
import { SEGMENT_58_45_LONG_WALK_GALLERIES } from '../MapSegments/castle/58_45_long_walk_galleries';
import { SEGMENT_58_46_WEST_SALLY_PORT } from '../MapSegments/castle/58_46_west_sally_port';
import { castlePoi, defineCastleMission } from './castle/castleMission';
import { cellCentre } from './castle/castleSpawnPresets';
import { longWalkDoodads } from './castle/longWalkDoodads';
import {
    LONG_WALK_CELL_ENTERED,
    LONG_WALK_CELLS_STIR,
    LONG_WALK_CROWD_COMES,
    LONG_WALK_DRAIN_OPEN,
    LONG_WALK_DRAIN_ROOM,
    LONG_WALK_FIRST_RAT,
    LONG_WALK_LAMPS,
    LONG_WALK_LOWEST_CELL,
    LONG_WALK_RAT_CUE_AREA,
    LONG_WALK_WARDEN_CELL,
    LONG_WALK_WINCH_ROOM,
    LONG_WALK_WINCH_ROOM_ENTERED,
    LONG_WALK_WINCH_TILES,
    LONG_WALK_WINCHES,
    longWalkDirectors,
} from './castle/longWalkLayout';

export const WEST_WALL_WALK_MISSION_ID = 'west_wall_walk';
/** The last of the three winches, which opens the way out. */
export const LONG_WALK_WINCH_OBJECTIVE_ID = 'turn_winch';

const SCRIPT = chapter3Scripts.west_wall_walk;

/** The party arrives with the shut portcullis at its back: west of the entry, one block. */
const PARTY_OFFSETS: readonly (readonly [number, number])[] = [
    [-1, 0], [-1, -1], [-2, 0], [-2, -1], [-1, 1], [-2, 1], [-3, 0], [-3, -1],
];

const heroEnters = ({ col, row, cols, rows }: CellArea): TriggerEvent[] => [
    { type: 'unitEntersRegion', region: { type: 'rect', col, row, width: cols, height: rows }, unit: { owner: 'anyPlayer' } },
];

/** It runs down the lane and sees nobody: only the stone it steps on stops it. */
const FIRST_RAT = {
    ...ENEMY_CELL_RAT,
    position: cellCentre(LONG_WALK_FIRST_RAT.from),
    unitAITreeId: 'sentryPatrol',
    sentryPatrol: { waypoints: [cellCentre(LONG_WALK_FIRST_RAT.to)], exactWaypoints: true, wakeOn: [] },
};

const TRIGGERS: TriggerDef[] = [
    {
        id: 'long_walk_first_rat',
        events: heroEnters(LONG_WALK_RAT_CUE_AREA),
        actions: [
            { type: 'spawnWave', spawns: [], extraEnemySpawns: [FIRST_RAT] },
            { type: 'setBattleVariable', variable: LONG_WALK_CROWD_COMES, value: 1 },
        ],
    },
    {
        id: 'long_walk_drain',
        events: heroEnters(LONG_WALK_DRAIN_ROOM),
        actions: [{ type: 'setBattleVariable', variable: LONG_WALK_DRAIN_OPEN, value: 1 }],
    },
    {
        id: 'long_walk_lowest_cell',
        events: heroEnters(LONG_WALK_LOWEST_CELL),
        actions: [{ type: 'setBattleVariable', variable: LONG_WALK_CELL_ENTERED, value: 1 }],
    },
    {
        id: 'long_walk_winch_room',
        events: heroEnters(LONG_WALK_WINCH_ROOM),
        actions: [{ type: 'setBattleVariable', variable: LONG_WALK_WINCH_ROOM_ENTERED, value: 1 }],
    },
    ...[WARDEN_CALL_VARIABLE, LONG_WALK_WINCH_ROOM_ENTERED].map((variable): TriggerDef => ({
        id: `long_walk_cells_${variable}`,
        events: [{ type: 'everyTick' }],
        conditions: [{ type: 'battleVariableAtLeast', variable, value: 1 }],
        actions: [{ type: 'setBattleVariable', variable: LONG_WALK_CELLS_STIR, value: 1 }],
    })),
    ...Object.values(LONG_WALK_WINCHES).map(({ id, turns }): TriggerDef => ({
        id,
        events: [{ type: 'everyTick' }],
        conditions: [{ type: 'specialTilesActiveAtLeast', defId: 'Winch', groupId: id, count: 1 }],
        actions: [{ type: 'setBattleVariable', variable: turns, value: 1 }],
    })),
];

/** One after another, each with its marker at the winch that is next. */
const WINCH_OBJECTIVES: BattleObjectiveDef[] = [
    { id: 'turn_drain_winch', label: SCRIPT.objectives.turn_drain_winch, winch: LONG_WALK_WINCHES.drain },
    { id: 'turn_cell_winch', label: SCRIPT.objectives.turn_cell_winch, winch: LONG_WALK_WINCHES.cell, after: 'turn_drain_winch' },
    { id: LONG_WALK_WINCH_OBJECTIVE_ID, label: SCRIPT.objectives.turn_winch, winch: LONG_WALK_WINCHES.top, after: 'turn_cell_winch' },
].map(({ id, label, winch, after }) => ({
    id,
    label,
    objectiveType: ObjectiveType.Activate,
    toComplete: { type: 'battleVariableAtLeast', variable: winch.turns, value: 1 },
    ...(after !== undefined ? { requiresCompletedId: after } : {}),
    showObjectiveMarker: { enable: true, target: { type: 'position', ...cellCentre(winch.cell) }, showOffscreen: true },
}));

export const WEST_WALL_WALK = defineCastleMission({
    id: WEST_WALL_WALK_MISSION_ID,
    name: SCRIPT.name,
    description: SCRIPT.description,
    preMissionStory: SCRIPT.preMissionStory,
    rooms: [SEGMENT_58_45_LONG_WALK_GALLERIES.id, SEGMENT_58_46_WEST_SALLY_PORT.id],
    entry: castlePoi(SEGMENT_58_46_WEST_SALLY_PORT, '58_46_entry_east'),
    partySpawnOffsets: PARTY_OFFSETS,
    exit: castlePoi(SEGMENT_58_45_LONG_WALK_GALLERIES, '58_45_exit_east'),
    exitLabel: SCRIPT.objectives.reach_exit,
    exitAfterObjective: LONG_WALK_WINCH_OBJECTIVE_ID,
    objectives: WINCH_OBJECTIVES,
    spawnPreset: 'castle_scripted',
    placedEnemies: [{ position: cellCentre(LONG_WALK_WARDEN_CELL), template: ENEMY_IRON_WARDEN }],
    wallCrystals: false,
    specialTiles: [...LONG_WALK_LAMPS, ...LONG_WALK_WINCH_TILES],
    doodads: longWalkDoodads(),
    directors: longWalkDirectors(),
    triggers: TRIGGERS,
});
