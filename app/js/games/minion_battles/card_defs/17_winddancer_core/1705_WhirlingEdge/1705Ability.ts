/**
 * Whirling Edge - the Winddancer's lane sweeper. A short windup under a light Eye of the storm circle, a
 * pause to pick the aim, then it throws a three-bladed disc straight at that aim (clamped to {@link WHIRLING_EDGE_RANGE}). It cuts each
 * enemy it flies through once, and when it reaches that aim it sits and spins for a second: the disc and
 * its hit circle triple in size, and every quarter second it deals a quarter of its damage again (four
 * pulses, one more copy of the damage). Enemies already cut on the way still take the spin.
 * Costs Momentum; Combo C, combos into A (Wind Slash). The windup is heavy (quarter speed). The disc flies
 * for a short beat (`WHIRLING_EDGE_FLIGHT_BEFORE_COMBO`) before that combo's pause plane, and the caster is
 * stopped for that beat. The stay is the projectile's
 * `withStation`, so it keeps spinning after the cast has moved on.
 */

import { AbilityEventType, nextCastComboCostContext, type IAbilityPreviewGraphics } from '../../../abilities/Ability';
import { AbilityPhase, type AbilityTimingInterval } from '../../../abilities/abilityTimings';
import { CastBehaviours } from '../../../abilities/CastBehaviours';
import { defineAbility } from '../../../abilities/defineAbility';
import { getAbilityModifier, resolveTooltipContext } from '../../../abilities/abilityModifierHelpers';
import { getCasterAbilityModifier } from '../../../abilities/abilityModifierScales';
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
    WHIRLING_EDGE_SECOND_THROW_COMBO_ABOVE,
    WHIRLING_EDGE_SECOND_THROW_DELAY,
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
import type { Unit } from '../../../game/units/Unit';
import { ResourceId } from '../../../resources/resourceIds';
import WHIRLING_EDGE_IMAGE from './whirlingEdge.svg?raw';

const CARD_ID = WHIRLING_EDGE_ABILITY_ID;

/** The disc's collision radius while it is flying. The station triples it. */
export const WHIRLING_EDGE_PROJECTILE_RADIUS = 12;
export const WHIRLING_EDGE_THROW_LABEL = 'Throw to';
export const WHIRLING_EDGE_SECOND_THROW_LABEL = 'Throw again';
/** The circle drawn at the aim: the disc's size once it sits and spins. */
export const WHIRLING_EDGE_STATION_RADIUS = WHIRLING_EDGE_PROJECTILE_RADIUS * WHIRLING_EDGE_STATION_RADIUS_SCALE;
const WINDUP_END = WHIRLING_EDGE_WINDUP;
/** The throw window is the flight before the combo pause: the aim is picked and the disc created as it opens. */
const THROW_END = WINDUP_END + WHIRLING_EDGE_FLIGHT_BEFORE_COMBO;
const COOLDOWN_LEN = 0.5;

/**
 * Combo count of this Whirling Edge: the running cast's count, or the count the next cast would have
 * (a follow-up already chosen, or the open combo window). A fresh cast is 1.
 */
function whirlingComboCount(caster: Unit | undefined): number {
    if (!caster) return 1;
    const running = caster.activeAbilities?.find((a) => a.abilityId === CARD_ID);
    if (running) return running.comboCount ?? 1;
    return nextCastComboCostContext(caster)?.comboCount ?? 1;
}

/** Extra discs Second Edge adds. The base card throws one, and the extra throw needs a deep enough combo. */
function extraThrows(caster: Unit | undefined): number {
    const extra = Math.max(0, getCasterAbilityModifier(caster, CARD_ID)?.repeatCountFlat ?? 0);
    if (extra <= 0) return 0;
    if (whirlingComboCount(caster) <= WHIRLING_EDGE_SECOND_THROW_COMBO_ABOVE) return 0;
    return extra;
}

function whirlLaunch() {
    return CastBehaviours.ProjectileLaunch()
        .withProjectileType(WIND_WHIRL_PROJECTILE_TYPE)
        .withSpeed(WHIRLING_EDGE_SPEED)
        .withRadius(WHIRLING_EDGE_PROJECTILE_RADIUS)
        .withMaxRange(WHIRLING_EDGE_RANGE)
        .withBaseDamage(WHIRLING_EDGE_DAMAGE)
        .withHitPolicy({ damagingHits: WHIRLING_EDGE_FLIGHT_HITS, overflow: 'passThrough' })
        .withStation({
            durationSec: WHIRLING_EDGE_STATION_SEC,
            pulseIntervalSec: WHIRLING_EDGE_STATION_PULSE_SEC,
            damageFraction: WHIRLING_EDGE_STATION_DAMAGE_FRACTION,
            radiusScale: WHIRLING_EDGE_STATION_RADIUS_SCALE,
        })
        .withParticleTrail(PROJECTILE_PARTICLE_TRAIL_PRESETS.breeze());
}

