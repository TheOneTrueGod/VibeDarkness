/**
 * Geometry and shared names of The Wizard's Tower, the two missions that take turns in the tower's
 * four rooms (62-63 x 44-45): `023_wizards_tower` (east half) and `029_wizards_tower_west` (west half), and of
 * the arena they lead to: the sealed great circle of the boss fight (`024_court_magician_tower`).
 *
 * All cells are mission-global: the rooms load as a 2x2 block of 44 x 44 cells, so a room-local cell
 * gains 22 columns in the `63_*` rooms and 22 rows in the `*_45` rooms. The exact centre of the great
 * circle is the corner where the four rooms meet.
 */

import type { MissionTerrainOverride } from '../../../BaseMissionDef';
import { CELL_SIZE } from '../../../../terrain/TerrainGrid';
import { TerrainType } from '../../../../terrain/TerrainType';
import { SEGMENT_62_44_GREAT_LIBRARY } from '../../MapSegments/castle/62_44_great_library';
import { SEGMENT_62_45_WIZARDS_STUDY } from '../../MapSegments/castle/62_45_wizards_study';
import { SEGMENT_63_44_ALCHEMY_LAB } from '../../MapSegments/castle/63_44_alchemy_lab';
import { SEGMENT_63_45_SUMMONING_CIRCLE } from '../../MapSegments/castle/63_45_summoning_circle';
import { SEGMENT_SIZE } from './castleSpawnPresets';

type Cell = { col: number; row: number };

/** Which half of the tower a mission is played in. */
export type WizardsTowerHalf = 'east' | 'west';
export type WizardsTowerSeal = 'lab' | 'binding' | 'library' | 'study';

// ---------------------------------------------------------------------------
// Battle variables (`game/battleVariables.ts`; unset reads 0)
// ---------------------------------------------------------------------------

/** Seals broken over both missions, 0-4. Part 2 starts at 2. Drives the sealed figure's chains. */
export const WT_SEALS_BROKEN = 'wt_seals_broken';
/** Each is 1 once that attack may be used from the circle. */
export const WT_UNLOCK_RAM = 'wt_unlock_ram';
export const WT_UNLOCK_NOVA = 'wt_unlock_nova';
export const WT_UNLOCK_REARRANGE = 'wt_unlock_rearrange';
/** Prefix: `wt_rune_answer_0` to `_3` hold the symbols 1-8 in order, 0 when there is no answer. */
export const WT_RUNE_ANSWER = 'wt_rune_answer';
/** 1 once the rune puzzle is solved. */
export const WT_RUNES_SOLVED = 'wt_runes_solved';
/** Number of wrong rune answers. */
export const WT_RUNES_WRONG = 'wt_runes_wrong';
/** Index of the next echo to play. */
export const WT_ECHOES_PLAYED = 'wt_echoes_played';
/** 1 when the closing beat is over; victory waits for it. */
export const WT_ENDING_DONE = 'wt_ending_done';

// ---------------------------------------------------------------------------
// Special tile group ids
// ---------------------------------------------------------------------------

export const WT_GROUP_SEAL_LAB = 'wt_seal_lab';
export const WT_GROUP_SEAL_BINDING = 'wt_seal_binding';
export const WT_GROUP_SEAL_LIBRARY = 'wt_seal_library';
export const WT_GROUP_SEAL_STUDY = 'wt_seal_study';
export const WT_GROUP_BRACES = 'wt_braces';
export const WT_GROUP_RUNES = 'wt_runes';

// ---------------------------------------------------------------------------
// Rooms and cells
// ---------------------------------------------------------------------------

export const WIZARDS_TOWER_ROOMS: readonly string[] = [
    SEGMENT_62_44_GREAT_LIBRARY.id,
    SEGMENT_63_44_ALCHEMY_LAB.id,
    SEGMENT_62_45_WIZARDS_STUDY.id,
    SEGMENT_63_45_SUMMONING_CIRCLE.id,
];

/** The great circle's exact centre in world px. */
export const WIZARDS_TOWER_CENTRE_PX: Readonly<{ x: number; y: number }> = {
    x: SEGMENT_SIZE * CELL_SIZE,
    y: SEGMENT_SIZE * CELL_SIZE,
};

