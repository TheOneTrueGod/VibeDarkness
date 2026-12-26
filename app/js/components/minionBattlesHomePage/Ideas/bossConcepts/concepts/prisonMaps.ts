/**
 * The maps of the prison wing: the game's own rooms, with the page's furniture and markers on top. Gates, lamps, traps
 * and places are read from the missions, so the maps cannot drift from them.
 */
import { intakeDoodads } from '../../../../../games/minion_battles/storylines/WorldOfDarkness/missions/castle/intakeDoodads';
import {
    BUNKHOUSE_HUSK_CELLS,
    BUNKHOUSE_HUSK_ROUND_COLUMNS,
    FIRST_WARDEN_CELL,
    INTAKE_CRYSTALS,
    SECOND_WARDEN_CELL,
    intakeDirectors,
} from '../../../../../games/minion_battles/storylines/WorldOfDarkness/missions/castle/intakeLayout';
import {
    GAOL_BLOCK_CELLS,
    HEAD_WARDEN_CELL,
    LIGHTS_OUT_LAMPS,
    LIGHTS_OUT_WARDEN_CELL,
    LIGHTS_OUT_WINCH_CELL,
    LISTENING_CHAIR_CELL,
    SLEEPING_HUSK_CELLS,
    YARD_BELL_CELL,
    lightsOutDirectors,
    lightsOutTerrain,
} from '../../../../../games/minion_battles/storylines/WorldOfDarkness/missions/castle/lightsOutLayout';
import {
    LONG_WALK_DRAINS,
    LONG_WALK_FIRST_RAT,
    LONG_WALK_LAMPS,
    LONG_WALK_PLATES,
    LONG_WALK_RINGS,
    LONG_WALK_WARDEN_CELL,
    LONG_WALK_WINCHES,
    longWalkDirectors,
} from '../../../../../games/minion_battles/storylines/WorldOfDarkness/missions/castle/longWalkLayout';
import type { ConceptMapView, MapProp } from '../conceptTypes';
import { castleBlock } from '../castleBase';

type Box = readonly [col: number, row: number, w: number, h: number];

const bars = ([col, row, w, h]: Box): MapProp => ({ kind: 'bars', col, row, w, h });
const at = (kind: MapProp['kind'], spots: readonly (readonly [number, number])[]): MapProp[] => spots.map(([col, row]) => ({ kind, col, row }));
const shift = (props: readonly MapProp[], col: number, row: number): MapProp[] => props.map((p) => ({ ...p, col: p.col + col, row: p.row + row }));

// --- Mission 1: the intake (intake hall 59_46 and counting square 60_46), 44 x 22 -------------------------------------

/** How each piece of the mission's furniture is drawn here. Pieces not listed are too small for a map this size. */
const INTAKE_FURNITURE: Readonly<Record<string, Pick<MapProp, 'kind' | 'w' | 'h'>>> = {
    StrawBed: { kind: 'bed', w: 1, h: 2 },
    ChainRing: { kind: 'stake' },
    YardLamp: { kind: 'lamp' },
    LedgerDesk: { kind: 'table', w: 2, h: 1 },
    PortcullisWinch: { kind: 'table', w: 3, h: 3 },
};

/** Every gate a mission has, as it looks shut. Cell bars that start open are left out. */
const gateProps = (directors: ReturnType<typeof intakeDirectors>): MapProp[] =>
    directors.flatMap((d) =>
        d.type === 'gate' && !d.startsOpen ? [{ kind: d.look === 'door' ? ('door' as const) : ('bars' as const), col: d.area.col, row: d.area.row, w: d.area.cols, h: d.area.rows }] : [],
    );

/** The furniture, the wall crystals and the gates. */
const INTAKE_PROPS: readonly MapProp[] = [
    ...intakeDoodads().flatMap(({ defId, col, row }) => (INTAKE_FURNITURE[defId] ? [{ ...INTAKE_FURNITURE[defId], col, row }] : [])),
    ...INTAKE_CRYSTALS.map(({ col, row }): MapProp => ({ kind: 'candle', col, row })),
    // The door they came in by starts open, and is drawn shut as well.
    ...gateProps(intakeDirectors().map((d) => (d.type === 'gate' ? { ...d, startsOpen: false } : d))),
];

// --- Mission 2: the long walk (galleries 58_45 above sally port 58_46), 22 x 44 --------------------------------------

/** The middle of a winch is its cell; it is 3 x 3. */
const winchProp = ({ col, row }: { col: number; row: number }): MapProp => ({ kind: 'table', col: col - 1, row: row - 1, w: 3, h: 3 });

