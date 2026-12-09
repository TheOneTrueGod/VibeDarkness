import type { Detection } from '../../game/visibility/senses';
import {
    getUnitDetection,
    type PerceivedUnit,
    type PerceptionEngine,
} from '../../game/visibility/teamPerception';
import { areEnemies, type TeamId } from '../../game/teams';

/**
 * How the battle timeline shows an enemy to the local player:
 * - `visible`: seen or glimpsed (or not an enemy); portrait and details shown.
 * - `sensed`: only heard / felt (hearing, tremorsense); shown as a "?" with no identity.
 * - `hidden`: not perceived at all; left off the timeline.
 */
export type TimelineVisibility = 'visible' | 'sensed' | 'hidden';

/** Map a team-perception tier onto the timeline's three states. */
export function timelineVisibilityFromDetection(detection: Detection): TimelineVisibility {
    switch (detection) {
        case 'seen':
        case 'glimpsed':
            return 'visible';
        case 'heard':
        case 'felt':
            return 'sensed';
        default:
            return 'hidden';
    }
}

/**
 * Timeline visibility of `unit` for `localTeamId`, from the same `getUnitDetection` the renderer uses
 * (so debug "Reveal all units" and a mission without light apply here too). Non-enemies are always visible.
 */
export function getTimelineVisibility(
    engine: PerceptionEngine,
    localTeamId: TeamId,
    unit: PerceivedUnit,
): TimelineVisibility {
    if (!areEnemies(localTeamId, unit.teamId)) return 'visible';
    return timelineVisibilityFromDetection(getUnitDetection(engine, localTeamId, unit));
}

/** The team the local player is on: their living unit's team, else the player team. */
export function resolveLocalTeamId(
    engine: { readonly units: readonly (PerceivedUnit & { readonly ownerId?: string })[] },
    localPlayerId: string,
): TeamId {
    return engine.units.find((u) => u.ownerId === localPlayerId && u.isAlive())?.teamId ?? 'player';
}
