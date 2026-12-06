/**
 * Gale Spin - the Winddancer's answer to being surrounded.
 *
 * Design: a long charge under the Eye of the storm circle, then the Cyclone spin. The caster walks at a
 * quarter of their speed (heavy) through the windup and the spin, and at full speed again on cooldown. The
 * blade goes round the caster GALE_SPIN_TURNS times. At
 * the start of each turn it hits every enemy within GALE_SPIN_REACH_PX of the caster's edge (an enemy
 * still in reach is hit again on the next turn) for GALE_SPIN_DAMAGE, spinning each of them clockwise
 * around the caster and stunning them (a one-tick confirm step asks for a click just before it lands). While it
 * turns, the caster blocks attacks from every direction, and the slash wipes enemy projectiles in the cone
 * from the caster's centre out to the outside of the current smear (`SpinProjectileBlock` sector coverage,
 * following the same head and tail the cut draws). The spin also destroys ground and air effects hostile
 * to the caster within its reach (`ClearHostileTerrain`). Costs Momentum and ends any combo it lands in (Combo C,
 * combos into nothing).
 */

import { AbilityEventType } from '../../../abilities/Ability';
import { AbilityPhase, type AbilityTimingInterval } from '../../../abilities/abilityTimings';
import { CastBehaviours } from '../../../abilities/CastBehaviours';
import { hostileClearAround } from '../../../abilities/CastBehaviours/ClearHostileTerrainBehaviour';
import type { CastBehaviourEntry } from '../../../abilities/castBehaviourTypes';
import { defineAbility } from '../../../abilities/defineAbility';
import { getAbilityModifier, resolveTooltipContext } from '../../../abilities/abilityModifierHelpers';
import { getCasterAbilityModifier, getRepeatCount } from '../../../abilities/abilityModifierScales';
import { damageEnemiesInCircle } from '../../../abilities/targetHelpers';
import { formatTooltipLegacyLines, type TooltipTokenBindings } from '../../../abilities/tooltipTokens';
import { FULL_BLOCK_ARC } from '../../../abilities/shieldHelpers';
import { moteRng } from '../../../game/effects/motes';
import {
    WIND_CUT_PRESETS,
    createWindCut,
    createWindCutBreeze,
    windCutColors,
    windCutHeadAngle,
    windCutOuterRadius,
    windCutTailAngle,
    type WindCutSpec,
} from '../../../game/effects/windCut';
import type { Unit } from '../../../game/units/Unit';
import { DEFAULT_UNIT_RADIUS } from '../../../game/units/unit_defs/unitConstants';
import { getThemeById } from '../../../themes/abilityTheme';
import type { EngineContext } from '../../../game/EngineContext';
import { type CardDef } from '../../types';
import {
    GALE_SPIN_ABILITY_ID,
    GALE_SPIN_CONFIRM_SEC,
    GALE_SPIN_DAMAGE,
    GALE_SPIN_KNOCKBACK_TIER,
    GALE_SPIN_MAX_USES,
    GALE_SPIN_MOMENTUM_COST,
    WINDDANCER_COMBO_COST_DISCOUNT,
    GALE_SPIN_REACH_PX,
    GALE_SPIN_STUN_SEC,
    GALE_SPIN_SPELL_CIRCLE_INTENSITY,
    GALE_SPIN_COOLDOWN,
    GALE_SPIN_SPIN_AT,
    GALE_SPIN_SPIN_SEC,
    GALE_SPIN_TURNS,
    GALE_SPIN_WINDUP,
    galeSpinSeconds,
} from '../winddancerConstants';
import { winddancerSpellCircle } from '../winddancerSpellCircle';
import { ResourceId } from '../../../resources/resourceIds';
import GALE_SPIN_IMAGE from './galeSpin.svg?raw';

const CARD_ID = GALE_SPIN_ABILITY_ID;

/** The base spin window: the damage lands at its start, and the blade turns through all of it. */
const SPIN_END = GALE_SPIN_SPIN_AT + GALE_SPIN_SPIN_SEC;
export const GALE_SPIN_CONFIRM_LABEL = 'Confirm spin';

