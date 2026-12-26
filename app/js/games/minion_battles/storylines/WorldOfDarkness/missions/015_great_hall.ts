/**
 * The Great Hall - Chapter 3. A set-piece fight in one room, the checkered hall (61_45) between the
 * keep door and the throne: an 8x8 chessboard (square doodads over Dirt) walled in by brick right to
 * its edge, with corridors north and south shut off from it by barred gates (`GREAT_HALL_GATE_CELLS`).
 * The party starts lined up on the board's back rank (rank 1,
 * `PARTY_ROW_OFFSETS` from d1), facing the army across the board.
 * The board is lit by dark crystals set into the wall along its edge (`GREAT_HALL_BOARD_LIGHTS`); the
 * castle's dormant wall crystals are off. No waves (`castle_scripted`).
 *
 * The enemy is the board itself: a black chess army of 16 board pieces on the north two ranks, driven by
 * the Chess Board director (`game/directors/chessBoard/`). Each beat (`GREAT_HALL_BOARD_TEMPO`) it wakes a
 * piece, telegraphs a chess move, then plays it with the world stopped around the piece; a piece with a
 * line onto a hero captures it (4 damage and knockback). The king castles out of killing blows while any piece
 * stands and flies off north when he is the last (`CHESS_KING_LAST_STAND`). Then the board is clear
 * (`UnitTag.BoardPiece`), the north gate opens, and the party wins by walking out after him.
 */

import { chapter3Scripts } from '../../../../../storylines/worldOfDarkness/chapter3.script';
import { TerrainType } from '../../../terrain/TerrainType';
import { CELL_SIZE } from '../../../terrain/TerrainGrid';
import { checkerboardDoodads } from '../../../game/doodads/checkerboard';
import { IRON_BARS_DOODAD_ID } from '../../../game/doodads/doodadDefs';
import { DARK_CRYSTAL_TILE_DEFAULTS } from '../MapSegments/50_50_crystal_cave';
import { SEGMENT_61_45_CHASM_BRIDGE } from '../MapSegments/castle/61_45_chasm_bridge';
import {
    castlePoi,
    castlePoiCell,
    castleRoomLayout,
    defineCastleMission,
    type CastlePlacedEnemySpec,
    type CastlePoiRef,
} from './castle/castleMission';
import { CHESS_PIECE_TEMPLATES } from '../../../constants/enemyConstants';
import { PARTY_ROW_OFFSETS } from '../../missionSpawnHelpers';
import type { BoardMovesetId } from '../../../game/boardPieces/boardTypes';
import type { ChessBoardDirectorConfig, ChessBoardEscalationStage } from '../../../game/directors/chessBoard/chessBoardDirector';
import { UnitTag } from '../../../game/units/unitTag';
import { ObjectiveType } from '../../objectiveTypes';
import type { SpecialTilePlacement } from '../../types';

export const GREAT_HALL_MISSION_ID = 'great_hall';

const SCRIPT = chapter3Scripts.great_hall;

const ROOMS = [SEGMENT_61_45_CHASM_BRIDGE.id];
const hallPoi = (id: string): CastlePoiRef => castlePoi(SEGMENT_61_45_CHASM_BRIDGE, id);
/** Mission-global cell of a checkered-hall cell. */
const onMission = (cell: { col: number; row: number }) =>
    castlePoiCell(castleRoomLayout(ROOMS), { id: SEGMENT_61_45_CHASM_BRIDGE.id, ...cell });

/** Board size: files (columns) and ranks (rows). */
export const GREAT_HALL_BOARD_FILES = 8;
export const GREAT_HALL_BOARD_RANKS = 8;
/** Mission-global cell of the board's top-left square (a8, a light square). */
export const GREAT_HALL_BOARD_TOP_LEFT = onMission(hallPoi('61_45_board_a8'));

/**
 * Mission-global cells of the two barred gates (Brick dressed as iron bars) where the north and south corridors meet
 * the board: the party is shut in with the army.
 */
