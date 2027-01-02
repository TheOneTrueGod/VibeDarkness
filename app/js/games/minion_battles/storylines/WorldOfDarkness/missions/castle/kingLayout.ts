/**
 * Where things are in the Fallen King's two missions: The King's Court (`016_the_kings_court`, the throne room with the
 * board south of it) and The Last Light (`030_the_last_light`, the great hall, the churchyard and the chapel). Also the
 * directors of both: the lights and the dark behind them, and the shots out of it; in the first the pieces, the slits
 * and the gate, and in the second the chandelier and the ghosts of the churchyard.
 *
 * All cells are mission-global, and the two missions have different maps: each part below says how its rooms lie. The
 * fight's own numbers (health, timings, counts) are in `card_defs/21_enemy_king/kingConstants.ts`, what the king does
 * in `kingScripts.ts` beside it.
 *
 * Nobody has to hurt the king: what moves either mission on is lights that die.
 */

import { WALL_ARROW, WALL_ARROW_ID } from '../../../../card_defs/20_castle_traps/trapConstants';
import {
    ALTAR_PULSES_TO_WIN,
    ALTAR_PULSES_VARIABLE,
    DARK_EDGE_SHOT_ID,
    DARK_SHOT,
    ENEMY_KING_GHOST,
    FALLING_CHANDELIER_ID,
    KING_ALTAR,
    KING_ALTAR_AWAKE_VARIABLE,
    KING_BARRAGE,
    KING_BOARD_LEFT_VARIABLE,
    KING_BOARD_PIECE_HEALTH,
    KING_BOARD_PIECES,
    KING_BOARD_SLITS,
    KING_CALL_VARIABLE,
    KING_CHANDELIER,
    KING_CHANDELIER_DOWN_VARIABLE,
    KING_CHANDELIER_HITS_VARIABLE,
    KING_CHANDELIER_ID,
    KING_CHANDELIER_STUCK_VARIABLE,
    KING_EDGE,
    KING_EDGE_VOLLEYS_ID,
    KING_EDGE_WAVE,
    KING_ESCAPE,
    KING_GATE_OPEN_VARIABLE,
    KING_HALL_DARK_VARIABLE,
    KING_HALL_SHOTS,
    KING_LIGHTS,
    KING_LIGHTS_OUT_VARIABLE,
    KING_NAVE,
    KING_NAVE_DARK_VARIABLE,
    KING_NIGHTFALL_ID,
    KING_ROOM_VARIABLE,
    KING_ROOMS_ONE,
    KING_ROOMS_TWO,
    KING_SPARKS_LANDED_VARIABLE,
    KING_STEADY_GHOSTS,
    KING_THRONE_DARK_VARIABLE,
} from '../../../../card_defs/21_enemy_king/kingConstants';
import { CHESS_PIECE_TEMPLATES, ENEMY_DARK_WOLF } from '../../../../constants/enemyConstants';
import type { BoardBounds, BoardMovesetId } from '../../../../game/boardPieces/boardTypes';
import type { ChessBoardTempo } from '../../../../game/directors/chessBoard/chessBoardDirector';
import type { DirectorConfig } from '../../../../game/directors/directorConfig';
import type { EdgeVolleyPatternId } from '../../../../game/directors/edgeVolleys/edgeVolleyPatterns';
import type { EdgeVolleyCue } from '../../../../game/directors/edgeVolleys/edgeVolleysDirector';
import type { CellArea } from '../../../../game/directors/gate/gateDirector';
import type { LightPathDirectorConfig, PathPoint } from '../../../../game/directors/lightPath/lightPathDirector';
import type { RespawnerDirectorConfig } from '../../../../game/directors/respawner/respawnerDirector';
import type { SlitFacing, WallTrapVolley } from '../../../../game/directors/wallTraps/wallTrapsDirector';
import { resolveEnemySpawnStats } from '../../../../game/units/unit_defs/unitDef';
import { CELL_SIZE } from '../../../../terrain/TerrainGrid';
import {
    COURT_CRYSTAL_TILE_DEFAULTS,
    GAOL_LAMP_TILE_DEFAULTS,
    WALL_CRYSTAL_TILE_DEFAULTS,
    WINCH_TILE_DEFAULTS,
} from '../../../specialTileDefs';
import type { EnemySpawnDef, SpecialTilePlacement } from '../../../types';
import { SEGMENT_SIZE } from './castleSpawnPresets';
import { THRONE_ROOM_PILLARS } from './roomDoodads';

