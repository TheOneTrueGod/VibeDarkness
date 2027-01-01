/**
 * Map doodads: small pictures that give an area flavour (a kennel cage, a cart, a pile of crates).
 * Pure decoration: they never block movement, light, vision or targeting.
 *
 * A doodad covers `cols` x `rows` cells from its top-left cell. When it is tied to its tiles
 * (`tiedToTerrain`, the def's default or the placement's override) it records the terrain under
 * every covered cell when placed, and is removed for good once any of those cells changes (e.g. the
 * brick under a kennel cage is broken). See `DoodadManager`.
 */

import {
    ALCHEMY_TABLE_SVG,
    AMBER_VAT_SVG,
    BOTTLE_SHELF_CAPS,
    BOTTLE_SHELF_SVG,
    BROKEN_GLASS_SVG,
    COPPER_PIPE_SVG,
    CRUCIBLE_RIM_SVG,
    DISTILLING_BENCH_SVG,
    FURNACE_SVG,
    GREEN_VAT_SVG,
    SCORCH_MARK_SVG,
} from './alchemyFurnishingsSvg';
import { ALTAR_SVG, CANDLE_STAND_SVG, CHAPEL_EMBLEM_SVG, PEW_END_NORTH_SVG, PEW_END_SOUTH_SVG, PEW_SVG } from './chapelFurnishingsSvg';
import { CHESS_SQUARE_DARK_SVG, CHESS_SQUARE_LIGHT_SVG } from './chessSquareSvg';
import {
    FEAST_TABLE_CAPS,
    FEAST_TABLE_SVG,
    HALL_RUNNER_SVG,
    HIGH_TABLE_CAPS,
    HIGH_TABLE_SVG,
    WALL_BANNER_SVG,
} from './hallFurnishingsSvg';
import type { DoodadRunPieces } from './doodadRun';
import { COURT_FLOOR_SVG, COURT_RING_SVG, COURT_THRESHOLD_SVG, DAIS_SVG, DARK_THRONE_SVG, PILLAR_TOP_SVG, WALL_STATUE_SVG } from './throneRoomSvg';
import {
    BOOTS_SVG,
    CELL_BARS_CAPS,
    CELL_BARS_PLAIN_SVG,
    CELL_BARS_SVG,
    CHAIN_RING_SVG,
    CHILDS_DRAWING_SVG,
    COOKS_APRON_SVG,
    DRAIN_CHANNEL_SVG,
    GAOL_GATE_SVG,
    KEY_RACK_SVG,
    LEDGER_DESK_SVG,
    LISTENING_CHAIR_SVG,
    LISTENING_PIPE_CAPS,
    LISTENING_PIPE_SVG,
    NAME_PLATE_SVG,
    PEN_STRAW_SVG,
    PORTCULLIS_WINCH_SVG,
    RAT_GRATE_SVG,
    STANDING_MARKS_SVGS,
    STRAW_BED_SVG,
    TALLY_SCRATCHES_SVG,
    TIN_BOWL_SVG,
    TIPPED_STOOL_SVG,
    TOOL_RACK_SVG,
    WALL_BENCH_SVG,
    WALL_HOOKS_SVG,
    WINCH_CHAIN_CAPS,
    WINCH_CHAIN_SVG,
    WORN_TRACK_SHIFT_EAST_SVG,
    WORN_TRACK_SHIFT_WEST_SVG,
    WORN_TRACK_SVG,
    YARD_BELL_SVG,
    YARD_DRAIN_SVG,
    YARD_LAMP_SVG,
    YARD_POST_SVG,
} from './gaolFurnishingsSvg';
import { IRON_BARS_SVG } from './ironBarsSvg';
import { KENNEL_CAGE_SVG } from './kennelCageSvg';
import {
    BINDING_CIRCLE_SVG,
    BINDING_POST_SVG,
    CANDLE_CLUSTER_SVG,
    CHALK_CIRCLE_SVG,
    CLAW_MARKS_SVG,
    GREAT_CIRCLE_SVG,
    OFFERING_SLAB_CAPS,
    OFFERING_SLAB_SVG,
    ORRERY_INLAY_SVG,
    SCRYING_RIM_SVG,
    WALL_SHACKLES_SVG,
} from './ritualFurnishingsSvg';
import {
    ARCANE_BANNER_SVG,
    ARCANE_RUG_SVG,
    BOOKSHELF_CAPS,
    BOOKSHELF_SVGS,
    CURIO_SHELF_CAPS,
    CURIO_SHELF_SVG,
    FALLEN_BOOKS_SVG,
    LOOSE_PAGES_SVG,
    READING_TABLE_SVG,
    SCRIBE_DESK_CAPS,
    SCRIBE_DESK_SVG,
    WIZARD_DESK_SVG,
} from './studyFurnishingsSvg';

