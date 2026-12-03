/**
 * Wind Slash - the Winddancer's sword flurry. Pick a direction and always slide 1.12 body lengths that way, then pick
 * any direction and cut a wide Gale arc from where you stopped, striking up to three enemies and nudging them away. The card has a
 * Combo built in (Combo A, combos into B or C), so a Wind Blade or a class C card chains straight off the end,
 * and every other use sweeps the arc the opposite way. It costs no Movement Point: the slide is part of the strike.
 */

import { AbilityEventType, type IAbilityPreviewGraphics } from '../../../abilities/Ability';
import { AbilityPhase, type AbilityTimingInterval } from '../../../abilities/abilityTimings';
import { defineAbility } from '../../../abilities/defineAbility';
import { CastBehaviours } from '../../../abilities/CastBehaviours';
import type { CastBehaviourTickContext } from '../../../abilities/castBehaviourTypes';
import { drawArcWedge } from '../../../abilities/previewHelpers';
import { getAbilityModifier, resolveTooltipContext } from '../../../abilities/abilityModifierHelpers';
import { getCasterAbilityModifier, getMaxTargets } from '../../../abilities/abilityModifierScales';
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
import { TruncatedConeHitboxSpec } from '../../../hitboxes/TruncatedConeHitbox';
import { getThemeById } from '../../../themes/abilityTheme';
import { type CardDef } from '../../types';
import {
    WIND_SLASH_ABILITY_ID,
    WIND_SLASH_DAMAGE,
    WIND_SLASH_MAX_TARGETS,
    WIND_SLASH_MAX_USES,
    WIND_SLASH_NUDGE_PX,
    WIND_SLASH_REACH_PX,
    WIND_SLASH_SWEEP_DEG,
    WIND_SLASH_COMBO,
    WIND_SLASH_DURATION,
    WIND_SLIDE_DURATION,
    WINDDANCER_COMBO_FOLLOW_UP_COST,
} from '../winddancerConstants';
import { WIND_SLIDE_LABEL, createWindSlideTargetPreview, windSlideInterval, windSlidePx } from '../windSlide';
import WIND_SLASH_IMAGE from './windSlash.svg?raw';

const CARD_ID = WIND_SLASH_ABILITY_ID;

export const WIND_SLASH_SLIDE_LABEL = WIND_SLIDE_LABEL;
export const WIND_SLASH_SLASH_LABEL = 'Slash';
/** Seconds the slash window lasts (the hit lands at {@link WIND_SLASH_IMPACT_AT} through it). */
export const WIND_SLASH_ACTIVE_SEC = 0.12;
export const WIND_SLASH_IMPACT_AT = 0.4;

const SLASH_START = WIND_SLIDE_DURATION;
const SLASH_END = SLASH_START + WIND_SLASH_ACTIVE_SEC;

const TOOLTIP_LINES = ['Slide, then slash up to {{TARGETS}} enemies for {{DAMAGE}} damage, nudging them away'] as const;

/** How many enemies one slash can hit for this caster (Stronger Slash adds targets). */
function slashTargets(caster: Parameters<typeof getCasterAbilityModifier>[0]): number {
    return getMaxTargets(WIND_SLASH_MAX_TARGETS, getCasterAbilityModifier(caster, CARD_ID));
}

/**
 * The Gale arc's hit area: a wedge from the caster's centre reaching {@link WIND_SLASH_REACH_PX} past its
 * edge and sweeping {@link WIND_SLASH_SWEEP_DEG}, aimed at the pick.
 */
function slashCone(maxTargets: number): TruncatedConeHitboxSpec {
    return new TruncatedConeHitboxSpec(
        DEFAULT_UNIT_RADIUS + WIND_SLASH_REACH_PX,
        (WIND_SLASH_SWEEP_DEG / 2) * (Math.PI / 180),
        () => 0,
        maxTargets,
        undefined,
        undefined,
        (caster) => (caster.radius ?? DEFAULT_UNIT_RADIUS) + WIND_SLASH_REACH_PX,
    );
}

/** The base arc. Stronger Slash builds the same wedge with a higher target cap. */
export const WIND_SLASH_CONE = slashCone(WIND_SLASH_MAX_TARGETS);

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