type Cell = { col: number; row: number };

const cells = (spots: readonly (readonly [col: number, row: number])[]): Cell[] => spots.map(([col, row]) => ({ col, row }));

/** Crystals on these wall cells: burning from the start, or dormant until somebody wakes them. */
export function kingCrystals(
    at: readonly Cell[],
    burning: boolean,
    kind: Omit<SpecialTilePlacement, 'col' | 'row'> = WALL_CRYSTAL_TILE_DEFAULTS,
): SpecialTilePlacement[] {
    return at.map(({ col, row }) => ({ ...kind, col, row, dormant: !burning }));
}

// ===========================================================================
// Part one, The King's Court: 61_44 (rows 0 to 21) above 61_45 (rows 22 to 43). The dark comes from the north.
// ===========================================================================

/** On the wall behind the throne. They burn from the start, and are the first to go. */
const BEHIND_THE_THRONE = cells([[8, 0], [13, 0]]);
/** One on each pillar, and one on either side of the south door. */
const DOWN_THE_AISLE: readonly Cell[] = [...THRONE_ROOM_PILLARS, ...cells([[9, 21], [12, 21]])];
/** Of those, the pair in front of the throne burns too. The party has to light the rest. */
const LIT_DOWN_THE_AISLE = 2;
/** In the order they die: pair by pair from the throne to the south door. */
export const KING_THRONE_CRYSTALS: readonly Cell[] = [...BEHIND_THE_THRONE, ...DOWN_THE_AISLE];
/** Along the edge of the board, from the north to the gate. */
export const KING_BOARD_CRYSTALS: readonly Cell[] = cells([[9, 28], [15, 31], [6, 33], [15, 35], [9, 37]]);

/** The floor inside the throne room's walls. */
const THRONE_FLOOR: CellArea = { col: 1, row: 1, cols: 20, rows: 20 };
/** The corridor and the board: everything south of the throne room's door. */
export const KING_BOARD_ROOM: CellArea = { col: 0, row: SEGMENT_SIZE, cols: SEGMENT_SIZE, rows: SEGMENT_SIZE };
/** The board's squares. Its top-left one is a light square, as in the Great Hall mission. */
export const KING_BOARD: BoardBounds = { col: 7, row: 29, files: 8, ranks: 8 };
const BOARD_FLOOR: CellArea = { col: KING_BOARD.col, row: KING_BOARD.row, cols: KING_BOARD.files, rows: KING_BOARD.ranks };

/** The south door of the throne room. Both winches have to be turned before its portcullis goes up. */
export const KING_DOOR: CellArea = { col: 10, row: 21, cols: 2, rows: 1 };
export const KING_DOOR_ID = 'king_door';
/** 1 once both winches are turned. */
export const KING_DOOR_OPEN_VARIABLE = 'king_door_open';
/** In the two corners beside the door. `cell` is the middle of the winch, 3 x 3 on the floor. */
export const KING_WINCHES = {
    west: { groupId: 'king_winch_west', cell: { col: 2, row: 19 } },
    east: { groupId: 'king_winch_east', cell: { col: 19, row: 19 } },
} as const satisfies Record<string, { groupId: string; cell: Cell }>;
/** Six seconds each, and it slips back slowly: whoever has to step out of a blow does not start over. */
const WINCH_TURNS = { durationSeconds: 6, drainPerSecond: 0.05 } as const;

