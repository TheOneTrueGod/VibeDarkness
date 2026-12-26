/**
 * The Intake (`025_barracks_wing`), where prisoners were counted in: where everything is, and the gates and cells that
 * move while it is played.
 *
 * All cells are mission-global over the two rooms: the intake hall (59_46) is columns 0-21, the bunkhouse and the
 * counting square (60_46) are columns 22-43. The party comes up through the bunkhouse (south-east), through either of
 * its two doorways into the counting square (north-east), and west through the hall to the portcullis.
 */

import { ENEMY_CELL_RAT, ENEMY_HUSK } from '../../../../constants/enemyConstants';
import { WARDEN_CALL_VARIABLE } from '../../../../card_defs/12_enemy_warden/wardenConstants';
import type { CellReleaseCell } from '../../../../game/directors/cellRelease/cellReleaseDirector';
import type { DirectorConfig } from '../../../../game/directors/directorConfig';
import type { CellArea } from '../../../../game/directors/gate/gateDirector';
import { WALL_CRYSTAL_TILE_DEFAULTS } from '../../../specialTileDefs';
import type { EnemySpawnDef, LevelEvent, SpawnRect, SpecialTilePlacement } from '../../../types';

type Cell = { col: number; row: number };

// ---------------------------------------------------------------------------
// Battle variables
// ---------------------------------------------------------------------------

/** 1 = open. The door the party came in by; it starts open and shuts behind them. */
export const INTAKE_ENTRY_OPEN = 'intake_entry_open';
/** 1 = open. The bars between the counting square and the hall. Also: the first Warden is down. */
export const INTAKE_HALL_OPEN = 'intake_hall_open';
/** 1 = somebody has walked into the hall, so its cells start to open. */
export const INTAKE_HALL_ENTERED = 'intake_hall_entered';
/** 1 = the Warden at the winch is down: the portcullis goes up and no more cells open. */
export const INTAKE_DONE = 'intake_done';

// ---------------------------------------------------------------------------
// Where things are
// ---------------------------------------------------------------------------

/** The bunkhouse past the way in: once somebody is here the door shuts behind the party. */
export const INTAKE_BUNKHOUSE_AREA: Readonly<CellArea> = { col: 24, row: 13, cols: 18, rows: 5 };
/** The counting square's floor: its lights come on when somebody walks in. */
export const INTAKE_SQUARE_AREA: Readonly<CellArea> = { col: 23, row: 1, cols: 20, rows: 11 };
/** The hall's floor between its two walls, to tell when somebody has come in. */
export const INTAKE_HALL_AREA: Readonly<CellArea> = { col: 2, row: 4, cols: 18, rows: 14 };

/** The first Warden stands in the square, facing the doorway from the bunkhouse. */
export const FIRST_WARDEN_CELL: Readonly<Cell> = { col: 35, row: 7 };
/** The second stands at the winch, between the four pillars. */
export const SECOND_WARDEN_CELL: Readonly<Cell> = { col: 10, row: 10 };

/** Two husks who start by their beds, in the east half of the bunkhouse. The lane between their two rows stays free. */
export const BUNKHOUSE_HUSK_CELLS: readonly Cell[] = [
    { col: 38, row: 14 },
    { col: 38, row: 17 },
];

/** Each of them walks its row between these columns, first east and then the whole way to the west wall. */
export const BUNKHOUSE_HUSK_ROUND_COLUMNS = [40, 25] as const;

/** Just inside the door from the barracks lane: the rats come in here behind the party. */
const RAT_CELLS: Readonly<SpawnRect> = { minCol: 32, maxCol: 33, minRow: 18, maxRow: 19 };

/** The two doorways from the bunkhouse to the square. The Warden calls his husks in through them. */
const BUNKHOUSE_DOORWAYS: readonly CellReleaseCell[] = [26, 38].map((col) => ({
    at: { col, row: 14 },
    area: { col, row: 12, cols: 2, rows: 3 },
}));

