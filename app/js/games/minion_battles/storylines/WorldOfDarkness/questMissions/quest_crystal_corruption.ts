/**
 * Quest copy of "Crystal Corruption", reversed: every cave crystal starts corrupted and they
 * purify one per round, from the middle of the cave outward. Each crystal fills a progress ring
 * for the round before it purifies. Separate missionId so campaign missionResults do not collide
 * with the side-mission clear.
 */

import type { BattleObjectiveDef, LevelEvent, SpecialTilePlacement } from '../../types';
import { ObjectiveType } from '../../objectiveTypes';
import type { TriggerDef } from '../../../game/triggers/triggerTypes';
import { UnitTag } from '../../../game/units/unitTag';
import { CELL_SIZE } from '../../../terrain/TerrainGrid';
import { gentleDayLightModifier } from '../../../worldModifiers/presets';
import { CRYSTAL_POINTS, darkCrystalSpecialTilesAt } from '../MapSegments/50_50_crystal_cave';
import { questScripts } from '../../../../../storylines/worldOfDarkness/quests.script';
import {
    CrystalCorruptionMission,
    CRYSTAL_CORRUPTION_CAMPFIRE,
    CRYSTAL_CORRUPTION_CAVE_COL,
    CRYSTAL_CORRUPTION_PLAYER_SPAWN_POINTS,
    CRYSTAL_ORDER,
    RESTORED_CRYSTAL_REPLACEMENT,
    crystalConversionEvents,
    crystalCorruptionCombatEvents,
} from '../missions/004b_crystal_corruption';

export const QUEST_CRYSTAL_CORRUPTION_MISSION_ID = 'quest_crystal_corruption';

/** Number of cave crystals to purify. */
export const QUEST_CRYSTAL_COUNT = Object.keys(CRYSTAL_POINTS).length;

/** Round the first crystal purifies; it fills its ring through round 1, so all start corrupted. */
export const QUEST_CRYSTAL_FIRST_PURIFY_ROUND = 2;

/** Last round of the hold-out: the final crystal fills its ring, then purifies as the next round starts. */
export const QUEST_CRYSTAL_LAST_HOLD_OUT_ROUND = QUEST_CRYSTAL_FIRST_PURIFY_ROUND + QUEST_CRYSTAL_COUNT - 2;

/** Enemies stop spawning just before the hold-out's last round, so the party can clear the cave. */
export const QUEST_CRYSTAL_LAST_SPAWN_ROUND = QUEST_CRYSTAL_LAST_HOLD_OUT_ROUND - 1;

/**
 * "Inside" is the middle of the cave chamber, where the party spawns: the centroid of the player
 * spawn points, in cave-local cells.
 */
function caveSpawnCentre(): { col: number; row: number } {
    const pts = CRYSTAL_CORRUPTION_PLAYER_SPAWN_POINTS;
    const col = pts.reduce((sum, p) => sum + p.col, 0) / pts.length - CRYSTAL_CORRUPTION_CAVE_COL;
    const row = pts.reduce((sum, p) => sum + p.row, 0) / pts.length;
    return { col, row };
}

/** Crystals nearest the spawn centre first (Euclidean); ties keep crystal_N order. Stable sort. */
export const QUEST_CRYSTAL_PURIFY_ORDER: readonly { col: number; row: number }[] = (() => {
    const c = caveSpawnCentre();
    const d2 = (p: { col: number; row: number }) => (p.col - c.col) ** 2 + (p.row - c.row) ** 2;
    return [...CRYSTAL_ORDER].sort((a, b) => d2(a) - d2(b));
})();

const SPECIAL_TILES: SpecialTilePlacement[] = [
    CRYSTAL_CORRUPTION_CAMPFIRE,
    ...darkCrystalSpecialTilesAt(CRYSTAL_CORRUPTION_CAVE_COL),
];