const TOOLTIP_LINES = [
    'Deal {{DAMAGE}}x{{SPINS}} damage to nearby enemies.',
    'Blocks attacks from every direction.',
    'Wipes enemy projectiles in reach.',
    'Blows away harmful ground and air effects in reach.',
    `{Knockback ${GALE_SPIN_KNOCKBACK_TIER}}`,
    `{Stun ${GALE_SPIN_STUN_SEC}}`,
] as const;

/** Turns this caster's gale goes round (Longer Gale adds turns). */
function spinTurns(caster: Parameters<typeof getCasterAbilityModifier>[0]): number {
    return getRepeatCount(GALE_SPIN_TURNS, getCasterAbilityModifier(caster, CARD_ID));
}

function spinEndFor(turns: number): number {
    return GALE_SPIN_SPIN_AT + galeSpinSeconds(turns);
}

/** The blade's reach from the caster's centre (reach is measured from its edge). */
function spinReach(caster: Pick<Unit, 'radius'>): number {
    return caster.radius + GALE_SPIN_REACH_PX;
}

/** The Cyclone cut: drawn by the effect, and its head curve drives the projectile block. */
function galeSpinCut(reach: number, turns: number): WindCutSpec {
    return {
        ...WIND_CUT_PRESETS.cycloneSpin(reach, turns),
        durationSec: galeSpinSeconds(turns),
        facing: 0,
        colors: windCutColors(),
    };
}


/**
 * One strike at the start of each turn of the blade: every enemy in reach then is hit, including
 * ones an earlier turn already hit.
 */
function turnStrikes(turns: number): CastBehaviourEntry[] {
    return Array.from({ length: turns }, (_, turn) => ({
        timingStart: `${(turn / turns) * 100}%` as const,
        behaviour: CastBehaviours.Instant((ctx) => {
            const caster = ctx.caster;
            damageEnemiesInCircle({
                engine: ctx.engine as unknown as EngineContext,
                caster,
                center: { x: caster.x, y: caster.y },
                radius: spinReach(caster),
                damage: GALE_SPIN_DAMAGE,
                abilityId: CARD_ID,
                attackType: 'melee',
            });
        }),
    }));
}

function galeSpinTimings(turns: number): AbilityTimingInterval[] {
    const spinSec = galeSpinSeconds(turns);
    const spinEnd = spinEndFor(turns);
    return [
        {
            id: 'windup',
            start: 0,
            end: GALE_SPIN_WINDUP,
            abilityPhase: AbilityPhase.Windup,
            castBehaviours: [winddancerSpellCircle(GALE_SPIN_SPELL_CIRCLE_INTENSITY)],
        },
        {
            id: 'confirm',
            start: GALE_SPIN_WINDUP,
            end: GALE_SPIN_WINDUP + GALE_SPIN_CONFIRM_SEC,
            abilityPhase: AbilityPhase.Active,
            doNotRefund: true,
            targetDef: {
                kind: 'confirmRadius',
                label: GALE_SPIN_CONFIRM_LABEL,
                radius: DEFAULT_UNIT_RADIUS + GALE_SPIN_REACH_PX,
                allowMiss: true,
            },
        },
        {
            id: 'spin',
            start: GALE_SPIN_SPIN_AT,
            end: spinEnd,
            abilityPhase: AbilityPhase.Active,
            timelineLabel: 'Spin',
            castBehaviours: [
                {
                    timingStart: 'start',
                    behaviour: CastBehaviours.Instant((ctx) => {
                        const eng = ctx.engine as unknown as EngineContext;
                        const caster = ctx.caster;
                        const reach = spinReach(caster);
                        const spec = galeSpinCut(reach, turns);
                        eng.addEffect(createWindCut(caster.x, caster.y, spec, { followUnitId: caster.id, ownerUnitId: caster.id }));
                        const rand = moteRng(Math.round(eng.gameTime * 1000) + 1704);
                        for (const line of createWindCutBreeze(caster.x, caster.y, spec, rand, 12)) eng.addEffect(line);
                    }),
                },
                ...turnStrikes(turns),
                {
                    timingStart: 'start',
                    timingEnd: 'end',
                    behaviour: CastBehaviours.ClearHostileTerrain(hostileClearAround(spinReach)),
                },
                {
                    timingStart: 'start',
                    timingEnd: 'end',
                    behaviour: CastBehaviours.SpinProjectileBlock({
                        windowSec: spinSec,
                        coverage: 'sector',
                        headAngleAt: (elapsed) => windCutHeadAngle(galeSpinCut(1, turns), elapsed),
                        tailAngleAt: (elapsed) => windCutTailAngle(galeSpinCut(1, turns), elapsed),
                        headRadius: spinReach,
                        headReachPx: 0,
                        outerRadius: (caster) => windCutOuterRadius(galeSpinCut(spinReach(caster), turns)),
                        sparkColor: getThemeById('winddancer').primaryNum,
                    }),
                },
            ],
        },
        {
            id: 'cooldown',
            start: spinEnd,
            end: spinEnd + GALE_SPIN_COOLDOWN,
            abilityPhase: AbilityPhase.Cooldown,
        },
    ];
}