/** The same point as a cell position (its centre is the corner where the rooms meet), for APIs that take cells. */
export const WIZARDS_TOWER_CENTRE_CELL: Readonly<Cell> = { col: SEGMENT_SIZE - 0.5, row: SEGMENT_SIZE - 0.5 };

/** Points of the star drawn in the great circle, and how far (tiles) they are from its centre (`GREAT_CIRCLE_SVG`). */
const GREAT_CIRCLE_POINTS = 8;
const GREAT_CIRCLE_POINT_RADIUS_TILES = 6.05;

/**
 * Each point of the great circle's star, clockwise from the east: its cell, and the `drawOffset` from that cell's
 * centre to the exact point. The circle is centred on a corner, so the four points on the axes fall between two
 * cells: each takes the one further round, which keeps the ring even.
 */
export const GREAT_CIRCLE_POINT_TILES: readonly (Cell & { drawOffset: Cell })[] = Array.from({ length: GREAT_CIRCLE_POINTS }, (_, i) => {
    const pointAt = (angle: number): Cell => ({
        col: SEGMENT_SIZE + Math.cos(angle) * GREAT_CIRCLE_POINT_RADIUS_TILES,
        row: SEGMENT_SIZE + Math.sin(angle) * GREAT_CIRCLE_POINT_RADIUS_TILES,
    });
    const angle = (i * 2 * Math.PI) / GREAT_CIRCLE_POINTS;
    const point = pointAt(angle);
    // A hair further round, so a point on the line between two cells always falls in the same one.
    const nudged = pointAt(angle + 0.001);
    const cell = { col: Math.floor(nudged.col), row: Math.floor(nudged.row) };
    return { ...cell, drawOffset: { col: point.col - cell.col - 0.5, row: point.row - cell.row - 0.5 } };
});

/** Where the familiar climbs out of the circle, per half. */
export const WT_FAMILIAR_CELLS: Readonly<Record<WizardsTowerHalf, Cell>> = {
    east: { col: 27, row: 22 },
    west: { col: 16, row: 22 },
};

/** The lab seal, in the crucible pool (locked until the braces are cracked). */
export const WT_LAB_SEAL_CELL: Cell = { col: 36, row: 7 };
export const WT_CRUCIBLE_BRACE_CELLS: readonly Cell[] = [
    { col: 33, row: 5 },
    { col: 33, row: 9 },
    { col: 39, row: 8 },
];
export const WT_LAB_RAM_CRYSTAL_CELLS: readonly Cell[] = [
    { col: 30, row: 7 },
    { col: 36, row: 11 },
    { col: 42, row: 6 },
];

export const WT_BINDING_SEAL_CELL: Cell = { col: 37, row: 37 };
export const WT_BINDING_NOVA_CRYSTAL_CELLS: readonly Cell[] = [
    { col: 40, row: 34 },
    { col: 34, row: 40 },
];

export const WT_LIBRARY_SEAL_CELL: Cell = { col: 6, row: 6 };
/** The squares between the shelves where crystals swap places. */
export const WT_LIBRARY_GAP: Readonly<{ col: number; row: number; width: number; height: number }> = {
    col: 9,
    row: 6,
    width: 4,
    height: 3,
};

/**
 * The tiles round the library seal, one route per crystal: three tiles in a row, west to east. All routes start on
 * the same step, so the crystals march in columns three tiles apart. Together they cover every open cell within 2 tiles
 * of the seal and carry on up to the gap.
 */
export const WT_LIBRARY_SEAL_ROUTES: readonly (readonly Cell[])[] = [
    { col: 6, row: 4 },
    { col: 6, row: 5 },
    ...[6, 7, 8].flatMap((row) => [{ col: 3, row }, { col: 6, row }]),
].map(({ col, row }) => [0, 1, 2].map((step) => ({ col: col + step, row })));

/** The study seal, in the scrying pool (locked until the runes are solved). */
export const WT_STUDY_SEAL_CELL: Cell = { col: 7, row: 36 };
/** The eight runes; index 0 carries symbol 1, and so on to symbol 8. */
export const WT_RUNE_CELLS: readonly Cell[] = [
    { col: 4, row: 24 },
    { col: 9, row: 25 },
    { col: 4, row: 31 },
    { col: 10, row: 30 },
    { col: 3, row: 38 },
    { col: 9, row: 41 },
    { col: 14, row: 36 },
    { col: 19, row: 36 },
];

