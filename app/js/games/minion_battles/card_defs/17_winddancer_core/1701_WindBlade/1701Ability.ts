/**
 * Wind Blade - the Winddancer's poke. First pick a direction and always slide 1.12 body lengths that way, then pick
 * a point and two Crescent blades leave the caster from where it stopped (the second 0.12 s behind the
 * first), one curving out to the left and one to the right, then bending back so both meet at the point.
 * Each passes through the first enemy it hits (Pierce 1) and nudges what it hits along its flight, flies on a little past the point and scatters. After the slide the caster is stopped until the combo plane. The point is
 * clamped to 40..220 px from the caster. The arc opens as the aim comes closer: a far aim gives a long,
 * shallow arc (28 degrees off the line), and only aims inside 70 px open past 90 degrees (up to 135), so the
 * blades start out backwards only at close range (`WIND_BLADE_ANGLE_BY_RANGE`).
 *
 * Built from engine pieces: `windSlideInterval` (the slide), `ProjectileLaunch().withCurveToAim` (curved
 * path), the `wind_crescent` projectile def (visual and range-end scatter), the `nudgePrimaryTarget`
 * ability effect and `drawCurvedShotPreview`.
 */

import { AbilityEventType, type IAbilityPreviewGraphics } from '../../../abilities/Ability';
import { AbilityPhase, type AbilityTimingInterval } from '../../../abilities/abilityTimings';
import { defineAbility } from '../../../abilities/defineAbility';
import { CastBehaviours } from '../../../abilities/CastBehaviours';
import type {
    CastBehaviour,
    CastBehaviourSetupContext,
    CastBehaviourTickContext,
} from '../../../abilities/castBehaviourTypes';
import { drawCurvedShotPreview } from '../../../abilities/curvedShotPreview';
import { drawCrosshair } from '../../../abilities/previewHelpers';
import { resolveTooltipContext } from '../../../abilities/abilityModifierHelpers';
import { formatTooltipLegacyLines, type TooltipTokenBindings } from '../../../abilities/tooltipTokens';
import { PROJECTILE_PARTICLE_TRAIL_PRESETS } from '../../../game/effects/projectileParticleTrails';
import { WIND_CRESCENT_PROJECTILE_TYPE } from '../../../game/projectiles/projectile_defs/windBladeDef';
import { curveLaunchAngleDeg } from '../../../game/projectiles/projectileCurve';
import type { Unit } from '../../../game/units/Unit';
import type { ResolvedTarget } from '../../../game/types';
import { nullHitbox } from '../../../hitboxes';
import { getThemeById } from '../../../themes/abilityTheme';
import { type CardDef } from '../../types';
import {
    WIND_BLADE_ABILITY_ID,
    WIND_BLADE_CURVE_DEG,
    WIND_BLADE_DAMAGE,
    WIND_BLADE_DURATION,
    WIND_BLADE_ANGLE_BY_RANGE,
    WIND_BLADE_COMBO,
    WIND_BLADE_MAX_USES,
    WIND_BLADE_MIN_RANGE,
    WIND_BLADE_NUDGE_PX,
    WIND_BLADE_OVERSHOOT_PX,
    WIND_BLADE_PIERCE,
    WIND_BLADE_RANGE,
    WIND_BLADE_SECOND_DELAY,
    WIND_BLADE_SPEED,
    WIND_BLADE_WINDUP,
    WIND_SLIDE_DURATION,
    WINDDANCER_COMBO_FOLLOW_UP_COST,
} from '../winddancerConstants';
import { createWindSlideTargetPreview, windSlideInterval, windSlidePx } from '../windSlide';
import WIND_BLADE_IMAGE from './windBlade.svg?raw';

const CARD_ID = WIND_BLADE_ABILITY_ID;

export const WIND_BLADE_THROW_LABEL = 'Throw at';
/** The throw's startup, after the slide. */
const WINDUP_END = WIND_SLIDE_DURATION + WIND_BLADE_WINDUP;
/** The Active window: the second blade leaves inside it. */
const ACTIVE_END = WINDUP_END + WIND_BLADE_SECOND_DELAY + 0.12;

