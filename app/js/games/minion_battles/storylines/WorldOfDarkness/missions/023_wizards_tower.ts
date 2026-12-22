/**
 * The Wizard's Tower - Chapter 3, part 1: the east end. The party comes in from the wall walk to the
 * alchemy lab (63_44) and the summoning circle (63_45), where a sealed figure stands in the middle of
 * the great circle. All four tower rooms load, with the west half closed off (`wizardsTowerTerrain`).
 * The west end is the next mission (`029_wizards_tower_west`).
 *
 * Two seals, in either order:
 * - **Lab:** three braces hold the crucible, and only a crystal's ram cracks one. All three cracked
 *   wakes the locked seal.
 * - **Binding circle:** stand by the seal for a round while two crystals fire shard rings across it.
 *
 * Each broken seal gives him back one attack and plays the next echo. After both, a short closing beat
 * runs, and victory waits for it (`WT_ENDING_DONE`). Parts shared with part 2: `castle/wizardsTowerCast`.
 *
 * The Mission Map node sits on the summoning-circle tile, below the line from the east wall walk
 * to the walls campsite.
 */

import {
    chapter3Scripts,
    WIZARDS_TOWER_ECHOES,
    WIZARDS_TOWER_EYES_OPEN_LINE,
} from '../../../../../storylines/worldOfDarkness/chapter3.script';
import {
    CRYSTAL_PATTERN_DIRECTOR_TYPE,
    type CrystalPatternDirectorConfig,
} from '../../../game/directors/courtCrystals/crystalPatternDirector';
import type { TriggerDef } from '../../../game/triggers/triggerTypes';
import { COURT_PULSE_COLORS } from '../../../card_defs/14_enemy_court_magician/courtMagicianConstants';
import { CRUCIBLE_BRACE_TILE_DEFAULTS, SEAL_TILE_DEFAULTS } from '../../specialTileDefs';
import { SEGMENT_63_44_ALCHEMY_LAB } from '../MapSegments/castle/63_44_alchemy_lab';
import { MISSION_MAP_DISABLED } from '../../types';
import { castlePoi, defineCastleMission } from './castle/castleMission';
import { cellCentre, SEGMENT_SIZE } from './castle/castleSpawnPresets';
import {
    crystalAttacksFromCircle,
    familiarRespawner,
    sealBrokenTriggers,
    sealedWizard,
    sealObjective,
} from './castle/wizardsTowerCast';
import {
    WIZARDS_TOWER_CENTRE_PX,
    WIZARDS_TOWER_ROOMS,
    wizardsTowerTerrain,
    WT_BINDING_NOVA_CRYSTAL_CELLS,
    WT_BINDING_SEAL_CELL,
    WT_CRUCIBLE_BRACE_CELLS,
    WT_ENDING_DONE,
    WT_GROUP_BRACES,
    WT_GROUP_SEAL_BINDING,
    WT_GROUP_SEAL_LAB,
    WT_LAB_RAM_CRYSTAL_CELLS,
    WT_LAB_SEAL_CELL,
    WT_UNLOCK_NOVA,
    WT_UNLOCK_RAM,
} from './castle/wizardsTowerLayout';

export const WIZARDS_TOWER_MISSION_ID = 'wizards_tower';

const SCRIPT = chapter3Scripts.wizards_tower;

/** Seconds between lab rams. */
const LAB_RAM_INTERVAL_SEC = 3.5;
/** How close (px) a lab crystal gets before it rams: well inside the ram, so the lane carries on past the hero. */
const LAB_RAM_AIM_RANGE_PX = 180;
/** Seconds between the binding circle's shard rings (the two crystals take turns). */
const BINDING_NOVA_INTERVAL_SEC = 3;
/** The nova crystals act while a hero is within this many tiles of the binding seal. */
const BINDING_REGION_RADIUS_TILES = 6;
/** Battle time from the second echo's end to his eyes opening. */
const EYES_OPEN_DELAY_SEC = 1;
/** Battle time the opened eyes are left to be seen before the mission is won. */
const ENDING_BEAT_SEC = 1.5;
/** The pulse from the circle as his eyes open: 8 tiles, as far as the sealed floor reaches. */
const EYES_OPEN_PULSE_RADIUS_PX = 320;

/** Lab rams: the crystals go for whoever is nearest a whole brace, and shatter once the lab seal breaks. */
const LAB_RAM_DIRECTOR: CrystalPatternDirectorConfig = {
    type: CRYSTAL_PATTERN_DIRECTOR_TYPE,
    id: 'wt_lab_rams',
    cells: WT_LAB_RAM_CRYSTAL_CELLS,
    pattern: {
        kind: 'ram',
        intervalSec: LAB_RAM_INTERVAL_SEC,
        nearTileGroup: WT_GROUP_BRACES,
        aimRangePx: LAB_RAM_AIM_RANGE_PX,
    },
    // The lab room: the north-east quarter of the tower.
    activeRegion: { col: SEGMENT_SIZE, row: 0, width: SEGMENT_SIZE, height: SEGMENT_SIZE },
    // Set when the lab seal breaks.
    stopWhenVariable: WT_UNLOCK_RAM,
};