export interface DoodadDef {
    id: string;
    /** SVG image URL (data URL or file URL), drawn stretched over the doodad's cells. */
    image: string;
    /** Cells covered (and, when tied, watched), from the placement's top-left cell. */
    cols: number;
    rows: number;
    /** Default for placements: removed once the terrain under any covered cell changes. */
    tiedToTerrain: boolean;
    /** Opacity, 0-1. Default 1. */
    alpha?: number;
    /** Fades slowly from `alpha` to nothing and back, once every this many seconds (wall clock, looks only). */
    pulseSeconds?: number;
}

/** Opacity of a doodad at `nowSeconds` on the wall clock. */
export function doodadAlphaAt(def: Pick<DoodadDef, 'alpha' | 'pulseSeconds'>, nowSeconds: number): number {
    const alpha = def.alpha ?? 1;
    if (!def.pulseSeconds) return alpha;
    return (alpha * (1 + Math.cos((nowSeconds / def.pulseSeconds) * Math.PI * 2))) / 2;
}

function svgDataUrl(svg: string): string {
    return `data:image/svg+xml;base64,${btoa(unescape(encodeURIComponent(svg)))}`;
}

/** A piece that goes with the ground it stands on (its brick bench breaks, its floor changes). */
function furnishing(id: string, svg: string, cols: number, rows: number): DoodadDef {
    return { id, image: svgDataUrl(svg), cols, rows, tiedToTerrain: true };
}

/** A large marking that stays when single cells under it change. */
function inlay(id: string, svg: string, cols: number, rows: number): DoodadDef {
    return { id, image: svgDataUrl(svg), cols, rows, tiedToTerrain: false };
}