/** The way out, right behind the board. It goes up while the last crystals still burn (`KING_ESCAPE`). */
export const KING_GATE: CellArea = { col: 10, row: 37, cols: 2, rows: 1 };
export const KING_GATE_ID = 'king_gate';
/** From the gate on to the south, as wide as the map: a hero in here has left the board. */
export const KING_BEHIND_THE_GATE: CellArea = { col: 0, row: KING_GATE.row, cols: SEGMENT_SIZE, rows: 2 * SEGMENT_SIZE - KING_GATE.row };
/** Past the gate, at the end of the corridor to the great hall. */
export const KING_COURT_EXIT: CellArea = { col: 10, row: 40, cols: 2, rows: 4 };

/**
 * Light from the great hall once the gate goes up: one lamp beside it, which reaches the last three ranks of the board,
 * and one further down the corridor.
 */
export const KING_GATE_LAMPS_GROUP = 'king_gate_lamps';
const GATE_LAMPS: readonly Cell[] = cells([[12, 37], [9, 40]]);

/** 1 once the party has come to the board. The lights there wait for it, and so do the pieces and the slits. */
export const KING_BOARD_ENTERED_VARIABLE = 'king_board_entered';
/** With the throne room dark and its door open, the board waits this long for whoever is still on the way. */
export const KING_WAITS_FOR_PARTY_SEC = 10;

/**
 * The dark has the wall behind the throne from the start. The edge lies just past it, so there is open floor in front
 * of it for its first shots to start on.
 */
const DARK_STARTS_AT_PX = 1.1 * CELL_SIZE;
/** Those behind the throne die by themselves, right after his words. All others in the throne room wait for a Decree. */
const OPENING_LIGHTS = { lights: BEHIND_THE_THRONE.length, afterSec: 1 } as const;
/** When the party leaves early, the dark follows this fast to the south door, and then at its usual pace. */
const FOLLOWS_TO_THE_DOOR = { px: KING_DOOR.row * CELL_SIZE, perSec: 120 } as const;

/** The crystals of both rooms, the winches, and the lamps behind the gate, which are out. */
export function kingsCourtTiles(): SpecialTilePlacement[] {
    return [
        ...kingCrystals([...BEHIND_THE_THRONE, ...DOWN_THE_AISLE.slice(0, LIT_DOWN_THE_AISLE)], true, COURT_CRYSTAL_TILE_DEFAULTS),
        ...kingCrystals(DOWN_THE_AISLE.slice(LIT_DOWN_THE_AISLE), false, COURT_CRYSTAL_TILE_DEFAULTS),
        ...kingCrystals(KING_BOARD_CRYSTALS, true),
        ...Object.values(KING_WINCHES).map(({ groupId, cell }) => ({ ...WINCH_TILE_DEFAULTS, ...cell, groupId, activation: WINCH_TURNS })),
        ...GATE_LAMPS.map((cell) => ({ ...GAOL_LAMP_TILE_DEFAULTS, ...cell, groupId: KING_GATE_LAMPS_GROUP, dormant: true })),
    ];
}

// --- Shots out of the dark ------------------------------------------------------

/** Shots when a light dies and when he calls for them. */
function volleysIn(room: number, area: CellArea, patterns: readonly EdgeVolleyPatternId[], wave?: EdgeVolleyCue['wave']): EdgeVolleyCue[] {
    const whileVariable = { name: KING_ROOM_VARIABLE, is: room };
    return [
        { variable: KING_LIGHTS_OUT_VARIABLE, whileVariable, area, patterns, ...(wave ? { wave } : {}) },
        { variable: KING_CALL_VARIABLE, whileVariable, area, patterns },
    ];
}

// --- The pieces -------------------------------------------------------------------

/** The Great Hall mission's first, easy pace: one piece a second. */
const PIECE_TEMPO: Partial<ChessBoardTempo> = { moveIntervalSec: 1, piecesPerActivation: 1 };
/** Who comes out of the dark, in turn. */
const PIECES_IN_TURN: readonly BoardMovesetId[] = ['knight', 'pawn', 'rook', 'pawn', 'bishop', 'pawn'];
/** From a place coming free to the next piece: two seconds. */
const NEXT_PIECE_ROUNDS = 0.2;

