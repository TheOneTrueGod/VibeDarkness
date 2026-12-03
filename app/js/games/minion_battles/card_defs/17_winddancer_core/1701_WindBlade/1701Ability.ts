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
    CastBehaviourEntry,
    CastBehaviourSetupContext,
    CastBehaviourTickContext,
} from '../../../abilities/castBehaviourTypes';
import { drawCurvedShotPreview } from '../../../abilities/curvedShotPreview';
import { drawCrosshair } from '../../../abilities/previewHelpers';
import { getCasterAbilityModifier } from '../../../abilities/abilityModifierScales';
import { getAbilityModifier, resolveTooltipContext } from '../../../abilities/abilityModifierHelpers';
import { formatTooltipLegacyLines, type TooltipTokenBindings } from '../../../abilities/tooltipTokens';
import { PROJECTILE_PARTICLE_TRAIL_PRESETS } from '../../../game/effects/projectileParticleTrails';
import { WIND_CRESCENT_PROJECTILE_TYPE } from '../../../game/projectiles/projectile_defs/windBladeDef';
import { curveLaunchAngleDeg, retreatAim } from '../../../game/projectiles/projectileCurve';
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
    WIND_BLADE_EXTRA_ANGLE_BY_RANGE,
    windBladeExtraMeetShortfall,
    WIND_BLADE_ANGLE_BY_RANGE,
    WIND_BLADE_COMBO,
    WIND_BLADE_COUNT,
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
/** How long the throw window stays open after the last blade leaves. */
const THROW_TAIL = 0.12;
/** The base throw: two blades, the second {@link WIND_BLADE_SECOND_DELAY} after the first. */
const BASE_ACTIVE_END = WINDUP_END + WIND_BLADE_SECOND_DELAY + THROW_TAIL;
/** The recovery beat after the throw. Extra blades lengthen the throw; this beat stays the same. */
const COOLDOWN_LEN = WIND_BLADE_DURATION - BASE_ACTIVE_END;