export const DOODAD_DEFS: Readonly<Record<string, DoodadDef>> = {
    /** An iron cage on a brick floor; sits on a 2x2 Brick kennel hut and goes when the hut breaks. */
    KennelCage: { id: 'KennelCage', image: svgDataUrl(KENNEL_CAGE_SVG), cols: 2, rows: 2, tiedToTerrain: true },
    /** A pale ivory marble chessboard square (see `checkerboardDoodads`); goes if its floor changes. */
    ChessSquareLight: { id: 'ChessSquareLight', image: svgDataUrl(CHESS_SQUARE_LIGHT_SVG), cols: 1, rows: 1, tiedToTerrain: true },
    /** A black obsidian chessboard square with a violet sheen (see `checkerboardDoodads`). */
    ChessSquareDark: { id: 'ChessSquareDark', image: svgDataUrl(CHESS_SQUARE_DARK_SVG), cols: 1, rows: 1, tiedToTerrain: true },
    /** Iron bars over a dark opening, on a wall cell: a barred gate. A row of them tiles into one wide gate; goes if the wall breaks. */
    IronBars: { id: 'IronBars', image: svgDataUrl(IRON_BARS_SVG), cols: 1, rows: 1, tiedToTerrain: true },
    /** A slice of a long feast table with a plate and goblet, on a Brick table cell; a column of them is one table. */
    FeastTable: { id: 'FeastTable', image: svgDataUrl(FEAST_TABLE_SVG), cols: 1, rows: 1, tiedToTerrain: true },
    FeastTableCapStart: furnishing('FeastTableCapStart', FEAST_TABLE_CAPS.start, 1, 1),
    FeastTableCapEnd: furnishing('FeastTableCapEnd', FEAST_TABLE_CAPS.end, 1, 1),
    /** A slice of the lord's high table under a gold-edged runner, with a candle; a row of them is one table. */
    HighTable: { id: 'HighTable', image: svgDataUrl(HIGH_TABLE_SVG), cols: 1, rows: 1, tiedToTerrain: true },
    HighTableCapStart: furnishing('HighTableCapStart', HIGH_TABLE_CAPS.start, 1, 1),
    HighTableCapEnd: furnishing('HighTableCapEnd', HIGH_TABLE_CAPS.end, 1, 1),
    /** A 2-wide slice of a crimson carpet runner; a column of them carpets an aisle. Goes if its floor changes. */
    HallRunner: { id: 'HallRunner', image: svgDataUrl(HALL_RUNNER_SVG), cols: 2, rows: 1, tiedToTerrain: true },
    /** A crimson banner hung on a wall cell; goes if the wall breaks. */
    WallBanner: { id: 'WallBanner', image: svgDataUrl(WALL_BANNER_SVG), cols: 1, rows: 1, tiedToTerrain: true },
    /** A slice of a wooden chapel pew (runs north-south); a column of them is one pew. Goes if its floor changes. */
    Pew: { id: 'Pew', image: svgDataUrl(PEW_SVG), cols: 1, rows: 1, tiedToTerrain: true },
    /** The north end of a pew (its top cell): stops short of the cell's top edge. */
    PewEndNorth: { id: 'PewEndNorth', image: svgDataUrl(PEW_END_NORTH_SVG), cols: 1, rows: 1, tiedToTerrain: true },
    /** The south end of a pew (its bottom cell): stops short of the cell's bottom edge. */
    PewEndSouth: { id: 'PewEndSouth', image: svgDataUrl(PEW_END_SOUTH_SVG), cols: 1, rows: 1, tiedToTerrain: true },
    /** A stone altar with a cloth and candles, laid on a 3x3 Brick altar block. */
    Altar: { id: 'Altar', image: svgDataUrl(ALTAR_SVG), cols: 3, rows: 3, tiedToTerrain: true },
    /** A worn rose inlay for the centre of the chapel's cross. */
    ChapelEmblem: { id: 'ChapelEmblem', image: svgDataUrl(CHAPEL_EMBLEM_SVG), cols: 2, rows: 2, tiedToTerrain: true },
    /** A standing candelabrum, for either side of the cross centre or the dais. */
    CandleStand: { id: 'CandleStand', image: svgDataUrl(CANDLE_STAND_SVG), cols: 1, rows: 1, tiedToTerrain: true },

    // The throne room (`throneRoomSvg.ts`).
    /** A black throne with a back of spikes. Its two lower rows go on 4x2 Brick; only the spikes reach over the floor behind. */
    DarkThrone: furnishing('DarkThrone', DARK_THRONE_SVG, 4, 3),
    /** Flagstones for a room 20 cells square. Lay everything else over it. */
    CourtFloor: inlay('CourtFloor', COURT_FLOOR_SVG, 20, 20),
    /** The floor of a doorway that leads out of it. */
    CourtThreshold: inlay('CourtThreshold', COURT_THRESHOLD_SVG, 1, 1),
    /** A pale slab with gilt steps round its sides and its front; open to the north. */
    Dais: inlay('Dais', DAIS_SVG, 8, 5),
    /** The top of a slim pillar, on one Brick cell. */
    PillarTop: furnishing('PillarTop', PILLAR_TOP_SVG, 1, 1),
    /** A king in a niche, on a wall cell; drawn for a north wall. */
    WallStatue: furnishing('WallStatue', WALL_STATUE_SVG, 1, 1),
    /** A worn ring let into the floor. Lay a carpet over it. */
    CourtRing: inlay('CourtRing', COURT_RING_SVG, 6, 6),

    // Library and study (`studyFurnishingsSvg.ts`). Shelves, desks and tables go on Brick cells.
    /** A double-sided library stack. Lay it, and every piece here with caps, as a run: `doodadRun(DOODAD_RUNS.bookshelf, ...)`. */
    BookshelfA: furnishing('BookshelfA', BOOKSHELF_SVGS[0]!, 1, 1),
    BookshelfB: furnishing('BookshelfB', BOOKSHELF_SVGS[1]!, 1, 1),
    BookshelfC: furnishing('BookshelfC', BOOKSHELF_SVGS[2]!, 1, 1),
    BookshelfCapStart: furnishing('BookshelfCapStart', BOOKSHELF_CAPS.start, 1, 1),
    BookshelfCapEnd: furnishing('BookshelfCapEnd', BOOKSHELF_CAPS.end, 1, 1),
    ScribeDesk: furnishing('ScribeDesk', SCRIBE_DESK_SVG, 1, 1),
    ScribeDeskCapStart: furnishing('ScribeDeskCapStart', SCRIBE_DESK_CAPS.start, 1, 1),
    ScribeDeskCapEnd: furnishing('ScribeDeskCapEnd', SCRIBE_DESK_CAPS.end, 1, 1),
    ReadingTable: furnishing('ReadingTable', READING_TABLE_SVG, 2, 2),
    WizardDesk: furnishing('WizardDesk', WIZARD_DESK_SVG, 3, 2),
    CurioShelf: furnishing('CurioShelf', CURIO_SHELF_SVG, 1, 1),
    CurioShelfCapStart: furnishing('CurioShelfCapStart', CURIO_SHELF_CAPS.start, 1, 1),
    CurioShelfCapEnd: furnishing('CurioShelfCapEnd', CURIO_SHELF_CAPS.end, 1, 1),
    /** Place it before the desk that stands on it (doodads draw in placement order). */
    ArcaneRug: inlay('ArcaneRug', ARCANE_RUG_SVG, 5, 4),
    FallenBooks: furnishing('FallenBooks', FALLEN_BOOKS_SVG, 1, 1),
    LoosePages: furnishing('LoosePages', LOOSE_PAGES_SVG, 1, 1),
    /** A violet moon banner, on a wall cell. */
    ArcaneBanner: furnishing('ArcaneBanner', ARCANE_BANNER_SVG, 1, 1),

    // Alchemy lab (`alchemyFurnishingsSvg.ts`). Benches, the furnace and bottle shelves go on Brick cells.
    DistillingBench: furnishing('DistillingBench', DISTILLING_BENCH_SVG, 2, 3),
    AlchemyTable: furnishing('AlchemyTable', ALCHEMY_TABLE_SVG, 2, 1),
    Furnace: furnishing('Furnace', FURNACE_SVG, 1, 1),
    BottleShelf: furnishing('BottleShelf', BOTTLE_SHELF_SVG, 1, 1),
    BottleShelfCapStart: furnishing('BottleShelfCapStart', BOTTLE_SHELF_CAPS.start, 1, 1),
    BottleShelfCapEnd: furnishing('BottleShelfCapEnd', BOTTLE_SHELF_CAPS.end, 1, 1),
    CopperPipe: furnishing('CopperPipe', COPPER_PIPE_SVG, 1, 1),
    /** Vats sit over a 3x3 pool whose middle cell is deep. */
    GreenVat: inlay('GreenVat', GREEN_VAT_SVG, 3, 3),
    AmberVat: inlay('AmberVat', AMBER_VAT_SVG, 3, 3),
    CrucibleRim: inlay('CrucibleRim', CRUCIBLE_RIM_SVG, 5, 5),
    ScorchMark: inlay('ScorchMark', SCORCH_MARK_SVG, 2, 2),
    BrokenGlass: furnishing('BrokenGlass', BROKEN_GLASS_SVG, 1, 1),

    // Ritual rooms (`ritualFurnishingsSvg.ts`). Posts and slabs go on Brick cells, shackles on a wall.
    GreatCircle: { ...inlay('GreatCircle', GREAT_CIRCLE_SVG, 14, 14), alpha: 0.8, pulseSeconds: 8 },
    /** Its chains start at the middle cell of each side: put a `BindingPost` on each. */
    BindingCircle: inlay('BindingCircle', BINDING_CIRCLE_SVG, 7, 7),
    ChalkCircle: inlay('ChalkCircle', CHALK_CIRCLE_SVG, 4, 4),
    BindingPost: furnishing('BindingPost', BINDING_POST_SVG, 1, 1),
    OfferingSlab: furnishing('OfferingSlab', OFFERING_SLAB_SVG, 1, 1),
    OfferingSlabCapStart: furnishing('OfferingSlabCapStart', OFFERING_SLAB_CAPS.start, 1, 1),
    OfferingSlabCapEnd: furnishing('OfferingSlabCapEnd', OFFERING_SLAB_CAPS.end, 1, 1),
    CandleCluster: furnishing('CandleCluster', CANDLE_CLUSTER_SVG, 1, 1),
    WallShackles: furnishing('WallShackles', WALL_SHACKLES_SVG, 1, 1),
    ClawMarks: inlay('ClawMarks', CLAW_MARKS_SVG, 2, 1),
    ScryingRim: inlay('ScryingRim', SCRYING_RIM_SVG, 5, 5),
    OrreryInlay: inlay('OrreryInlay', ORRERY_INLAY_SVG, 4, 4),

    // Gaol (`gaolFurnishingsSvg.ts`). Cell fronts, beds, posts, pipes, the desk and the gate go on wall or blocked cells.
    /** A barred cell front with a lock plate. Lay it as a run: `doodadRun(DOODAD_RUNS.gaolCellBars, ...)`. */
    GaolCellBars: furnishing('GaolCellBars', CELL_BARS_SVG, 1, 1),
    GaolCellBarsPlain: furnishing('GaolCellBarsPlain', CELL_BARS_PLAIN_SVG, 1, 1),
    GaolCellBarsCapStart: furnishing('GaolCellBarsCapStart', CELL_BARS_CAPS.start, 1, 1),
    GaolCellBarsCapEnd: furnishing('GaolCellBarsCapEnd', CELL_BARS_CAPS.end, 1, 1),
    StrawBed: furnishing('StrawBed', STRAW_BED_SVG, 2, 1),
    RatGrate: inlay('RatGrate', RAT_GRATE_SVG, 2, 1),
    ChainRing: inlay('ChainRing', CHAIN_RING_SVG, 1, 1),
    YardDrain: inlay('YardDrain', YARD_DRAIN_SVG, 2, 2),
    YardPost: furnishing('YardPost', YARD_POST_SVG, 1, 1),
    /** A brass speaking pipe along a wall, drawn east-west; its ends are horns. */
    ListeningPipe: furnishing('ListeningPipe', LISTENING_PIPE_SVG, 1, 1),
    ListeningPipeCapStart: furnishing('ListeningPipeCapStart', LISTENING_PIPE_CAPS.start, 1, 1),
    ListeningPipeCapEnd: furnishing('ListeningPipeCapEnd', LISTENING_PIPE_CAPS.end, 1, 1),
    LedgerDesk: furnishing('LedgerDesk', LEDGER_DESK_SVG, 2, 1),
    GaolGate: furnishing('GaolGate', GAOL_GATE_SVG, 4, 1),
    /** Old marks scratched into a wall cell. */
    TallyScratches: inlay('TallyScratches', TALLY_SCRATCHES_SVG, 2, 1),
    /** Drawn hanging south from a wall; turn it for the other walls. */
    YardLamp: furnishing('YardLamp', YARD_LAMP_SVG, 1, 1),
    /** The capstan that lifts the Intake's portcullis, flat in the floor; its chain leaves by the west side. */
    PortcullisWinch: inlay('PortcullisWinch', PORTCULLIS_WINCH_SVG, 3, 3),
    /** The winch's chain lying in a floor groove, drawn east-west. Lay it as a run: `DOODAD_RUNS.winchChain`. */
    WinchChain: inlay('WinchChain', WINCH_CHAIN_SVG, 1, 1),
    WinchChainCapStart: inlay('WinchChainCapStart', WINCH_CHAIN_CAPS.start, 1, 1),
    WinchChainCapEnd: inlay('WinchChainCapEnd', WINCH_CHAIN_CAPS.end, 1, 1),
    PenStraw: furnishing('PenStraw', PEN_STRAW_SVG, 2, 1),
    /** On a wall cell, along its south edge; turn it for the other walls. */
    WallBench: furnishing('WallBench', WALL_BENCH_SVG, 2, 1),
    // The prison's other two missions: the long walk and the cell block.
    /** The floor worn by one file of walkers, north-south; step it a column over with the shift pieces. */
    WornTrack: inlay('WornTrack', WORN_TRACK_SVG, 1, 1),
    /** Going north, the track moves one column east. */
    WornTrackShiftEast: inlay('WornTrackShiftEast', WORN_TRACK_SHIFT_EAST_SVG, 2, 1),
    WornTrackShiftWest: inlay('WornTrackShiftWest', WORN_TRACK_SHIFT_WEST_SVG, 2, 1),
    /** The stone lips of a two-cell-wide drain channel, east-west; it tiles and runs into the walls. */
    DrainChannel: inlay('DrainChannel', DRAIN_CHANNEL_SVG, 1, 2),
    /** On a wall cell, like the other hanging things below; drawn for a north wall. */
    WallHooks: furnishing('WallHooks', WALL_HOOKS_SVG, 1, 1),
    ToolRack: furnishing('ToolRack', TOOL_RACK_SVG, 1, 1),
    KeyRack: furnishing('KeyRack', KEY_RACK_SVG, 1, 1),
    TippedStool: furnishing('TippedStool', TIPPED_STOOL_SVG, 1, 1),
    ChildsDrawing: furnishing('ChildsDrawing', CHILDS_DRAWING_SVG, 1, 1),
    CooksApron: furnishing('CooksApron', COOKS_APRON_SVG, 1, 1),
    NamePlate: furnishing('NamePlate', NAME_PLATE_SVG, 1, 1),
    /** Flat on a cell's floor. */
    TinBowl: furnishing('TinBowl', TIN_BOWL_SVG, 1, 1),
    PairOfBoots: furnishing('PairOfBoots', BOOTS_SVG, 1, 1),
    /** The listener's chair; pipe runs meet the middle of each of its sides. */
    ListeningChair: furnishing('ListeningChair', LISTENING_CHAIR_SVG, 3, 3),
    YardBell: furnishing('YardBell', YARD_BELL_SVG, 2, 2),
    /** Worn places on the floor where prisoners stood to be counted. */
    StandingMarksA: inlay('StandingMarksA', STANDING_MARKS_SVGS[0]!, 2, 1),
    StandingMarksB: inlay('StandingMarksB', STANDING_MARKS_SVGS[1]!, 2, 1),
};

