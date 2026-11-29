/**
 * Wind Slash - the Winddancer's sword flurry. Pick a point and slide two body lengths toward it, then pick
 * any direction and cut a wide Gale arc from where you stopped, nudging what it hits away. The card has a
 * Combo built in, so one follow-up cast chains straight off the end, and every other use sweeps the arc the
 * opposite way. It costs no Movement Point: the slide is part of the strike.
 */

import { AbilityEventType, type IAbilityPreviewGraphics } from '../../../abilities/Ability';
import { AbilityPhase, type AbilityTimingInterval } from '../../../abilities/abilityTimings';
import { defineAbility } from '../../../abilities/defineAbility';
import { CastBehaviours } from '../../../abilities/CastBehaviours';
import { DashBehaviour } from '../../../abilities/CastBehaviours/DashBehaviour';
import type {
    CastBehaviour,
    CastBehaviourSetupContext,
    CastBehaviourTickContext,
} from '../../../abilities/castBehaviourTypes';
import { drawArcWedge, drawTerrainAwareMovementLine } from '../../../abilities/previewHelpers';
import { resolveTooltipContext } from '../../../abilities/abilityModifierHelpers';
import { formatTooltipLegacyLines, type TooltipTokenBindings } from '../../../abilities/tooltipTokens';
import { BUFF_PARTICLE_AURA_PRESETS } from '../../../game/effects/buffParticleAura';
import { hashMoteSeed, moteRng } from '../../../game/effects/motes';
import {
    WIND_CUT_PRESETS,
    createWindCut,
    createWindCutBreeze,
    windCutColors,
    type WindCutSpec,
} from '../../../game/effects/windCut';
import { DEFAULT_UNIT_RADIUS } from '../../../game/units/unit_defs/unitConstants';
import type { Unit } from '../../../game/units/Unit';
import { nullHitbox } from '../../../hitboxes';
import { TruncatedConeHitboxSpec } from '../../../hitboxes/TruncatedConeHitbox';
import { getThemeById } from '../../../themes/abilityTheme';
import { type CardDef } from '../../types';
import {
    WIND_SLASH_ABILITY_ID,
    WIND_SLASH_DAMAGE,
    WIND_SLASH_MAX_USES,
    WIND_SLASH_NUDGE_PX,
    WIND_SLASH_REACH_PX,
    WIND_SLASH_SLIDE_BODY_LENGTHS,
    WIND_SLASH_SLIDE_DURATION,
    WIND_SLASH_SWEEP_DEG,
    WIND_SLASH_COMBO,
    WIND_SLASH_DURATION,
    bodyLengthPx,
} from '../winddancerConstants';
import WIND_SLASH_IMAGE from './windSlash.svg?raw';

const CARD_ID = WIND_SLASH_ABILITY_ID;

export const WIND_SLASH_SLIDE_LABEL = 'Slide to';
export const WIND_SLASH_SLASH_LABEL = 'Slash';
/** Seconds the slash window lasts (the hit lands at {@link WIND_SLASH_IMPACT_AT} through it). */
export const WIND_SLASH_ACTIVE_SEC = 0.12;
export const WIND_SLASH_IMPACT_AT = 0.4;
/** Distinct enemies one slash can hit. */
export const WIND_SLASH_MAX_TARGETS = 8;
const SLIDE_COLLISION_STEP = 4;

const SLASH_START = WIND_SLASH_SLIDE_DURATION;
const SLASH_END = SLASH_START + WIND_SLASH_ACTIVE_SEC;

const TOOLTIP_LINES = ['Slide, then slash for {{DAMAGE}} damage, nudging enemies away'] as const;
const TOOLTIP_BINDINGS: TooltipTokenBindings = {
    DAMAGE: { kind: 'damage', base: WIND_SLASH_DAMAGE },
};

/** Distance of one slide: two of the caster's body lengths, so it follows the caster's size. */
export function windSlashSlidePx(caster: { radius: number }): number {
    return WIND_SLASH_SLIDE_BODY_LENGTHS * bodyLengthPx(caster);
}

