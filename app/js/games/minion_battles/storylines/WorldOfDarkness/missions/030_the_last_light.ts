/**
 * The Last Light - Chapter 3's end, and the Fallen King's (part one is The King's Court). From the great hall (61_46)
 * through the churchyard and the chapel's nave (62_46) to the altar (63_46).
 *
 * The king cannot be hurt, and the dark still drives the party on. Once the hall's crystals are out, its chandelier
 * comes down and rolls to the altar, and the party walks in its light. The altar catches fire from it, and the chapel's
 * crystals from the altar. When those are out too the altar is all that burns. The king keeps cutting the heroes'
 * shadows off: each time all that are cut have come home, the altar sends out a pulse of light. The third ends him.
 *
 * Cells, lights and directors: `castle/kingLayout.ts`. His attacks: `card_defs/21_enemy_king/`.
 */

import {
    chapter3Scripts,
    KING_ALTAR_LINES,
    KING_BREAK_LINES,
    KING_BREAK_NARRATION,
    KING_SHATTER_NARRATION,
    KING_END_LINES,
    KING_END_NARRATION,
} from '../../../../../storylines/worldOfDarkness/chapter3.script';
import { SNAPJAW_ID } from '../../../card_defs/16_enemy_garden_heart/gardenHeartConstants';
import {
    ALTAR_PULSES_TO_WIN,
    ALTAR_PULSES_VARIABLE,
    KING_ALTAR,
    KING_ALTAR_AWAKE_VARIABLE,
    KING_CHANDELIER_DOWN_VARIABLE,
    KING_HALL_DARK_VARIABLE,
    KING_LAST_CHARACTER_ID,
    KING_NAVE_DARK_VARIABLE,
    KING_SHADOWS_HOME_VARIABLE,
    KING_SHADOWS_OUT_VARIABLE,
    KING_SPARKS_LANDED_VARIABLE,
} from '../../../card_defs/21_enemy_king/kingConstants';
import { ENEMY_FALLEN_KING_LAST } from '../../../constants/enemyConstants';
import { ALTAR_DOODAD_ID } from '../../../game/doodads/doodadDefs';
import type { DoodadPlacement } from '../../../game/managers/DoodadManager';
import type { TriggerAction, TriggerCondition, TriggerDef } from '../../../game/triggers/triggerTypes';
import { UnitTag } from '../../../game/units/unitTag';
import { CELL_SIZE } from '../../../terrain/TerrainGrid';
import { TerrainType } from '../../../terrain/TerrainType';
import { ObjectiveType } from '../../objectiveTypes';
import { WALL_CRYSTAL_TILE_DEFAULTS } from '../../specialTileDefs';
import type { BattleObjectiveDef, LevelEventConvertSpecialTile, VictoryCondition } from '../../types';
import { WOD_CH3_THE_LAST_LIGHT_TILE } from '../chapter3Map';
import { SEGMENT_61_46_GREAT_HALL } from '../MapSegments/castle/61_46_great_hall';
import { SEGMENT_62_46_CHAPEL_NAVE } from '../MapSegments/castle/62_46_chapel_nave';
import { SEGMENT_63_46_CHAPEL_ALTAR } from '../MapSegments/castle/63_46_chapel_altar';
import { fallenKingBossSetup } from './castle/castleBosses';
import {
    castlePoiCell,
    castleRoomLayout,
    defineCastleMission,
    type CastleGroundedNodeTreeSpec,
} from './castle/castleMission';
import {
    KING_ALTAR_CELL,
    KING_ALTAR_TILE,
    KING_CHAPEL_CRYSTALS,
    KING_HALL_ENTRY,
    KING_HALL_START,
    KING_SPARKS_LIGHT,
    KING_YARD_SNAPJAWS,
    lastLightDirectors,
    lastLightLights,
} from './castle/kingLayout';
import { cellCentre, SEGMENT_SIZE } from './castle/castleSpawnPresets';
import { chapelBrickWalls, chapelDoodads, greatHallDoodads, greatHallStoneTables } from './castle/roomDoodads';

export const THE_LAST_LIGHT_MISSION_ID = 'the_last_light';
export const LAST_LIGHT_FOLLOW_OBJECTIVE_ID = 'follow_light';
export const LAST_LIGHT_SHADOWS_OBJECTIVE_ID = 'shadows_home';

