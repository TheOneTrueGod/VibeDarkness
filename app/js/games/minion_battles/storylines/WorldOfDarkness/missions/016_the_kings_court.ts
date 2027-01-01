/**
 * The King's Court - Chapter 3 boss, part one of the Fallen King (part two is The Last Light). The throne room (61_44)
 * with every crystal burning, and south of it the board (61_45).
 *
 * The king cannot be hurt. His shadow puts out the lights, and the dark moves up behind them: it is the clock of the
 * fight, and the party is always driven on. In the throne room only his Decree takes lights. The board's die by
 * themselves while chess pieces come out of the dark and slits shoot across it; with the last one the gate opens, and
 * the party leaves for the great hall.
 *
 * Cells, lights and directors: `castle/kingLayout.ts`. His attacks: `card_defs/21_enemy_king/`.
 */

import {
    chapter3Scripts,
    KING_GATE_LINES,
    KING_OPENING_LINES,
} from '../../../../../storylines/worldOfDarkness/chapter3.script';
import { KING_BOARD_DARK_VARIABLE, KING_THRONE_DARK_VARIABLE } from '../../../card_defs/21_enemy_king/kingConstants';
import { checkerboardDoodads } from '../../../game/doodads/checkerboard';
import type { TriggerDef } from '../../../game/triggers/triggerTypes';
import { CELL_SIZE } from '../../../terrain/TerrainGrid';
import { ObjectiveType } from '../../objectiveTypes';
import { GAOL_LAMP_TILE_DEFAULTS } from '../../specialTileDefs';
import { MISSION_MAP_DISABLED, type VictoryCondition } from '../../types';
import { SEGMENT_61_44_THRONE_ROOM } from '../MapSegments/castle/61_44_throne_room';
import { SEGMENT_61_45_CHASM_BRIDGE } from '../MapSegments/castle/61_45_chasm_bridge';
import { fallenKingBossSetup } from './castle/castleBosses';
import { CASTLE_EXIT_OBJECTIVE_ID, castlePoi, defineCastleMission } from './castle/castleMission';
import {
    KING_BOARD,
    KING_BOARD_ENTERED_VARIABLE,
    KING_BOARD_ROOM,
    KING_COURT_EXIT,
    KING_GATE_LAMPS_GROUP,
    KING_WAITS_FOR_PARTY_SEC,
    kingsCourtDirectors,
    kingsCourtLights,
} from './castle/kingLayout';

export const THE_KINGS_COURT_MISSION_ID = 'the_kings_court';
export const KINGS_COURT_BOARD_OBJECTIVE_ID = 'board_dark';

const SCRIPT = chapter3Scripts.the_kings_court;

/** From the gate going up to the king's words about it. */
const GATE_LINES_AFTER_SEC = 1;

const isSet = (variable: string): VictoryCondition => ({ type: 'battleVariableAtLeast', variable, value: 1 });
const everyTick: TriggerDef['events'] = [{ type: 'everyTick' }];

const TRIGGERS: readonly TriggerDef[] = [
    {
        id: 'king_speaks',
        events: everyTick,
        actions: [{ type: 'speak', lines: KING_OPENING_LINES, holdBattle: true }],
    },
    // The board waits for a hero who was left far behind, but not for ever: whoever stands still is driven on.
    { id: 'king_throne_dark', events: everyTick, conditions: [isSet(KING_THRONE_DARK_VARIABLE)], actions: [] },
    {
        id: 'king_board_entered',
        events: everyTick,
        conditions: [
            isSet(KING_THRONE_DARK_VARIABLE),
            {
                type: 'or',
                conditions: [
                    {
                        type: 'allUnitsNearPosition',
                        col: KING_BOARD_ROOM.col,
                        row: KING_BOARD_ROOM.row,
                        width: KING_BOARD_ROOM.cols,
                        height: KING_BOARD_ROOM.rows,
                    },
                    { type: 'triggerFired', triggerId: 'king_throne_dark', afterSeconds: KING_WAITS_FOR_PARTY_SEC },
                ],
            },
        ],
        actions: [{ type: 'setBattleVariable', variable: KING_BOARD_ENTERED_VARIABLE, value: 1 }],
    },
    {
        id: 'king_gate_up',
        events: everyTick,
        conditions: [isSet(KING_BOARD_DARK_VARIABLE)],
        actions: [{ type: 'wakeSpecialTiles', defId: GAOL_LAMP_TILE_DEFAULTS.defId, groupId: KING_GATE_LAMPS_GROUP }],
    },
    // The battle holds, or whoever runs for the gate would cut him off.
    {
        id: 'king_lets_them_go',
        events: everyTick,
        conditions: [{ type: 'triggerFired', triggerId: 'king_gate_up', afterSeconds: GATE_LINES_AFTER_SEC }],
        actions: [{ type: 'speak', lines: KING_GATE_LINES, holdBattle: true }],
    },
];

export const THE_KINGS_COURT = defineCastleMission({
    disabled: MISSION_MAP_DISABLED,
    id: THE_KINGS_COURT_MISSION_ID,
    name: SCRIPT.name,
    description: SCRIPT.description,
    preMissionStory: SCRIPT.preMissionStory,
    rooms: [SEGMENT_61_44_THRONE_ROOM.id, SEGMENT_61_45_CHASM_BRIDGE.id],
    // On the throne room, as the board has the Great Hall's node.
    mapNode: { col: SEGMENT_61_44_THRONE_ROOM.gridCol, row: SEGMENT_61_44_THRONE_ROOM.gridRow },
    entry: castlePoi(SEGMENT_61_44_THRONE_ROOM, '61_44_entry_south'),
    spawnPreset: 'castle_scripted',
    wallCrystals: false,
    specialTiles: kingsCourtLights(),
    doodads: checkerboardDoodads(KING_BOARD, KING_BOARD.files, KING_BOARD.ranks),
    boss: {
        kind: 'custom',
        poi: castlePoi(SEGMENT_61_44_THRONE_ROOM, '61_44_throne'),
        setup: (at) => fallenKingBossSetup(at),
    },
    directors: kingsCourtDirectors(),
    triggers: TRIGGERS,
    objectives: [
        {
            id: KINGS_COURT_BOARD_OBJECTIVE_ID,
            objectiveType: ObjectiveType.Survive,
            label: SCRIPT.objectives.board_dark,
            toComplete: isSet(KING_BOARD_DARK_VARIABLE),
        },
        {
            id: CASTLE_EXIT_OBJECTIVE_ID,
            objectiveType: ObjectiveType.ReachLocation,
            label: SCRIPT.objectives.reach_exit,
            requiresCompletedId: KINGS_COURT_BOARD_OBJECTIVE_ID,
            toComplete: {
                type: 'allUnitsNearPosition',
                col: KING_COURT_EXIT.col,
                row: KING_COURT_EXIT.row,
                width: KING_COURT_EXIT.cols,
                height: KING_COURT_EXIT.rows,
            },
            showObjectiveMarker: {
                enable: true,
                target: {
                    type: 'position',
                    x: (KING_COURT_EXIT.col + KING_COURT_EXIT.cols / 2) * CELL_SIZE,
                    y: (KING_COURT_EXIT.row + KING_COURT_EXIT.rows / 2) * CELL_SIZE,
                },
                showOffscreen: true,
            },
        },
    ],
});