/**
 * The Gale arc's hit area: a wedge from the caster's centre reaching {@link WIND_SLASH_REACH_PX} past its
 * edge and sweeping {@link WIND_SLASH_SWEEP_DEG}, aimed at the pick.
 */
export const WIND_SLASH_CONE = new TruncatedConeHitboxSpec(
    DEFAULT_UNIT_RADIUS + WIND_SLASH_REACH_PX,
    (WIND_SLASH_SWEEP_DEG / 2) * (Math.PI / 180),
    () => 0,
    WIND_SLASH_MAX_TARGETS,
    undefined,
    undefined,
    (caster) => (caster.radius ?? DEFAULT_UNIT_RADIUS) + WIND_SLASH_REACH_PX,
);

/**
 * A constant-speed dash whose distance is two of the caster's own body lengths. `DashBehaviour` takes a
 * fixed distance, so this keeps one dash per distance and picks it from the caster at each call.
 */
class BodyLengthDash implements CastBehaviour {
    private readonly dashes = new Map<number, DashBehaviour>();

    private dashFor(caster: { radius: number }): DashBehaviour {
        const px = windSlashSlidePx(caster);
        let dash = this.dashes.get(px);
        if (!dash) {
            dash = CastBehaviours.Dash().withMaxDistance(px).withCollisionStep(SLIDE_COLLISION_STEP).withConstantSpeed();
            this.dashes.set(px, dash);
        }
        return dash;
    }

    onSetup(ctx: CastBehaviourSetupContext): void {
        this.dashFor(ctx.caster).onSetup(ctx);
    }

    onTick(ctx: CastBehaviourTickContext): void {
        this.dashFor(ctx.caster).onTick(ctx);
    }
}

/** The Gale arc and the breeze along its edge. Every other use runs the sweep the other way. */
function spawnGaleArc(ctx: CastBehaviourTickContext, aimX: number, aimY: number): void {
    const { caster } = ctx;
    const uses = caster.abilityRuntime[CARD_ID]?.currentUses ?? 0;
    const spec: WindCutSpec = {
        ...WIND_CUT_PRESETS.galeArc(caster.radius + WIND_SLASH_REACH_PX, WIND_SLASH_SWEEP_DEG, uses % 2 === 0),
        facing: Math.atan2(aimY - caster.y, aimX - caster.x),
        colors: windCutColors(),
    };
    ctx.engine.addEffect(createWindCut(caster.x, caster.y, spec, { followUnitId: caster.id }));
    const rand = moteRng(hashMoteSeed(`windSlash:${caster.id}:${Math.round(ctx.engine.gameTime * 100)}`));
    for (const breeze of createWindCutBreeze(caster.x, caster.y, spec, rand)) ctx.engine.addEffect(breeze);
}

const slashBehaviour = CastBehaviours.MeleeAttack()
    .withHitbox(WIND_SLASH_CONE)
    .withSlide({ forwardDistance: 0, backwardDistance: 0 })
    .withImpactAt(WIND_SLASH_IMPACT_AT)
    .withOwnTargetOnly()
    .withLockOnMode('strictHitbox')
    .withImpactVFX((ctx, _hitUnits, aimX, aimY) => spawnGaleArc(ctx, aimX, aimY))
    .withDamage(WIND_SLASH_DAMAGE);