const SCRIPT = chapter3Scripts.the_last_light;

const ROOMS = [SEGMENT_61_46_GREAT_HALL.id, SEGMENT_62_46_CHAPEL_NAVE.id, SEGMENT_63_46_CHAPEL_ALTAR.id];
const LAYOUT = castleRoomLayout(ROOMS);
/** Mission-global cell of a room's top-left corner. */
const topLeftOf = (room: string) => castlePoiCell(LAYOUT, { id: 'top_left', col: 0, row: 0, room });

/** A crystal flickers this long as its sparks arrive, before it burns steadily. */
const CRYSTAL_FLICKER_SEC = 0.6;
/** Light out of the altar with every pulse: through the whole chancel and well into the nave. */
const PULSE_WAVE = { radiusPx: 14 * CELL_SIZE, durationSeconds: 1.2, color: 0xffe2a0 } as const;
/** At the end the altar burns as bright as day, as far as the chapel's door, and the dark goes back to where it came from. */
const ALTAR_DAYLIGHT = { lightAmount: 30, radius: 20, lightType: 'DayLight' } as const;
const DARK_GOES_BACK = { tiles: 3 * SEGMENT_SIZE, seconds: 1 } as const;
/** After his last line comes the daylight, this long after it he falls, and this long after that it is over. */
const KING_FALLS_AFTER_SEC = 1.2;
const OVER_AFTER_SEC = 4.5;
/** A trigger waiting this long for another one fires in the first tick after the words of that one. */
const AFTER_THE_WORDS_SEC = 0.05;

/** 1 once the king is gone and everybody has had a look at it. */
export const LAST_LIGHT_OVER_VARIABLE = 'king_last_light_over';

const isSet = (variable: string, value = 1): VictoryCondition => ({ type: 'battleVariableAtLeast', variable, value });
const not = (condition: TriggerCondition): TriggerCondition => ({ type: 'not', condition });
const after = (triggerId: string, afterSeconds: number): TriggerCondition => ({ type: 'triggerFired', triggerId, afterSeconds });
const set = (variable: string, value = 1): TriggerAction => ({ type: 'setBattleVariable', variable, value });
const everyTick: TriggerDef['events'] = [{ type: 'everyTick' }];

const LAST_PULSE = 'king_last_pulse';
const DAY_BREAKS = 'king_day_breaks';
const KING_FALLS = 'king_falls';

const isAltar = ({ col, row }: { col: number; row: number }): boolean => col === KING_ALTAR_CELL.col && row === KING_ALTAR_CELL.row;