export const GREAT_HALL_GATE_CELLS: readonly { col: number; row: number }[] = [
    { col: 10, row: 6 },
    { col: 11, row: 6 },
    { col: 10, row: 15 },
    { col: 11, row: 15 },
].map(onMission);

/** The north pair of them, which opens once the board is cleared, and the corridor past it. */
export const GREAT_HALL_NORTH_GATE_CELLS = GREAT_HALL_GATE_CELLS.slice(0, 2);
/** North corridor beyond the gate, up to the throne room door (segment-local rows 0 to 5). */
export const GREAT_HALL_NORTH_EXIT = { ...onMission({ col: 10, row: 0 }), width: 2, height: 6 } as const;

/** Dark crystal light over the board: brighter and wider than a cave crystal's. */
export const GREAT_HALL_BOARD_LIGHT = { lightAmount: 7, radius: 5, lightType: 'DarkLight' } as const;

/**
 * Wall cells (segment-local) along the board's edge the dark crystals are set into, each touching a
 * board square: two on each side, flanking the north and south corridors and mirrored east / west, so
 * the whole board is lit from all round.
 */
const BOARD_LIGHT_CELLS: readonly { col: number; row: number }[] = [
    { col: 8, row: 6 },
    { col: 13, row: 6 },
    { col: 8, row: 15 },
    { col: 13, row: 15 },
    { col: 6, row: 8 },
    { col: 6, row: 13 },
    { col: 15, row: 8 },
    { col: 15, row: 13 },
];

/** The dark crystals lighting the board (mission-global cells). */
export const GREAT_HALL_BOARD_LIGHTS: readonly SpecialTilePlacement[] = BOARD_LIGHT_CELLS.map((cell) => ({
    ...DARK_CRYSTAL_TILE_DEFAULTS,
    emitsLight: { ...GREAT_HALL_BOARD_LIGHT },
    ...onMission(cell),
}));

/** Black's back rank, a8 to h8 (the army stands on the top two ranks, pawns in front). */
const BACK_RANK: readonly BoardMovesetId[] = ['rook', 'knight', 'bishop', 'queen', 'king', 'bishop', 'knight', 'rook'];

/** The black army on its starting squares (segment-local cells, the board's top two ranks). */
export const GREAT_HALL_ARMY: readonly CastlePlacedEnemySpec[] = BACK_RANK.flatMap((piece, file) => {
    const col = GREAT_HALL_BOARD_TOP_LEFT.col + file;
    const at = (row: number, square: string): CastlePoiRef => ({
        id: `61_45_chess_${square}`,
        col,
        row,
        room: SEGMENT_61_45_CHASM_BRIDGE.id,
    });
    const fileName = String.fromCharCode(97 + file);
    return [
        { at: at(GREAT_HALL_BOARD_TOP_LEFT.row, `${fileName}8`), template: CHESS_PIECE_TEMPLATES[piece] },
        { at: at(GREAT_HALL_BOARD_TOP_LEFT.row + 1, `${fileName}7`), template: CHESS_PIECE_TEMPLATES.pawn },
    ];
});

/**
 * The board's beat: a piece wakes every `moveIntervalSec`, shows its move for `activationLeadSec`, then plays
 * it; `piecesPerActivation` pieces wake per beat. World seconds (a piece's Time Stop holds them).
 */
export const GREAT_HALL_BOARD_TEMPO = { moveIntervalSec: 1, activationLeadSec: 1, piecesPerActivation: 1 } as const;

/**
 * The board speeds up as it falls: two pieces a beat once half the army is gone, and a 0.7 s beat once three
 * quarters are. (The king's last stand is the king's own: `CHESS_KING_LAST_STAND`.)
 */
export const GREAT_HALL_BOARD_ESCALATION: readonly ChessBoardEscalationStage[] = [
    { clearedFraction: 0.5, piecesPerActivation: 2 },
    { clearedFraction: 0.75, moveIntervalSec: 0.7 },
];

export const GREAT_HALL_BOARD_DIRECTOR_ID = 'great_hall_board';