const TOOLTIP_LINES = [
    'Slide, then throw two blades of wind that curve in from either side and meet at the target, each dealing {{DAMAGE}} damage and nudging the enemies it hits',
    `{Pierce ${WIND_BLADE_PIERCE}}`,
] as const;
const TOOLTIP_BINDINGS: TooltipTokenBindings = {
    DAMAGE: { kind: 'damage', base: WIND_BLADE_DAMAGE },
};

/** Clamps `target` to `min..max` px from `from` (a zero-length aim points east). */
export function clampWindBladeAim(
    from: { x: number; y: number },
    target: { x: number; y: number },
): { x: number; y: number } {
    const dx = target.x - from.x;
    const dy = target.y - from.y;
    const dist = Math.hypot(dx, dy);
    const dirX = dist > 0 ? dx / dist : 1;
    const dirY = dist > 0 ? dy / dist : 0;
    const len = Math.min(Math.max(dist, WIND_BLADE_MIN_RANGE), WIND_BLADE_RANGE);
    return { x: from.x + dirX * len, y: from.y + dirY * len };
}

/** One blade's curve: a closer aim opens a wider arc, but only the closest aims start out backwards. */
function bladeCurve(angleDeg: number) {
    return {
        launchAngleDeg: angleDeg,
        overshootPx: WIND_BLADE_OVERSHOOT_PX,
        launchAngleByChord: WIND_BLADE_ANGLE_BY_RANGE,
    };
}

/** The launch angle (degrees, signed) a blade leaves at for an aim `chord` px from where it is thrown. */
export function windBladeLaunchAngleDeg(angleDeg: number, chord: number): number {
    return curveLaunchAngleDeg(bladeCurve(angleDeg), chord);
}

function launchFor(angleDeg: number) {
    return CastBehaviours.ProjectileLaunch()
        .withProjectileType(WIND_CRESCENT_PROJECTILE_TYPE)
        .withSpeed(WIND_BLADE_SPEED)
        .withMaxRange(WIND_BLADE_RANGE)
        .withBaseDamage(WIND_BLADE_DAMAGE)
        .withPierce(WIND_BLADE_PIERCE)
        .withCurveToAim(bladeCurve(angleDeg))
        .withParticleTrail(PROJECTILE_PARTICLE_TRAIL_PRESETS.breeze());
}

/**
 * Runs a launch with the pick first raised to the minimum range (`withMaxRange` only clamps the far end),
 * so a pick on top of the caster still gives the blades room to curve.
 */
class MinRangeAim implements CastBehaviour {
    constructor(private readonly inner: CastBehaviour) {}

    onSetup(ctx: CastBehaviourSetupContext): void {
        // The throw's own pick (its timing's select step), not the slide pick before it.
        const pick = ctx.target.type === 'pixel' ? ctx.target : undefined;
        if (!pick?.position) {
            this.inner.onSetup?.(ctx);
            return;
        }
        const aim: ResolvedTarget = { type: 'pixel', position: clampWindBladeAim(ctx.caster, pick.position) };
        this.inner.onSetup?.({ ...ctx, target: aim, allTargets: [aim] });
    }

    onTick(ctx: CastBehaviourTickContext): void {
        this.inner.onTick?.(ctx);
    }
}

/** Positive angle curves out to the caster's left, negative to the right. */
const LEFT_BLADE = new MinRangeAim(launchFor(WIND_BLADE_CURVE_DEG));
const RIGHT_BLADE = new MinRangeAim(launchFor(-WIND_BLADE_CURVE_DEG));

