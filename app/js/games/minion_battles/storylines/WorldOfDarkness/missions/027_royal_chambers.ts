/**
 * Lights Out - Chapter 3, third mission of the prison wing. In from the Long Walk to the southern half of the cell block
 * (59-60 x 45) and along the corridor round the yard, where the Jailor walks behind his bars and rings a bell that puts
 * out every lamp but two, to the winch in the keeper's office. That brings the Head Warden. Then back to the yard gate,
 * which the Jailor opens himself: the fight with him is the next mission.
 *
 * What is where, the lamps, the gates, the bell and the husks are in `castle/lightsOutLayout.ts`; the Wardens in
 * `card_defs/12_enemy_warden/`; the bell's numbers in `card_defs/20_castle_traps/bellConstants.ts`. Here: who is there
 * when the party arrives, what sets things off, and the ending.
 *
 * The mission id is from before this part of the castle was a prison.
 */

import { chapter3Scripts, LISTENING_ROOM_ECHOES } from '../../../../../storylines/worldOfDarkness/chapter3.script';
import { HEAD_WARDEN_CHARACTER_ID, WARDEN_NO_CHAINS_VARIABLE } from '../../../card_defs/12_enemy_warden/wardenConstants';
import {
    ENEMY_HEAD_WARDEN,
    ENEMY_HUSK,
    ENEMY_IRON_WARDEN,
    ENEMY_JAILOR_ON_ROUNDS,
} from '../../../constants/enemyConstants';
import type { CellArea } from '../../../game/directors/gate/gateDirector';
import type { TriggerCondition, TriggerDef, TriggerEvent } from '../../../game/triggers/triggerTypes';
import { UnitTag } from '../../../game/units/unitTag';
import { CELL_SIZE } from '../../../terrain/TerrainGrid';
import { ObjectiveType } from '../../objectiveTypes';
import { GAOL_LAMP_TILE_DEFAULTS, WINCH_TILE_DEFAULTS } from '../../specialTileDefs';
import { MISSION_MAP_DISABLED, type VictoryCondition } from '../../types';
import { SEGMENT_59_45_CELL_BLOCK_SOUTHWEST } from '../MapSegments/castle/59_45_cell_block_southwest';
import { SEGMENT_60_45_CELL_BLOCK_SOUTHEAST } from '../MapSegments/castle/60_45_cell_block_southeast';
import { CASTLE_EXIT_OBJECTIVE_ID, castlePoi, defineCastleMission, type CastlePlacedEnemySpec } from './castle/castleMission';
import { cellCentre } from './castle/castleSpawnPresets';
import { lightsOutDoodads } from './castle/lightsOutDoodads';
import {
    HEAD_WARDEN_CELL,
    JAILOR_START_CELL,
    LIGHTS_OUT_AMBIENT_LIGHT,
    LIGHTS_OUT_AT_GATE,
    LIGHTS_OUT_BELL_RUNG,
    LIGHTS_OUT_BELL_STARTED,
    LIGHTS_OUT_FIRST_WINDOW_AREA,
    LIGHTS_OUT_GATE_OPEN,
    LIGHTS_OUT_HUSKS_COME,
    LIGHTS_OUT_INITIAL_VARIABLES,
    LIGHTS_OUT_LAMPS,
    LIGHTS_OUT_LANDED,
    LIGHTS_OUT_LAST_BELL_RUNG,
    LIGHTS_OUT_OVER,
    LIGHTS_OUT_PARTY_OFFSETS,
    LIGHTS_OUT_SOUTH_CORRIDOR,
    LIGHTS_OUT_WARDEN_CELL,
    LIGHTS_OUT_WATCHING,
    LIGHTS_OUT_WINCH,
    LIGHTS_OUT_WINCH_CELL,
    LIGHTS_OUT_WINCH_TURNED,
    LISTENING_CHAIR_AREA,
    LISTENING_CHAIR_CELL,
    lightsOutDirectors,
    lightsOutTerrain,
    SLEEPING_HUSK_CELLS,
} from './castle/lightsOutLayout';

export const ROYAL_CHAMBERS_MISSION_ID = 'royal_chambers';
export const LIGHTS_OUT_WINCH_OBJECTIVE_ID = 'turn_winch';
export const LIGHTS_OUT_HEAD_WARDEN_OBJECTIVE_ID = 'defeat_head_warden';

const SCRIPT = chapter3Scripts.royal_chambers;

/** Battle variables only the triggers below use: a hero has come to the chair, scenes played there, the mission may end. */
const AT_THE_CHAIR = 'lights_out_at_the_chair';
const ECHOES_PLAYED = 'lights_out_echoes_played';
const ENDING_DONE = 'lights_out_ending_done';