export const GREAT_HALL_BOARD_DIRECTOR: ChessBoardDirectorConfig = {
    type: 'chessBoard',
    id: GREAT_HALL_BOARD_DIRECTOR_ID,
    board: { ...GREAT_HALL_BOARD_TOP_LEFT, files: GREAT_HALL_BOARD_FILES, ranks: GREAT_HALL_BOARD_RANKS },
    // Heroes standing in a corridor mouth can still be struck from the board's edge.
    strikeMargin: 1,
    ...GREAT_HALL_BOARD_TEMPO,
    escalation: GREAT_HALL_BOARD_ESCALATION,
};

export const GREAT_HALL_CLEAR_BOARD_OBJECTIVE_ID = 'clear_board';
export const GREAT_HALL_FOLLOW_KING_OBJECTIVE_ID = 'follow_king';

export const GREAT_HALL = defineCastleMission({
    id: GREAT_HALL_MISSION_ID,
    name: SCRIPT.name,
    description: SCRIPT.description,
    preMissionStory: SCRIPT.preMissionStory,
    rooms: ROOMS,
    // The party lines up on the back rank, d1 outward.
    entry: hallPoi('61_45_board_back_rank'),
    partySpawnOffsets: PARTY_ROW_OFFSETS,
    objectives: [
        {
            id: GREAT_HALL_CLEAR_BOARD_OBJECTIVE_ID,
            objectiveType: ObjectiveType.KillTarget,
            label: SCRIPT.objectives.clear_board,
            toComplete: { type: 'noLivingUnitWithTag', tag: UnitTag.BoardPiece },
            progress: { type: 'unitsWithTagKilled', tag: UnitTag.BoardPiece },
            showObjectiveMarker: {
                enable: true,
                target: { type: 'nearestUnitTag', tag: UnitTag.BoardPiece },
                showOffscreen: true,
            },
        },
        {
            id: GREAT_HALL_FOLLOW_KING_OBJECTIVE_ID,
            objectiveType: ObjectiveType.ReachLocation,
            label: SCRIPT.objectives.follow_king,
            requiresCompletedId: GREAT_HALL_CLEAR_BOARD_OBJECTIVE_ID,
            toComplete: { type: 'allUnitsNearPosition', ...GREAT_HALL_NORTH_EXIT },
            showObjectiveMarker: {
                enable: true,
                target: {
                    type: 'position',
                    x: (GREAT_HALL_NORTH_EXIT.col + GREAT_HALL_NORTH_EXIT.width / 2) * CELL_SIZE,
                    y: (GREAT_HALL_NORTH_EXIT.row + 1) * CELL_SIZE,
                },
                showOffscreen: true,
            },
        },
    ],
    triggers: [
        {
            // The king has left: the way he went opens (the bars are tied to their brick and go with it).
            id: 'great_hall_north_gate_opens',
            events: [{ type: 'everyTick' }],
            conditions: [{ type: 'objectiveCompleted', objectiveId: GREAT_HALL_CLEAR_BOARD_OBJECTIVE_ID }],
            actions: [{ type: 'paintTerrain', cells: GREAT_HALL_NORTH_GATE_CELLS, terrain: TerrainType.Dirt }],
        },
    ],
    placedEnemies: GREAT_HALL_ARMY,
    directors: [GREAT_HALL_BOARD_DIRECTOR],
    spawnPreset: 'castle_scripted',
    // The board's own dark crystals light the room.
    wallCrystals: false,
    specialTiles: GREAT_HALL_BOARD_LIGHTS,
    doodads: [
        ...checkerboardDoodads(GREAT_HALL_BOARD_TOP_LEFT, GREAT_HALL_BOARD_FILES, GREAT_HALL_BOARD_RANKS),
        ...GREAT_HALL_GATE_CELLS.map((cell) => ({ defId: IRON_BARS_DOODAD_ID, ...cell })),
    ],
    // The gates are this mission's: the segment stays open for the rest of the castle.
    terrainOverrides: GREAT_HALL_GATE_CELLS.map((cell) => ({ ...cell, terrain: TerrainType.Brick })),
});
