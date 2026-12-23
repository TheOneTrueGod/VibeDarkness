/**
 * The distance band an AI unit keeps from what it is fighting, worked out from its `AISettings`.
 *
 * `minRange` and `maxRange` are each optional (a `minRange` of 0 or less counts as unset):
 *  - both set: stand at the midpoint;
 *  - only `maxRange`: stand a little inside it (`AI_STANDOFF_FRACTION`), so the unit can still act
 *    without walking into its target. The unit's shortest ability reach caps it (see
 *    `getAIAbilityReach`), so a boss whose fallback swing is shorter than its `maxRange` still gets
 *    close enough to use it;
 *  - only `minRange`: back off to a little beyond it (`AI_MIN_ONLY_BUFFER_PX`) and never approach.
 * `edgeDistance` overrides both: stand with that gap between the two bodies' edges, give or take
 * `AI_EDGE_TOLERANCE_PX`. Abilities do not cap it, so give the unit one that reaches that far.
 *
 * Bodies never overlap on purpose: the stand distance is at least touching distance plus a gap, and a
 * unit that ends up touching or inside its target (a lunge carried it there) backs off even with no `minRange`.
 */

import type { AISettings } from '../unitTypes';
import type { Unit } from '../Unit';
import { MIN_FOLLOW_RADIUS } from '../../gameConstants';
import { getAbility } from '../../../abilities/AbilityRegistry';

/** With only a `maxRange`, the unit stands at this fraction of it. */
export const AI_STANDOFF_FRACTION = 0.8;
/** With only a `minRange`, the unit backs off to this far beyond it. */
export const AI_MIN_ONLY_BUFFER_PX = 20;
/** With an `edgeDistance`, the unit moves once its gap is off by more than this many px. */
export const AI_EDGE_TOLERANCE_PX = 5;
/**
 * A unit within this many px of touching its target counts as pressed against it and steps back.
 * Kept under `MIN_FOLLOW_RADIUS` so a unit that walked up to its stand distance never trips it.
 */
export const AI_CONTACT_MARGIN_PX = 1;

export interface AIRangeBand {
    /** Approach when farther than this (Infinity: never approach). */
    approachBeyond: number;
    /** Back off when closer than this. */
    retreatInside: number;
    /** Where to stand: the stop distance when approaching and the goal distance when backing off. */
    standAt: number;
    /** Back off to exactly `standAt` rather than to somewhere in the grid cell it falls in. */
    exact?: boolean;
}

/** A positive `minRange`, else undefined. */
function effectiveMinRange(ai: AISettings): number | undefined {
    return ai.minRange !== undefined && ai.minRange > 0 ? ai.minRange : undefined;
}

/**
 * Shortest AI reach (px) among the unit's abilities that target from a distance: the smallest positive
 * `aiSettings.maxRange`, skipping self-casts (`maxRange` 0) and follow-up-only abilities
 * (`onlyWhenGranted`). Static: uses left do not change it, so the standoff does not move as a unit
 * runs out of an ability. Infinity when no ability qualifies.
 */
export function getAIAbilityReach(unit: Unit): number {
    let reach = Infinity;
    for (const abilityId of unit.abilities) {
        const ai = getAbility(abilityId)?.aiSettings;
        if (!ai || ai.onlyWhenGranted || !(ai.maxRange > 0)) continue;
        reach = Math.min(reach, ai.maxRange);
    }
    return reach;
}

/**
 * Resolve the band a unit keeps from a target. `bodies` is the sum of both radii (0 for a point),
 * so the band never asks the unit to stand inside its target. `abilityReach` (from
 * `getAIAbilityReach`) caps the standoff when only `maxRange` is set.
 */
export function resolveAIRangeBand(ai: AISettings, bodies: number, abilityReach = Infinity): AIRangeBand {
    if (ai.edgeDistance !== undefined) {
        const standAt = bodies + ai.edgeDistance;
        return {
            approachBeyond: standAt + AI_EDGE_TOLERANCE_PX,
            retreatInside: Math.max(0, standAt - AI_EDGE_TOLERANCE_PX),
            standAt,
            exact: true,
        };
    }

    const min = effectiveMinRange(ai);
    const max = ai.maxRange;

    let ideal: number;
    if (min !== undefined && max !== undefined) ideal = (min + max) / 2;
    else if (max !== undefined) ideal = Math.min(max, abilityReach) * AI_STANDOFF_FRACTION;
    else if (min !== undefined) ideal = min + AI_MIN_ONLY_BUFFER_PX;
    else ideal = 0;

    // Never stand closer than touching plus a gap (points have no body, so no gap either),
    // but stay inside maxRange so the unit can still act.
    const contactStop = bodies > 0 ? bodies + MIN_FOLLOW_RADIUS : 0;
    let standAt = Math.max(ideal, contactStop);
    if (max !== undefined) standAt = Math.min(standAt, max);

    const pressedInside = bodies > 0 ? bodies + AI_CONTACT_MARGIN_PX : 0;
    return {
        approachBeyond: max ?? Infinity,
        retreatInside: Math.max(min ?? 0, pressedInside),
        standAt,
    };
}
