/**
 * Lights Out (`027_royal_chambers`), the southern half of the cell block: where everything is, the bell, and who comes
 * when it rings.
 *
 * All cells are mission-global over the two rooms, 44 x 22: 59_45 is columns 0-21, 60_45 columns 22-43. The corridor
 * runs down the west side (columns 6-9), along the south (rows 12-16) and up the east side (columns 34-37), round the
 * walled yard (columns 12-31, rows 0-9) where the Jailor walks. Cells open off it on three sides. The party comes in
 * from the west, goes to the keeper's office in the north-east corner and back to the yard gate.
 */

import { ENEMY_HUSK } from '../../../../constants/enemyConstants';
import {
    HEAD_WARDEN_SHACKLE_ID,
    WARDEN_CALL_VARIABLE,
    WARDEN_NO_CHAINS_VARIABLE,
    WARDEN_SHACKLE_ID,
} from '../../../../card_defs/12_enemy_warden/wardenConstants';
import { JAILOR_ON_ROUNDS_CHARACTER_ID } from '../../../../card_defs/19_enemy_jailor/jailorConstants';
import { LIGHTS_OUT, LIGHTS_OUT_ID } from '../../../../card_defs/20_castle_traps/bellConstants';
import { TerrainType } from '../../../../terrain/TerrainType';
import type { DirectorConfig } from '../../../../game/directors/directorConfig';
import type { CellArea } from '../../../../game/directors/gate/gateDirector';
import type { Shelter } from '../../../../game/directors/shelterStrike/shelterStrikeDirector';
import type { MissionTerrainOverride } from '../../../BaseMissionDef';
import { WINCH_TILE_DEFAULTS } from '../../../specialTileDefs';
import type { SpecialTilePlacement } from '../../../types';
import { gaolLamps, type LampSpot } from './gaolLamps';

type Cell = { col: number; row: number };

// ---------------------------------------------------------------------------
// Battle variables
// ---------------------------------------------------------------------------

/** 1 = somebody has seen him through the first window: from now on he goes to ring his bell. */
export const LIGHTS_OUT_BELL_STARTED = 'lights_out_bell_started';
/** One more each time he rings it. */
export const LIGHTS_OUT_BELL_RUNG = 'lights_out_bell_rung';
/** One more each time the dark has come. Husks follow it. */
export const LIGHTS_OUT_LANDED = 'lights_out_landed';
/** 1 = the party has left the first corridor: from now on the bell brings husks. */
export const LIGHTS_OUT_HUSKS_COME = 'lights_out_husks_come';
/** 1 = the winch in the office has been turned. The Head Warden comes. */
export const LIGHTS_OUT_WINCH_TURNED = 'lights_out_winch_turned';
/** 1 = the Head Warden is down: no more bell, no more husks. */
export const LIGHTS_OUT_OVER = 'lights_out_over';
/** 1 = the party stands at the yard gate: he comes to open it. */
export const LIGHTS_OUT_AT_GATE = 'lights_out_at_gate';
/** 1 = he has opened it. */
export const LIGHTS_OUT_GATE_OPEN = 'lights_out_gate_open';

// ---------------------------------------------------------------------------
// Where things are
// ---------------------------------------------------------------------------

/** In front of the first window, in the west corridor. */
export const LIGHTS_OUT_FIRST_WINDOW_AREA: Readonly<CellArea> = { col: 6, row: 3, cols: 4, rows: 6 };
/** The south corridor past its first corner. */
export const LIGHTS_OUT_SOUTH_CORRIDOR: Readonly<CellArea> = { col: 12, row: 12, cols: 20, rows: 5 };
/** The Listening Room's floor, and the chair in the middle of it. */
export const LISTENING_ROOM: Readonly<CellArea> = { col: 34, row: 18, cols: 9, rows: 3 };
export const LISTENING_CHAIR_CELL: Readonly<Cell> = { col: 39, row: 19 };
/** The keeper's office, and the middle of the winch in it, 3 x 3 on the floor. */
export const KEEPERS_OFFICE: Readonly<CellArea> = { col: 39, row: 1, cols: 4, rows: 4 };
export const LIGHTS_OUT_WINCH_CELL: Readonly<Cell> = { col: 41, row: 2 };