function weakPiece(moveset: BoardMovesetId): EnemySpawnDef {
    const template = CHESS_PIECE_TEMPLATES[moveset];
    return { ...template, hp: Math.round(resolveEnemySpawnStats(template).hp * KING_BOARD_PIECE_HEALTH) };
}

// --- The slits --------------------------------------------------------------------

const LEFT_WALL_COL = KING_BOARD.col - 1;
const RIGHT_WALL_COL = KING_BOARD.col + KING_BOARD.files;
/** The party gets this long to look at the board before the first arrow is announced. */
const FIRST_ARROW_SEC = 4;
/** None at the first rank, where the party comes in. */
const SLIT_ROWS = Array.from({ length: KING_BOARD.ranks - 1 }, (_, i) => KING_BOARD.row + 1 + i);

/** The slits of one side wall, one after another for ever, in a new order each time. None where a crystal hangs. */
function slitsIn(id: string, col: number, facing: SlitFacing, firstSec: number, everySec: number): WallTrapVolley {
    const slits = SLIT_ROWS
        .filter((row) => !KING_BOARD_CRYSTALS.some((crystal) => crystal.col === col && crystal.row === row))
        .map((row) => ({ col, row, facing }));
    // The two walls take turns, so each shoots at every other beat.
    const staggerSec = 2 * everySec;
    return { id, slits, staggerSec, shuffled: true, cue: { kind: 'beat', everySec: slits.length * staggerSec, firstSec } };
}

/** Both walls, an arrow every `everySec`, from one battle variable to another. */
function boardSlits(
    id: string,
    { everySec, firstSec, from, until }: { everySec: number; firstSec: number; from: string; until: string },
): DirectorConfig {
    return {
        type: 'wallTraps',
        id,
        // The dark's own: the pieces walk through their lines unharmed.
        side: 'enemy',
        arrow: { ...WALL_ARROW, abilityId: WALL_ARROW_ID },
        volleys: [
            slitsIn('left', LEFT_WALL_COL, 'east', firstSec, everySec),
            slitsIn('right', RIGHT_WALL_COL, 'west', firstSec + everySec, everySec),
        ],
        startVariable: from,
        stopWhenVariable: until,
    };
}