const TOOLTIP_LINES = [
    'Slide, then throw {{BLADES}} blades of wind that curve in from either side and meet at the target, each dealing {{DAMAGE}} damage and nudging the enemies it hits',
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

/** Extra blades More Blades adds. The base card throws {@link WIND_BLADE_COUNT}. */
function extraBladeCount(caster: { abilityModifiers?: Record<string, { repeatCountFlat?: number }> } | undefined): number {
    return Math.max(0, getCasterAbilityModifier(caster, CARD_ID)?.repeatCountFlat ?? 0);
}

/** The throw window ends this long after the slide, once every blade has left. */
function windBladeActiveEnd(extra: number): number {
    const lastDelay = WIND_BLADE_SECOND_DELAY * (1 + extra);
    return WINDUP_END + lastDelay + THROW_TAIL;
}

function launchFor(angleDeg: number, extra = false) {
    return CastBehaviours.ProjectileLaunch()
        .withProjectileType(WIND_CRESCENT_PROJECTILE_TYPE)
        .withSpeed(WIND_BLADE_SPEED)
        .withMaxRange(WIND_BLADE_RANGE)
        .withBaseDamage(WIND_BLADE_DAMAGE)
        .withPierce(WIND_BLADE_PIERCE)
        .withCurveToAim(extra
            ? {
                launchAngleDeg: angleDeg,
                overshootPx: WIND_BLADE_OVERSHOOT_PX,
                launchAngleByChord: WIND_BLADE_EXTRA_ANGLE_BY_RANGE,
                meetShortOfAimPx: windBladeExtraMeetShortfall,
            }
            : bladeCurve(angleDeg))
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

/** One wider blade. Even indexes leave left, odd indexes right, each a beat after the last. */
function extraBlade(index: number): MinRangeAim {
    const side = index % 2 === 0 ? 1 : -1;
    return new MinRangeAim(launchFor(side * WIND_BLADE_CURVE_DEG, true));
}

function windBladeTimings(extra: number): AbilityTimingInterval[] {
    const activeEnd = windBladeActiveEnd(extra);
    const shots: CastBehaviourEntry[] = [
        { timingStart: 'start', targetIndex: 0, behaviour: LEFT_BLADE },
        { timingStart: WIND_BLADE_SECOND_DELAY, targetIndex: 0, behaviour: RIGHT_BLADE },
    ];
    for (let i = 0; i < extra; i++) {
        shots.push({
            timingStart: WIND_BLADE_SECOND_DELAY * (2 + i),
            targetIndex: 0,
            behaviour: extraBlade(i),
        });
    }
    return [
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
            end: activeEnd,
            abilityPhase: AbilityPhase.Active,
            doNotRefund: true,
            targetDef: { kind: 'select', label: WIND_BLADE_THROW_LABEL, hitbox: nullHitbox, filter: 'any', allowMiss: true },
            timelineLabel: 'Throw',
            timelineDescription: extra > 0
                ? 'The first blade leaves at once. Later blades follow, the last pair wider and meeting short of the aim.'
                : 'The first blade leaves at once, the second a moment later.',
            castBehaviours: shots,
        },
        { id: 'cooldown', start: activeEnd, end: activeEnd + COOLDOWN_LEN, abilityPhase: AbilityPhase.Cooldown },
    ];
}

const timingsByExtra = new Map<number, AbilityTimingInterval[]>();
function cachedWindBladeTimings(extra: number): AbilityTimingInterval[] {
    let timings = timingsByExtra.get(extra);
    if (!timings) {
        timings = windBladeTimings(extra);
        timingsByExtra.set(extra, timings);
    }
    return timings;
}

/** Where the extra blades meet: short of the clamped aim, less so as the aim comes closer. */
export function windBladeExtraMeetPoint(
    from: { x: number; y: number },
    aim: { x: number; y: number },
): { x: number; y: number } {
    const chord = Math.hypot(aim.x - from.x, aim.y - from.y);
    return retreatAim(from, aim, windBladeExtraMeetShortfall(chord));
}

/** Both curves from where the slide stops to the (clamped) throw pick. Extra blades meet short of it. */
function drawBladeCurves(
    gr: IAbilityPreviewGraphics,
    origin: { x: number; y: number },
    mouseWorld: { x: number; y: number },
    extra: number,
): void {
    const color = getThemeById('winddancer').secondaryNum;
    const aim = clampWindBladeAim(origin, mouseWorld);
    const chord = Math.hypot(aim.x - origin.x, aim.y - origin.y);
    const deg = windBladeLaunchAngleDeg(WIND_BLADE_CURVE_DEG, chord);
    const preview = { maxRange: WIND_BLADE_RANGE, overshootPx: WIND_BLADE_OVERSHOOT_PX, color, width: 2, alpha: 0.7 };
    drawCurvedShotPreview(gr, origin, aim, [deg, -deg], preview);
    if (extra > 0) {
        const wide = curveLaunchAngleDeg(
            { launchAngleDeg: WIND_BLADE_CURVE_DEG, launchAngleByChord: WIND_BLADE_EXTRA_ANGLE_BY_RANGE },
            chord,
        );
        const angles = Array.from({ length: extra }, (_, i) => (i % 2 === 0 ? 1 : -1) * Math.abs(wide));
        drawCurvedShotPreview(gr, origin, windBladeExtraMeetPoint(origin, aim), angles, { ...preview, alpha: 0.45 });
    }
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
    windupMovementUntil: BASE_ACTIVE_END,
    getWindupMovementUntil(caster) {
        return windBladeActiveEnd(extraBladeCount(caster as Parameters<typeof extraBladeCount>[0]));
    },
    aiSettings: { minRange: WIND_BLADE_MIN_RANGE, maxRange: WIND_BLADE_RANGE },
    targets: [],
    abilityTimings: cachedWindBladeTimings(0),
    getAbilityTimings(caster) {
        return cachedWindBladeTimings(extraBladeCount(caster as Parameters<typeof extraBladeCount>[0]));
    },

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
        afterSlide: (gr, caster, origin, mouseWorld) => drawBladeCurves(gr, origin, mouseWorld, extraBladeCount(caster)),
    }),

    getTooltipText(gameState?: unknown): string[] {
        const tipCtx = resolveTooltipContext(gameState, { ability: { id: CARD_ID } });
        const mod = getAbilityModifier(gameState, tipCtx.attacker, CARD_ID);
        const blades = WIND_BLADE_COUNT + Math.max(0, mod.repeatCountFlat ?? 0);
        return formatTooltipLegacyLines(
            TOOLTIP_LINES,
            { ...TOOLTIP_BINDINGS, BLADES: { kind: 'plain', value: blades } },
            tipCtx,
        );
    },
});

export const WindBladeCard_1701: CardDef = {
    abilityId: CARD_ID,
};
