/**
 * The rooms the king's fight runs through, cut out of the castle as it is painted today, with the wall crystals the
 * game itself would place there. Everything here is in block tiles: 66 x 66, with (0, 0) the north-west corner of the
 * throne room (61_44). The demos and the maps read the same cells, so neither can drift from the castle.
 */
import { TerrainType } from '../../../../../games/minion_battles/terrain/TerrainType';
import { TerrainGrid } from '../../../../../games/minion_battles/terrain/TerrainGrid';
import type { TerrainArray } from '../../../../../games/minion_battles/terrain/mapTools';
import { castleWallCrystals } from '../../../../../games/minion_battles/storylines/WorldOfDarkness/missions/castle/castleMission';
import { SEGMENT, castleBlock } from '../castleBase';

export type KingRoomId = 'throne' | 'board' | 'hall' | 'yard' | 'chapel';

export interface KingRoom {
    id: KingRoomId;
    name: string;
    /** Block tiles it covers. */
    col: number;
    row: number;
    w: number;
    h: number;
}

/** In the order the fight goes through them. The yard is the strip of churchyard between the great hall and the chapel. */
export const KING_ROOMS: readonly KingRoom[] = [
    { id: 'throne', name: 'Throne room', col: 0, row: 0, w: 22, h: 22 },
    { id: 'board', name: 'Checkered hall', col: 0, row: 22, w: 22, h: 22 },
    { id: 'hall', name: 'Great hall', col: 0, row: 44, w: 22, h: 22 },
    { id: 'yard', name: 'Churchyard', col: 22, row: 44, w: 6, h: 22 },
    { id: 'chapel', name: 'Chapel', col: 28, row: 44, w: 38, h: 22 },
];

/** The top-left square of the chessboard, 8 x 8. */
export const BOARD = { col: 7, row: 29, size: 8 } as const;
/** The way out of the board to the south, shut until that room is done. */
export const PORTCULLIS = { col: 10, row: 37, w: 2 } as const;
/**
 * The way the light goes out. Part one goes down the map; the great hall's north door is where it turns, and part two
 * goes across from the hall's west wall to the altar.
 */
export const KING_ROUTES: readonly (readonly (readonly [col: number, row: number])[])[] = [
    [[11, 4.6], [11, 43.4]],
    [[1.6, 54.5], [58, 54.5]],
];
/** Row of the great hall's north door: down the map before it, across the map after it. */
export const TURN_ROW = 44;
/** The crystal before the altar. It lights when the chandelier gets there, and never goes out again. */
export const ALTAR = { col: 59, row: 54 } as const;
/** Where the great hall's chandelier hangs: over the crossing of its two aisles. */
export const CHANDELIER = { col: 10.5, row: 54 } as const;

export interface KingCrystal {
    col: number;
    row: number;
    room: KingRoomId;
    /** Burning when the party walks in. The rest are dark already, and `wakes` ones light up with the altar. */
    start: 'lit' | 'dark' | 'wakes';
}

/** Crystals the fight wants somewhere else than the castle's usual spots: from the hall's bottom left corner to the board. */
const MOVED: readonly { from: readonly [col: number, row: number]; to: readonly [col: number, row: number] }[] = [
    { from: [7, 61], to: [6, 33] },
    { from: [0, 62], to: [15, 35] },
];
/** Inside the chapel's own walls, as opposed to the churchyard round it. */
const CHAPEL_INSIDE = [[33, 56], [41, 52], [47, 56], [53, 47], [53, 61], [62, 52]] as const;

const ROOMS_USED: readonly (readonly [col: number, row: number])[] = [[0, 0], [0, 1], [0, 2], [1, 2], [2, 2]];

let terrain: TerrainArray | null = null;

/** The five rooms, with solid nothing where the castle's other rooms are. */
export function kingTerrain(): TerrainArray {
    terrain ??= castleBlock(61, 44, 3, 3).map((line, row) =>
        line.map((type, col) => (ROOMS_USED.some(([c, r]) => Math.floor(col / SEGMENT) === c && Math.floor(row / SEGMENT) === r) ? type : TerrainType.Impassable)),
    );
    return terrain;
}

/** A rectangle of those rooms, for one demo to play in. */
export function kingPatch(col: number, row: number, w: number, h: number): TerrainArray {
    return kingTerrain().slice(row, row + h).map((line) => line.slice(col, col + w));
}

let crystals: readonly KingCrystal[] | null = null;

/**
 * Every wall crystal in these rooms, in the order they die: from the north in the throne room and on the board, then
 * from the west. They hang where the castle's own rule puts them (`castleWallCrystals`), but for the two in {@link MOVED}.
 */
export function kingCrystals(): readonly KingCrystal[] {
    if (crystals) return crystals;
    const roomAt = (col: number, row: number) => KING_ROOMS.find((r) => col >= r.col && col < r.col + r.w && row >= r.row && row < r.row + r.h)!;
    const is = ([col, row]: readonly [number, number], c: { col: number; row: number }) => c.col === col && c.row === row;
    crystals = castleWallCrystals(TerrainGrid.fromArray(kingTerrain().map((line) => [...line])))
        .map((c) => {
            const [col, row] = MOVED.find((m) => is(m.from, c))?.to ?? [c.col, c.row];
            const room = roomAt(col, row).id;
            const beyond = room === 'yard' || room === 'chapel';
            return { col, row, room, start: !beyond ? 'lit' : CHAPEL_INSIDE.some((q) => is(q, { col, row })) ? 'wakes' : 'dark' } as const;
        })
        .sort((a, b) => {
            const down = (c: KingCrystal) => c.row < TURN_ROW;
            if (down(a) !== down(b)) return down(a) ? -1 : 1;
            return down(a) ? a.row - b.row || a.col - b.col : a.col - b.col || a.row - b.row;
        });
    return crystals;
}

/** The ones he puts out in these rooms, in order. */
export function crystalsIn(...rooms: readonly KingRoomId[]): readonly KingCrystal[] {
    return kingCrystals().filter((c) => rooms.includes(c.room) && c.start !== 'dark');
}