const ABILITY_TIMINGS: AbilityTimingInterval[] = [
    {
        id: 'slide',
        start: 0,
        end: SLASH_START,
        abilityPhase: AbilityPhase.Active,
        timelineLabel: 'Slide',
        targetDef: { kind: 'select', label: WIND_SLASH_SLIDE_LABEL, hitbox: nullHitbox, filter: 'any', allowMiss: true },
        behaviour: new BodyLengthDash(),
    },
    {
        id: 'slash',
        start: SLASH_START,
        end: SLASH_END,
        abilityPhase: AbilityPhase.Active,
        timelineLabel: 'Slash',
        doNotRefund: true,
        targetDef: { kind: 'select', label: WIND_SLASH_SLASH_LABEL, hitbox: WIND_SLASH_CONE, filter: 'enemy', allowMiss: true },
        behaviour: slashBehaviour,
    },
    { id: 'cooldown', start: SLASH_END, end: WIND_SLASH_DURATION, abilityPhase: AbilityPhase.Cooldown },
];

/** The slide path (terrain-aware), with the arc faintly marked where the slide ends. */
function renderSlidePreview(
    gr: IAbilityPreviewGraphics,
    caster: Unit,
    currentTargets: readonly unknown[],
    mouseWorld: { x: number; y: number },
    _units: Unit[],
    gameState?: unknown,
): void {
    // Only the first pick is a slide; the slash pick draws its own wedge from the select hitbox.
    if (currentTargets.length > 0) return;
    const color = getThemeById('winddancer').primaryNum;
    const end = drawTerrainAwareMovementLine(gr, caster.x, caster.y, mouseWorld.x, mouseWorld.y, windSlashSlidePx(caster), {
        gameState,
        collisionStep: SLIDE_COLLISION_STEP,
        style: { lineStroke: { color, width: 3, alpha: 0.8 } },
        endpointRadius: caster.radius,
    });
    if (end.distance <= 0) return;
    const heading = Math.atan2(end.dy, end.dx);
    drawArcWedge(gr, end.endX, end.endY, heading, (WIND_SLASH_SWEEP_DEG / 2) * (Math.PI / 180), 0, caster.radius + WIND_SLASH_REACH_PX, 16, {
        fillColor: color,
        fillAlpha: 0.1,
        strokeColor: color,
        strokeAlpha: 0.4,
        strokeWidth: 1.5,
    });
}

export const WindSlashAbility_1703 = defineAbility({
    id: CARD_ID,
    name: 'Wind Slash',
    flavorText: 'You are already past them when the wind finishes cutting.',
    image: WIND_SLASH_IMAGE,
    tags: ['melee', 'sword'],
    resourceCost: null,
    resourceCosts: [],
    rechargeTurns: 1,
    maxUses: WIND_SLASH_MAX_USES,
    innateCombo: WIND_SLASH_COMBO,
    prefireTime: SLASH_START,
    // The slide moves the caster itself; stand still for the cut.
    windupMovement: 'stopped',
    windupMovementUntil: SLASH_END,
    activeParticleAura: BUFF_PARTICLE_AURA_PRESETS.breeze(),
    targets: [],
    abilityTimings: ABILITY_TIMINGS,
    aiSettings: { minRange: 0, maxRange: windSlashSlidePx({ radius: DEFAULT_UNIT_RADIUS }) + WIND_SLASH_CONE.maxRange },

    getRange(caster: Unit): { minRange: number; maxRange: number } {
        return { minRange: 0, maxRange: windSlashSlidePx(caster) + WIND_SLASH_CONE.maxRange };
    },

    // Every unit the arc hits is nudged away from the caster (no CC, no interrupt).
    abilityEvents: {
        [AbilityEventType.ON_ATTACK_HIT]: [
            {
                conditions: [{ type: 'hitResultIs', result: 'hit' }],
                effects: [{ type: 'nudgePrimaryTarget', distance: WIND_SLASH_NUDGE_PX, direction: 'awayFromCaster' }],
            },
        ],
    },

    getTooltipText(gameState?: unknown): string[] {
        return formatTooltipLegacyLines(
            TOOLTIP_LINES,
            TOOLTIP_BINDINGS,
            resolveTooltipContext(gameState, { ability: { id: CARD_ID } }),
        );
    },

    renderTargetingPreview: renderSlidePreview,
});

export const WindSlashCard_1703: CardDef = {
    abilityId: CARD_ID,
};