const TRIGGERS: readonly TriggerDef[] = [
    // --- The way there ---
    // The battle holds for his words, so the chandelier only starts to come down after them.
    {
        id: 'king_hall_dark',
        events: everyTick,
        conditions: [isSet(KING_HALL_DARK_VARIABLE)],
        actions: [{ type: 'speak', lines: KING_BREAK_LINES, holdBattle: true }],
    },
    {
        id: 'king_chandelier_down',
        events: everyTick,
        conditions: [isSet(KING_CHANDELIER_DOWN_VARIABLE)],
        actions: [{ type: 'message', text: KING_BREAK_NARRATION }],
    },
    {
        id: 'king_chandelier_breaks',
        events: everyTick,
        conditions: [isSet(KING_ALTAR_AWAKE_VARIABLE)],
        actions: [{ type: 'message', text: KING_SHATTER_NARRATION }],
    },
    // His barrage knocks sparks out of the chandelier, and they light the way to the altar before it breaks.
    ...KING_SPARKS_LIGHT.map((cells, i): TriggerDef => ({
        id: `king_sparks_light_${i + 1}`,
        events: everyTick,
        conditions: [isSet(KING_SPARKS_LANDED_VARIABLE, i + 1)],
        actions: cells.map(({ col, row }) => ({
            type: 'wakeSpecialTiles' as const,
            defId: isAltar({ col, row }) ? KING_ALTAR_TILE : WALL_CRYSTAL_TILE_DEFAULTS.defId,
            region: { type: 'rect' as const, col, row, width: 1, height: 1 },
            flickerSeconds: CRYSTAL_FLICKER_SEC,
        })),
    })),

    // --- At the altar ---
    {
        id: 'king_nave_dark',
        events: everyTick,
        conditions: [isSet(KING_NAVE_DARK_VARIABLE)],
        actions: [
            // What came home in the nave does not count here. One that is still loose goes back to its owner.
            set(KING_SHADOWS_HOME_VARIABLE, 0),
            { type: 'speak', lines: KING_ALTAR_LINES, holdBattle: true },
        ],
    },
    // None of this cut is loose any more, and they came home.
    {
        id: 'king_altar_pulse',
        fireOnce: false,
        events: everyTick,
        conditions: [
            isSet(KING_NAVE_DARK_VARIABLE),
            not(isSet(KING_SHADOWS_OUT_VARIABLE)),
            isSet(KING_SHADOWS_HOME_VARIABLE),
            not(isSet(ALTAR_PULSES_VARIABLE, ALTAR_PULSES_TO_WIN)),
        ],
        actions: [
            set(KING_SHADOWS_HOME_VARIABLE, 0),
            { type: 'addBattleVariable', variable: ALTAR_PULSES_VARIABLE, amount: 1 },
            { type: 'lightWave', fromSpecialTiles: KING_ALTAR_TILE, ...PULSE_WAVE, destroysDarkCreatures: true },
            { type: 'pushDarkEdge', tiles: KING_ALTAR.pushBackTiles, seconds: KING_ALTAR.pushSec },
        ],
    },

    // --- The end ---
    {
        id: LAST_PULSE,
        events: everyTick,
        conditions: [isSet(ALTAR_PULSES_VARIABLE, ALTAR_PULSES_TO_WIN)],
        actions: [
            // First, so nobody can be hurt or owes an order from here on.
            { type: 'addUnitTag', units: { owner: 'anyPlayer' }, tag: UnitTag.Cutscene },
            { type: 'message', text: KING_END_NARRATION },
            { type: 'speak', lines: KING_END_LINES, holdBattle: true },
        ],
    },
    // The altar turns to daylight with this one (see ALTAR_TURNS_TO_DAY).
    {
        id: DAY_BREAKS,
        events: everyTick,
        conditions: [after(LAST_PULSE, AFTER_THE_WORDS_SEC)],
        actions: [{ type: 'pushDarkEdge', ...DARK_GOES_BACK }],
    },
    {
        id: KING_FALLS,
        events: everyTick,
        conditions: [after(DAY_BREAKS, KING_FALLS_AFTER_SEC)],
        actions: [{ type: 'defeatUnits', characterId: KING_LAST_CHARACTER_ID }],
    },
    {
        id: 'king_last_light_over',
        events: everyTick,
        conditions: [after(KING_FALLS, OVER_AFTER_SEC)],
        actions: [set(LAST_LIGHT_OVER_VARIABLE)],
    },
];

const ALTAR_TURNS_TO_DAY: LevelEventConvertSpecialTile = {
    type: 'convertSpecialTile',
    trigger: { atRound: 1 },
    afterTrigger: DAY_BREAKS,
    ...KING_ALTAR_CELL,
    replacementDefId: KING_ALTAR_TILE,
    replacementTile: { hp: 1, maxHp: 1, emitsLight: ALTAR_DAYLIGHT },
};

/** Alone, each on its own root. */
const YARD_SNAPJAWS: readonly CastleGroundedNodeTreeSpec[] = KING_YARD_SNAPJAWS.map(({ col, row }, i) => ({
    at: { id: `yard_snapjaw_${i + 1}`, col: col - SEGMENT_SIZE, row, room: SEGMENT_62_46_CHAPEL_NAVE.id },
    layout: [{ key: 'top', kind: SNAPJAW_ID, parent: null, angleDeg: 0, distancePx: 0 }],
}));

const AT_THE_ALTAR: BattleObjectiveDef['showObjectiveMarker'] = {
    enable: true,
    target: { type: 'position', ...cellCentre(KING_ALTAR_CELL) },
    showOffscreen: true,
};