/** The Iron Warden on the way there, in the south corridor. */
export const LIGHTS_OUT_WARDEN_CELL: Readonly<Cell> = { col: 27, row: 14 };
/** The Head Warden comes round the corner from the south corridor. */
export const HEAD_WARDEN_CELL: Readonly<Cell> = { col: 31, row: 14 };

/** Where he walks in the yard, where he stands to ring, and where he stands to open the gate. */
const JAILOR_ROUND: readonly Cell[] = [{ col: 14, row: 2 }, { col: 29, row: 2 }, { col: 29, row: 7 }, { col: 14, row: 7 }];
export const JAILOR_START_CELL: Readonly<Cell> = { col: 14, row: 7 };
/** Upper left cell of the bell, 2 x 2 on the yard's floor, and where he stands to ring it. */
export const YARD_BELL_CELL: Readonly<Cell> = { col: 21, row: 2 };
const AT_THE_BELL: Readonly<Cell> = { col: 21.5, row: 4.5 };
const AT_THE_GATE: Readonly<Cell> = { col: 21.5, row: 8.5 };

/** The barred windows between the corridor and the yard, which are wall on the shared map, and the yard gate. */
export const YARD_WINDOWS: readonly CellArea[] = [
    { col: 10, row: 4, cols: 2, rows: 4 },
    { col: 32, row: 4, cols: 2, rows: 4 },
    { col: 13, row: 10, cols: 4, rows: 2 },
    { col: 27, row: 10, cols: 4, rows: 2 },
];
export const YARD_GATE: Readonly<CellArea> = { col: 20, row: 10, cols: 4, rows: 2 };

/** The windows cut out of the yard's wall. Gates that never open bar them: seen through, not walked through. */
export function lightsOutTerrain(): MissionTerrainOverride[] {
    return YARD_WINDOWS.flatMap(({ col, row, cols, rows }) =>
        Array.from({ length: cols * rows }, (_, i) => ({
            col: col + (i % cols),
            row: row + Math.floor(i / cols),
            terrain: TerrainType.Dirt,
        })),
    );
}

// ---------------------------------------------------------------------------
// The cells
// ---------------------------------------------------------------------------

/** A cell of the block with the lamp that lights it. All of them are shelters from the bell. */
interface GaolCell {
    id: string;
    floor: CellArea;
    doorway: CellArea;
    lamp: LampSpot;
}

const westCell = (id: string, row: number): GaolCell => ({
    id,
    floor: { col: 1, row, cols: 4, rows: 4 },
    doorway: { col: 5, row: row + 1, cols: 1, rows: 2 },
    lamp: [0, row + 1],
});
const eastCell = (id: string, row: number): GaolCell => ({
    id,
    floor: { col: 39, row, cols: 4, rows: 4 },
    doorway: { col: 38, row: row + 1, cols: 1, rows: 2 },
    lamp: [43, row + 1],
});
const southCell = (id: string, col: number): GaolCell => ({
    id,
    floor: { col, row: 18, cols: 4, rows: 3 },
    doorway: { col: col + 1, row: 17, cols: 2, rows: 1 },
    lamp: [col + 1, 21],
});

/** Round the corridor the way the party walks it. */
export const GAOL_BLOCK_CELLS: readonly GaolCell[] = [
    westCell('west_1', 6),
    westCell('west_2', 11),
    southCell('south_1', 7),
    southCell('south_2', 12),
    southCell('south_3', 17),
    southCell('south_4', 23),
    southCell('south_5', 28),
    eastCell('east_2', 11),
    eastCell('east_1', 6),
];

const cellGateVariable = (id: string): string => `lights_out_cell_${id}`;
const cellLampGroup = (id: string): string => `lights_out_lamp_${id}`;

/** The northern ends of both corridors, behind which the block goes on in the dark. */
const HUSK_HOLES: readonly Cell[] = [{ col: 7, row: 1 }, { col: 35, row: 1 }];

