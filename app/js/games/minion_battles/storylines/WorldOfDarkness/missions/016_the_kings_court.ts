/**
 * The King's Court - Chapter 3 boss, part one of the Fallen King (part two is The Last Light). The throne room (61_44),
 * and south of it the board (61_45).
 *
 * The king cannot be hurt. His shadow puts out the lights, and the dark moves up behind them: it is the clock of the
 * fight, and the party is always driven on. The party starts in front of his throne with a shut portcullis at the
 * other end of the room. It lights the crystals on the way there, to have light to stand in, and turns the two winches
 * that open it. In this room only his Decree takes lights, pair by pair. The board's die by themselves while chess
 * pieces come out of the dark and slits shoot across it. With the third-last one the gate opens, and the rest is an
 * escape: more pieces, more arrows and shot after shot out of the dark, until the party is through the gate and off to
 * the great hall.
 *
 * Cells, lights and directors: `castle/kingLayout.ts`. His attacks: `card_defs/21_enemy_king/`.
 */

import {
    chapter3Scripts,
    KING_GATE_LINES,
    KING_OPENING_LINES,
} from '../../../../../storylines/worldOfDarkness/chapter3.script';
import {
    KING_BOARD_LEFT_VARIABLE,
    KING_GATE_OPEN_VARIABLE,
    KING_THRONE_DARK_VARIABLE,
} from '../../../card_defs/21_enemy_king/kingConstants';
import { checkerboardDoodads } from '../../../game/doodads/checkerboard';
import { DOODAD_RUNS } from '../../../game/doodads/doodadDefs';
import { doodadRun } from '../../../game/doodads/doodadRun';
import type { CellArea } from '../../../game/directors/gate/gateDirector';
import type { TriggerDef } from '../../../game/triggers/triggerTypes';
import { CELL_SIZE } from '../../../terrain/TerrainGrid';
import { ObjectiveType } from '../../objectiveTypes';
import { GAOL_LAMP_TILE_DEFAULTS, WINCH_TILE_DEFAULTS } from '../../specialTileDefs';
import type { BattleObjectiveDef, VictoryCondition } from '../../types';
import { SEGMENT_61_44_THRONE_ROOM } from '../MapSegments/castle/61_44_throne_room';
import { SEGMENT_61_45_CHASM_BRIDGE } from '../MapSegments/castle/61_45_chasm_bridge';
import { WOD_CH3_THE_KINGS_COURT_TILE } from '../chapter3Map';
import { fallenKingBossSetup } from './castle/castleBosses';
import { CASTLE_EXIT_OBJECTIVE_ID, castlePoi, defineCastleMission } from './castle/castleMission';
import {
    KING_BEHIND_THE_GATE,
    KING_BOARD,
    KING_BOARD_ENTERED_VARIABLE,
    KING_BOARD_ROOM,
    KING_COURT_EXIT,
    KING_DOOR,
    KING_DOOR_OPEN_VARIABLE,
    KING_GATE_LAMPS_GROUP,
    KING_WAITS_FOR_PARTY_SEC,
    KING_WINCHES,
    kingsCourtDirectors,
    kingsCourtTiles,
} from './castle/kingLayout';
import { throneRoomDoodads } from './castle/roomDoodads';

export const THE_KINGS_COURT_MISSION_ID = 'the_kings_court';

const SCRIPT = chapter3Scripts.the_kings_court;

/** From the gate going up to the king's words about it. */
const GATE_LINES_AFTER_SEC = 1;

const isSet = (variable: string): VictoryCondition => ({ type: 'battleVariableAtLeast', variable, value: 1 });
const isTurned = ({ groupId }: { groupId: string }): VictoryCondition => ({
    type: 'specialTilesActiveAtLeast',
    defId: WINCH_TILE_DEFAULTS.defId,
    groupId,
    count: 1,
});
const isEverybodyIn = ({ col, row, cols, rows }: CellArea): VictoryCondition => ({
    type: 'allUnitsNearPosition',
    col,
    row,
    width: cols,
    height: rows,
});
const everyTick: TriggerDef['events'] = [{ type: 'everyTick' }];