const ABILITY_TIMINGS: AbilityTimingInterval[] = [
    windSlideInterval(),
    {
        id: 'windup',
        start: WIND_SLIDE_DURATION,
        end: WINDUP_END,
        abilityPhase: AbilityPhase.Windup,
        timelineLabel: 'Startup',
    },
    {
        id: 'active',
        start: WINDUP_END,
        end: ACTIVE_END,
        abilityPhase: AbilityPhase.Active,
        doNotRefund: true,
        targetDef: { kind: 'select', label: WIND_BLADE_THROW_LABEL, hitbox: nullHitbox, filter: 'any', allowMiss: true },
        timelineLabel: 'Throw',
        timelineDescription: 'The first blade leaves at once, the second a moment later.',
        castBehaviours: [
            { timingStart: 'start', targetIndex: 0, behaviour: LEFT_BLADE },
            { timingStart: WIND_BLADE_SECOND_DELAY, targetIndex: 0, behaviour: RIGHT_BLADE },
        ],
    },
    { id: 'cooldown', start: ACTIVE_END, end: WIND_BLADE_DURATION, abilityPhase: AbilityPhase.Cooldown },
];

/** Both curves from where the slide stops to the (clamped) throw pick. */
function drawBladeCurves(
    gr: IAbilityPreviewGraphics,
    origin: { x: number; y: number },
    mouseWorld: { x: number; y: number },
): void {
    const color = getThemeById('winddancer').secondaryNum;
    const aim = clampWindBladeAim(origin, mouseWorld);
    const deg = windBladeLaunchAngleDeg(WIND_BLADE_CURVE_DEG, Math.hypot(aim.x - origin.x, aim.y - origin.y));
    drawCurvedShotPreview(gr, origin, aim, [deg, -deg], {
        maxRange: WIND_BLADE_RANGE,
        overshootPx: WIND_BLADE_OVERSHOOT_PX,
        color,
        width: 2,
        alpha: 0.7,
    });
    drawCrosshair(gr, aim.x, aim.y, 10, { color, width: 2, alpha: 0.95 });
}

export const WindBladeAbility_1701 = defineAbility({
    id: CARD_ID,
    name: 'Wind Blade',
    flavorText: 'Two cuts from two sides; the air does not choose which one lands.',
    image: WIND_BLADE_IMAGE,
    resourceCost: null,
    resourceCosts: [],
    rechargeTurns: 1,
    maxUses: WIND_BLADE_MAX_USES,
    innateCombo: WIND_BLADE_COMBO,
    comboFollowUpCost: WINDDANCER_COMBO_FOLLOW_UP_COST,
    comboClass: 'B',
    combosInto: ['A', 'C'],
    prefireTime: WINDUP_END,
    // Walk during the slide. Stand still from the moment it ends until the combo plane.
    windupMovement: 'stopped',
    windupMovementFrom: WIND_SLIDE_DURATION,
    windupMovementUntil: ACTIVE_END,
    aiSettings: { minRange: WIND_BLADE_MIN_RANGE, maxRange: WIND_BLADE_RANGE },
    targets: [],
    abilityTimings: ABILITY_TIMINGS,

    getRange(caster: Unit): { minRange: number; maxRange: number } {
        return { minRange: 0, maxRange: windSlidePx(caster) + WIND_BLADE_RANGE };
    },

    // Each hit nudges the enemy along the blade's flight (no CC, no interrupt).
    abilityEvents: {
        [AbilityEventType.ON_ATTACK_HIT]: [
            {
                conditions: [{ type: 'hitResultIs', result: 'hit' }],
                effects: [{ type: 'nudgePrimaryTarget', distance: WIND_BLADE_NUDGE_PX, direction: 'alongProjectile' }],
            },
        ],
    },

    // First pick: the slide indicator. Second pick: the slide stays drawn, the curves leave from its end.
    renderTargetingPreviewSelectedTargets: createWindSlideTargetPreview({
        abilityId: CARD_ID,
        afterSlide: (gr, _caster, origin, mouseWorld) => drawBladeCurves(gr, origin, mouseWorld),
    }),

    getTooltipText(gameState?: unknown): string[] {
        return formatTooltipLegacyLines(
            TOOLTIP_LINES,
            TOOLTIP_BINDINGS,
            resolveTooltipContext(gameState, { ability: { id: CARD_ID } }),
        );
    },
});

export const WindBladeCard_1701: CardDef = {
    abilityId: CARD_ID,
};
