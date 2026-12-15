/**
 * The Kennels - Chapter 3, a main-path battle (not a side quest); a wolves mission in the castle's kennel yard (59_48). The west
 * three kennels each hold a corrupted crystal; the party comes in at the north-east past waiting wolves
 * and has to purify every crystal (stand within 2 tiles for a round, see `CORRUPTED_CRYSTAL_ACTIVATION`).
 * Purifying keeps its progress when the party steps away. A wolf stack comes out of the nearest dark wolf den
 * (the other three kennels) every half round, then less often as each crystal is purified, and none once the
 * last is (`KENNEL_WAVE_INTERVALS`). Packs of 6 burst out of the crystal kennels at the end of rounds 1 and 2,
 * whatever the crystals. A husk shambles out of the east thicket as round 3 starts (`KENNELS_HUSK_ROUND`).
 * Once every crystal is purified and the last pack is out, "Defeat the wolves" appears:
 * clear the yard to win.
 * Every kennel hut wears a kennel-cage doodad, tied to its Brick (breaking the hut removes it).
 * It forks to The Training Grounds and to the training campsite.
 *
 * The id, file name and exports keep their old "Kennels and Range" names so saves and storyline
 * edges still match.
 */

import { chapter3Scripts } from '../../../../../storylines/worldOfDarkness/chapter3.script';
import { ENEMY_DARK_WOLF, ENEMY_HUSK } from '../../../constants/enemyConstants';
import { ObjectiveType } from '../../objectiveTypes';
import { CORRUPTED_CRYSTAL_TILE_DEFAULTS } from '../../specialTileDefs';
import type { LevelEvent } from '../../types';
import { KENNEL_YARD_HUTS, SEGMENT_59_48_KENNEL_YARD } from '../MapSegments/castle/59_48_kennel_yard';
import { castlePoi, castlePoiCell, castleRoomLayout, defineCastleMission, type CastlePoiRef } from './castle/castleMission';
import { cellCentre, WOLF_STACK_SIZE, wolfDenSpawn } from './castle/castleSpawnPresets';
import type { TriggerDef } from '../../../game/triggers/triggerTypes';

export const KENNELS_AND_RANGE_MISSION_ID = 'kennels_and_range';

const SCRIPT = chapter3Scripts.kennels_and_range;

export const KENNELS_PURIFY_OBJECTIVE_ID = 'purify_crystals';
/** Kennels with a crystal (1-based, `KENNEL_YARD_HUTS` order); the rest are wolf dens. */
export const KENNEL_CRYSTAL_COUNT = 3;
/** Wolves in each pack that bursts out of a kennel. */
export const KENNEL_PACK_SIZE = 6;
export const KENNELS_DEFEAT_WOLVES_OBJECTIVE_ID = 'defeat_wolves';
/**
 * Rounds between wolf-den stacks, by crystals purified so far (index): every half round with none purified,
 * slower with each, and none once all are (the last stream stops at the purify objective).
 */
export const KENNEL_WAVE_INTERVALS: readonly number[] = [0.5, 1, 2];
/** Fires once `n` crystals are purified (n = 1 .. count - 1); the den waves change over on it. */
export const kennelPurifiedTriggerId = (n: number) => `kennel_crystals_purified_${n}`;
/** Fires when every crystal is purified and the last pack has burst out: reveals "Defeat the wolves". */
export const KENNELS_LAST_PACK_OUT_TRIGGER_ID = 'kennel_last_pack_out';
/** Kennels (1-based) whose packs burst out as each round starts. */
export const KENNEL_PACKS_BY_ROUND: Readonly<Record<number, readonly number[]>> = {
    2: [1, 3], // end of round 1
    3: [2, 3], // end of round 2
};

/** Round whose start brings the husk out of the east thicket. */
export const KENNELS_HUSK_ROUND = 3;
/** Kennel yard POI the husk spawns at. */
export const KENNELS_HUSK_SPAWN_POI_ID = '59_48_thicket';

const ROOMS = [SEGMENT_59_48_KENNEL_YARD.id];
const kennelPoi = (id: string): CastlePoiRef => castlePoi(SEGMENT_59_48_KENNEL_YARD, id);
/** Mission-global cell of a kennel yard cell. */
const onMission = (cell: { col: number; row: number }) =>
    castlePoiCell(castleRoomLayout(ROOMS), { id: SEGMENT_59_48_KENNEL_YARD.id, ...cell });

/** Mission-global cells of the crystals, kennel 1 first. */
export const KENNEL_CRYSTAL_CELLS = Array.from({ length: KENNEL_CRYSTAL_COUNT }, (_, i) =>
    onMission(kennelPoi(`59_48_kennel_${i + 1}`)),
);

function kennelPackEvents(): LevelEvent[] {
    return Object.entries(KENNEL_PACKS_BY_ROUND).map(([round, kennels]) => ({
        type: 'spawnWave',
        trigger: { atRound: Number(round) },
        spawns: [],
        extraEnemySpawns: kennels.map((n) => ({
            ...ENEMY_DARK_WOLF,
            position: cellCentre(onMission(kennelPoi(`59_48_kennel_${n}_run`))),
            stackSize: KENNEL_PACK_SIZE,
        })),
    }));
}