/** The lights and the dark of both rooms, and what the board brings. The dark first: the rest read it. */
export function kingsCourtDirectors(): DirectorConfig[] {
    return [
        {
            type: 'nightfall',
            id: KING_NIGHTFALL_ID,
            axis: 'y',
            startAtPx: DARK_STARTS_AT_PX,
            ...KING_EDGE,
            stages: [
                {
                    id: 'throne',
                    lights: KING_THRONE_CRYSTALS,
                    ...KING_LIGHTS,
                    by: 'rush',
                    opening: OPENING_LIGHTS,
                    doneVariable: KING_THRONE_DARK_VARIABLE,
                },
                {
                    id: 'board',
                    lights: KING_BOARD_CRYSTALS,
                    startVariable: KING_BOARD_ENTERED_VARIABLE,
                    hurriesTo: FOLLOWS_TO_THE_DOOR,
                    ...KING_LIGHTS,
                    by: 'clock',
                    fewLeft: { count: KING_ESCAPE.crystalsLeft, variable: KING_GATE_OPEN_VARIABLE },
                },
            ],
            stageVariable: KING_ROOM_VARIABLE,
            deadLightsVariable: KING_LIGHTS_OUT_VARIABLE,
        },
        {
            type: 'edgeVolleys',
            id: KING_EDGE_VOLLEYS_ID,
            cues: [
                ...volleysIn(KING_ROOMS_ONE.throne, THRONE_FLOOR, ['rows'], { ...KING_EDGE_WAVE, template: ENEMY_KING_GHOST }),
                ...volleysIn(KING_ROOMS_ONE.board, BOARD_FLOOR, ['rows', 'cross']),
            ],
            shot: { ...DARK_SHOT, abilityId: DARK_EDGE_SHOT_ID },
        },
        // The next piece before the board's beat, so it is claimed in the tick it rises.
        {
            type: 'respawner',
            id: 'king_board_pieces',
            template: weakPiece(PIECES_IN_TURN[0]!),
            templatesInTurn: PIECES_IN_TURN.map(weakPiece),
            aheadOfDark: { area: BOARD_FLOOR, tiles: 0.5 },
            maxAliveByPlayers: KING_BOARD_PIECES,
            delayRounds: NEXT_PIECE_ROUNDS,
            quickens: {
                whenVariable: KING_GATE_OPEN_VARIABLE,
                delayRounds: KING_ESCAPE.nextPieceRounds,
                maxAliveByPlayers: KING_ESCAPE.pieces,
            },
            startVariable: KING_BOARD_ENTERED_VARIABLE,
            stopWhenVariable: KING_BOARD_LEFT_VARIABLE,
        },
        {
            type: 'chessBoard',
            id: 'king_board',
            board: KING_BOARD,
            ...PIECE_TEMPO,
            // No army in its ranks here, so no opening to play.
            openings: [],
            keepsGoing: { stopWhenVariable: KING_BOARD_LEFT_VARIABLE },
            quickens: { whenVariable: KING_GATE_OPEN_VARIABLE, ...KING_ESCAPE.pieceTempo },
        },
        boardSlits('king_board_slits', {
            everySec: KING_BOARD_SLITS.everySec,
            firstSec: FIRST_ARROW_SEC,
            from: KING_BOARD_ENTERED_VARIABLE,
            until: KING_GATE_OPEN_VARIABLE,
        }),
        boardSlits('king_escape_slits', {
            everySec: KING_ESCAPE.slitsEverySec,
            firstSec: 0,
            from: KING_GATE_OPEN_VARIABLE,
            until: KING_BOARD_LEFT_VARIABLE,
        }),
        { type: 'gate', id: KING_DOOR_ID, look: 'portcullis', area: KING_DOOR, openVariable: KING_DOOR_OPEN_VARIABLE },
        { type: 'gate', id: KING_GATE_ID, look: 'portcullis', area: KING_GATE, openVariable: KING_GATE_OPEN_VARIABLE },
    ];
}

// ===========================================================================
// Part two, The Last Light: 61_46 (cols 0 to 21), 62_46 (22 to 43) and 63_46 (44 to 65). The dark comes from the west.
// ===========================================================================

/** In the order they die: from west to east. */
export const KING_HALL_CRYSTALS: readonly Cell[] = cells([[0, 12], [4, 4], [7, 9], [9, 0], [14, 9], [14, 17], [17, 4]]);
/**
 * In pairs, one on either side: on the columns at the ends of the pews, along the aisle, and the last pair in the
 * transept. Dark until the sparks of his barrage light them, in this order, and then they die in the same one. The dark
 * stops short of the next pair every time, and with the last one it has come to rest outside the altar's light.
 */
export const KING_CHAPEL_CRYSTALS: readonly Cell[] = cells([
    [33, 8], [33, 12], [37, 12], [37, 8], [41, 8], [41, 12], [45, 12], [45, 8], [53, 3], [53, 17],
]);
/** The altar stands on open floor, just in front of the brick of the east wall's shrine. */
export const KING_ALTAR_CELL: Cell = { col: 59, row: 10 };
/**
 * What the sparks light that his barrage knocks out of the chandelier, blow by blow: one crystal after another up the
 * aisle, so the party sees where to go while he is at it. The altar comes on with the last one.
 */