/** Two husks asleep by the beds of each of these. */
export const SLEEPING_HUSK_CELLS: readonly { cellId: string; at: readonly Cell[] }[] = [
    { cellId: 'south_3', at: [{ col: 17, row: 20 }, { col: 20, row: 20 }] },
    { cellId: 'east_2', at: [{ col: 41, row: 11 }, { col: 41, row: 14 }] },
];

// ---------------------------------------------------------------------------
// Light
// ---------------------------------------------------------------------------

/**
 * It is never full dark in here: when the lamps are out the floor, and every warning on it, can still just be made out,
 * and nobody is hurt by the dark itself. Between `DARKNESS_FOG` and medium light.
 */
export const LIGHTS_OUT_AMBIENT_LIGHT = 3;

const CORRIDOR_LAMPS = 'lights_out_corridor';

export const LIGHTS_OUT_LAMPS: readonly SpecialTilePlacement[] = [
    ...GAOL_BLOCK_CELLS.flatMap(({ id, lamp }) => gaolLamps([lamp], cellLampGroup(id))),
    ...gaolLamps([[10, 2], [5, 10], [6, 17], [11, 11], [16, 17], [18, 11], [25, 11], [22, 17], [32, 11], [33, 17], [33, 9], [38, 10], [33, 2], [38, 5]], CORRIDOR_LAMPS),
    // These two never go out.
    ...gaolLamps([[42, 0, 5], [43, 19, 5], [33, 19, 5]]),
    // The yard is his, and always lit.
    ...gaolLamps([[12, 10, 5], [18, 10, 5], [25, 10, 5], [31, 10, 5], [11, 2, 6], [32, 2, 6]]),
];

export const LIGHTS_OUT_WINCH: SpecialTilePlacement = { ...WINCH_TILE_DEFAULTS, ...LIGHTS_OUT_WINCH_CELL };

// ---------------------------------------------------------------------------
// Gates, the bell and the husks
// ---------------------------------------------------------------------------

const SHELTERS: readonly Shelter[] = GAOL_BLOCK_CELLS.map(({ id, floor, doorway }) => ({
    id,
    area: floor,
    doorway,
    gateVariable: cellGateVariable(id),
    lampGroupId: cellLampGroup(id),
}));

/** Every cell starts open. */
export const LIGHTS_OUT_INITIAL_VARIABLES: Readonly<Record<string, number>> = Object.fromEntries(
    GAOL_BLOCK_CELLS.map(({ id }) => [cellGateVariable(id), 1]),
);

/** What the bell reaches: the corridor and its cells. Not the office and not the Listening Room. */
const BELL_AREA: readonly CellArea[] = [
    { col: 0, row: 2, cols: 6, rows: 3 },
    { col: 6, row: 0, cols: 4, rows: 17 },
    { col: 10, row: 12, cols: 24, rows: 5 },
    { col: 34, row: 0, cols: 4, rows: 17 },
    ...GAOL_BLOCK_CELLS.flatMap(({ floor, doorway }) => [floor, doorway]),
];

