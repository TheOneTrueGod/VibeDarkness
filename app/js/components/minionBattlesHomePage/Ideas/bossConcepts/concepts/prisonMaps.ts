/**
 * The maps of the prison wing: the game's own rooms, with the page's furniture and markers on top. Mission 1's gates,
 * furniture and places are read from the mission, so its map cannot drift from it.
 */
import { intakeDoodads } from '../../../../../games/minion_battles/storylines/WorldOfDarkness/missions/castle/intakeDoodads';
import {
    BUNKHOUSE_HUSK_CELLS,
    FIRST_WARDEN_CELL,
    SECOND_WARDEN_CELL,
    intakeDirectors,
} from '../../../../../games/minion_battles/storylines/WorldOfDarkness/missions/castle/intakeLayout';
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

/** The furniture, and every gate as it looks shut. */
const INTAKE_PROPS: readonly MapProp[] = [
    ...intakeDoodads().flatMap(({ defId, col, row }) => (INTAKE_FURNITURE[defId] ? [{ ...INTAKE_FURNITURE[defId], col, row }] : [])),
    ...intakeDirectors().flatMap((d) =>
        d.type === 'gate' ? [{ kind: d.look === 'door' ? ('door' as const) : ('bars' as const), col: d.area.col, row: d.area.row, w: d.area.cols, h: d.area.rows }] : [],
    ),
];

// --- Mission 2: the long walk (galleries 58_45 above sally port 58_46), 22 x 44 --------------------------------------

const WALK_PROPS: readonly MapProp[] = [
    bars([21, 2, 0.8, 3]),
    bars([21, 31, 0.8, 3]),
    // Grates over the drain.
    bars([10.2, 23, 0.8, 2]),
    bars([21, 23, 0.8, 2]),
    ...at('stake', [[18, 14], [17, 9]]),
    ...at('lamp', [[16, 29], [20, 29], [11, 41], [11, 20], [20, 20], [20, 19], [11, 5]]),
];

/** Floor plates, and the wall slits that answer them. */
const WALK_PLATES: readonly Box[] = [[12, 31, 1, 1], [16, 26, 1, 1], [18, 17, 1, 1], [17, 12, 1, 1], [19, 10, 1, 1], [18, 6, 1, 1]];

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

// --- The whole wing: castle columns 58 to 60, rows 43 to 46 --------------------------------------------------------------

const plate = ([col, row, w, h]: Box) => ({ label: '', color: '#dbe4f0', fill: 0.75, shape: { kind: 'rect' as const, col, row, w, h } });