// ---------------------------------------------------------------------------
// Terrain
// ---------------------------------------------------------------------------

/** The playable half's cells nearer than this (tiles, cell centre to circle centre) are sealed. */
const SEALED_HEART_RADIUS_TILES = 3.9;
/**
 * The whole great circle, out to its standing stones. In the two seal missions the far half is sealed floor nearer
 * than this, void and a wall beyond. In the boss arena it is the other way round: open inside, sealed outside.
 */
const GREAT_CIRCLE_RADIUS_TILES = 8;
const BLOCK_SIZE = SEGMENT_SIZE * 2;

/** Walls that close off the library gap (west half only), as inclusive mission-global rectangles. */
const LIBRARY_WALLS: readonly { from: Cell; to: Cell }[] = [
    { from: { col: 9, row: 5 }, to: { col: 12, row: 5 } },
    { from: { col: 9, row: 9 }, to: { col: 12, row: 9 } },
    { from: { col: 9, row: 1 }, to: { col: 9, row: 5 } },
    { from: { col: 1, row: 9 }, to: { col: 8, row: 9 } },
];

/** The rooms' own terrain by block quadrant: `[row][col]`. */
const ROOM_TERRAIN: readonly (readonly (readonly TerrainType[])[])[][] = [
    [SEGMENT_62_44_GREAT_LIBRARY.terrain, SEGMENT_63_44_ALCHEMY_LAB.terrain],
    [SEGMENT_62_45_WIZARDS_STUDY.terrain, SEGMENT_63_45_SUMMONING_CIRCLE.terrain],
];

function roomTerrainAt(col: number, row: number): TerrainType {
    const room = ROOM_TERRAIN[Math.floor(row / SEGMENT_SIZE)]![Math.floor(col / SEGMENT_SIZE)]!;
    return room[row % SEGMENT_SIZE]![col % SEGMENT_SIZE]!;
}

/** Tiles from the centre of a cell to the circle's centre. */
function distanceToCentre(col: number, row: number): number {
    return Math.hypot(col + 0.5 - SEGMENT_SIZE, row + 0.5 - SEGMENT_SIZE);
}

function isPlayableSide(half: WizardsTowerHalf, col: number): boolean {
    return half === 'east' ? col >= SEGMENT_SIZE : col < SEGMENT_SIZE;
}

/** What a mission of `half` repaints a cell to, or null when the room's own terrain stays. */
function overrideAt(half: WizardsTowerHalf, col: number, row: number): TerrainType | null {
    const distance = distanceToCentre(col, row);
    if (!isPlayableSide(half, col)) {
        if (distance < GREAT_CIRCLE_RADIUS_TILES) {
            return roomTerrainAt(col, row) === TerrainType.Rock ? null : TerrainType.SealedFloor;
        }
        const besideTheLine = col === (half === 'east' ? SEGMENT_SIZE - 1 : SEGMENT_SIZE);
        return besideTheLine ? TerrainType.Brick : TerrainType.Impassable;
    }
    if (distance < SEALED_HEART_RADIUS_TILES) return TerrainType.SealedFloor;
    const walled =
        half === 'west' &&
        LIBRARY_WALLS.some((w) => col >= w.from.col && col <= w.to.col && row >= w.from.row && row <= w.to.row);
    return walled ? TerrainType.Brick : null;
}

/** The terrain overrides of a mission played in `half`, over all four rooms. */
export function wizardsTowerTerrain(half: WizardsTowerHalf): MissionTerrainOverride[] {
    const overrides: MissionTerrainOverride[] = [];
    for (let row = 0; row < BLOCK_SIZE; row++) {
        for (let col = 0; col < BLOCK_SIZE; col++) {
            const terrain = overrideAt(half, col, row);
            if (terrain != null) overrides.push({ col, row, terrain });
        }
    }
    return overrides;
}

/** The sealed cells in the middle of the circle on the playable side of `half`. */
export function sealedHeartCells(half: WizardsTowerHalf): Cell[] {
    const cells: Cell[] = [];
    for (let row = 0; row < BLOCK_SIZE; row++) {
        for (let col = 0; col < BLOCK_SIZE; col++) {
            if (isPlayableSide(half, col) && distanceToCentre(col, row) < SEALED_HEART_RADIUS_TILES) {
                cells.push({ col, row });
            }
        }
    }
    return cells;
}