const timingsByTurns = new Map<number, AbilityTimingInterval[]>();
function cachedGaleTimings(turns: number): AbilityTimingInterval[] {
    let timings = timingsByTurns.get(turns);
    if (!timings) {
        timings = galeSpinTimings(turns);
        timingsByTurns.set(turns, timings);
    }
    return timings;
}

export const GaleSpinAbility_1704 = defineAbility({
    id: CARD_ID,
    name: 'Gale Spin',
    image: GALE_SPIN_IMAGE,
    resourceCost: { resourceId: ResourceId.Momentum, amount: GALE_SPIN_MOMENTUM_COST },
    comboCostDiscount: WINDDANCER_COMBO_COST_DISCOUNT,
    rechargeTurns: 1,
    maxUses: GALE_SPIN_MAX_USES,
    // A finisher: it can follow a class C link, and nothing follows it (even with research Combo).
    comboClass: 'C',
    combosInto: [],
    prefireTime: GALE_SPIN_WINDUP,
    windupMovement: 'heavy',
    // Heavy through the windup and the spin. Cooldown is full speed again.
    windupMovementUntil: SPIN_END,
    getWindupMovementUntil(caster) {
        return spinEndFor(spinTurns(caster as Unit));
    },
    getRange: (caster) => ({ minRange: 0, maxRange: caster.radius + GALE_SPIN_REACH_PX }),
    aiSettings: { minRange: 0, maxRange: GALE_SPIN_REACH_PX },
    abilityTimings: cachedGaleTimings(GALE_SPIN_TURNS),
    getAbilityTimings(caster) {
        return cachedGaleTimings(spinTurns(caster));
    },
    targets: [],

    getBlockingArc(caster, _active, currentTime) {
        const end = spinEndFor(spinTurns(caster));
        if (currentTime < GALE_SPIN_SPIN_AT || currentTime >= end) return null;
        return { arcStartAngle: FULL_BLOCK_ARC.arcStartAngle, arcEndAngle: FULL_BLOCK_ARC.arcEndAngle };
    },

    abilityEvents: {
        [AbilityEventType.ON_ATTACK_HIT]: [
            {
                conditions: [{ type: 'hitResultIs', result: 'hit' }],
                effects: [
                    {
                        type: 'applyKnockbackToPrimaryTarget',
                        tier: GALE_SPIN_KNOCKBACK_TIER,
                        sourceAbilityId: CARD_ID,
                        direction: 'clockwiseAroundCaster',
                    },
                    { type: 'applyStunnedToPrimaryTarget', duration: GALE_SPIN_STUN_SEC },
                ],
            },
        ],
    },

    getTooltipText(gameState?: unknown): string[] {
        const tipCtx = resolveTooltipContext(gameState, { ability: { id: CARD_ID } });
        const mod = getAbilityModifier(gameState, tipCtx.attacker, CARD_ID);
        const bindings: TooltipTokenBindings = {
            DAMAGE: { kind: 'damage', base: GALE_SPIN_DAMAGE },
            SPINS: { kind: 'plain', value: getRepeatCount(GALE_SPIN_TURNS, mod) },
        };
        return formatTooltipLegacyLines(TOOLTIP_LINES, bindings, tipCtx);
    },
});

export const GaleSpinCard_1704: CardDef = {
    abilityId: CARD_ID,
};