/** Left column of the three pens on each side of the hall, west to east. Each is 4 wide with a 2-wide doorway. */
const PEN_COLUMNS = [3, 9, 15] as const;
type PenSide = 'north' | 'south';

interface IntakePen {
    side: PenSide;
    /** The pen's own floor. */
    floor: CellArea;
    /** The bars across its doorway. */
    doorway: CellArea;
    gateVariable: string;
}

const penAt = (column: number, side: PenSide): IntakePen => ({
    side,
    floor: { col: column, row: side === 'north' ? 1 : 19, cols: 4, rows: 2 },
    doorway: { col: column + 1, row: side === 'north' ? 3 : 18, cols: 2, rows: 1 },
    gateVariable: `intake_pen_${side}_${PEN_COLUMNS.indexOf(column as (typeof PEN_COLUMNS)[number]) + 1}`,
});

export const INTAKE_PENS: readonly IntakePen[] = (['north', 'south'] as const).flatMap((side) =>
    PEN_COLUMNS.map((column) => penAt(column, side)),
);

/** Two pens open together, always on opposite sides of the hall. */
const PEN_GROUPS: readonly (readonly CellReleaseCell[])[] = [
    [penAt(15, 'north'), penAt(3, 'south')],
    [penAt(3, 'north'), penAt(15, 'south')],
    [penAt(9, 'north'), penAt(9, 'south')],
].map((pens) =>
    pens.map(({ side, floor, gateVariable }) => ({
        at: { col: floor.col + 1, row: side === 'north' ? 2 : 19 },
        // The pen and its doorway.
        area: { ...floor, row: side === 'north' ? 1 : 18, rows: 3 },
        gateVariable,
    })),
);

// ---------------------------------------------------------------------------
// Light
// ---------------------------------------------------------------------------

/** Tiles a crystal shines at full strength, unless it says otherwise. It fades out over the six after that. */
const CRYSTAL_RADIUS = 5;

/**
 * Wall crystals, placed by hand: warnings on the floor are only drawn where there is light and standing in full
 * darkness hurts, so both fights need it on every tile, and none may stand at a gate, a pen, the winch or on a lamp
 * (`intakeDoodads.ts`). A crystal does not light the floor along its own wall past the next tile: corners and the ends
 * of a row are the best places, and `intakeMission.test.ts` finds what is left dark.
 */
const crystals = (dormant: boolean, cells: readonly (readonly [col: number, row: number, radius?: number])[]): SpecialTilePlacement[] =>
    cells.map(([col, row, radius = CRYSTAL_RADIUS]) => ({
        ...WALL_CRYSTAL_TILE_DEFAULTS,
        col,
        row,
        dormant,
        emitsLight: { ...WALL_CRYSTAL_TILE_DEFAULTS.emitsLight!, radius },
    }));

export const INTAKE_CRYSTALS: readonly SpecialTilePlacement[] = [
    // The one light of the square before the party is in it: beside the west doorway from the bunkhouse.
    ...crystals(false, [[25, 12, 3]]),
    // Beside the door the party comes in by, so that they do not start in the dark. None of it reaches the square.
    ...crystals(false, [[34, 19, 2]]),
    // The square, dark until somebody walks in, then all at once (`INTAKE_SQUARE_ROOM`).
    ...crystals(true, [[22, 1, 6], [43, 1, 6], [27, 0, 8], [37, 0, 8], [40, 12, 3], [33, 12, 6]]),
    // Both ends of the bunkhouse, for whoever stops beside them.
    ...crystals(true, [[23, 15, 6], [42, 15, 6]]),
    // The hall, on its pillars and in its corners: dark until its bars open, then all at once (`INTAKE_HALL_ROOM`).
    ...crystals(true, [[7, 7], [14, 7], [7, 13], [14, 13], [1, 5], [20, 5], [1, 16], [20, 16]]),
];
/** The bunkhouse and the square, walls included. */
export const INTAKE_SQUARE_ROOM: Readonly<CellArea> = { col: 22, row: 0, cols: 22, rows: 22 };
/** The whole room of the hall, walls included. */
export const INTAKE_HALL_ROOM: Readonly<CellArea> = { col: 0, row: 0, cols: 22, rows: 22 };

