/**
 * Wind Blade - the Winddancer's poke. Pick a point and two Crescent blades leave the caster (the second
 * 0.12 s behind the first), one curving out to the left and one to the right, then bending back so both
 * meet at the point. Each nudges what it hits along its flight, flies on a little past the point and
 * scatters. The point is clamped to 40..220 px, so the blades always have room to curve.
 *
 * Built from engine pieces: `ProjectileLaunch().withCurveToAim` (curved path), the `wind_crescent`
 * projectile def (visual and range-end scatter), the `nudgePrimaryTarget` ability effect and
 * `drawCurvedShotPreview`.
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
import type { TargetDef } from '../../../abilities/targeting';
import { formatTooltipLegacyLines, type TooltipTokenBindings } from '../../../abilities/tooltipTokens';
import { PROJECTILE_PARTICLE_TRAIL_PRESETS } from '../../../game/effects/projectileParticleTrails';
import { WIND_CRESCENT_PROJECTILE_TYPE } from '../../../game/projectiles/projectile_defs/windBladeDef';
import type { Unit } from '../../../game/units/Unit';
import type { ResolvedTarget } from '../../../game/types';
import { getThemeById } from '../../../themes/abilityTheme';
import { type CardDef } from '../../types';
import {
    WIND_BLADE_ABILITY_ID,
    WIND_BLADE_CURVE_DEG,
    WIND_BLADE_DAMAGE,
    WIND_BLADE_DURATION,
    WIND_BLADE_MAX_USES,
    WIND_BLADE_MIN_RANGE,
    WIND_BLADE_NUDGE_PX,
    WIND_BLADE_OVERSHOOT_PX,
    WIND_BLADE_RANGE,
    WIND_BLADE_SECOND_DELAY,
    WIND_BLADE_SPEED,
    WIND_BLADE_WINDUP,
} from '../winddancerConstants';
import WIND_BLADE_IMAGE from './windBlade.svg?raw';

const CARD_ID = WIND_BLADE_ABILITY_ID;

/** The Active window: the second blade leaves inside it. */
const ACTIVE_END = WIND_BLADE_WINDUP + WIND_BLADE_SECOND_DELAY + 0.12;

const TARGETS: TargetDef[] = [{ type: 'pixel', label: 'Target location' }];

const TOOLTIP_LINES = [
    'Throw two blades of wind that curve in from either side and meet at the target, each dealing {{DAMAGE}} damage and nudging the enemy it hits',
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

function launchFor(angleDeg: number) {
    return CastBehaviours.ProjectileLaunch()
        .withProjectileType(WIND_CRESCENT_PROJECTILE_TYPE)
        .withSpeed(WIND_BLADE_SPEED)
        .withMaxRange(WIND_BLADE_RANGE)
        .withBaseDamage(WIND_BLADE_DAMAGE)
        .withCurveToAim({ launchAngleDeg: angleDeg, overshootPx: WIND_BLADE_OVERSHOOT_PX })
        .withParticleTrail(PROJECTILE_PARTICLE_TRAIL_PRESETS.breeze());
}

/**
 * Runs a launch with the pick first raised to the minimum range (`withMaxRange` only clamps the far end),
 * so a pick on top of the caster still gives the blades room to curve.
 */
class MinRangeAim implements CastBehaviour {
    constructor(private readonly inner: CastBehaviour) {}

    onSetup(ctx: CastBehaviourSetupContext): void {
        const pick = ctx.allTargets.find((t) => t.type === 'pixel' && t.position)
            ?? (ctx.target.type === 'pixel' ? ctx.target : undefined);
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
    {
        id: 'windup',
        start: 0,
        end: WIND_BLADE_WINDUP,
        abilityPhase: AbilityPhase.Windup,
        timelineLabel: 'Startup',
    },
    {
        id: 'active',
        start: WIND_BLADE_WINDUP,
        end: ACTIVE_END,
        abilityPhase: AbilityPhase.Active,
        doNotRefund: true,
        timelineLabel: 'Throw',
        timelineDescription: 'The first blade leaves at once, the second a moment later.',
        castBehaviours: [
            { timingStart: 'start', targetIndex: 0, behaviour: LEFT_BLADE },
            { timingStart: WIND_BLADE_SECOND_DELAY, targetIndex: 0, behaviour: RIGHT_BLADE },
        ],
    },
    { id: 'cooldown', start: ACTIVE_END, end: WIND_BLADE_DURATION, abilityPhase: AbilityPhase.Cooldown },
];

/** Both curves from the caster to the (clamped) pick. */
function renderBladePreview(
    gr: IAbilityPreviewGraphics,
    caster: Unit,
    _currentTargets: ResolvedTarget[],
    mouseWorld: { x: number; y: number },
): void {
    const color = getThemeById('winddancer').secondaryNum;
    const aim = clampWindBladeAim(caster, mouseWorld);
    drawCurvedShotPreview(gr, caster, aim, [WIND_BLADE_CURVE_DEG, -WIND_BLADE_CURVE_DEG], {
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
    prefireTime: WIND_BLADE_WINDUP,
    windupMovement: 'heavy',
    aiSettings: { minRange: WIND_BLADE_MIN_RANGE, maxRange: WIND_BLADE_RANGE },
    targets: TARGETS,
    abilityTimings: ABILITY_TIMINGS,

    getRange(): { minRange: number; maxRange: number } {
        return { minRange: 0, maxRange: WIND_BLADE_RANGE };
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

    renderTargetingPreview: renderBladePreview,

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