export function lightsOutDirectors(): DirectorConfig[] {
    return [
        // Shut for good: the door they came in by, and the corridor's two ends to the northern half.
        { type: 'gate', id: 'lights_out_entry', look: 'door', area: { col: 0, row: 2, cols: 1, rows: 3 } },
        { type: 'gate', id: 'lights_out_north_west', look: 'bars', area: { col: 6, row: 0, cols: 4, rows: 1 } },
        { type: 'gate', id: 'lights_out_north_east', look: 'bars', area: { col: 34, row: 0, cols: 4, rows: 1 } },
        ...YARD_WINDOWS.map((area, i) => ({ type: 'gate' as const, id: `lights_out_window_${i + 1}`, look: 'bars' as const, area })),
        { type: 'gate', id: 'lights_out_yard_gate', look: 'bars', area: YARD_GATE, openVariable: LIGHTS_OUT_GATE_OPEN, moveSeconds: 1.2 },
        ...GAOL_BLOCK_CELLS.map(({ id, doorway }) => ({
            type: 'gate' as const,
            id: `lights_out_cell_gate_${id}`,
            look: 'bars' as const,
            area: doorway,
            startsOpen: true,
            openVariable: cellGateVariable(id),
            moveSeconds: 0.4,
        })),
        // He walks his round, goes to ring his bell, and in the end comes to the gate and opens it himself.
        {
            type: 'rounds',
            id: 'lights_out_jailor',
            characterId: JAILOR_ON_ROUNDS_CHARACTER_ID,
            path: JAILOR_ROUND,
            errands: [
                { id: 'open_gate', due: { kind: 'variable', variable: LIGHTS_OUT_AT_GATE }, at: AT_THE_GATE, prepareSec: 1.2, raise: LIGHTS_OUT_GATE_OPEN, staySec: 60 },
                {
                    id: 'ring',
                    due: { kind: 'clock', everySeconds: 9, firstDelaySeconds: 1 },
                    at: AT_THE_BELL,
                    prepareSec: 0.8,
                    raise: LIGHTS_OUT_BELL_RUNG,
                    staySec: 1,
                    // He stands at his bell until the dark has come and gone.
                    stayWhileVariable: WARDEN_NO_CHAINS_VARIABLE,
                    startVariable: LIGHTS_OUT_BELL_STARTED,
                    stopWhenVariable: LIGHTS_OUT_OVER,
                },
            ],
        },
        {
            type: 'shelterStrike',
            id: 'lights_out_bell',
            area: BELL_AREA,
            shelters: SHELTERS,
            safeCount: 2,
            // Alone with it: a lit cell on either side. Then one with somebody in it, and a run.
            firstSafe: [['west_1', 'west_2'], ['south_3', 'south_1']],
            strike: { abilityId: LIGHTS_OUT_ID, damage: LIGHTS_OUT.damage, warnSec: LIGHTS_OUT.warnSec },
            lockSec: LIGHTS_OUT.lockSec,
            lampGroupIds: [CORRIDOR_LAMPS],
            cueVariable: LIGHTS_OUT_BELL_RUNG,
            quietAreas: [LISTENING_ROOM, KEEPERS_OFFICE],
            // Nobody is chained away from the light once it has rung. Being on a chain when it rings is another matter.
            waitsForCasts: [WARDEN_SHACKLE_ID, HEAD_WARDEN_SHACKLE_ID],
            maxWaitSec: 8,
            runningVariable: WARDEN_NO_CHAINS_VARIABLE,
            landedVariable: LIGHTS_OUT_LANDED,
            stopWhenVariable: LIGHTS_OUT_OVER,
            clockOverCharacterId: JAILOR_ON_ROUNDS_CHARACTER_ID,
        },
        // Every time the dark has come, somebody walks out of it: down the corridor from the northern half.
        {
            type: 'packs',
            id: 'lights_out_husks',
            template: { ...ENEMY_HUSK, unitAITreeId: 'hunt' },
            holes: HUSK_HOLES,
            from: 'farthest',
            size: [{ minPlayers: 1, count: 1 }, { minPlayers: 3, count: 2 }],
            maxAliveByPlayers: [{ minPlayers: 1, count: 2 }, { minPlayers: 2, count: 3 }, { minPlayers: 4, count: 5 }],
            clock: { cueVariable: LIGHTS_OUT_LANDED, delaySeconds: 2 },
            warnSeconds: 1,
            startVariable: LIGHTS_OUT_HUSKS_COME,
            stopWhenVariable: LIGHTS_OUT_OVER,
        },
        // And when a Warden calls for one.
        {
            type: 'packs',
            id: 'lights_out_called_husks',
            template: { ...ENEMY_HUSK, unitAITreeId: 'hunt' },
            holes: HUSK_HOLES,
            from: 'farthest',
            size: [{ minPlayers: 1, count: 1 }, { minPlayers: 2, count: 2 }],
            clock: { cueVariable: WARDEN_CALL_VARIABLE, delaySeconds: 1.5 },
            warnSeconds: 1,
            stopWhenVariable: LIGHTS_OUT_OVER,
        },
    ];
}