const TRIGGERS: readonly TriggerDef[] = [
    {
        id: 'king_speaks',
        events: everyTick,
        actions: [{ type: 'speak', lines: KING_OPENING_LINES, holdBattle: true }],
    },
    {
        id: 'king_door_up',
        events: everyTick,
        conditions: Object.values(KING_WINCHES).map(isTurned),
        actions: [{ type: 'setBattleVariable', variable: KING_DOOR_OPEN_VARIABLE, value: 1 }],
    },
    // The fight goes on to the board as soon as everybody has left the throne room, whatever still burns there. With
    // nothing left to burn it waits for a hero who was left far behind, but not for ever.
    {
        id: 'king_nothing_keeps_them',
        events: everyTick,
        conditions: [isSet(KING_THRONE_DARK_VARIABLE), isSet(KING_DOOR_OPEN_VARIABLE)],
        actions: [],
    },
    {
        id: 'king_board_entered',
        events: everyTick,
        conditions: [
            isSet(KING_DOOR_OPEN_VARIABLE),
            {
                type: 'or',
                conditions: [
                    isEverybodyIn(KING_BOARD_ROOM),
                    { type: 'triggerFired', triggerId: 'king_nothing_keeps_them', afterSeconds: KING_WAITS_FOR_PARTY_SEC },
                ],
            },
        ],
        actions: [{ type: 'setBattleVariable', variable: KING_BOARD_ENTERED_VARIABLE, value: 1 }],
    },
    {
        id: 'king_gate_up',
        events: everyTick,
        conditions: [isSet(KING_GATE_OPEN_VARIABLE)],
        actions: [{ type: 'wakeSpecialTiles', defId: GAOL_LAMP_TILE_DEFAULTS.defId, groupId: KING_GATE_LAMPS_GROUP }],
    },
    // The battle holds, or whoever runs for the gate would cut him off.
    {
        id: 'king_lets_them_go',
        events: everyTick,
        conditions: [{ type: 'triggerFired', triggerId: 'king_gate_up', afterSeconds: GATE_LINES_AFTER_SEC }],
        actions: [{ type: 'speak', lines: KING_GATE_LINES, holdBattle: true }],
    },
    {
        id: 'king_board_left',
        events: everyTick,
        conditions: [isSet(KING_GATE_OPEN_VARIABLE), isEverybodyIn(KING_BEHIND_THE_GATE)],
        actions: [{ type: 'setBattleVariable', variable: KING_BOARD_LEFT_VARIABLE, value: 1 }],
    },
];

/** The only objective. It points at the winches still to be turned, and at the way out once the gate is open. */
const ESCAPE: BattleObjectiveDef = {
    id: CASTLE_EXIT_OBJECTIVE_ID,
    objectiveType: ObjectiveType.ReachLocation,
    label: SCRIPT.objectives.escape,
    toComplete: isEverybodyIn(KING_COURT_EXIT),
    showObjectiveMarker: {
        enable: true,
        target: {
            type: 'firstOf',
            targets: [
                { type: 'dormantSpecialTiles', defId: WINCH_TILE_DEFAULTS.defId },
                {
                    type: 'when',
                    condition: isSet(KING_GATE_OPEN_VARIABLE),
                    target: {
                        type: 'position',
                        x: (KING_COURT_EXIT.col + KING_COURT_EXIT.cols / 2) * CELL_SIZE,
                        y: (KING_COURT_EXIT.row + KING_COURT_EXIT.rows / 2) * CELL_SIZE,
                    },
                },
            ],
        },
        showOffscreen: true,
    },
};

/** From each winch along the floor to the portcullis it holds. Open at the winch's end: the chain comes out of it. */
const WINCH_CHAINS = [
    ...doodadRun(
        DOODAD_RUNS.winchChain,
        { col: KING_WINCHES.west.cell.col + 2, row: KING_WINCHES.west.cell.row },
        { col: KING_DOOR.col - 1, row: KING_WINCHES.west.cell.row },
        { start: false },
    ),
    ...doodadRun(
        DOODAD_RUNS.winchChain,
        { col: KING_DOOR.col + KING_DOOR.cols, row: KING_WINCHES.east.cell.row },
        { col: KING_WINCHES.east.cell.col - 2, row: KING_WINCHES.east.cell.row },
        { end: false },
    ),
];

export const THE_KINGS_COURT = defineCastleMission({
    id: THE_KINGS_COURT_MISSION_ID,
    name: SCRIPT.name,
    description: SCRIPT.description,
    preMissionStory: SCRIPT.preMissionStory,
    rooms: [SEGMENT_61_44_THRONE_ROOM.id, SEGMENT_61_45_CHASM_BRIDGE.id],
    // On the throne room, as the board has the Great Hall's node.
    mapNode: WOD_CH3_THE_KINGS_COURT_TILE,
    entry: castlePoi(SEGMENT_61_44_THRONE_ROOM, '61_44_audience'),
    spawnPreset: 'castle_scripted',
    wallCrystals: false,
    specialTiles: kingsCourtTiles(),
    doodads: [
        ...throneRoomDoodads({ col: 0, row: 0 }),
        ...WINCH_CHAINS,
        ...checkerboardDoodads(KING_BOARD, KING_BOARD.files, KING_BOARD.ranks),
    ],
    boss: {
        kind: 'custom',
        poi: castlePoi(SEGMENT_61_44_THRONE_ROOM, '61_44_throne'),
        // In the middle of the throne and the aisle, which are both an even number of cells wide.
        setup: (at) => fallenKingBossSetup(at, { eastTiles: 0.5 }),
    },
    directors: kingsCourtDirectors(),
    triggers: TRIGGERS,
    objectives: [ESCAPE],
    // The gate is the only way there, and it opens with this.
    victoryAlsoRequires: [isSet(KING_GATE_OPEN_VARIABLE)],
});
