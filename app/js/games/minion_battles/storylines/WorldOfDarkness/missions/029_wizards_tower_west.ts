/**
 * The Wizard's Tower - Chapter 3, part 2: the west end. The party starts beside the great circle, with two
 * seals already broken, and breaks the last two in either order. All four tower rooms load, with the east
 * half closed off (`wizardsTowerTerrain`).
 *
 * - **Great library (62_44):** the only way to the seal is a gap where crystals trade squares on a steady beat.
 *   More crystals march round the seal itself, so whoever breaks it has to keep moving.
 * - **Wizard's study (62_45):** four of eight runes, woken in the right order (a loop), unlock the seal. The
 *   familiar shouts the order as it is hit. A rune's symbol only shows in firelight,
 *   which wall crystals give once the party wakes them; the seal's dark light reveals nothing.
 * - **Finale:** after the last echo, time stops, the great circle opens and the floor outside it is sealed, and
 *   each hero trades places with a crystal round the magician, who never leaves the centre. Everyone is locked in
 *   together, on the ground the boss mission (`024_court_magician_tower`) is fought on.
 *
 * What both halves share is in `castle/wizardsTowerCast.ts`; cells and names in `castle/wizardsTowerLayout.ts`.
 *
 * Never add a `lightWave` action here: it would destroy the familiars before they shout the runes.
 *
 * The Mission Map node sits on the study tile, west of part 1's node.
 */

import { chapter3Scripts, WIZARDS_TOWER_ECHOES } from '../../../../../storylines/worldOfDarkness/chapter3.script';
import { ENEMY_COURT_CRYSTAL } from '../../../constants/enemyConstants';
import { CRYSTAL_PATTERN_DIRECTOR_TYPE } from '../../../game/directors/courtCrystals/crystalPatternDirector';
import type { DirectorConfig } from '../../../game/directors/directorConfig';
import { ORDERED_ACTIVATION_DIRECTOR_TYPE } from '../../../game/directors/orderedActivation/orderedActivationDirector';
import type { TriggerDef } from '../../../game/triggers/triggerTypes';
import { UNIT_SIZE_MAP } from '../../../game/units/unit_defs/unitConstants';
import { UnitTag } from '../../../game/units/unitTag';
import { CELL_SIZE } from '../../../terrain/TerrainGrid';
import { RUNE_STONE_TILE_DEFAULTS, SEAL_ACTIVATION, SEAL_TILE_DEFAULTS } from '../../specialTileDefs';
import type { SpecialTilePlacement } from '../../types';
import { SEGMENT_62_45_WIZARDS_STUDY } from '../MapSegments/castle/62_45_wizards_study';
import { castlePoi, defineCastleMission, type CastlePlacedEnemySpec } from './castle/castleMission';
import { cellCentre } from './castle/castleSpawnPresets';
import {
    crystalAttacksFromCircle,
    familiarRespawner,
    sealBrokenTriggers,
    sealedWizard,
    sealObjective,
} from './castle/wizardsTowerCast';
import { wizardsTowerDoodads } from './castle/wizardsTowerDoodads';
import {
    sealCirclePaints,
    sealedHeartCells,
    WIZARDS_TOWER_CENTRE_PX,
    WIZARDS_TOWER_ROOMS,
    wizardsTowerTerrain,
    WT_ENDING_DONE,
    WT_GROUP_RUNES,
    WT_GROUP_SEAL_LIBRARY,
    WT_GROUP_SEAL_STUDY,
    WT_LIBRARY_GAP,
    WT_LIBRARY_SEAL_CELL,
    WT_LIBRARY_SEAL_ROUTES,
    WT_RUNE_ANSWER,
    WT_RUNE_CELLS,
    WT_RUNES_SOLVED,
    WT_RUNES_WRONG,
    WT_SEALS_BROKEN,
    WT_STUDY_SEAL_CELL,
    WT_UNLOCK_NOVA,
    WT_UNLOCK_RAM,
    WT_UNLOCK_REARRANGE,
} from './castle/wizardsTowerLayout';

type Cell = { col: number; row: number };

export const WIZARDS_TOWER_WEST_MISSION_ID = 'wizards_tower_west';

const SCRIPT = chapter3Scripts.wizards_tower_west;

// ---------------------------------------------------------------------------
// Great library: the shifting stacks
// ---------------------------------------------------------------------------

