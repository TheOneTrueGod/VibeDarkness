/**
 * Whirling Edge - the Winddancer's lane sweeper. A short windup under a light Eye of the storm circle, then
 * it throws a three-bladed disc straight at the aim (clamped to {@link WHIRLING_EDGE_RANGE}). It cuts each
 * enemy it flies through once, and when it reaches that aim it sits and spins for a second: the disc and
 * its hit circle triple in size, and every quarter second it deals a quarter of its damage again (four
 * pulses, one more copy of the damage). Enemies already cut on the way still take the spin.
 * Costs Momentum; Combo C, combos into A (Wind Slash). The windup is heavy (quarter speed). The disc flies
 * for a short beat (`WHIRLING_EDGE_FLIGHT_BEFORE_COMBO`) before that combo's pause plane, and the caster is
 * stopped for that beat. The stay is the projectile's
 * `withStation`, so it keeps spinning after the cast has moved on.
 */

import { AbilityEventType, type IAbilityPreviewGraphics } from '../../../abilities/Ability';
import { AbilityPhase } from '../../../abilities/abilityTimings';
import { CastBehaviours } from '../../../abilities/CastBehaviours';
import { defineAbility } from '../../../abilities/defineAbility';
import { resolveTooltipContext } from '../../../abilities/abilityModifierHelpers';
import { clampToMaxRange, drawClampedLine } from '../../../abilities/previewHelpers';
import { formatTooltipLegacyLines, type TooltipTokenBindings } from '../../../abilities/tooltipTokens';
import { PROJECTILE_PARTICLE_TRAIL_PRESETS } from '../../../game/effects/projectileParticleTrails';
import { WIND_WHIRL_PROJECTILE_TYPE } from '../../../game/projectiles/projectile_defs/windBladeDef';
import { nullHitbox } from '../../../hitboxes';
import { getThemeById } from '../../../themes/abilityTheme';
import { type CardDef } from '../../types';
import {
    WHIRLING_EDGE_ABILITY_ID,
    WHIRLING_EDGE_COMBO,
    WHIRLING_EDGE_DAMAGE,
    WHIRLING_EDGE_FLIGHT_BEFORE_COMBO,
    WHIRLING_EDGE_FLIGHT_HITS,
    WHIRLING_EDGE_MAX_USES,
    WHIRLING_EDGE_MOMENTUM_COST,
    WHIRLING_EDGE_NUDGE_PX,
    WHIRLING_EDGE_RANGE,
    WHIRLING_EDGE_SPEED,
    WHIRLING_EDGE_SPELL_CIRCLE_INTENSITY,
    WHIRLING_EDGE_STATION_DAMAGE_FRACTION,
    WHIRLING_EDGE_STATION_PULSE_SEC,
    WHIRLING_EDGE_STATION_RADIUS_SCALE,
    WHIRLING_EDGE_STATION_SEC,
    WHIRLING_EDGE_WINDUP,
    WINDDANCER_COMBO_COST_DISCOUNT,
    WINDDANCER_COMBO_FOLLOW_UP_COST,
} from '../winddancerConstants';
import { winddancerSpellCircle } from '../winddancerSpellCircle';
import { ResourceId } from '../../../resources/resourceIds';
import WHIRLING_EDGE_IMAGE from './whirlingEdge.svg?raw';

const CARD_ID = WHIRLING_EDGE_ABILITY_ID;

/** The disc's collision radius while it is flying. The station triples it. */
export const WHIRLING_EDGE_PROJECTILE_RADIUS = 12;
export const WHIRLING_EDGE_THROW_LABEL = 'Throw to';
/** The circle drawn at the aim: the disc's size once it sits and spins. */
export const WHIRLING_EDGE_STATION_RADIUS = WHIRLING_EDGE_PROJECTILE_RADIUS * WHIRLING_EDGE_STATION_RADIUS_SCALE;
const WINDUP_END = WHIRLING_EDGE_WINDUP;
/** The throw window is the flight before the combo pause: the disc is created as it opens. */
const THROW_END = WINDUP_END + WHIRLING_EDGE_FLIGHT_BEFORE_COMBO;
const COOLDOWN_END = THROW_END + 0.5;

const TOOLTIP_LINES = [
    `Throws a rotation blade that deals {{DAMAGE}} damage on the way to its target, then spins dealing {{DAMAGE}} damage over ${WHIRLING_EDGE_STATION_SEC} second${WHIRLING_EDGE_STATION_SEC === 1 ? '' : 's'}`,
] as const;
const TOOLTIP_BINDINGS: TooltipTokenBindings = {
    DAMAGE: { kind: 'damage', base: WHIRLING_EDGE_DAMAGE },
};