/**
 * One throw, then (with Second Edge, when this cast's combo count is above
 * {@link WHIRLING_EDGE_SECOND_THROW_COMBO_ABOVE}) a new aim pause {@link WHIRLING_EDGE_SECOND_THROW_DELAY}
 * after the first disc leaves, and a flight beat before the combo pause.
 */
function whirlingSchedule(extra: number): { windows: Array<{ id: string; start: number; end: number; label: string; later: boolean }>; stoppedUntil: number } {
    if (extra <= 0) {
        return {
            windows: [{ id: 'throw', start: WINDUP_END, end: THROW_END, label: WHIRLING_EDGE_THROW_LABEL, later: false }],
            stoppedUntil: THROW_END,
        };
    }
    const windows = [{
        id: 'throw',
        start: WINDUP_END,
        end: WINDUP_END + WHIRLING_EDGE_SECOND_THROW_DELAY,
        label: WHIRLING_EDGE_THROW_LABEL,
        later: false,
    }];
    let cursor = WINDUP_END + WHIRLING_EDGE_SECOND_THROW_DELAY;
    for (let i = 0; i < extra; i++) {
        const end = cursor + WHIRLING_EDGE_FLIGHT_BEFORE_COMBO;
        windows.push({
            id: `throw_${i + 2}`,
            start: cursor,
            end,
            label: i === 0 ? WHIRLING_EDGE_SECOND_THROW_LABEL : `${WHIRLING_EDGE_SECOND_THROW_LABEL} ${i + 1}`,
            later: true,
        });
        cursor = end;
    }
    return { windows, stoppedUntil: cursor };
}

function whirlingTimings(extra: number): AbilityTimingInterval[] {
    const { windows, stoppedUntil } = whirlingSchedule(extra);
    return [
        {
            id: 'windup',
            start: 0,
            end: WINDUP_END,
            abilityPhase: AbilityPhase.Windup,
            castBehaviours: [winddancerSpellCircle(WHIRLING_EDGE_SPELL_CIRCLE_INTENSITY)],
        },
        ...windows.map((window): AbilityTimingInterval => ({
            id: window.id,
            start: window.start,
            end: window.end,
            abilityPhase: AbilityPhase.Active,
            timelineLabel: 'Throw',
            timelineDescription: window.later
                ? 'A second disc, aimed on its own, leaves when this pause confirms.'
                : 'Aimed once the windup ends. The disc flies straight until the combo pause.',
            doNotRefund: true,
            targetDef: {
                kind: 'select',
                label: window.label,
                hitbox: nullHitbox,
                filter: 'any',
                allowMiss: true,
                // Aimed after the windup's spell circle, as the disc is about to leave.
                pickAtEntry: true,
            },
            behaviour: whirlLaunch(),
        })),
        {
            id: 'cooldown',
            start: stoppedUntil,
            end: stoppedUntil + COOLDOWN_LEN,
            abilityPhase: AbilityPhase.Cooldown,
        },
    ];
}

const timingsByExtra = new Map<number, AbilityTimingInterval[]>();
function cachedWhirlingTimings(extra: number): AbilityTimingInterval[] {
    let timings = timingsByExtra.get(extra);
    if (!timings) {
        timings = whirlingTimings(extra);
        timingsByExtra.set(extra, timings);
    }
    return timings;
}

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
    getMovementSpans(caster) {
        const extra = extraThrows(caster as Unit);
        if (extra <= 0) return undefined;
        return [{ preset: 'stopped' as const, from: WINDUP_END, until: whirlingSchedule(extra).stoppedUntil }];
    },
    aiSettings: { minRange: 0, maxRange: WHIRLING_EDGE_RANGE },
    abilityTimings: cachedWhirlingTimings(0),
    getAbilityTimings(caster) {
        return cachedWhirlingTimings(extraThrows(caster));
    },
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
        const tipCtx = resolveTooltipContext(gameState, { ability: { id: CARD_ID } });
        const mod = getAbilityModifier(gameState, tipCtx.attacker, CARD_ID);
        const granted = Math.max(0, mod.repeatCountFlat ?? 0);
        // A live unit shows the second blade only once the combo is deep enough. The upgrade preview has
        // no combo, so it shows the blade the upgrade adds.
        const throws = tipCtx.attacker ? 1 + extraThrows(tipCtx.attacker) : 1 + granted;
        const lines = throws > 1
            ? [`Throw {{THROWS}} rotation blades, each dealing {{DAMAGE}} damage on the way to its target, then spinning dealing {{DAMAGE}} damage over ${WHIRLING_EDGE_STATION_SEC} second${WHIRLING_EDGE_STATION_SEC === 1 ? '' : 's'}`]
            : [...TOOLTIP_LINES];
        return formatTooltipLegacyLines(
            lines,
            { ...TOOLTIP_BINDINGS, THROWS: { kind: 'plain', value: throws } },
            tipCtx,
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