/** World seconds between two moves of the crystals in the gap. */
const LIBRARY_SWAP_SECONDS = 3;
const LIBRARY_LANDING_DAMAGE = 3;
/** A landing reaches this far (px) from the crystal's edge. */
const LIBRARY_LANDING_REACH_PX = 16;
const LIBRARY_LANDING = {
    strikeRadiusPx: UNIT_SIZE_MAP.Tiny + LIBRARY_LANDING_REACH_PX,
    damage: LIBRARY_LANDING_DAMAGE,
};
/** The crystals move while a hero is within this many tiles of the gap. */
const LIBRARY_ACTIVE_TILES = 5;

/** The gap's squares, row by row, so each light square's partner is a neighbour. */
const GAP_SQUARES: readonly Cell[] = Array.from({ length: WT_LIBRARY_GAP.width * WT_LIBRARY_GAP.height }, (_, i) => ({
    col: WT_LIBRARY_GAP.col + (i % WT_LIBRARY_GAP.width),
    row: WT_LIBRARY_GAP.row + Math.floor(i / WT_LIBRARY_GAP.width),
}));

const LIBRARY_CRYSTALS: DirectorConfig = {
    type: CRYSTAL_PATTERN_DIRECTOR_TYPE,
    id: 'wt_library_crystals',
    cells: GAP_SQUARES.filter((c) => (c.col + c.row) % 2 === 0),
    pattern: {
        kind: 'swapSquares',
        intervalSec: LIBRARY_SWAP_SECONDS,
        squares: GAP_SQUARES,
        ...LIBRARY_LANDING,
    },
    activeRegion: {
        col: WT_LIBRARY_GAP.col - LIBRARY_ACTIVE_TILES,
        row: WT_LIBRARY_GAP.row - LIBRARY_ACTIVE_TILES,
        width: WT_LIBRARY_GAP.width + 2 * LIBRARY_ACTIVE_TILES,
        height: WT_LIBRARY_GAP.height + 2 * LIBRARY_ACTIVE_TILES,
    },
    // Set as the library seal breaks.
    stopWhenVariable: WT_UNLOCK_REARRANGE,
};

/** Much shorter than the seal takes to break, so whoever breaks it has to keep moving. */
const LIBRARY_MARCH_SECONDS = 2;
/** The march goes on while a hero is within this many tiles of the seal: its whole corner and the gap. */
const LIBRARY_MARCH_ACTIVE_TILES = 6;

/**
 * The march round the seal. A landing hits a hero standing within 48 px of a column's line and the columns are 120 px
 * apart, so a narrow lane midway between them is safe, one tile further along on every beat.
 */
const LIBRARY_SEAL_CRYSTALS: DirectorConfig = {
    type: CRYSTAL_PATTERN_DIRECTOR_TYPE,
    id: 'wt_library_seal_crystals',
    cells: WT_LIBRARY_SEAL_ROUTES.map((route) => route[0]!),
    pattern: { kind: 'cycle', intervalSec: LIBRARY_MARCH_SECONDS, routes: WT_LIBRARY_SEAL_ROUTES, ...LIBRARY_LANDING },
    activeRegion: {
        col: WT_LIBRARY_SEAL_CELL.col - LIBRARY_MARCH_ACTIVE_TILES,
        row: WT_LIBRARY_SEAL_CELL.row - LIBRARY_MARCH_ACTIVE_TILES,
        width: 2 * LIBRARY_MARCH_ACTIVE_TILES + 1,
        height: 2 * LIBRARY_MARCH_ACTIVE_TILES + 1,
    },
    stopWhenVariable: WT_UNLOCK_REARRANGE,
};

// ---------------------------------------------------------------------------
// Wizard's study: the eight runes
// ---------------------------------------------------------------------------

/**
 * Wall crystals stay further than this (tiles, as proximity activation measures) from every rune. A hero waking a
 * rune stands within 1 tile of it and a wall crystal wakes from 2, so waking a
 * rune never lights it by accident: the party has to go and wake the light that reveals it.
 */
const RUNE_CRYSTAL_GAP_TILES = 3;

const RUNE_ORDER: DirectorConfig = {
    type: ORDERED_ACTIVATION_DIRECTOR_TYPE,
    id: 'wt_rune_order',
    tileGroup: WT_GROUP_RUNES,
    length: 4,
    cyclic: true,
    answerVariable: WT_RUNE_ANSWER,
    solvedVariable: WT_RUNES_SOLVED,
    wrongVariable: WT_RUNES_WRONG,
};

