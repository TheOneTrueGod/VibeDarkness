/**
 * Hurling Claws: halfway through a claw dash, the player aims and throws a charged rock
 * from where they are. Bone Claws and Digging Claws share this insert.
 */

import { AbilityPhase, type AbilityTimingInterval } from '../../abilities/abilityTimings';
import type { CastBehaviour } from '../../abilities/castBehaviourTypes';
import { CastBehaviours } from '../../abilities/CastBehaviours';
import { circleAoEHitbox } from '../../hitboxes';
import { FIXED_DT } from '../../game/gameConstants';
import {
    THROW_CHARGED_ROCK_DIRECT_HIT_DAMAGE,
    THROW_CHARGED_ROCK_EXPLOSION_RADIUS,
    THROW_CHARGED_ROCK_MAX_TARGETS,
} from '../0108_ThrowChargedRock/0108Ability';
import { THROW_PROJECTILE_SPEED, THROW_RANGE } from '../throwNumbers';
import type { SelectTargetDef } from '../../abilities/timingTargetDef';

export const CLAW_HURL_LABEL = 'Charged rock';
/** Positional slot of the hurl aim. The dash aim stays at index 0. */
export const CLAW_HURL_TARGET_INDEX = 1;
const THROW_CHARGED_ROCK_ID = 'throw_charged_rock';

/** How far into the dash the throw is aimed, as a fraction of the dash's movement time. */
export const CLAW_HURL_AT = 0.5;

const HURL_HITBOX = circleAoEHitbox({
    castRange: THROW_RANGE,
    aoeRadius: THROW_CHARGED_ROCK_EXPLOSION_RADIUS,
    numTargets: THROW_CHARGED_ROCK_MAX_TARGETS,
});

/** Charged-rock projectile, so Throw Charged Rock's explosion and hit events run. */
function hurlLaunch() {
    return CastBehaviours.ProjectileLaunch()
        .withProjectileType('charged_rock')
        .withSpeed(THROW_PROJECTILE_SPEED)
        .withMaxRange(THROW_RANGE)
        .withBaseDamage(THROW_CHARGED_ROCK_DIRECT_HIT_DAMAGE)
        .withSourceAbilityId(THROW_CHARGED_ROCK_ID)
        .withOrigin((ctx) => ({ x: ctx.caster.x, y: ctx.caster.y }));
}

export interface ClawHurlDash {
    /** Movement time of the dash before the throw is inserted. */
    duration: number;
    fullDistance: number;
    /** Label of the dash aim select (targets[0]). */
    dashLabel: string;
    dashSelect: SelectTargetDef;
    makeDash: (maxDistance: number) => CastBehaviour;
    /** On the second half (Digging Claws pauses for Entombed when the dash ends in a wall). */
    conditionalCancel?: AbilityTimingInterval['conditionalCancel'];
    /** Copied onto the first half only (Bone Claws' flash). */
    firstHalf?: Partial<AbilityTimingInterval>;
    /** Intervals after the dash. `dashEnd` is when the second half finishes. */
    after?: (dashEnd: number) => AbilityTimingInterval[];
}

/** When the second half of a hurling dash finishes (the select tick sits between the halves). */
export function clawHurlDashEnd(duration: number): number {
    return duration + FIXED_DT;
}

/**
 * Split a dash in two and aim a charged rock from the midpoint. Each half covers half the distance,
 * so the dash still travels as far, at the same speed, with a one-tick pause to throw.
 */
export function clawDashWithHurl(dash: ClawHurlDash): AbilityTimingInterval[] {
    const mid = dash.duration * CLAW_HURL_AT;
    const selectEnd = mid + FIXED_DT;
    const dashEnd = clawHurlDashEnd(dash.duration);
    const halfDistance = dash.fullDistance * CLAW_HURL_AT;
    const iframe = ['iframe'] as const;

    const first: AbilityTimingInterval = {
        id: 'dash',
        start: 0,
        end: mid,
        abilityPhase: AbilityPhase.Active,
        doNotRefund: true,
        tags: iframe,
        targetDef: dash.dashSelect,
        behaviour: dash.makeDash(halfDistance),
        ...dash.firstHalf,
    };
    const hurl: AbilityTimingInterval = {
        id: 'hurl',
        start: mid,
        end: selectEnd,
        abilityPhase: AbilityPhase.Active,
        doNotRefund: true,
        tags: iframe,
        targetDef: {
            kind: 'select',
            label: CLAW_HURL_LABEL,
            hitbox: HURL_HITBOX,
            filter: 'any',
            allowMiss: true,
        },
    };
    const second: AbilityTimingInterval = {
        id: 'dashOn',
        start: selectEnd,
        end: dashEnd,
        abilityPhase: AbilityPhase.Active,
        doNotRefund: true,
        tags: iframe,
        targetDef: { kind: 'hit', labels: [dash.dashLabel] },
        ...(dash.conditionalCancel ? { conditionalCancel: dash.conditionalCancel } : {}),
        castBehaviours: [
            {
                timingStart: 'start',
                targetIndex: CLAW_HURL_TARGET_INDEX,
                behaviour: hurlLaunch(),
            },
            {
                timingStart: 'start',
                timingEnd: 'end',
                behaviour: dash.makeDash(halfDistance),
            },
        ],
    };
    return [first, hurl, second, ...(dash.after?.(dashEnd) ?? [])];
}
