/**
 * The Intake - Chapter 3, first mission of the prison wing. From the barracks lane up through the bunkhouse and the
 * counting square (60_46), where the first Iron Warden chains somebody, and west through the intake hall (59_46), where
 * a second one stands at the winch and his cells open two at a time, to the portcullis.
 *
 * What is where, the lights, the gates and the cells are in `castle/intakeLayout.ts`; the Warden in
 * `card_defs/12_enemy_warden/`. Here: who is there when the party arrives, and what moves the gates.
 *
 * The mission id is from before this part of the castle was a prison.
 */

import { chapter3Scripts } from '../../../../../storylines/worldOfDarkness/chapter3.script';
import { ENEMY_HUSK, ENEMY_IRON_WARDEN } from '../../../constants/enemyConstants';
import type { CellArea } from '../../../game/directors/gate/gateDirector';
import type { TriggerAction, TriggerCondition, TriggerDef, TriggerEvent, TriggerRegion } from '../../../game/triggers/triggerTypes';
import { UnitTag } from '../../../game/units/unitTag';
import { ObjectiveType } from '../../objectiveTypes';
import type { ShowObjectiveMarker } from '../../types';
import { SEGMENT_59_46_INTAKE_HALL } from '../MapSegments/castle/59_46_intake_hall';
import { SEGMENT_60_46_COUNTING_SQUARE } from '../MapSegments/castle/60_46_counting_square';
import { castlePoi, defineCastleMission, type CastlePlacedEnemySpec } from './castle/castleMission';
import { cellCentre } from './castle/castleSpawnPresets';
import { intakeDoodads } from './castle/intakeDoodads';
import {
    BUNKHOUSE_HUSK_CELLS,
    BUNKHOUSE_HUSK_ROUND_COLUMNS,
    FIRST_WARDEN_CELL,
    INTAKE_BUNKHOUSE_AREA,
    INTAKE_CRYSTALS,
    INTAKE_DONE,
    INTAKE_ENTRY_OPEN,
    INTAKE_HALL_AREA,
    INTAKE_HALL_ENTERED,
    INTAKE_HALL_OPEN,
    INTAKE_HALL_ROOM,
    INTAKE_SQUARE_AREA,
    INTAKE_SQUARE_ROOM,
    intakeDirectors,
    intakeRats,
    SECOND_WARDEN_CELL,
} from './castle/intakeLayout';

export const BARRACKS_WING_MISSION_ID = 'barracks_wing';
/** The Warden of the counting square, then the one at the winch. */
export const INTAKE_SQUARE_WARDEN_OBJECTIVE_ID = 'defeat_warden_square';
export const INTAKE_WINCH_WARDEN_OBJECTIVE_ID = 'defeat_warden_winch';

const TRIGGER_ENTRY_SHUTS = 'intake_shut_entry';
const TRIGGER_PORTCULLIS_OPENS = 'intake_open_portcullis';

const SCRIPT = chapter3Scripts.barracks_wing;

/** Seconds over which a room's crystals come on. */
const LIGHTS_SECONDS = 0.8;

const PLACED_ENEMIES: CastlePlacedEnemySpec[] = [
    // They walk up and down the whole bunkhouse and only wake when they are touched or hurt (`sentryWakeOn` of a husk).
    ...BUNKHOUSE_HUSK_CELLS.map((cell) => ({
        position: cellCentre(cell),
        template: {
            ...ENEMY_HUSK,
            unitAITreeId: 'sentryPatrol',
            sentryPatrol: { waypoints: BUNKHOUSE_HUSK_ROUND_COLUMNS.map((col) => cellCentre({ ...cell, col })), startAtSpawn: false },
        },
    })),
    // The objective points at the first from the start, and at the second once the first is down.
    { position: cellCentre(FIRST_WARDEN_CELL), template: { ...ENEMY_IRON_WARDEN, unitTags: [UnitTag.ObjectiveTarget] } },
    { position: cellCentre(SECOND_WARDEN_CELL), template: ENEMY_IRON_WARDEN },
];

const regionOf = ({ col, row, cols, rows }: CellArea): Extract<TriggerRegion, { type: 'rect' }> => ({
    type: 'rect',
    col,
    row,
    width: cols,
    height: rows,
});

const heroEnters = (area: CellArea): TriggerEvent[] => [
    { type: 'unitEntersRegion', region: regionOf(area), unit: { owner: 'anyPlayer' } },
];