/** Every cell within `tiles` of `centre`. */
function cellsAround(centre: Cell, tiles: number): Cell[] {
    const size = 2 * tiles + 1;
    return Array.from({ length: size * size }, (_, i) => ({
        col: centre.col - tiles + (i % size),
        row: centre.row - tiles + Math.floor(i / size),
    }));
}

const SPECIAL_TILES: readonly SpecialTilePlacement[] = [
    {
        ...SEAL_TILE_DEFAULTS,
        ...WT_LIBRARY_SEAL_CELL,
        groupId: WT_GROUP_SEAL_LIBRARY,
        // As every seal, but from closer: right in the crystals' march.
        activation: { ...SEAL_ACTIVATION, radiusTiles: 1 },
    },
    { ...SEAL_TILE_DEFAULTS, ...WT_STUDY_SEAL_CELL, groupId: WT_GROUP_SEAL_STUDY, activationLocked: true },
    ...WT_RUNE_CELLS.map((cell, i) => ({ ...RUNE_STONE_TILE_DEFAULTS, ...cell, groupId: WT_GROUP_RUNES, symbol: i + 1 })),
];

// ---------------------------------------------------------------------------
// Finale: swapped into the circle
// ---------------------------------------------------------------------------

/** One crystal per hero, for the largest party. */
const HEART_CRYSTAL_COUNT = 6;
const HEART_CRYSTAL_RING_PX = 2.75 * CELL_SIZE;
/** Turns the ring so that no crystal stands on the line between two rooms. */
const HEART_CRYSTAL_RING_START_RAD = Math.PI / 12;

/** The ring runs all the way round him, so half of it stands on the far half's sealed floor. */
const HEART_CELLS: readonly Cell[] = [...sealedHeartCells('west'), ...sealedHeartCells('east')];

/** The rectangle of cells round the heart: only crystals in here trade places with heroes. */
const HEART_REGION = (() => {
    const cols = HEART_CELLS.map((c) => c.col);
    const rows = HEART_CELLS.map((c) => c.row);
    const col = Math.min(...cols);
    const row = Math.min(...rows);
    return { type: 'rect' as const, col, row, width: Math.max(...cols) - col + 1, height: Math.max(...rows) - row + 1 };
})();

/** Crystals waiting round the sealed figure. Nothing commands them, so they never attack, here or once traded out. */
function heartCrystals(): CastlePlacedEnemySpec[] {
    return Array.from({ length: HEART_CRYSTAL_COUNT }, (_, i) => {
        const angle = HEART_CRYSTAL_RING_START_RAD + (i * 2 * Math.PI) / HEART_CRYSTAL_COUNT;
        return {
            template: ENEMY_COURT_CRYSTAL,
            position: {
                x: WIZARDS_TOWER_CENTRE_PX.x + Math.cos(angle) * HEART_CRYSTAL_RING_PX,
                y: WIZARDS_TOWER_CENTRE_PX.y + Math.sin(angle) * HEART_CRYSTAL_RING_PX,
            },
            keepOnBlockedGround: true,
        };
    });
}

/** Battle time from the end of the last echo to the finale (a Time Stop does not count). */
const FINALE_DELAY_SECONDS = 1;
const FINALE_TIME_STOP_SECONDS = 4;
const FINALE_SWAP_INTERVAL_SECONDS = 0.5;
/**
 * Battle time from the end of the finale's Time Stop to victory. Kept to a few ticks: a hero caught mid-dash would
 * otherwise finish the dash from where it began, outside the circle.
 */
const FINALE_END_SECONDS = 0.05;
const FINALE_TRIGGER = 'wt_finale';

const LIBRARY_BROKEN = sealBrokenTriggers({
    seal: 'library',
    unlock: WT_UNLOCK_REARRANGE,
    echoes: WIZARDS_TOWER_ECHOES.west,
    echoAt: cellCentre(WT_LIBRARY_SEAL_CELL),
});
// The study gives him Mirror Swap, which he uses at once: the finale.
const STUDY_BROKEN = sealBrokenTriggers({
    seal: 'study',
    echoes: WIZARDS_TOWER_ECHOES.west,
    echoAt: cellCentre(WT_STUDY_SEAL_CELL),
});

