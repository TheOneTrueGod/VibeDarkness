/**
 * Hit rules: which units a damaging source may hit.
 *
 * - `hostile` (the default everywhere): units on a team hostile to the source's team.
 * - `allExceptKin`: every unit except those carrying `kinTag`, on any team. This is the "Wild" attack: it hits the
 *   source's own side too, sparing only its kin (the Garden Heart's plants carry `UnitTag.GardenKin`).
 * - `anyone`: every unit, friend or foe. For things nobody aimed, like an arrow out of a slit in a wall.
 *
 * Plain serializable data, so projectiles, area damage options and component options can carry one. The engine does
 * not know what a kin tag means beyond this rule.
 */

import type { TeamId } from './teams';
import { areEnemies } from './teams';
import type { Unit } from './units/Unit';
import { isUnitTag, type UnitTag } from './units/unitTag';

export type HitRule = { kind: 'hostile' } | { kind: 'allExceptKin'; kinTag: UnitTag } | { kind: 'anyone' };

export const HOSTILE_HIT_RULE: HitRule = { kind: 'hostile' };
export const ANYONE_HIT_RULE: HitRule = { kind: 'anyone' };

/** Whether a source on `sourceTeamId` may hit `target` under `rule` (absent rule = `hostile`). Liveness etc. stay with callers. */
export function canHit(
    rule: HitRule | undefined,
    sourceTeamId: TeamId,
    target: Pick<Unit, 'teamId' | 'tags'>,
): boolean {
    switch (rule?.kind) {
        case 'anyone':
            return true;
        case 'allExceptKin':
            return !target.tags.includes(rule.kinTag);
        default:
            return areEnemies(sourceTeamId, target.teamId);
    }
}

/** Wild rule for a kin tag. */
export function wildHitRule(kinTag: UnitTag): HitRule {
    return { kind: 'allExceptKin', kinTag };
}

/** Copy a rule (rules are immutable data, but callers store their own copy). */
export function cloneHitRule(rule: HitRule): HitRule {
    return { ...rule };
}

/** Parse a rule from wire JSON; anything unknown or `hostile` yields `undefined` (the default). */
export function parseHitRuleFromJSON(raw: unknown): HitRule | undefined {
    if (!raw || typeof raw !== 'object') return undefined;
    const r = raw as { kind?: unknown; kinTag?: unknown };
    if (r.kind === 'anyone') return { kind: 'anyone' };
    if (r.kind === 'allExceptKin' && typeof r.kinTag === 'string' && isUnitTag(r.kinTag)) {
        return { kind: 'allExceptKin', kinTag: r.kinTag };
    }
    return undefined;
}