export const KING_SPARKS_LIGHT: readonly (readonly Cell[])[] = KING_CHAPEL_CRYSTALS.map((crystal, i) =>
    i === KING_CHAPEL_CRYSTALS.length - 1 ? [crystal, KING_ALTAR_CELL] : [crystal],
);
/** A plain crystal tile, and the only one of its kind here: light waves go out from tiles of a kind. */
export const KING_ALTAR_TILE = 'Crystal';
/** Roots of the Snapjaws on either side of the churchyard path. */
export const KING_YARD_SNAPJAWS: readonly Cell[] = cells([[23, 5], [27, 6], [27, 13], [23, 14]]);
/** The party starts round here, in the middle of the great hall: in the light of the chandelier (`CHANDELIER_HOOK`). */
export const KING_HALL_ENTRY: Cell = { col: 10, row: 10 };
/** He comes out of the west wall, in front of its door. */
export const KING_HALL_START: Cell = { col: 2, row: 10 };

/** The floor inside the walls. */
const HALL_FLOOR: CellArea = { col: 1, row: 1, cols: 20, rows: 20 };
const YARD_FLOOR: CellArea = { col: 22, row: 3, cols: 6, rows: 15 };
/** With the aisle in the middle. */
const NAVE_FLOOR: CellArea = { col: 29, row: 6, cols: 21, rows: 9 };
/** The crossing and the chancel, up to the altar. */
const ALTAR_FLOOR: CellArea = { col: 49, row: 4, cols: 12, rows: 13 };

const middleOf = ({ col, row }: Cell): PathPoint => ({ col: col + 0.5, row: row + 0.5 });
const firstChapelLightPx = (KING_CHAPEL_CRYSTALS[0]!.col + 0.5) * CELL_SIZE;
const altarPx = (KING_ALTAR_CELL.col + 0.5) * CELL_SIZE;

// --- The way of the chandelier ---------------------------------------------------

/** The dark comes no further into the hall than this by itself. */
const HALL_EDGE_STOPS_AT_PX = 5 * CELL_SIZE;
/** The middle of the hall. */
const CHANDELIER_HOOK: PathPoint = { col: 11, row: 10.5 };
/**
 * As the dark comes in, the hook moves east, about as far. It ends over the aisle between the tables (cols 15 and 16)
 * and swings no wider than that, so it comes down on open floor.
 */
const CHANDELIER_BEFORE_THE_DARK: LightPathDirectorConfig['swing']['withDark'] = {
    edgeFromPx: DARK_STARTS_AT_PX,
    edgeToPx: HALL_EDGE_STOPS_AT_PX,
    to: { col: 16, row: 10.5 },
    reachPx: { x: 0.85 * CELL_SIZE, y: KING_CHANDELIER.swing.reachPx.y },
};
/**
 * From wherever it came down into the lane between the tables (rows 10 and 11, open from wall to wall), out of the east
 * door and along the yard's path, where it sticks between the Snapjaws. That is as far as it gets: he breaks it there.
 */
const CHANDELIER_WAY: LightPathDirectorConfig['roll'] = [
    { to: { col: 16, row: 11 }, pxPerSec: KING_CHANDELIER.hallPxPerSec },
    { to: { col: 22, row: 10.5 }, pxPerSec: KING_CHANDELIER.hallPxPerSec },
    { to: { col: 25, row: 10.5 }, pxPerSec: KING_CHANDELIER.yardPxPerSec, waitSec: KING_CHANDELIER.stuckSec },
];
/** Behind it the dark is as quick as it is, and a bit: it came down a long way ahead of the edge. */
const EDGE_BEHIND_CHANDELIER_PX_PER_SEC = KING_CHANDELIER.hallPxPerSec + 10;
/** The dark waits here for the chapel's lights to catch fire. */
const CHAPEL_EDGE_STOPS_AT_PX = firstChapelLightPx - KING_EDGE.holdBackPx;
/** One round of guarding at the altar, about as long as the king's loop there (`kingScripts.ts`). */
const ALTAR_CYCLE_SEC = 36;

/** Every crystal and the altar. Only the great hall's burn. Nobody can wake the others by standing near them. */
export function lastLightLights(): SpecialTilePlacement[] {
    const { amount, radius } = KING_ALTAR.light;
    return [
        ...kingCrystals(KING_HALL_CRYSTALS, true),
        ...kingCrystals(KING_CHAPEL_CRYSTALS, false).map((tile) => ({ ...tile, activationLocked: true })),
        {
            defId: KING_ALTAR_TILE,
            ...KING_ALTAR_CELL,
            hp: 1,
            maxHp: 1,
            emitsLight: { lightAmount: amount, radius, lightType: 'FireLight' },
            dormant: true,
            activationLocked: true,
            lightDrainImmune: true,
        },
    ];
}