// ---------------------------------------------------------------------------
// Gates and cells
// ---------------------------------------------------------------------------

/** They come straight for the party, unlike the two by their beds. */
const CALLED_HUSK: EnemySpawnDef = { ...ENEMY_HUSK, unitAITreeId: 'hunt' };

const CALLED_HUSKS_ID = 'intake_called_husks';

/** Husks come in pairs, and never a pair before the last one is dead. World seconds. */
const HUSK_PAIRS = { warnSeconds: 2, delaySeconds: 12 } as const;

/** Rats, for as long as the prison is shut: this many, this often, and never more than `maxAlive` of them at once. */
const RATS = { count: 2, everyRounds: 0.5, maxAlive: 8 } as const;

/** Rats out of the entrance from the moment `afterTrigger` fires until `untilTrigger` does. */
export function intakeRats(gates: { afterTrigger: string; untilTrigger: string }): LevelEvent {
    return {
        type: 'continuousSpawn',
        trigger: { intervalRounds: RATS.everyRounds },
        maxAliveOfKind: RATS.maxAlive,
        spawns: [
            {
                characterId: ENEMY_CELL_RAT.characterId,
                unitAITreeId: ENEMY_CELL_RAT.unitAITreeId!,
                spawnCount: RATS.count,
                spawnBehaviour: 'anywhere',
                spawnRect: RAT_CELLS,
            },
        ],
        ...gates,
    };
}

export function intakeDirectors(): DirectorConfig[] {
    return [
        // The door from the barracks lane, shut behind the party.
        {
            type: 'gate',
            id: 'intake_entry',
            look: 'door',
            area: { col: 32, row: 20, cols: 2, rows: 1 },
            clearArea: { col: 32, row: 19, cols: 2, rows: 3 },
            startsOpen: true,
            openVariable: INTAKE_ENTRY_OPEN,
        },
        // The great hall's door, on the east side of the square. Shut for good.
        { type: 'gate', id: 'intake_great_hall_door', look: 'door', area: { col: 43, row: 9, cols: 1, rows: 3 } },
        // Between the square and the hall.
        {
            type: 'gate',
            id: 'intake_hall_gate',
            look: 'bars',
            area: { col: 21, row: 9, cols: 1, rows: 3 },
            openVariable: INTAKE_HALL_OPEN,
        },
        { type: 'gate', id: 'intake_portcullis', look: 'portcullis', area: { col: 0, row: 9, cols: 1, rows: 3 }, openVariable: INTAKE_DONE },
        ...INTAKE_PENS.map(({ doorway, gateVariable }) => ({
            type: 'gate' as const,
            id: `${gateVariable}_gate`,
            look: 'bars' as const,
            area: doorway,
            openVariable: gateVariable,
        })),
        // The first Warden bangs on the door at half health, and pairs come in from both sides until he falls.
        {
            type: 'cellRelease',
            id: CALLED_HUSKS_ID,
            template: CALLED_HUSK,
            groups: [BUNKHOUSE_DOORWAYS],
            ...HUSK_PAIRS,
            firstDelaySeconds: 0,
            startVariable: WARDEN_CALL_VARIABLE,
            stopWhenVariable: INTAKE_HALL_OPEN,
        },
        // The hall: pair after pair out of the pens until the Warden at the winch falls. His own call hurries them.
        {
            type: 'cellRelease',
            id: 'intake_pens',
            template: CALLED_HUSK,
            groups: PEN_GROUPS,
            ...HUSK_PAIRS,
            // Whoever the first Warden called may still be about.
            afterPrisonersOf: [CALLED_HUSKS_ID],
            firstDelaySeconds: 1.5,
            startVariable: INTAKE_HALL_ENTERED,
            stopWhenVariable: INTAKE_DONE,
            hurryVariable: WARDEN_CALL_VARIABLE,
        },
    ];
}