/** When the Head Warden falls every lamp flares up: how far, how long, and in what colour. No husk is left after it. */
const LAST_LIGHT = { radiusPx: 7 * CELL_SIZE, durationSeconds: 1.2, color: 0xffc26b } as const;
/** World seconds between the two scenes at the chair: hardly any, so that they are still in the room. */
const NEXT_ECHO_SECONDS = 0.5;
/** World seconds from the moment the yard gate begins to open (it takes 1.2) to the end of the mission. */
const GATE_TO_VICTORY_SECONDS = 2.7;
/** Should nobody have opened the gate for them by then, it opens by itself. */
const GATE_AT_LAST_SECONDS = 14;

const PLACED_ENEMIES: CastlePlacedEnemySpec[] = [
    { position: cellCentre(JAILOR_START_CELL), template: ENEMY_JAILOR_ON_ROUNDS },
    { position: cellCentre(LIGHTS_OUT_WARDEN_CELL), template: ENEMY_IRON_WARDEN },
    // Asleep by their beds: they only wake when they are touched or hurt (`sentryWakeOn` of a husk).
    ...SLEEPING_HUSK_CELLS.flatMap(({ at }) => at).map((cell) => ({
        position: cellCentre(cell),
        template: { ...ENEMY_HUSK, unitAITreeId: 'sentryPatrol', sentryPatrol: { waypoints: [cellCentre(cell)] } },
    })),
];

const heroEnters = ({ col, row, cols, rows }: CellArea): TriggerEvent[] => [
    { type: 'unitEntersRegion', region: { type: 'rect', col, row, width: cols, height: rows }, unit: { owner: 'anyPlayer' } },
];
const isSet = (variable: string): VictoryCondition => ({ type: 'battleVariableAtLeast', variable, value: 1 });
const not = (condition: TriggerCondition): TriggerCondition => ({ type: 'not', condition });
const set = (variable: string, value = 1) => ({ type: 'setBattleVariable' as const, variable, value });
const every: TriggerEvent[] = [{ type: 'everyTick' }];

const WINCH_TURNED: VictoryCondition = { type: 'specialTilesActiveAtLeast', defId: WINCH_TILE_DEFAULTS.defId, count: 1 };
const HEAD_WARDEN_COMES = 'lights_out_winch';
const AT_THE_GATE = 'lights_out_at_gate';
const GATE_OPENS = 'lights_out_gate_opens';
const FIRST_ECHO = 'lights_out_first_echo';

/** A scene stops time: not while the dark is on its way to somebody, nor with a Warden about. */
const NOBODY_IN_DANGER: TriggerCondition[] = [
    not(isSet(WARDEN_NO_CHAINS_VARIABLE)),
    not({ type: 'aliveUnitCount', characterId: ENEMY_IRON_WARDEN.characterId, minCount: 1 }),
    not({ type: 'aliveUnitCount', characterId: HEAD_WARDEN_CHARACTER_ID, minCount: 1 }),
];
const nextEcho = {
    type: 'playEcho' as const,
    echoes: LISTENING_ROOM_ECHOES,
    counterVariable: ECHOES_PLAYED,
    at: cellCentre(LISTENING_CHAIR_CELL),
};