/** Shots out of the edge in the hall, in turn. */
const HALL_PATTERNS: readonly EdgeVolleyPatternId[] = ['run', 'slant', 'fans'];

/** Ghosts out of the edge, one after another, for as long as `when` says. */
function steadyGhosts(
    id: string,
    area: CellArea,
    when: Pick<RespawnerDirectorConfig, 'firstDelayRounds' | 'startVariable' | 'stopWhenVariable'>,
): DirectorConfig {
    return {
        type: 'respawner',
        id,
        template: ENEMY_KING_GHOST,
        aheadOfDark: { area, tiles: 0.5 },
        maxAliveByPlayers: KING_STEADY_GHOSTS.count,
        delayRounds: KING_STEADY_GHOSTS.delayRounds,
        ...when,
    };
}

/** Between the pews, and where there are none. Each side has as many as the other, and no hole is on both lists. */
const GHOSTS_IN_THE_PEWS: readonly Cell[] = cells([[32, 13], [34, 7], [36, 13], [38, 7], [40, 13], [43, 7], [46, 13], [46, 7]]);
const WOLVES_IN_THE_PEWS: readonly Cell[] = cells([[34, 13], [36, 7], [38, 13], [40, 7], [43, 13], [49, 6]]);

/** They wait in the dark between the pews, and come out as a hero passes on the way to the altar. */
function pewAmbush(id: string, template: EnemySpawnDef, ambushes: number, holes: readonly Cell[]): DirectorConfig {
    const { nearPx, warnSec, size } = KING_NAVE.ambush;
    return {
        type: 'packs',
        id,
        template,
        holes,
        size,
        clock: { whenNearPx: nearPx, ambushes },
        warnSeconds: warnSec,
        // As soon as the lights call the party up the aisle.
        startVariable: KING_CHANDELIER_STUCK_VARIABLE,
        stopWhenVariable: KING_NAVE_DARK_VARIABLE,
    };
}