/** Nothing is furnished where a crystal or a Snapjaw is. */
const KEEP_CLEAR = [...lastLightLights(), ...KING_YARD_SNAPJAWS];
const HALL_TOP_LEFT = topLeftOf(SEGMENT_61_46_GREAT_HALL.id);
/**
 * His waves and shots break stone, and the chapel is built of it. Its outer walls are Brick here, so nobody gets out
 * through them, and so is what a crystal hangs on, so none is left in the air.
 */
const CHAPEL_BRICK = [
    ...chapelBrickWalls(topLeftOf(SEGMENT_62_46_CHAPEL_NAVE.id), topLeftOf(SEGMENT_63_46_CHAPEL_ALTAR.id)),
    ...KING_CHAPEL_CRYSTALS.map(({ col, row }) => ({ col, row, terrain: TerrainType.Brick })),
];

/**
 * The hall and the chapel as the party knows them. The chandelier's way is already open floor in both. The chapel's
 * altar is left to the mission, which sets it behind its own flame.
 */
function lastLightDoodads(): DoodadPlacement[] {
    const chapel = chapelDoodads(topLeftOf(SEGMENT_62_46_CHAPEL_NAVE.id), topLeftOf(SEGMENT_63_46_CHAPEL_ALTAR.id), KEEP_CLEAR);
    return [
        ...greatHallDoodads(HALL_TOP_LEFT, KEEP_CLEAR),
        ...chapel.filter((doodad) => doodad.defId !== ALTAR_DOODAD_ID),
        // On the brick block behind the altar's flame, as in the chapel wing.
        { defId: ALTAR_DOODAD_ID, col: KING_ALTAR_CELL.col + 1, row: KING_ALTAR_CELL.row - 1 },
    ];
}

export const THE_LAST_LIGHT = defineCastleMission({
    id: THE_LAST_LIGHT_MISSION_ID,
    name: SCRIPT.name,
    description: SCRIPT.description,
    preMissionStory: SCRIPT.preMissionStory,
    rooms: ROOMS,
    // The rooms have nodes of their own (the crossroads and the chapel wing).
    mapNode: WOD_CH3_THE_LAST_LIGHT_TILE,
    entry: { id: 'under_the_chandelier', ...KING_HALL_ENTRY, room: SEGMENT_61_46_GREAT_HALL.id },
    spawnPreset: 'castle_scripted',
    wallCrystals: false,
    specialTiles: lastLightLights(),
    // Cover from the shots out of the dark, until those have broken it.
    terrainOverrides: [...greatHallStoneTables(HALL_TOP_LEFT, KEEP_CLEAR), ...CHAPEL_BRICK],
    doodads: lastLightDoodads(),
    boss: {
        kind: 'custom',
        poi: { id: 'west_wall', ...KING_HALL_START, room: SEGMENT_61_46_GREAT_HALL.id },
        setup: (at) => fallenKingBossSetup(at, { template: ENEMY_FALLEN_KING_LAST }),
    },
    groundedNodeTrees: YARD_SNAPJAWS,
    directors: lastLightDirectors(),
    triggers: TRIGGERS,
    levelEvents: [ALTAR_TURNS_TO_DAY],
    objectives: [
        {
            id: LAST_LIGHT_FOLLOW_OBJECTIVE_ID,
            objectiveType: ObjectiveType.Survive,
            label: SCRIPT.objectives.follow_light,
            toComplete: isSet(KING_NAVE_DARK_VARIABLE),
            showObjectiveMarker: AT_THE_ALTAR,
        },
        {
            id: LAST_LIGHT_SHADOWS_OBJECTIVE_ID,
            objectiveType: ObjectiveType.Protect,
            label: SCRIPT.objectives.shadows_home,
            requiresCompletedId: LAST_LIGHT_FOLLOW_OBJECTIVE_ID,
            toComplete: isSet(ALTAR_PULSES_VARIABLE, ALTAR_PULSES_TO_WIN),
            progress: { type: 'battleVariable', variable: ALTAR_PULSES_VARIABLE, total: ALTAR_PULSES_TO_WIN },
            progressDisplay: 'bar',
            showObjectiveMarker: AT_THE_ALTAR,
        },
    ],
    victoryAlsoRequires: [isSet(LAST_LIGHT_OVER_VARIABLE)],
});