/** Where each seal's channel starts: its mission half, the seal, and the pool cells round it that are left alone. */
const CHANNELS: Readonly<Record<WizardsTowerSeal, { half: WizardsTowerHalf; seal: Cell; poolSteps: number }>> = {
    lab: { half: 'east', seal: WT_LAB_SEAL_CELL, poolSteps: 2 },
    binding: { half: 'east', seal: WT_BINDING_SEAL_CELL, poolSteps: 2 },
    library: { half: 'west', seal: WT_LIBRARY_SEAL_CELL, poolSteps: 0 },
    study: { half: 'west', seal: WT_STUDY_SEAL_CELL, poolSteps: 2 },
};

/**
 * The channel from a seal to the circle: the shallow water on the diagonal between them, on the
 * terrain of the mission that holds the seal. The seal's own cell, pool water round it and cells
 * that mission has walled or sealed over are not part of it.
 */
export function channelCells(seal: WizardsTowerSeal): Cell[] {
    const { half, seal: from, poolSteps } = CHANNELS[seal];
    const stepCol = from.col < SEGMENT_SIZE ? 1 : -1;
    const stepRow = from.row < SEGMENT_SIZE ? 1 : -1;
    const cells: Cell[] = [];
    let col = from.col + stepCol * (poolSteps + 1);
    let row = from.row + stepRow * (poolSteps + 1);
    // Up to the middle of the block: the seal's own quarter.
    while (col < SEGMENT_SIZE === from.col < SEGMENT_SIZE) {
        if ((overrideAt(half, col, row) ?? roomTerrainAt(col, row)) === TerrainType.ShallowWater) {
            cells.push({ col, row });
        }
        col += stepCol;
        row += stepRow;
    }
    return cells;
}

// ---------------------------------------------------------------------------
// The boss arena: the great circle, sealed all round
// ---------------------------------------------------------------------------

const WALL_TERRAIN: ReadonlySet<TerrainType> = new Set([TerrainType.Rock, TerrainType.Brick, TerrainType.Impassable]);

export function isInGreatCircle({ col, row }: Cell): boolean {
    return distanceToCentre(col, row) < GREAT_CIRCLE_RADIUS_TILES;
}

/** Every cell of the arena map: the rooms' own floor inside the circle (channels drained), sealed floor outside; walls stay. */
function arenaTerrain(): MissionTerrainOverride[] {
    const drained = new Set((Object.keys(CHANNELS) as WizardsTowerSeal[]).flatMap(channelCells).map((c) => `${c.col},${c.row}`));
    return Array.from({ length: BLOCK_SIZE * BLOCK_SIZE }, (_, i) => {
        const cell = { col: i % BLOCK_SIZE, row: Math.floor(i / BLOCK_SIZE) };
        const own = roomTerrainAt(cell.col, cell.row);
        if (WALL_TERRAIN.has(own)) return { ...cell, terrain: own };
        if (!isInGreatCircle(cell)) return { ...cell, terrain: TerrainType.SealedFloor };
        return { ...cell, terrain: drained.has(`${cell.col},${cell.row}`) ? TerrainType.Gravel : own };
    });
}

/** The terrain overrides of the boss mission: nobody inside the great circle can leave it. */
export function sealedCircleTerrain(): MissionTerrainOverride[] {
    return arenaTerrain().filter(({ col, row, terrain }) => terrain !== roomTerrainAt(col, row));
}

/**
 * The repaints that turn the map of a mission played in `half` into the boss arena mid-battle, grouped by terrain:
 * the whole circle opens and the floor outside it is sealed. Walls that mission put up stay.
 */
export function sealCirclePaints(half: WizardsTowerHalf): { terrain: TerrainType; cells: Cell[] }[] {
    const byTerrain = new Map<TerrainType, Cell[]>();
    for (const { col, row, terrain } of arenaTerrain()) {
        const now = overrideAt(half, col, row) ?? roomTerrainAt(col, row);
        if (now === terrain || WALL_TERRAIN.has(now)) continue;
        const cells = byTerrain.get(terrain) ?? [];
        cells.push({ col, row });
        byTerrain.set(terrain, cells);
    }
    return [...byTerrain].map(([terrain, cells]) => ({ terrain, cells }));
}
