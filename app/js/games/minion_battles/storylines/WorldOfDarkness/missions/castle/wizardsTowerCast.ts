/**
 * What both halves of The Wizard's Tower share (`023_wizards_tower`, `029_wizards_tower_west`): the sealed
 * figure in the great circle, his familiar, the attacks he throws from the circle, and what breaking a seal
 * does. Each mission file adds its own two rooms. Geometry and names are in `wizardsTowerLayout.ts`.
 */

import { ROUND_DURATION } from '../../../../game/gameConstants';
import { ENEMY_COURT_MAGICIAN, ENEMY_COURT_MAGICIAN_SEALED, ENEMY_FAMILIAR_RAVEN } from '../../../../constants/enemyConstants';
import {
    CRYSTAL_AMBUSH_DIRECTOR_TYPE,
    type CrystalAmbushDirectorConfig,
} from '../../../../game/directors/courtCrystals/crystalAmbushDirector';
import { RESPAWNER_DIRECTOR_TYPE, type RespawnerDirectorConfig } from '../../../../game/directors/respawner/respawnerDirector';
import type { EchoDef, TriggerAction, TriggerDef } from '../../../../game/triggers/triggerTypes';
import { TerrainType } from '../../../../terrain/TerrainType';
import { ObjectiveType } from '../../../objectiveTypes';
import { SEAL_TILE_DEFAULTS } from '../../../specialTileDefs';
import type { BattleObjectiveDef } from '../../../types';
import type { CastlePlacedEnemySpec } from './castleMission';
import { cellCentre } from './castleSpawnPresets';
import {
    channelCells,
    WIZARDS_TOWER_CENTRE_PX,
    WT_ECHOES_PLAYED,
    WT_ENDING_DONE,
    WT_FAMILIAR_CELLS,
    WT_GROUP_SEAL_BINDING,
    WT_GROUP_SEAL_LAB,
    WT_GROUP_SEAL_LIBRARY,
    WT_GROUP_SEAL_STUDY,
    WT_RUNES_WRONG,
    WT_SEALS_BROKEN,
    WT_UNLOCK_NOVA,
    WT_UNLOCK_RAM,
    WT_UNLOCK_REARRANGE,
    type WizardsTowerHalf,
    type WizardsTowerSeal,
} from './wizardsTowerLayout';

/** Seconds the next familiar takes after a wrong rune answer. */
const FAMILIAR_HURRY_SECONDS = 2;
/** Rounds between the attacks he throws from the circle. */
const CIRCLE_ATTACK_INTERVAL_ROUNDS = 0.5;

const SEAL_GROUPS: Readonly<Record<WizardsTowerSeal, string>> = {
    lab: WT_GROUP_SEAL_LAB,
    binding: WT_GROUP_SEAL_BINDING,
    library: WT_GROUP_SEAL_LIBRARY,
    study: WT_GROUP_SEAL_STUDY,
};

/** The sealed figure, on the exact centre of the circle (sealed floor, so he is not moved off it). */
export function sealedWizard(): CastlePlacedEnemySpec {
    return {
        position: { ...WIZARDS_TOWER_CENTRE_PX },
        keepOnBlockedGround: true,
        template: ENEMY_COURT_MAGICIAN_SEALED,
    };
}

/**
 * The familiar that keeps climbing out of the circle: one at a time, two for three or more players. The
 * first is there as round 1 starts, and a dead one is replaced as the next round starts. A wrong rune answer brings the
 * next one early; the ending stops them.
 */
export function familiarRespawner(half: WizardsTowerHalf): RespawnerDirectorConfig {
    return {
        type: RESPAWNER_DIRECTOR_TYPE,
        id: 'wt_familiar',
        template: ENEMY_FAMILIAR_RAVEN,
        at: WT_FAMILIAR_CELLS[half],
        timing: 'roundStart',
        firstDelayRounds: 0,
        delayRounds: 1,
        maxAliveByPlayers: [
            { minPlayers: 1, count: 1 },
            { minPlayers: 3, count: 2 },
        ],
        hurryVariable: WT_RUNES_WRONG,
        hurrySeconds: FAMILIAR_HURRY_SECONDS,
        stopWhenVariable: WT_ENDING_DONE,
    };
}