/** The lone husk that joins the fight as `KENNELS_HUSK_ROUND` starts. */
function kennelHuskEvent(): LevelEvent {
    return {
        type: 'spawnWave',
        trigger: { atRound: KENNELS_HUSK_ROUND },
        spawns: [],
        extraEnemySpawns: [{ ...ENEMY_HUSK, position: cellCentre(onMission(kennelPoi(KENNELS_HUSK_SPAWN_POI_ID))) }],
    };
}

const CRYSTAL_DEF_ID = CORRUPTED_CRYSTAL_TILE_DEFAULTS.defId;
const LAST_PACK_ROUND = Math.max(...Object.keys(KENNEL_PACKS_BY_ROUND).map(Number));

/** One trigger per crystal purified before the last, for the den waves to change over on. */
function kennelPurifiedTriggers(): TriggerDef[] {
    return Array.from({ length: KENNEL_CRYSTAL_COUNT - 1 }, (_, i) => ({
        id: kennelPurifiedTriggerId(i + 1),
        events: [{ type: 'everyTick' }],
        conditions: [{ type: 'specialTilesActiveAtLeast', defId: CRYSTAL_DEF_ID, count: i + 1 }],
        actions: [],
    }));
}

/** The wolf-den stream: one wave per number of crystals purified, each handing over to the next. */
function kennelDenWaves(): LevelEvent[] {
    return KENNEL_WAVE_INTERVALS.map((intervalRounds, purified) => ({
        type: 'continuousSpawn',
        trigger: { intervalRounds },
        ...(purified > 0 ? { afterTrigger: kennelPurifiedTriggerId(purified) } : {}),
        ...(purified < KENNEL_CRYSTAL_COUNT - 1
            ? { untilTrigger: kennelPurifiedTriggerId(purified + 1) }
            : { untilObjective: KENNELS_PURIFY_OBJECTIVE_ID }),
        spawns: [wolfDenSpawn(1)],
    }));
}

/** Reveals "Defeat the wolves" once the crystals are purified and every pack has burst out. */
const LAST_PACK_OUT_TRIGGER: TriggerDef = {
    id: KENNELS_LAST_PACK_OUT_TRIGGER_ID,
    events: [{ type: 'everyTick' }],
    conditions: [
        { type: 'objectiveCompleted', objectiveId: KENNELS_PURIFY_OBJECTIVE_ID },
        { type: 'atLeastRound', round: LAST_PACK_ROUND },
    ],
    actions: [{ type: 'revealObjectives', objectiveIds: [KENNELS_DEFEAT_WOLVES_OBJECTIVE_ID] }],
};

/** Wolf stacks waiting between the party and the kennels: on the north path, at kennel 1 and at the north-east den. */
const WAITING_WOLVES = ['59_48_north_path', '59_48_kennel_1_run', '59_48_den_northeast'].map((id) => ({
    at: kennelPoi(id),
    template: ENEMY_DARK_WOLF,
    stackSize: WOLF_STACK_SIZE,
}));

export const KENNELS_AND_RANGE = defineCastleMission({
    id: KENNELS_AND_RANGE_MISSION_ID,
    name: SCRIPT.name,
    description: SCRIPT.description,
    preMissionStory: SCRIPT.preMissionStory,
    rooms: ROOMS,
    entry: kennelPoi('59_48_entry_northeast'),
    litWallCrystalsNearEntryTiles: 4,
    objectives: [
        {
            id: KENNELS_PURIFY_OBJECTIVE_ID,
            objectiveType: ObjectiveType.Activate,
            label: SCRIPT.objectives.purify_crystals,
            toComplete: { type: 'allSpecialTilesActive', defId: CORRUPTED_CRYSTAL_TILE_DEFAULTS.defId },
            progress: { type: 'specialTilesActive', defId: CORRUPTED_CRYSTAL_TILE_DEFAULTS.defId },
        },
        {
            // Hidden until the crystals are purified and the last pack is out (`LAST_PACK_OUT_TRIGGER`).
            id: KENNELS_DEFEAT_WOLVES_OBJECTIVE_ID,
            objectiveType: ObjectiveType.EliminateAll,
            label: SCRIPT.objectives.defeat_wolves,
            revealedInitially: false,
            toComplete: { type: 'eliminateAllEnemies' },
        },
    ],
    specialTiles: KENNEL_CRYSTAL_CELLS.map((cell) => ({ ...CORRUPTED_CRYSTAL_TILE_DEFAULTS, ...cell })),
    // A cage over every Brick hut; it goes if the hut is broken.
    doodads: KENNEL_YARD_HUTS.map((hut) => ({ defId: 'KennelCage', ...onMission(hut) })),
    spawnPreset: 'castle_scripted',
    placedEnemies: WAITING_WOLVES,
    levelEvents: [...kennelDenWaves(), ...kennelPackEvents(), kennelHuskEvent()],
    triggers: [...kennelPurifiedTriggers(), LAST_PACK_OUT_TRIGGER],
    mapNode: { col: 59, row: 48 },
});