const TRIGGERS: readonly TriggerDef[] = [
    {
        id: 'wt_runes_solved_wake_seal',
        events: [{ type: 'everyTick' }],
        conditions: [{ type: 'battleVariableAtLeast', variable: WT_RUNES_SOLVED, value: 1 }],
        actions: [{ type: 'wakeSpecialTiles', defId: SEAL_TILE_DEFAULTS.defId, groupId: WT_GROUP_SEAL_STUDY }],
    },
    ...LIBRARY_BROKEN,
    ...STUDY_BROKEN,
    {
        id: FINALE_TRIGGER,
        events: [{ type: 'everyTick' }],
        conditions: [...LIBRARY_BROKEN, ...STUDY_BROKEN].map(({ id }) => ({
            type: 'triggerFired',
            triggerId: id,
            afterSeconds: FINALE_DELAY_SECONDS,
        })),
        actions: [
            // First, so nobody can be hurt or owes an order from here on.
            { type: 'addUnitTag', units: { owner: 'anyPlayer' }, tag: UnitTag.Cutscene },
            // Before the trades, so every hero arrives on open ground. Whoever still stands outside is frozen by the stop.
            ...sealCirclePaints('west').map((paint) => ({ type: 'paintTerrain' as const, ...paint })),
            { type: 'timeStop', seconds: FINALE_TIME_STOP_SECONDS },
            {
                type: 'swapUnits',
                units: { owner: 'anyPlayer' },
                withUnits: { characterId: ENEMY_COURT_CRYSTAL.characterId },
                region: HEART_REGION,
                intervalSeconds: FINALE_SWAP_INTERVAL_SECONDS,
            },
        ],
    },
    {
        id: 'wt_ending',
        events: [{ type: 'everyTick' }],
        conditions: [{ type: 'triggerFired', triggerId: FINALE_TRIGGER, afterSeconds: FINALE_END_SECONDS }],
        actions: [{ type: 'setBattleVariable', variable: WT_ENDING_DONE, value: 1 }],
    },
];

export const WIZARDS_TOWER_WEST = defineCastleMission({
    id: WIZARDS_TOWER_WEST_MISSION_ID,
    name: SCRIPT.name,
    description: SCRIPT.description,
    preMissionStory: SCRIPT.preMissionStory,
    rooms: WIZARDS_TOWER_ROOMS,
    terrainOverrides: wizardsTowerTerrain('west'),
    doodads: wizardsTowerDoodads('west'),
    entry: castlePoi(SEGMENT_62_45_WIZARDS_STUDY, '62_45_entry_circle'),
    // Part 1 broke two seals and gave him these two attacks.
    initialBattleVariables: { [WT_SEALS_BROKEN]: 2, [WT_UNLOCK_RAM]: 1, [WT_UNLOCK_NOVA]: 1 },
    objectives: [
        sealObjective('break_library_seal', SCRIPT.objectives.break_library_seal, WT_GROUP_SEAL_LIBRARY, WT_LIBRARY_SEAL_CELL),
        sealObjective('break_study_seal', SCRIPT.objectives.break_study_seal, WT_GROUP_SEAL_STUDY, WT_STUDY_SEAL_CELL),
    ],
    victoryAlsoRequires: [{ type: 'battleVariableAtLeast', variable: WT_ENDING_DONE, value: 1 }],
    placedEnemies: [sealedWizard(), ...heartCrystals()],
    specialTiles: SPECIAL_TILES,
    wallCrystalExcludedCells: WT_RUNE_CELLS.flatMap((cell) => cellsAround(cell, RUNE_CRYSTAL_GAP_TILES)),
    // The crystal beside the party, onto the north half of its pillar.
    movedWallCrystals: [{ from: { col: 14, row: 25 }, to: { col: 14, row: 24 } }],
    // For the runes no generated crystal reaches: 3 and 5 from the west wall, 6 from the wall block in the south.
    addedWallCrystals: [
        { col: 0, row: 34 },
        { col: 14, row: 41 },
    ],
    // Only the crystal beside the party; the next is 4 tiles away.
    litWallCrystalsNearEntryTiles: 2,
    directors: [familiarRespawner('west'), crystalAttacksFromCircle(), LIBRARY_CRYSTALS, LIBRARY_SEAL_CRYSTALS, RUNE_ORDER],
    triggers: TRIGGERS,
    spawnPreset: 'castle_explore',
    mapNode: { col: 62, row: 45 },
});
