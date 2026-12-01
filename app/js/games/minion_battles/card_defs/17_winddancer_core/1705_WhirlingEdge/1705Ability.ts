/**
 * Whirling Edge - the Winddancer's lane sweeper. A short windup under a light Eye of the storm circle, then
 * it throws a three-bladed disc on a returning loop: it leaves
 * at 90 degrees to the aim, swings clockwise on screen through the aim point and comes back to where it
 * was thrown, so the throw line is the diameter of one circle. It passes through enemies (up to four),
 * hitting each once and nudging it along the disc's flight, which pushes a crowd sideways off the lane.
 * Costs Momentum; Combo C, combos into A (Wind Slash). The disc flies for a short beat
 * (`WHIRLING_EDGE_FLIGHT_BEFORE_COMBO`) before that combo's pause plane.
 *
 * Curve sign: `withCurveToAim` treats a positive launch angle as counter-clockwise on screen (the disc
 * leaves to the caster's left of the throw line) and bends back clockwise, so +90 gives a loop that travels
 * clockwise on screen. The preview draws the same angle, so it matches the flight.
 */

import { AbilityEventType, type IAbilityPreviewGraphics } from '../../../abilities/Ability';
import { AbilityPhase } from '../../../abilities/abilityTimings';
import { CastBehaviours } from '../../../abilities/CastBehaviours';
import { defineAbility } from '../../../abilities/defineAbility';
import { resolveTooltipContext } from '../../../abilities/abilityModifierHelpers';
import { drawCurvedShotPreview } from '../../../abilities/curvedShotPreview';
import { clampToMaxRange } from '../../../abilities/previewHelpers';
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
    WHIRLING_EDGE_MAX_HITS,
    WHIRLING_EDGE_MAX_USES,
    WHIRLING_EDGE_MOMENTUM_COST,
    WHIRLING_EDGE_NUDGE_PX,
    WHIRLING_EDGE_RANGE,
    WHIRLING_EDGE_SPEED,
    WHIRLING_EDGE_SPELL_CIRCLE_INTENSITY,
    WHIRLING_EDGE_WINDUP,
} from '../winddancerConstants';
import { winddancerSpellCircle } from '../winddancerSpellCircle';
import { ResourceId } from '../../../resources/resourceIds';
import WHIRLING_EDGE_IMAGE from './whirlingEdge.svg?raw';

const CARD_ID = WHIRLING_EDGE_ABILITY_ID;

/** Positive = leaves counter-clockwise of the aim line, then travels clockwise on screen (see header). */
export const WHIRLING_EDGE_LAUNCH_ANGLE_DEG = 90;
/** The disc's collision radius. */
export const WHIRLING_EDGE_PROJECTILE_RADIUS = 12;
export const WHIRLING_EDGE_THROW_LABEL = 'Loop through';
const WINDUP_END = WHIRLING_EDGE_WINDUP;
/** The throw window is the flight before the combo pause: the disc is created as it opens. */
const THROW_END = WINDUP_END + WHIRLING_EDGE_FLIGHT_BEFORE_COMBO;
const COOLDOWN_END = THROW_END + 0.5;

const TOOLTIP_LINES = [
    'Throw a spinning disc in a loop that returns to you, hitting up to {{HITS}} enemies once each for {{DAMAGE}} damage and pushing them sideways.',
] as const;
const TOOLTIP_BINDINGS: TooltipTokenBindings = {
    DAMAGE: { kind: 'damage', base: WHIRLING_EDGE_DAMAGE },
    HITS: { kind: 'plain', value: WHIRLING_EDGE_MAX_HITS },
};

/** The loop from the caster, through the (range-clamped) throw pick. */
function drawLoop(
    gr: IAbilityPreviewGraphics,
    origin: { x: number; y: number },
    mouseWorld: { x: number; y: number },
): void {
    const clamped = clampToMaxRange(origin, mouseWorld, WHIRLING_EDGE_RANGE);
    drawCurvedShotPreview(
        gr,
        origin,
        { x: clamped.endX, y: clamped.endY },
        WHIRLING_EDGE_LAUNCH_ANGLE_DEG,
        {
            travel: 'loop',
            projectileRadius: WHIRLING_EDGE_PROJECTILE_RADIUS,
            color: getThemeById('winddancer').primaryNum,
        },
    );
}

export const WhirlingEdgeAbility_1705 = defineAbility({
    id: CARD_ID,
    name: 'Whirling Edge',
    flavorText: 'It leaves your hand sideways and comes home having cleared the lane.',
    image: WHIRLING_EDGE_IMAGE,
    resourceCost: { resourceId: ResourceId.Momentum, amount: WHIRLING_EDGE_MOMENTUM_COST },
    rechargeTurns: 1,
    maxUses: WHIRLING_EDGE_MAX_USES,
    innateCombo: WHIRLING_EDGE_COMBO,
    comboClass: 'C',
    combosInto: ['A'],
    prefireTime: WINDUP_END,
    windupMovement: 'swift',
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
            timelineDescription: 'The disc leaves at once and flies until the combo pause.',
            doNotRefund: true,
            targetDef: { kind: 'select', label: WHIRLING_EDGE_THROW_LABEL, hitbox: nullHitbox, filter: 'any', allowMiss: true },
            behaviour: CastBehaviours.ProjectileLaunch()
                .withProjectileType(WIND_WHIRL_PROJECTILE_TYPE)
                .withSpeed(WHIRLING_EDGE_SPEED)
                .withRadius(WHIRLING_EDGE_PROJECTILE_RADIUS)
                .withMaxRange(WHIRLING_EDGE_RANGE)
                .withBaseDamage(WHIRLING_EDGE_DAMAGE)
                .withCurveToAim({ launchAngleDeg: WHIRLING_EDGE_LAUNCH_ANGLE_DEG, travel: 'loop' })
                // Passes through enemies: each is hit once (hit ids are remembered), and the disc stops
                // after its last damaging hit. `withPassThroughEnemies` would disable collision entirely.
                .withHitPolicy({ damagingHits: WHIRLING_EDGE_MAX_HITS, overflow: 'stop' })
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

    // The loop leaves from the caster through the throw pick.
    renderTargetingPreviewSelectedTargets(gr, caster, _targets, mouseWorld) {
        drawLoop(gr, caster, mouseWorld);
    },
});

export const WhirlingEdgeCard_1705: CardDef = {
    abilityId: CARD_ID,
};