const runOf = (id: string, centers: readonly string[] = [id]): DoodadRunPieces => ({
    centers,
    capStart: `${id}CapStart`,
    capEnd: `${id}CapEnd`,
});

/** Long furniture made of center and cap pieces, laid with `doodadRun`. */
export const DOODAD_RUNS = {
    bookshelf: runOf('Bookshelf', ['BookshelfA', 'BookshelfB', 'BookshelfC']),
    scribeDesk: runOf('ScribeDesk'),
    curioShelf: runOf('CurioShelf'),
    bottleShelf: runOf('BottleShelf'),
    offeringSlab: runOf('OfferingSlab'),
    feastTable: { ...runOf('FeastTable'), drawn: 'northSouth' },
    highTable: runOf('HighTable'),
    gaolCellBars: runOf('GaolCellBars', ['GaolCellBars', 'GaolCellBarsPlain']),
    listeningPipe: runOf('ListeningPipe'),
    winchChain: runOf('WinchChain'),
} satisfies Record<string, DoodadRunPieces>;

export const PEW_DOODAD_ID = 'Pew';
export const PEW_END_NORTH_DOODAD_ID = 'PewEndNorth';
export const PEW_END_SOUTH_DOODAD_ID = 'PewEndSouth';
export const ALTAR_DOODAD_ID = 'Altar';
export const CHAPEL_EMBLEM_DOODAD_ID = 'ChapelEmblem';
export const CANDLE_STAND_DOODAD_ID = 'CandleStand';
export const IRON_BARS_DOODAD_ID = 'IronBars';
export const HALL_RUNNER_DOODAD_ID = 'HallRunner';
export const WALL_BANNER_DOODAD_ID = 'WallBanner';

export function getDoodadDef(id: string): DoodadDef | undefined {
    return DOODAD_DEFS[id];
}