const LEVEL_EVENTS: LevelEvent[] = [
    // No victory check: the finale triggers end the mission once the last crystal purifies.
    ...crystalCorruptionCombatEvents({ lastSpawnRound: QUEST_CRYSTAL_LAST_SPAWN_ROUND, victoryCheck: false }),
    ...crystalConversionEvents('Crystal', RESTORED_CRYSTAL_REPLACEMENT, {
        order: QUEST_CRYSTAL_PURIFY_ORDER,
        firstRound: QUEST_CRYSTAL_FIRST_PURIFY_ROUND,
        windUpRounds: 1,
    }),
];

const QUEST_CRYSTAL_SCRIPT = questScripts.quest_crystal_corruption;

export const QUEST_CRYSTAL_OBJECTIVE_HOLD_OUT = 'hold_out';

const BATTLE_OBJECTIVES: BattleObjectiveDef[] = [
    {
        id: QUEST_CRYSTAL_OBJECTIVE_HOLD_OUT,
        objectiveType: ObjectiveType.Survive,
        label: QUEST_CRYSTAL_SCRIPT.objectives.hold_out,
        progress: { type: 'specialTilesActive', defId: 'Crystal', total: QUEST_CRYSTAL_COUNT },
        toComplete: { type: 'specialTilesActiveAtLeast', defId: 'Crystal', count: QUEST_CRYSTAL_COUNT },
    },
];

/** Each purified crystal's wave of light reaches this far (px) ... */
export const QUEST_CRYSTAL_FINALE_WAVE_RADIUS = 10 * CELL_SIZE;
/** ... over this many seconds. */
export const QUEST_CRYSTAL_FINALE_WAVE_SECONDS = 0.8;
/** The mission ends this long after the last crystal purifies. */
export const QUEST_CRYSTAL_FINALE_SECONDS = 1;

export const QUEST_CRYSTAL_FINALE_TRIGGER = 'crystals_purified_finale';

/**
 * Finale: once every crystal is pure, the heroes enter a cutscene (no damage, no orders), each
 * crystal releases a wave of light that destroys the dark creatures it reaches, and a second later
 * the mission ends in victory.
 */
const TRIGGERS: TriggerDef[] = [
    {
        id: QUEST_CRYSTAL_FINALE_TRIGGER,
        events: [{ type: 'everyTick' }],
        conditions: [{ type: 'objectiveCompleted', objectiveId: QUEST_CRYSTAL_OBJECTIVE_HOLD_OUT }],
        actions: [
            { type: 'addUnitTag', units: { owner: 'anyPlayer' }, tag: UnitTag.Cutscene },
            {
                type: 'lightWave',
                fromSpecialTiles: 'Crystal',
                radiusPx: QUEST_CRYSTAL_FINALE_WAVE_RADIUS,
                durationSeconds: QUEST_CRYSTAL_FINALE_WAVE_SECONDS,
                destroysDarkCreatures: true,
            },
        ],
    },
    {
        id: 'crystals_purified_victory',
        events: [{ type: 'everyTick' }],
        conditions: [
            { type: 'triggerFired', triggerId: QUEST_CRYSTAL_FINALE_TRIGGER, afterSeconds: QUEST_CRYSTAL_FINALE_SECONDS },
        ],
        actions: [{ type: 'victory' }],
    },
];

export class QuestCrystalCorruptionMission extends CrystalCorruptionMission {
    override missionId = QUEST_CRYSTAL_CORRUPTION_MISSION_ID;
    override name = QUEST_CRYSTAL_SCRIPT.name;
    override description = QUEST_CRYSTAL_SCRIPT.description;
    /** Not placed on the main Mission Map graph. */
    override mapPosition = undefined;
    /** Quest runs stay playable even though the campaign map copy is disabled. */
    override disabled = false;
    override specialTiles = SPECIAL_TILES;
    override levelEvents = LEVEL_EVENTS;
    override battleObjectives = BATTLE_OBJECTIVES;
    override triggers = TRIGGERS;
    /** The purified crystals light the cave but do not burn the dark creatures. */
    override worldModifiers = [gentleDayLightModifier()];
    override preMissionStory = QUEST_CRYSTAL_SCRIPT.preMissionStory;
    override postMissionStory = QUEST_CRYSTAL_SCRIPT.postMissionStory;
}

export const QUEST_CRYSTAL_CORRUPTION = new QuestCrystalCorruptionMission();