/** The chandelier, the lights and the dark of all three rooms, and what comes out of the dark. The chandelier first: the dark follows it. */
export function lastLightDirectors(): DirectorConfig[] {
    const { light, swing, fall, quickens, heals, liftsDark } = KING_CHANDELIER;
    return [
        {
            type: 'lightPath',
            id: KING_CHANDELIER_ID,
            light: { ...light, lightType: 'FireLight' },
            look: 'chandelier',
            swing: { ...swing, hook: CHANDELIER_HOOK, withDark: CHANDELIER_BEFORE_THE_DARK },
            fall: { ...fall, whenVariable: KING_HALL_DARK_VARIABLE, abilityId: FALLING_CHANDELIER_ID },
            roll: CHANDELIER_WAY,
            liftsDark,
            quickens,
            heals,
            fallenVariable: KING_CHANDELIER_DOWN_VARIABLE,
            arrivedVariable: KING_CHANDELIER_STUCK_VARIABLE,
            shatters: { whenVariable: KING_ALTAR_AWAKE_VARIABLE },
            sparks: {
                countVariable: KING_CHANDELIER_HITS_VARIABLE,
                to: KING_SPARKS_LIGHT.map((lights) => lights.map(middleOf)),
                flySec: KING_BARRAGE.sparksFlySec,
                landedVariable: KING_SPARKS_LANDED_VARIABLE,
            },
            goalPips: { at: middleOf(KING_ALTAR_CELL), variable: ALTAR_PULSES_VARIABLE, of: ALTAR_PULSES_TO_WIN },
        },
        {
            type: 'nightfall',
            id: KING_NIGHTFALL_ID,
            axis: 'x',
            startAtPx: DARK_STARTS_AT_PX,
            ...KING_EDGE,
            stages: [
                {
                    id: 'hall',
                    lights: KING_HALL_CRYSTALS,
                    ...KING_LIGHTS,
                    by: 'clock',
                    notPastPx: HALL_EDGE_STOPS_AT_PX,
                    doneVariable: KING_HALL_DARK_VARIABLE,
                },
                // Nothing dies in the yard. The stage is the way of the chandelier, and the barrage that breaks it.
                {
                    id: 'yard',
                    lights: [],
                    startVariable: KING_CHANDELIER_DOWN_VARIABLE,
                    ...KING_LIGHTS,
                    by: 'clock',
                    behindLightPath: KING_CHANDELIER_ID,
                    edgePxPerSec: EDGE_BEHIND_CHANDELIER_PX_PER_SEC,
                    notPastPx: CHAPEL_EDGE_STOPS_AT_PX,
                },
                // Its pause is the start the party gets. He is quick now, and the dark follows him up the aisle.
                {
                    id: 'nave',
                    lights: KING_CHAPEL_CRYSTALS,
                    startVariable: KING_ALTAR_AWAKE_VARIABLE,
                    ...KING_NAVE.lights,
                    by: 'clock',
                    edgePxPerSec: KING_NAVE.edgePxPerSec,
                    doneVariable: KING_NAVE_DARK_VARIABLE,
                },
                {
                    id: 'altar',
                    lights: [],
                    ...KING_LIGHTS,
                    by: 'clock',
                    pressesTo: {
                        px: altarPx - KING_ALTAR.keepsOffTiles * CELL_SIZE,
                        perSec: (KING_ALTAR.pressTilesPerCycle * CELL_SIZE) / ALTAR_CYCLE_SEC,
                    },
                },
            ],
            stageVariable: KING_ROOM_VARIABLE,
            deadLightsVariable: KING_LIGHTS_OUT_VARIABLE,
        },
        {
            type: 'edgeVolleys',
            id: KING_EDGE_VOLLEYS_ID,
            cues: [
                {
                    beat: KING_HALL_SHOTS.opening,
                    whileVariable: { name: KING_LIGHTS_OUT_VARIABLE, is: 0 },
                    area: HALL_FLOOR,
                    patterns: HALL_PATTERNS,
                },
                {
                    beat: KING_HALL_SHOTS.between,
                    whileVariable: { name: KING_LIGHTS_OUT_VARIABLE, from: 1, to: KING_HALL_CRYSTALS.length - 1 },
                    area: HALL_FLOOR,
                    patterns: HALL_PATTERNS,
                },
                ...volleysIn(KING_ROOMS_TWO.hall, HALL_FLOOR, ['shatter'], { ...KING_EDGE_WAVE, template: ENEMY_KING_GHOST }),
                ...volleysIn(KING_ROOMS_TWO.nave, NAVE_FLOOR, ['slant', 'fans']),
                ...volleysIn(KING_ROOMS_TWO.altar, ALTAR_FLOOR, ['run']),
            ],
            shot: { ...DARK_SHOT, abilityId: DARK_EDGE_SHOT_ID },
        },
        steadyGhosts('king_hall_ghosts', HALL_FLOOR, {
            firstDelayRounds: KING_STEADY_GHOSTS.firstInHallRounds,
            stopWhenVariable: KING_CHANDELIER_DOWN_VARIABLE,
        }),
        steadyGhosts('king_yard_ghosts', YARD_FLOOR, {
            startVariable: KING_CHANDELIER_DOWN_VARIABLE,
            stopWhenVariable: KING_ALTAR_AWAKE_VARIABLE,
        }),
        pewAmbush('king_pew_ghosts', ENEMY_KING_GHOST, KING_NAVE.ambush.ghosts, GHOSTS_IN_THE_PEWS),
        pewAmbush('king_pew_wolves', ENEMY_DARK_WOLF, KING_NAVE.ambush.wolves, WOLVES_IN_THE_PEWS),
    ];
}