/** A straight line to the (range-clamped) aim, and the circle the disc grows to when it sits there. */
function drawThrow(
    gr: IAbilityPreviewGraphics,
    origin: { x: number; y: number },
    mouseWorld: { x: number; y: number },
): void {
    const color = getThemeById('winddancer').primaryNum;
    const clamped = clampToMaxRange(origin, mouseWorld, WHIRLING_EDGE_RANGE);
    drawClampedLine(gr, origin, mouseWorld, WHIRLING_EDGE_RANGE, { color, width: 2, alpha: 0.7 });
    gr.circle(clamped.endX, clamped.endY, WHIRLING_EDGE_STATION_RADIUS);
    gr.fill({ color, alpha: 0.12 });
    gr.circle(clamped.endX, clamped.endY, WHIRLING_EDGE_STATION_RADIUS);
    gr.stroke({ color, width: 2, alpha: 0.85 });
}

export const WhirlingEdgeAbility_1705 = defineAbility({
    id: CARD_ID,
    name: 'Whirling Edge',
    flavorText: 'It flies out and hangs in the air, still cutting.',
    image: WHIRLING_EDGE_IMAGE,
    resourceCost: { resourceId: ResourceId.Momentum, amount: WHIRLING_EDGE_MOMENTUM_COST },
    comboCostDiscount: WINDDANCER_COMBO_COST_DISCOUNT,
    rechargeTurns: 1,
    maxUses: WHIRLING_EDGE_MAX_USES,
    innateCombo: WHIRLING_EDGE_COMBO,
    comboFollowUpCost: WINDDANCER_COMBO_FOLLOW_UP_COST,
    comboClass: 'C',
    combosInto: ['A'],
    prefireTime: WINDUP_END,
    windupMovement: 'heavy',
    // Stopped for the throw, until the combo plane. Cooldown is full speed again.
    movementSpans: [{ preset: 'stopped', from: WINDUP_END, until: THROW_END }],
    aiSettings: { minRange: 0, maxRange: WHIRLING_EDGE_RANGE },
    abilityTimings: [
        {
            id: 'windup',
            start: 0,
            end: WINDUP_END,
            abilityPhase: AbilityPhase.Windup,
            castBehaviours: [winddancerSpellCircle(WHIRLING_EDGE_SPELL_CIRCLE_INTENSITY)],
        },
        {
            id: 'throw',
            start: WINDUP_END,
            end: THROW_END,
            abilityPhase: AbilityPhase.Active,
            timelineLabel: 'Throw',
            timelineDescription: 'The disc leaves at once and flies straight until the combo pause.',
            doNotRefund: true,
            targetDef: { kind: 'select', label: WHIRLING_EDGE_THROW_LABEL, hitbox: nullHitbox, filter: 'any', allowMiss: true },
            behaviour: CastBehaviours.ProjectileLaunch()
                .withProjectileType(WIND_WHIRL_PROJECTILE_TYPE)
                .withSpeed(WHIRLING_EDGE_SPEED)
                .withRadius(WHIRLING_EDGE_PROJECTILE_RADIUS)
                .withMaxRange(WHIRLING_EDGE_RANGE)
                .withBaseDamage(WHIRLING_EDGE_DAMAGE)
                // Each enemy once on the way, and the disc still reaches the aim (a stop would skip the spin).
                .withHitPolicy({ damagingHits: WHIRLING_EDGE_FLIGHT_HITS, overflow: 'passThrough' })
                .withStation({
                    durationSec: WHIRLING_EDGE_STATION_SEC,
                    pulseIntervalSec: WHIRLING_EDGE_STATION_PULSE_SEC,
                    damageFraction: WHIRLING_EDGE_STATION_DAMAGE_FRACTION,
                    radiusScale: WHIRLING_EDGE_STATION_RADIUS_SCALE,
                })
                .withParticleTrail(PROJECTILE_PARTICLE_TRAIL_PRESETS.breeze()),
        },
        {
            id: 'cooldown',
            start: THROW_END,
            end: COOLDOWN_END,
            abilityPhase: AbilityPhase.Cooldown,
        },
    ],
    targets: [],

    getRange(): { minRange: number; maxRange: number } {
        return { minRange: 0, maxRange: WHIRLING_EDGE_RANGE };
    },

    // Every hit enemy is nudged along the disc's flight (no CC, no interrupt).
    abilityEvents: {
        [AbilityEventType.ON_ATTACK_HIT]: [
            {
                conditions: [{ type: 'hitResultIs', result: 'hit' }],
                effects: [{ type: 'nudgePrimaryTarget', distance: WHIRLING_EDGE_NUDGE_PX, direction: 'alongProjectile' }],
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

    // The straight throw, and the circle where the disc will sit.
    renderTargetingPreviewSelectedTargets(gr, caster, _targets, mouseWorld) {
        drawThrow(gr, caster, mouseWorld);
    },
});

export const WhirlingEdgeCard_1705: CardDef = {
    abilityId: CARD_ID,
};
