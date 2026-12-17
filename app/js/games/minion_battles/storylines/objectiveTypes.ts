/**
 * Objective types — what a battle objective asks the player to do. Drives the default in-world
 * hints for the objective (e.g. footprint tiles only for "go here" objectives).
 */

import type { EffectImageKey } from '../game/effectImages';
import type { BattleObjectiveDef, ShowObjectiveMarker } from './types';

/**
 * How few enemies must be left before an "eliminate them" objective marks each of them (a crowd needs no
 * pointers; one or two stragglers rooted in the dark do).
 */
export const REMAINING_ENEMIES_MARKER_MAX = 3;

export enum ObjectiveType {
    /** Move the party to a location (footprint tiles mark where to stand). */
    ReachLocation = 'reachLocation',
    /** Kill every enemy on the field. */
    EliminateAll = 'eliminateAll',
    /** Kill a specific unit or structure. */
    KillTarget = 'killTarget',
    /** Stay alive until a round or timer is reached. */
    Survive = 'survive',
    /** Keep allied/neutral units or structures safe while they act (e.g. lanternites building nests). */
    Protect = 'protect',
    /** Wake or attune objects on the map (e.g. every wall crystal). */
    Activate = 'activate',
}

export interface ObjectiveTypeDef {
    /**
     * Default image drawn on the objective's tiles (`showObjectiveTiles`), or null for no tile
     * hints — those objectives rely on the "!" marker alone.
     */
    tileImage: EffectImageKey | null;
    /** Default "!" marker (`showObjectiveMarker`) for objectives of this type that set none. */
    marker?: ShowObjectiveMarker;
}

export const OBJECTIVE_TYPE_DEFS: Record<ObjectiveType, ObjectiveTypeDef> = {
    [ObjectiveType.ReachLocation]: { tileImage: 'footprint' },
    [ObjectiveType.EliminateAll]: {
        tileImage: null,
        marker: { enable: true, target: { type: 'remainingEnemies' }, showOffscreen: true },
    },
    [ObjectiveType.KillTarget]: { tileImage: null },
    [ObjectiveType.Survive]: { tileImage: null },
    [ObjectiveType.Protect]: { tileImage: null },
    [ObjectiveType.Activate]: { tileImage: null },
};

export function getObjectiveTypeDef(type: ObjectiveType): ObjectiveTypeDef {
    return OBJECTIVE_TYPE_DEFS[type];
}

/**
 * The "!" marker an objective draws: its own `showObjectiveMarker` (even `enable: false`) wins; otherwise its
 * type's default `marker`; otherwise none.
 */
export function objectiveMarkerOf(def: BattleObjectiveDef): ShowObjectiveMarker | null {
    return def.showObjectiveMarker ?? getObjectiveTypeDef(def.objectiveType).marker ?? null;
}