/** In the boss fight he summons a new raven this long after the last one died. */
export const MAGICIAN_FAMILIAR_RESPAWN_SECONDS = 10;

/** In the boss fight he summons it himself, at his side: one as the fight starts, then another a while after each dies. */
export function magicianFamiliarSummon(): RespawnerDirectorConfig {
    return {
        type: RESPAWNER_DIRECTOR_TYPE,
        id: 'court_magician_familiar',
        template: ENEMY_FAMILIAR_RAVEN,
        summonerCharacterId: ENEMY_COURT_MAGICIAN.characterId,
        firstDelayRounds: 0,
        delayRounds: MAGICIAN_FAMILIAR_RESPAWN_SECONDS / ROUND_DURATION,
    };
}

/** The attacks broken seals give back to him, each thrown by a short-lived crystal until the ending. */
export function crystalAttacksFromCircle(): CrystalAmbushDirectorConfig {
    return {
        type: CRYSTAL_AMBUSH_DIRECTOR_TYPE,
        id: 'wt_circle_attacks',
        intervalRounds: CIRCLE_ATTACK_INTERVAL_ROUNDS,
        attacks: [
            { kind: 'ram', whenVariable: WT_UNLOCK_RAM },
            { kind: 'nova', whenVariable: WT_UNLOCK_NOVA },
            { kind: 'glide', whenVariable: WT_UNLOCK_REARRANGE },
        ],
        stopWhenVariable: WT_ENDING_DONE,
    };
}

export interface SealBrokenOptions {
    seal: WizardsTowerSeal;
    /** The `WT_UNLOCK_*` variable of the attack this seal gives back; omit for none. */
    unlock?: string;
    /** The mission's scenes in story order. Every seal of a mission is given the same list. */
    echoes: readonly EchoDef[];
    /** World px the figures are placed around: a spot close to the seal, as the camera may not show the circle. */
    echoAt: { x: number; y: number };
}

/**
 * What happens once when a seal breaks (its tile wakes): the seal is counted, its attack unlocked, its channel
 * drained, and the mission's next echo played, whichever seal this is.
 */
export function sealBrokenTriggers({ seal, unlock, echoes, echoAt }: SealBrokenOptions): TriggerDef[] {
    const actions: TriggerAction[] = [
        { type: 'addBattleVariable', variable: WT_SEALS_BROKEN, amount: 1 },
        ...(unlock !== undefined ? [{ type: 'setBattleVariable' as const, variable: unlock, value: 1 }] : []),
        { type: 'paintTerrain', cells: channelCells(seal), terrain: TerrainType.Gravel },
        { type: 'playEcho', echoes, counterVariable: WT_ECHOES_PLAYED, at: { ...echoAt } },
    ];
    return [
        {
            id: `wt_seal_broken_${seal}`,
            events: [{ type: 'everyTick' }],
            conditions: [
                { type: 'specialTilesActiveAtLeast', defId: SEAL_TILE_DEFAULTS.defId, groupId: SEAL_GROUPS[seal], count: 1 },
            ],
            actions,
        },
    ];
}

/** "Break this seal": done once a seal of `groupId` is awake, with a marker on `markerCell`. */
export function sealObjective(
    id: string,
    label: string,
    groupId: string,
    markerCell: { col: number; row: number },
): BattleObjectiveDef {
    return {
        id,
        objectiveType: ObjectiveType.Activate,
        label,
        toComplete: { type: 'specialTilesActiveAtLeast', defId: SEAL_TILE_DEFAULTS.defId, groupId, count: 1 },
        showObjectiveMarker: { enable: true, target: { type: 'position', ...cellCentre(markerCell) }, showOffscreen: true },
    };
}