/** At least this many Wardens have fallen, whichever of the two went first. */
const wardensDown = (count: number): TriggerCondition => ({
    type: 'not',
    condition: { type: 'aliveUnitCount', characterId: ENEMY_IRON_WARDEN.characterId, minCount: 3 - count },
});

/** Every wall crystal of a room comes on, one after another. */
const lightUp = (room: CellArea): TriggerAction => ({
    type: 'wakeSpecialTiles',
    defId: 'WallCrystal',
    region: regionOf(room),
    flickerSeconds: LIGHTS_SECONDS,
});

const TRIGGERS: TriggerDef[] = [
    {
        id: TRIGGER_ENTRY_SHUTS,
        events: heroEnters(INTAKE_BUNKHOUSE_AREA),
        actions: [{ type: 'setBattleVariable', variable: INTAKE_ENTRY_OPEN, value: 0 }],
    },
    {
        id: 'intake_light_square',
        events: heroEnters(INTAKE_SQUARE_AREA),
        actions: [lightUp(INTAKE_SQUARE_ROOM)],
    },
    {
        id: 'intake_open_hall',
        events: [{ type: 'everyTick' }],
        conditions: [wardensDown(1)],
        actions: [
            { type: 'setBattleVariable', variable: INTAKE_HALL_OPEN, value: 1 },
            lightUp(INTAKE_HALL_ROOM),
            // Only the one at the winch is left: from here on the objective points at him.
            { type: 'addUnitTag', units: { characterId: ENEMY_IRON_WARDEN.characterId }, tag: UnitTag.ObjectiveTarget },
        ],
    },
    {
        id: 'intake_enter_hall',
        events: heroEnters(INTAKE_HALL_AREA),
        actions: [{ type: 'setBattleVariable', variable: INTAKE_HALL_ENTERED, value: 1 }],
    },
    {
        id: TRIGGER_PORTCULLIS_OPENS,
        events: [{ type: 'everyTick' }],
        conditions: [wardensDown(2)],
        actions: [{ type: 'setBattleVariable', variable: INTAKE_DONE, value: 1 }],
    },
];

const WARDEN_MARKER: ShowObjectiveMarker = {
    enable: true,
    target: { type: 'unitTag', tag: UnitTag.ObjectiveTarget },
    showOffscreen: true,
};

export const BARRACKS_WING = defineCastleMission({
    id: BARRACKS_WING_MISSION_ID,
    name: SCRIPT.name,
    description: SCRIPT.description,
    preMissionStory: SCRIPT.preMissionStory,
    rooms: [SEGMENT_59_46_INTAKE_HALL.id, SEGMENT_60_46_COUNTING_SQUARE.id],
    entry: castlePoi(SEGMENT_60_46_COUNTING_SQUARE, '60_46_entry_south'),
    exit: castlePoi(SEGMENT_59_46_INTAKE_HALL, '59_46_exit_west'),
    exitLabel: SCRIPT.objectives.reach_exit,
    exitAfterObjective: INTAKE_WINCH_WARDEN_OBJECTIVE_ID,
    objectives: [
        {
            id: INTAKE_SQUARE_WARDEN_OBJECTIVE_ID,
            objectiveType: ObjectiveType.KillTarget,
            label: SCRIPT.objectives.defeat_warden_square,
            toComplete: { type: 'battleVariableAtLeast', variable: INTAKE_HALL_OPEN, value: 1 },
            showObjectiveMarker: WARDEN_MARKER,
        },
        {
            id: INTAKE_WINCH_WARDEN_OBJECTIVE_ID,
            objectiveType: ObjectiveType.KillTarget,
            label: SCRIPT.objectives.defeat_warden_winch,
            requiresCompletedId: INTAKE_SQUARE_WARDEN_OBJECTIVE_ID,
            toComplete: { type: 'battleVariableAtLeast', variable: INTAKE_DONE, value: 1 },
            showObjectiveMarker: WARDEN_MARKER,
        },
    ],
    spawnPreset: 'castle_scripted',
    placedEnemies: PLACED_ENEMIES,
    wallCrystals: false,
    specialTiles: INTAKE_CRYSTALS,
    doodads: intakeDoodads(),
    directors: intakeDirectors(),
    triggers: TRIGGERS,
    levelEvents: [intakeRats({ afterTrigger: TRIGGER_ENTRY_SHUTS, untilTrigger: TRIGGER_PORTCULLIS_OPENS })],
    initialBattleVariables: { [INTAKE_ENTRY_OPEN]: 1 },
});