const TRIGGERS: TriggerDef[] = [
    {
        id: 'lights_out_first_bell',
        events: heroEnters(LIGHTS_OUT_FIRST_WINDOW_AREA),
        actions: [set(LIGHTS_OUT_BELL_STARTED)],
    },
    {
        id: 'lights_out_husks',
        events: heroEnters(LIGHTS_OUT_SOUTH_CORRIDOR),
        actions: [set(LIGHTS_OUT_HUSKS_COME)],
    },
    // The Jailor lets go of his bell when the dark has come and gone, however long it has waited for a chain.
    {
        id: 'lights_out_bell_done',
        events: every,
        conditions: [isSet(LIGHTS_OUT_LANDED), not(isSet(WARDEN_NO_CHAINS_VARIABLE))],
        actions: [set(LIGHTS_OUT_BELL_RUNG, 0), set(LIGHTS_OUT_LAST_BELL_RUNG, 0), set(LIGHTS_OUT_LANDED, 0)],
        fireOnce: false,
    },

    // --- The Listening Room ---
    { id: 'lights_out_chair', events: heroEnters(LISTENING_CHAIR_AREA), actions: [set(AT_THE_CHAIR)] },
    { id: FIRST_ECHO, events: every, conditions: [isSet(AT_THE_CHAIR), ...NOBODY_IN_DANGER], actions: [nextEcho] },
    {
        id: 'lights_out_second_echo',
        events: every,
        conditions: [{ type: 'triggerFired', triggerId: FIRST_ECHO, afterSeconds: NEXT_ECHO_SECONDS }, ...NOBODY_IN_DANGER],
        actions: [nextEcho],
    },

    // --- The winch and the Head Warden ---
    {
        id: HEAD_WARDEN_COMES,
        events: every,
        conditions: [WINCH_TURNED],
        actions: [
            set(LIGHTS_OUT_WINCH_TURNED),
            // A bell that was on its way is not going to land any more, so nothing else would send the Jailor on.
            set(LIGHTS_OUT_BELL_RUNG, 0),
            { type: 'spawnWave', spawns: [], extraEnemySpawns: [{ ...ENEMY_HEAD_WARDEN, position: cellCentre(HEAD_WARDEN_CELL) }] },
        ],
    },
    {
        id: 'lights_out_over',
        events: every,
        conditions: [
            // Not in the tick he comes: he is only there once it is over.
            { type: 'triggerFired', triggerId: HEAD_WARDEN_COMES, afterSeconds: 0.5 },
            not({ type: 'aliveUnitCount', characterId: HEAD_WARDEN_CHARACTER_ID, minCount: 1 }),
        ],
        actions: [
            set(LIGHTS_OUT_OVER),
            set(LIGHTS_OUT_LAST_BELL_RUNG, 0),
            { type: 'lightWave', fromSpecialTiles: GAOL_LAMP_TILE_DEFAULTS.defId, ...LAST_LIGHT, destroysDarkCreatures: true },
        ],
    },

    // --- The ending ---
    {
        id: AT_THE_GATE,
        events: every,
        conditions: [{ type: 'objectiveCompleted', objectiveId: CASTLE_EXIT_OBJECTIVE_ID }],
        actions: [
            // First, so nobody can be hurt or owes an order from here on.
            { type: 'addUnitTag', units: { owner: 'anyPlayer' }, tag: UnitTag.Cutscene },
            set(LIGHTS_OUT_AT_GATE),
            set(LIGHTS_OUT_WATCHING, 0),
        ],
    },
    {
        id: 'lights_out_gate_opens_anyway',
        events: every,
        conditions: [{ type: 'triggerFired', triggerId: AT_THE_GATE, afterSeconds: GATE_AT_LAST_SECONDS }],
        actions: [set(LIGHTS_OUT_GATE_OPEN)],
    },
    { id: GATE_OPENS, events: every, conditions: [isSet(LIGHTS_OUT_GATE_OPEN)], actions: [] },
    {
        id: 'lights_out_ending',
        events: every,
        conditions: [{ type: 'triggerFired', triggerId: GATE_OPENS, afterSeconds: GATE_TO_VICTORY_SECONDS }],
        actions: [set(ENDING_DONE)],
    },
];

export const ROYAL_CHAMBERS = defineCastleMission({
    disabled: MISSION_MAP_DISABLED,
    id: ROYAL_CHAMBERS_MISSION_ID,
    name: SCRIPT.name,
    description: SCRIPT.description,
    preMissionStory: SCRIPT.preMissionStory,
    rooms: [SEGMENT_59_45_CELL_BLOCK_SOUTHWEST.id, SEGMENT_60_45_CELL_BLOCK_SOUTHEAST.id],
    entry: castlePoi(SEGMENT_59_45_CELL_BLOCK_SOUTHWEST, '59_45_entry_west'),
    partySpawnOffsets: LIGHTS_OUT_PARTY_OFFSETS,
    exit: castlePoi(SEGMENT_59_45_CELL_BLOCK_SOUTHWEST, '59_45_yard_gate'),
    exitLabel: SCRIPT.objectives.reach_exit,
    exitAfterObjective: LIGHTS_OUT_HEAD_WARDEN_OBJECTIVE_ID,
    objectives: [
        {
            id: LIGHTS_OUT_WINCH_OBJECTIVE_ID,
            objectiveType: ObjectiveType.Activate,
            label: SCRIPT.objectives.turn_winch,
            toComplete: WINCH_TURNED,
            showObjectiveMarker: { enable: true, target: { type: 'position', ...cellCentre(LIGHTS_OUT_WINCH_CELL) }, showOffscreen: true },
        },
        {
            id: LIGHTS_OUT_HEAD_WARDEN_OBJECTIVE_ID,
            objectiveType: ObjectiveType.KillTarget,
            label: SCRIPT.objectives.defeat_head_warden,
            requiresCompletedId: LIGHTS_OUT_WINCH_OBJECTIVE_ID,
            toComplete: isSet(LIGHTS_OUT_OVER),
            showObjectiveMarker: { enable: true, target: { type: 'unitCharacterId', characterId: HEAD_WARDEN_CHARACTER_ID }, showOffscreen: true },
        },
    ],
    victoryAlsoRequires: [isSet(ENDING_DONE)],
    spawnPreset: 'castle_scripted',
    placedEnemies: PLACED_ENEMIES,
    globalLightLevel: LIGHTS_OUT_AMBIENT_LIGHT,
    terrainOverrides: lightsOutTerrain(),
    wallCrystals: false,
    specialTiles: [...LIGHTS_OUT_LAMPS, LIGHTS_OUT_WINCH],
    doodads: lightsOutDoodads(),
    directors: lightsOutDirectors(),
    triggers: TRIGGERS,
    initialBattleVariables: LIGHTS_OUT_INITIAL_VARIABLES,
});