export const PRISON_MAPS: readonly ConceptMapView[] = [
    {
        id: 'wing',
        label: 'The prison, redrawn',
        caption: 'The rooms as they are in the game. Eight of the wing’s rooms have new floors. The doors to the rest of the castle stayed where they were, and so did the wall walks in the north. The yard is exactly where the boss fight has it.',
        terrain: () => castleBlock(58, 43, 3, 4),
        props: [...shift(WALK_PROPS, 0, 44), ...shift(INTAKE_PROPS, 22, 66), ...shift(BLOCK_PROPS, 22, 22)],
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
        caption: 'Built. Two pieces side by side, 44 by 22 tiles, with the gates drawn shut. Both fights have room for a circle three tiles each way, with open floor left round it.',
        terrain: () => castleBlock(59, 46, 2, 1),
        props: INTAKE_PROPS,
        routes: [{ label: 'The way through', color: '#4ade80', points: [[33, 21.5], [33, 16], [27, 16], [27, 11], [31, 10.5], [1.5, 10.5]] }],
        markers: [
            { n: 1, col: 33, row: 19.5, kind: 'start', title: 'The way in', text: 'Up from the barracks lane. The door shuts behind you.' },
            { n: 2, col: BUNKHOUSE_HUSK_CELLS[0].col, row: BUNKHOUSE_HUSK_CELLS[0].row + 1.5, kind: 'enemy', title: 'The bunkhouse', text: 'Two husks stand by their beds. They only wake when hurt or bumped, and there is a way round them to the west doorway.' },
            { n: 3, col: FIRST_WARDEN_CELL.col, row: FIRST_WARDEN_CELL.row, kind: 'big', title: 'The counting square', text: 'The first Iron Warden, alone. From half health, husks come in through both doorways from the bunkhouse.' },
            { n: 4, col: 36, row: 2, title: 'The ledger', text: 'On the counting table. Name. Crime. Door.' },
            { n: 5, col: SECOND_WARDEN_CELL.col, row: SECOND_WARDEN_CELL.row, kind: 'big', title: 'The intake hall', text: 'The bars open when the first Warden falls. The second stands at the winch, and four pillars stop his chain strip.' },
            { n: 6, col: 11, row: 2, kind: 'enemy', title: 'The pens', text: 'Six barred pens. Two open at a time, always on opposite sides of the hall.' },
            { n: 7, col: 1.4, row: 7.4, title: 'The portcullis', text: 'Goes up when the second Warden falls. Beyond it is the long walk.' },
        ],
    },
    {
        id: 'walk',
        label: '2. The Long Walk',
        caption: 'A placeholder in the game: the map is final, the traps are not built. Two pieces one above the other, 22 by 44 tiles, walked from the bottom up. About 60 tiles on foot in lanes four and five wide. The pale squares are floor plates.',
        terrain: () => castleBlock(58, 45, 1, 2),
        props: WALK_PROPS,
        zones: WALK_PLATES.map(plate),
        routes: [{ label: 'The way through', color: '#60a5fa', points: [[21, 32.5], [18.5, 32.5], [18.5, 40], [13, 40], [13, 24], [18.5, 21], [18.5, 3.5], [21.6, 3.5]] }],
        markers: [
            { n: 1, col: 18.5, row: 30.4, kind: 'start', title: 'The gate room', text: 'Quiet. The lane ahead is lit, and you can hear scratching in the walls.' },
            { n: 2, col: 15.5, row: 40, title: 'The first slits', text: 'Three slits on a slow beat, and nothing else.' },
            { n: 3, col: 13, row: 34.4, title: 'The first plate', text: 'A rat runs over it as you come round the corner, and shows you what it does.' },
            { n: 4, col: 12.8, row: 24, kind: 'enemy', title: 'The drain', text: 'The first swarm comes out of both grates, with a plate in the middle of the room.' },
            { n: 5, col: 18.5, row: 14.5, kind: 'big', title: 'The long run', text: 'From here on the rats keep coming from behind. Plates and two iron rings ahead.' },
            { n: 6, col: 13, row: 4, kind: 'big', title: 'The winch room', text: 'An Iron Warden stands in the lane in front of it. Turning the winch shuts the drain and opens the way out.' },
            { n: 7, col: 14, row: 0.8, title: 'The stair', text: 'Up to the guard room and the walls campsite, as today.' },
        ],
    },
    {
        id: 'cells',
        label: '3. Lights Out',
        caption: 'A placeholder in the game: the map is final, the bell is not built. The southern half of the cell block, 44 by 22 tiles. You walk round three sides of the yard and see him through the bars from each of them. The lamps are the cells that can stay lit.',
        terrain: () => castleBlock(59, 45, 2, 1),
        props: shift(BLOCK_PROPS.filter((p) => p.row >= 22), 0, -22),
        zones: [{ label: 'The yard, and him in it', color: '#ffb44d', shape: { kind: 'rect', col: 12, row: 0, w: 20, h: 10 } }],
        routes: [
            { label: 'To the winch', color: '#c4b5fd', points: [[0.5, 3.5], [8, 3.5], [8, 14.5], [36, 14.5], [36, 3], [40, 3]] },
            { label: 'And back to the gate', color: '#ffb44d', dashed: true, points: [[35, 4], [35, 13.4], [22, 13.4], [22, 9]] },
        ],
        markers: [
            { n: 1, col: 2.5, row: 3.5, kind: 'start', title: 'The way in', text: 'From the long walk. A window onto the yard is the first thing you see.' },
            { n: 2, col: 3, row: 13, title: 'The first bell', text: 'Nothing else is here. Two lit cells, four seconds, and time to learn it.' },
            { n: 3, col: 14, row: 19.5, kind: 'enemy', title: 'Somebody is in there', text: 'The near lit cell has two husks in it. The far one is empty.' },
            { n: 4, col: 39.5, row: 19.4, title: 'The Listening Room', text: 'A chair on a rug, where the pipes from every cell come together.' },
            { n: 5, col: 40.7, row: 5.3, title: 'The office', text: 'The winch for the yard gate.' },
            { n: 6, col: 29, row: 14.5, kind: 'big', title: 'The Head Warden', text: 'Comes round the corner behind you: a stronger Warden with a longer chain. The corridor is widest here.' },
            { n: 7, col: 22, row: 11.2, kind: 'big', title: 'The yard gate', text: 'You pass it on the way and see it shut. When you come back, he opens it himself.' },
        ],
    },
];