const WALK_PROPS: readonly MapProp[] = [
    ...gateProps(longWalkDirectors()),
    // The drain grates, in the walls beside the holes.
    ...LONG_WALK_DRAINS.map(({ col, row }) => bars([col < 16 ? col - 0.8 : col + 1, row, 0.8, 1])),
    ...Object.values(LONG_WALK_WINCHES).map(({ cell }) => winchProp(cell)),
    ...LONG_WALK_RINGS.map(({ col, row }): MapProp => ({ kind: 'stake', col, row })),
    ...LONG_WALK_LAMPS.map(({ col, row }): MapProp => ({ kind: 'lamp', col, row })),
];

// --- Mission 3 and the boss: the cell block (59-60 x 44-45), 44 x 44 ---------------------------------------------------

/** First column of each cell on the north and south sides. */
const LONG_CELLS = [7, 12, 17, 23, 28];
/** First row of each cell on the west and east sides. */
const SIDE_CELLS = [12, 17, 28, 33];

/** Where the yard can be seen through the wall. */
const WINDOWS: readonly Box[] = [
    [10, 26, 2, 4], [32, 26, 2, 4], [13, 32, 4, 2], [27, 32, 4, 2],
    [10, 14, 2, 4], [32, 14, 2, 4], [13, 10, 4, 2], [27, 10, 4, 2],
];

/** The yard's decorations for the whole block, the boss's part included. */
const BLOCK_PROPS: readonly MapProp[] = [
    ...WINDOWS.map(bars),
    bars([20, 32.2, 4, 0.8]),
    ...LONG_CELLS.map((c) => bars([c + 1, 5, 2, 1])),
    { kind: 'bed', col: 1.4, row: 1.4, w: 3, h: 3.6 },
    { kind: 'rug', col: 38, row: 40.2, w: 3.6, h: 2.6 },
    { kind: 'table', col: 40, row: 23.2, w: 2.6, h: 1.4 },
    { kind: 'bell', col: 21.5, row: 10.2 },
    ...at('stake', [[19, 19], [24, 19], [19, 24], [24, 24]]),
    ...at('lamp', [...LONG_CELLS.map((c) => [c + 1.5, 40] as const), ...SIDE_CELLS.slice(2).flatMap((r) => [[1, r + 1.5], [42, r + 1.5]] as const)]),
];

const LIGHTS_PROPS: readonly MapProp[] = [
    ...gateProps(lightsOutDirectors()),
    { kind: 'bell', col: YARD_BELL_CELL.col + 0.5, row: YARD_BELL_CELL.row + 0.5 },
    winchProp(LIGHTS_OUT_WINCH_CELL),
    { kind: 'rug', col: LISTENING_CHAIR_CELL.col - 1, row: LISTENING_CHAIR_CELL.row - 1, w: 3, h: 3 },
    ...LIGHTS_OUT_LAMPS.map(({ col, row }): MapProp => ({ kind: 'lamp', col, row })),
];

/** The mission cuts barred windows into the yard's wall, which the shared rooms do not have. */
function lightsOutRooms() {
    const terrain = castleBlock(59, 45, 2, 1).map((line) => [...line]);
    for (const { col, row, terrain: type } of lightsOutTerrain()) terrain[row][col] = type;
    return terrain;
}

const huskHoles = lightsOutDirectors().flatMap((d) => (d.type === 'packs' && d.id === 'lights_out_husks' ? d.holes : []));

// --- The whole wing: castle columns 58 to 60, rows 43 to 46 --------------------------------------------------------------

const plate = ([col, row, w, h]: Box) => ({ label: '', color: '#dbe4f0', fill: 0.75, shape: { kind: 'rect' as const, col, row, w, h } });