function slashTimings(maxTargets: number): AbilityTimingInterval[] {
    const cone = maxTargets === WIND_SLASH_MAX_TARGETS ? WIND_SLASH_CONE : slashCone(maxTargets);
    const slashBehaviour = CastBehaviours.MeleeAttack()
        .withHitbox(cone)
        .withSlide({ forwardDistance: 0, backwardDistance: 0 })
        .withImpactAt(WIND_SLASH_IMPACT_AT)
        .withOwnTargetOnly()
        .withLockOnMode('strictHitbox')
        .withImpactVFX((ctx, _hitUnits, aimX, aimY) => spawnGaleArc(ctx, aimX, aimY))
        .withDamage((ctx) => WIND_SLASH_DAMAGE + (getCasterAbilityModifier(ctx.caster, CARD_ID)?.damageFlat ?? 0));
    return [
        windSlideInterval(),
        {
            id: 'slash',
            start: SLASH_START,
            end: SLASH_END,
            abilityPhase: AbilityPhase.Active,
            timelineLabel: 'Slash',
            doNotRefund: true,
            targetDef: { kind: 'select', label: WIND_SLASH_SLASH_LABEL, hitbox: cone, filter: 'enemy', allowMiss: true },
            behaviour: slashBehaviour,
        },
        { id: 'cooldown', start: SLASH_END, end: WIND_SLASH_DURATION, abilityPhase: AbilityPhase.Cooldown },
    ];
}

const timingsByTargets = new Map<number, AbilityTimingInterval[]>();
function cachedSlashTimings(maxTargets: number): AbilityTimingInterval[] {
    let timings = timingsByTargets.get(maxTargets);
    if (!timings) {
        timings = slashTimings(maxTargets);
        timingsByTargets.set(maxTargets, timings);
    }
    return timings;
}

/** While the slide is picked: the arc faintly marked where the slide stops, facing along it. */
function drawArcAtSlideStop(
    gr: IAbilityPreviewGraphics,
    caster: Unit,
    end: { endX: number; endY: number; distance: number; dx: number; dy: number },
): void {
    const color = getThemeById('winddancer').primaryNum;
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
    comboFollowUpCost: WINDDANCER_COMBO_FOLLOW_UP_COST,
    comboClass: 'A',
    combosInto: ['B', 'C'],
    prefireTime: SLASH_START,
    // The slide moves the caster. Stand still from the moment it ends until the combo plane.
    windupMovement: 'stopped',
    windupMovementFrom: SLASH_START,
    windupMovementUntil: SLASH_END,
    activeParticleAura: BUFF_PARTICLE_AURA_PRESETS.breeze(),
    targets: [],
    abilityTimings: cachedSlashTimings(WIND_SLASH_MAX_TARGETS),
    getAbilityTimings(caster) {
        return cachedSlashTimings(slashTargets(caster));
    },
    aiSettings: { minRange: 0, maxRange: windSlidePx({ radius: DEFAULT_UNIT_RADIUS }) + WIND_SLASH_CONE.maxRange },

    getRange(caster: Unit): { minRange: number; maxRange: number } {
        return { minRange: 0, maxRange: windSlidePx(caster) + WIND_SLASH_CONE.maxRange };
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
        const tipCtx = resolveTooltipContext(gameState, { ability: { id: CARD_ID } });
        const mod = getAbilityModifier(gameState, tipCtx.attacker, CARD_ID);
        const bindings: TooltipTokenBindings = {
            DAMAGE: { kind: 'damage', base: WIND_SLASH_DAMAGE + (mod.damageFlat ?? 0) },
            TARGETS: { kind: 'plain', value: getMaxTargets(WIND_SLASH_MAX_TARGETS, mod) },
        };
        return formatTooltipLegacyLines(TOOLTIP_LINES, bindings, tipCtx);
    },

    // First pick: the slide indicator and a faint arc at its end. Second pick: the slide stays drawn
    // over the slash pick's own wedge (from the select hitbox).
    renderTargetingPreviewSelectedTargets: createWindSlideTargetPreview({
        abilityId: CARD_ID,
        whileSliding: (gr, caster, stop) => drawArcAtSlideStop(gr, caster, stop),
    }),
});

export const WindSlashCard_1703: CardDef = {
    abilityId: CARD_ID,
};