/** Binding circle rings, shattering once its seal breaks. */
const BINDING_NOVA_DIRECTOR: CrystalPatternDirectorConfig = {
    type: CRYSTAL_PATTERN_DIRECTOR_TYPE,
    id: 'wt_binding_novas',
    cells: WT_BINDING_NOVA_CRYSTAL_CELLS,
    pattern: { kind: 'nova', intervalSec: BINDING_NOVA_INTERVAL_SEC },
    activeRegion: {
        col: WT_BINDING_SEAL_CELL.col - BINDING_REGION_RADIUS_TILES,
        row: WT_BINDING_SEAL_CELL.row - BINDING_REGION_RADIUS_TILES,
        width: BINDING_REGION_RADIUS_TILES * 2 + 1,
        height: BINDING_REGION_RADIUS_TILES * 2 + 1,
    },
    // Set when the binding seal breaks.
    stopWhenVariable: WT_UNLOCK_NOVA,
};

/** All braces cracked wakes the lab seal, which is locked against standing by it. */
const LAB_SEAL_WAKE: TriggerDef = {
    id: 'wt_braces_cracked',
    events: [{ type: 'everyTick' }],
    conditions: [
        {
            type: 'specialTilesActiveAtLeast',
            defId: CRUCIBLE_BRACE_TILE_DEFAULTS.defId,
            groupId: WT_GROUP_BRACES,
            count: WT_CRUCIBLE_BRACE_CELLS.length,
        },
    ],
    actions: [{ type: 'wakeSpecialTiles', defId: SEAL_TILE_DEFAULTS.defId, groupId: WT_GROUP_SEAL_LAB }],
};

const LAB_SEAL_BROKEN = sealBrokenTriggers({
    seal: 'lab',
    unlock: WT_UNLOCK_RAM,
    echoes: WIZARDS_TOWER_ECHOES.east,
    echoAt: cellCentre(WT_LAB_SEAL_CELL),
});

const BINDING_SEAL_BROKEN = sealBrokenTriggers({
    seal: 'binding',
    unlock: WT_UNLOCK_NOVA,
    echoes: WIZARDS_TOWER_ECHOES.east,
    echoAt: cellCentre(WT_BINDING_SEAL_CELL),
});

/**
 * The closing beat. Battle time stands still while an echo plays, so "this long after both seals broke" counts
 * from the end of the second echo.
 */
const ENDING: readonly TriggerDef[] = [
    {
        id: 'wt_eyes_open',
        events: [{ type: 'everyTick' }],
        conditions: [...LAB_SEAL_BROKEN, ...BINDING_SEAL_BROKEN].map((seal) => ({
            type: 'triggerFired' as const,
            triggerId: seal.id,
            afterSeconds: EYES_OPEN_DELAY_SEC,
        })),
        actions: [
            { type: 'message', text: WIZARDS_TOWER_EYES_OPEN_LINE },
            {
                type: 'pulse',
                at: { ...WIZARDS_TOWER_CENTRE_PX },
                radiusPx: EYES_OPEN_PULSE_RADIUS_PX,
                seconds: ENDING_BEAT_SEC,
                colors: COURT_PULSE_COLORS,
            },
        ],
    },
    {
        id: 'wt_ending_done',
        events: [{ type: 'everyTick' }],
        conditions: [{ type: 'triggerFired', triggerId: 'wt_eyes_open', afterSeconds: ENDING_BEAT_SEC }],
        actions: [{ type: 'setBattleVariable', variable: WT_ENDING_DONE, value: 1 }],
    },
];

export const WIZARDS_TOWER = defineCastleMission({
    disabled: MISSION_MAP_DISABLED,
    id: WIZARDS_TOWER_MISSION_ID,
    name: SCRIPT.name,
    description: SCRIPT.description,
    preMissionStory: SCRIPT.preMissionStory,
    rooms: WIZARDS_TOWER_ROOMS,
    terrainOverrides: wizardsTowerTerrain('east'),
    entry: castlePoi(SEGMENT_63_44_ALCHEMY_LAB, '63_44_entry_east'),
    litWallCrystalsNearEntryTiles: 4,
    placedEnemies: [sealedWizard()],
    specialTiles: [
        { ...SEAL_TILE_DEFAULTS, ...WT_LAB_SEAL_CELL, groupId: WT_GROUP_SEAL_LAB, activationLocked: true },
        { ...SEAL_TILE_DEFAULTS, ...WT_BINDING_SEAL_CELL, groupId: WT_GROUP_SEAL_BINDING },
        ...WT_CRUCIBLE_BRACE_CELLS.map((cell) => ({ ...CRUCIBLE_BRACE_TILE_DEFAULTS, ...cell, groupId: WT_GROUP_BRACES })),
    ],
    directors: [familiarRespawner('east'), crystalAttacksFromCircle(), LAB_RAM_DIRECTOR, BINDING_NOVA_DIRECTOR],
    triggers: [LAB_SEAL_WAKE, ...LAB_SEAL_BROKEN, ...BINDING_SEAL_BROKEN, ...ENDING],
    objectives: [
        {
            ...sealObjective('break_lab_seal', SCRIPT.objectives.break_lab_seal, WT_GROUP_SEAL_LAB, WT_LAB_SEAL_CELL),
            // Cracked braces, e.g. "(1/3)".
            progress: { type: 'specialTilesActive', defId: CRUCIBLE_BRACE_TILE_DEFAULTS.defId },
        },
        sealObjective(
            'break_binding_seal',
            SCRIPT.objectives.break_binding_seal,
            WT_GROUP_SEAL_BINDING,
            WT_BINDING_SEAL_CELL,
        ),
    ],
    victoryAlsoRequires: [{ type: 'battleVariableAtLeast', variable: WT_ENDING_DONE, value: 1 }],
    spawnPreset: 'castle_explore',
    mapNode: { col: 63, row: 45 },
});