export const PRISON_MAPS: readonly ConceptMapView[] = [
    {
        id: 'wing',
        label: 'The prison, redrawn',
        caption: 'The rooms as they are in the game. Eight of the wing’s rooms have new floors. The doors to the rest of the castle stayed where they were, and so did the wall walks in the north. The yard is exactly where the boss fight has it.',
        terrain: () => castleBlock(58, 43, 3, 4),
        props: [
            ...shift(WALK_PROPS, 0, 44),
            ...shift(INTAKE_PROPS, 22, 66),
            // The north half is the boss's; the south half is mission 3's.
            ...shift(BLOCK_PROPS.filter((p) => p.row < 22 && p.kind !== 'bell'), 22, 22),
            ...shift(LIGHTS_PROPS, 22, 44),
        ],
        routes: [
            { label: '1. The Intake', color: '#4ade80', points: [[55, 87], [55, 82], [49, 81], [49, 74], [40, 76.5], [23, 76.5]] },
            { label: '2. The Long Walk', color: '#60a5fa', points: [[21, 76.5], [18.5, 77], [18.5, 84], [13, 84], [13, 70], [18.5, 66], [18.5, 47.5], [21.5, 47.5]] },
            { label: '3. Lights Out', color: '#c4b5fd', points: [[23, 47.5], [30, 47.5], [30, 58.5], [58, 58.5], [58, 47], [62, 47]] },
            { label: '4. The Jailor', color: '#ffb44d', points: [[44, 58], [44, 48]] },
        ],
        markers: [
            { n: 1, col: 53, row: 72, kind: 'start', title: 'Mission 1, The Intake', text: 'The bunkhouse, the counting square and the intake hall. You come up from the barracks lane.' },
            { n: 2, col: 13, row: 77, title: 'Mission 2, The Long Walk', text: 'The sally port and the galleries above it. No longer three rooms long: the guard room at the top is not part of it.' },
            { n: 3, col: 38, row: 58.5, title: 'Mission 3, Lights Out', text: 'The southern half of the cell block.' },
            { n: 4, col: 44, row: 41, kind: 'big', title: 'The Jailor', text: 'The finished fight, unchanged. It already loads these four rooms and seals off everything but the yard.' },
            { n: 5, col: 14, row: 33, title: 'Guard room', text: 'Its door into the king’s bedroom is walled up. Otherwise unchanged: the stair to the walls campsite, reached from the top of the long walk.' },
            { n: 6, col: 25, row: 25, title: 'The velvet cell', text: 'The northern half of the block is locked until the Jailor falls. Then this door opens.' },
        ],
    },
    {
        id: 'intake',
        label: '1. The Intake',
        caption: 'Built. Two pieces side by side, 44 by 22 tiles, with the gates drawn shut. The blue dots are wall crystals: all but two are dark until you walk into their room.',
        terrain: () => castleBlock(59, 46, 2, 1),
        props: INTAKE_PROPS,
        routes: [
            { label: 'The way through', color: '#4ade80', points: [[33, 21.5], [33, 16], [27, 16], [27, 11], [31, 10.5], [1.5, 10.5]] },
            ...BUNKHOUSE_HUSK_CELLS.map(({ row }, i) => ({
                label: i ? '' : 'The husks’ rounds',
                color: '#f87171',
                dashed: true,
                plain: true,
                points: BUNKHOUSE_HUSK_ROUND_COLUMNS.map((col) => [col + 0.5, row + 0.5] as const),
            })),
        ],
        markers: [
            { n: 1, col: 33, row: 19.5, kind: 'start', title: 'The way in', text: 'Up from the barracks lane. The door shuts once you are in the bunkhouse, and rats start to come in by it.' },
            { n: 2, col: BUNKHOUSE_HUSK_CELLS[0].col, row: BUNKHOUSE_HUSK_CELLS[0].row + 1.5, kind: 'enemy', title: 'The bunkhouse', text: 'Two husks walk its whole length. They only wake when hurt or bumped.' },
            { n: 3, col: FIRST_WARDEN_CELL.col, row: FIRST_WARDEN_CELL.row, kind: 'big', title: 'The counting square', text: 'Dark until you walk in. The first Iron Warden, alone. From half health, husks come in through both doorways from the bunkhouse.' },
            { n: 4, col: 36, row: 2, title: 'The ledger', text: 'On the counting table. Name. Crime. Door.' },
            { n: 5, col: SECOND_WARDEN_CELL.col, row: SECOND_WARDEN_CELL.row, kind: 'big', title: 'The intake hall', text: 'The bars open when the first Warden falls. The second stands at the winch, and four pillars stop his chain strip.' },
            { n: 6, col: 11, row: 2, kind: 'enemy', title: 'The pens', text: 'Six barred pens. Two open at a time, always on opposite sides of the hall.' },
            { n: 7, col: 1.4, row: 7.4, title: 'The portcullis', text: 'Goes up when the second Warden falls. Beyond it is the long walk.' },
        ],
    },
    {
        id: 'walk',
        label: '2. The Long Walk',
        caption: 'Built. Two pieces one above the other, 22 by 44 tiles, walked from the bottom up. The pale squares are floor plates, the iron circles in the lane are rings, and three sets of bars are each held by a winch.',
        terrain: () => castleBlock(58, 45, 1, 2),
        props: WALK_PROPS,
        zones: LONG_WALK_PLATES.map(({ plate: { col, row } }) => plate([col, row, 1, 1])),
        routes: [
            {
                label: 'The way through',
                color: '#60a5fa',
                points: [[21, 32.5], [18.5, 32.5], [18.5, 40], [13, 40], [13, 24], [15.5, 22.5], [18.5, 21], [18.5, 16.5], [14.5, 16.5], [18.5, 16.5], [18.5, 4.5], [13.5, 4.5], [18.5, 4.5], [18.5, 3.5], [21.6, 3.5]],
            },
            { label: 'The first rat', color: '#f87171', dashed: true, points: [[LONG_WALK_FIRST_RAT.from.col + 0.5, LONG_WALK_FIRST_RAT.from.row], [LONG_WALK_FIRST_RAT.to.col + 0.5, LONG_WALK_FIRST_RAT.to.row]] },
        ],
        markers: [
            { n: 1, col: 18.5, row: 30.4, kind: 'start', title: 'The gate room', text: 'You come in by the portcullis, which stays shut behind you.' },
            { n: 2, col: 15.5, row: 40, title: 'The first slits', text: 'Three slits on a slow beat, and nothing else.' },
            { n: 3, col: LONG_WALK_PLATES[0].plate.col, row: LONG_WALK_PLATES[0].plate.row + 2, title: 'The first plate', text: 'A rat runs over it as you come round the corner, and a crowd after it.' },
            { n: 4, col: LONG_WALK_WINCHES.drain.cell.col, row: LONG_WALK_WINCHES.drain.cell.row + 3, kind: 'enemy', title: 'The drain', text: 'Rats out of both grates by turns, a plate on each side, and the first winch.' },
            { n: 5, col: LONG_WALK_WINCHES.cell.cell.col, row: LONG_WALK_WINCHES.cell.cell.row, kind: 'enemy', title: 'The lowest cell', text: 'The second winch, and husks in the straw behind it.' },
            { n: 6, col: LONG_WALK_WARDEN_CELL.col, row: LONG_WALK_WARDEN_CELL.row, kind: 'big', title: 'The Warden', text: 'Stands at the top of the lane, in front of the winch room.' },
            { n: 7, col: LONG_WALK_WINCHES.top.cell.col, row: LONG_WALK_WINCHES.top.cell.row, kind: 'big', title: 'The winch room', text: 'The last winch opens the way out and shuts the drain.' },
            { n: 8, col: 14, row: 0.8, title: 'The stair', text: 'Up to the guard room. Shut in this mission.' },
        ],
    },
    {
        id: 'cells',
        label: '3. Lights Out',
        caption: 'Built. The southern half of the cell block, 44 by 22 tiles. You walk round three sides of the yard and see him through the bars from each of them. Every amber cell can be one of the two that stay lit.',
        terrain: lightsOutRooms,
        props: LIGHTS_PROPS,
        zones: [
            { label: 'The yard, and him in it', color: '#ffb44d', shape: { kind: 'rect', col: 12, row: 0, w: 20, h: 10 } },
            ...GAOL_BLOCK_CELLS.map(({ id, floor }) => ({
                label: id === 'south_3' ? 'Cells the bell can leave lit' : '',
                color: '#ffd36b',
                shape: { kind: 'rect' as const, col: floor.col, row: floor.row, w: floor.cols, h: floor.rows },
            })),
        ],
        routes: [
            { label: 'To the winch', color: '#c4b5fd', points: [[0.5, 3.5], [8, 3.5], [8, 14.5], [36, 14.5], [36, 3], [40, 3]] },
            { label: 'And back to the gate', color: '#ffb44d', dashed: true, points: [[36, 4], [36, 13.4], [22, 13.4], [22, 12]] },
        ],
        markers: [
            { n: 1, col: 2.5, row: 3.5, kind: 'start', title: 'The way in', text: 'From the long walk. The door shuts behind you.' },
            { n: 2, col: 8, row: 6, title: 'The first window', text: 'You see him walk to his bell. The first bell leaves the two cells beside you lit.' },
            { n: 3, col: SLEEPING_HUSK_CELLS[0].at[0].col, row: SLEEPING_HUSK_CELLS[0].at[0].row, kind: 'enemy', title: 'Somebody is in there', text: 'A husk asleep by a bed. There is another one in a cell on the east side.' },
            { n: 4, col: LIGHTS_OUT_WARDEN_CELL.col, row: LIGHTS_OUT_WARDEN_CELL.row, kind: 'big', title: 'The Iron Warden', text: 'In the south corridor, with the bell going.' },
            { n: 5, col: LISTENING_CHAIR_CELL.col, row: LISTENING_CHAIR_CELL.row, title: 'The Listening Room', text: 'A chair where the pipes from every cell come together. The bell never strikes in here.' },
            { n: 6, col: LIGHTS_OUT_WINCH_CELL.col, row: LIGHTS_OUT_WINCH_CELL.row, title: 'The office', text: 'The winch. Until it turns, the bell spares this room.' },
            { n: 7, col: HEAD_WARDEN_CELL.col, row: HEAD_WARDEN_CELL.row, kind: 'big', title: 'The Head Warden', text: 'Comes round the corner when the winch turns.' },
            { n: 8, col: 22, row: 11, kind: 'big', title: 'The yard gate', text: 'You pass it on the way and see it shut. When you come back, he opens it himself.' },
            ...huskHoles.map(({ col, row }, i) => ({ n: 9 + i, col, row, kind: 'enemy' as const, title: 'Out of the dark', text: 'The corridor goes on to the north half, shut off by bars. Husks come from here after a bell.' })),
        ],
    },
];
