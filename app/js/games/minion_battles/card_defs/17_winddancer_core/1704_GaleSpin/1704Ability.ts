/**
 * Gale Spin - the Winddancer's answer to being surrounded.
 *
 * Design: a long charge under the Eye of the storm circle, during which the caster keeps walking at full
 * speed (Swift), then the Cyclone spin: a wind cut that goes round the caster GALE_SPIN_TURNS times. It
 * lands at once on every enemy within GALE_SPIN_REACH_PX of the caster's edge (one hit each), nudging each
 * of them outward (a one-tick confirm step asks for a click just before it lands); the nudge never interrupts, so it clears space rather than cancelling casts. While it
 * turns, the blade's head blocks every enemy projectile it passes over (`SpinProjectileBlock`, following
 * the same head curve the cut draws). Costs Momentum and ends any combo it lands in (Combo C, combos into
 * nothing).
 */

import { AbilityEventType } from '../../../abilities/Ability';
import { AbilityPhase } from '../../../abilities/abilityTimings';
import { CastBehaviours } from '../../../abilities/CastBehaviours';
import { defineAbility } from '../../../abilities/defineAbility';
import { resolveTooltipContext } from '../../../abilities/abilityModifierHelpers';
import { damageEnemiesInCircle } from '../../../abilities/targetHelpers';
import { formatTooltipLegacyLines, type TooltipTokenBindings } from '../../../abilities/tooltipTokens';
import { moteRng } from '../../../game/effects/motes';
import {
    WIND_CUT_PRESETS,
    createWindCut,
    createWindCutBreeze,
    windCutColors,
    windCutHeadAngle,
    type WindCutSpec,
} from '../../../game/effects/windCut';
import type { Unit } from '../../../game/units/Unit';
import { DEFAULT_UNIT_RADIUS } from '../../../game/units/unit_defs/unitConstants';
import { getThemeById } from '../../../themes/abilityTheme';
import type { EngineContext } from '../../../game/EngineContext';
import { type CardDef } from '../../types';
import {
    GALE_SPIN_ABILITY_ID,
    GALE_SPIN_BLOCK_REACH_PX,
    GALE_SPIN_CONFIRM_SEC,
    GALE_SPIN_DAMAGE,
    GALE_SPIN_DURATION,
    GALE_SPIN_MAX_USES,
    GALE_SPIN_MOMENTUM_COST,
    GALE_SPIN_NUDGE_PX,
    GALE_SPIN_REACH_PX,
    GALE_SPIN_SPELL_CIRCLE_INTENSITY,
    GALE_SPIN_SPIN_AT,
    GALE_SPIN_SPIN_SEC,
    GALE_SPIN_TURNS,
    GALE_SPIN_WINDUP,
} from '../winddancerConstants';
import { winddancerSpellCircle } from '../winddancerSpellCircle';
import { ResourceId } from '../../../resources/resourceIds';
import GALE_SPIN_IMAGE from './galeSpin.svg?raw';

const CARD_ID = GALE_SPIN_ABILITY_ID;

/** The spin window: the damage lands at its start, and the blade turns through all of it. */
const SPIN_END = GALE_SPIN_SPIN_AT + GALE_SPIN_SPIN_SEC;
export const GALE_SPIN_CONFIRM_LABEL = 'Confirm spin';

const TOOLTIP_LINES = [
    'Spin twice, dealing {{DAMAGE}} damage to nearby enemies and pushing them away.',
    'The blade blocks enemy projectiles it passes through.',
] as const;

/** The blade's reach from the caster's centre (reach is measured from its edge). */
function spinReach(caster: Pick<Unit, 'radius'>): number {
    return caster.radius + GALE_SPIN_REACH_PX;
}

/** The Cyclone cut: drawn by the effect, and its head curve drives the projectile block. */
function galeSpinCut(reach: number): WindCutSpec {
    return {
        ...WIND_CUT_PRESETS.cycloneSpin(reach, GALE_SPIN_TURNS),
        durationSec: GALE_SPIN_SPIN_SEC,
        facing: 0,
        colors: windCutColors(),
    };
}


const TOOLTIP_BINDINGS: TooltipTokenBindings = {
    DAMAGE: { kind: 'damage', base: GALE_SPIN_DAMAGE },
};

export const GaleSpinAbility_1704 = defineAbility({
    id: CARD_ID,
    name: 'Gale Spin',
    image: GALE_SPIN_IMAGE,
    resourceCost: { resourceId: ResourceId.Momentum, amount: GALE_SPIN_MOMENTUM_COST },
    rechargeTurns: 1,
    maxUses: GALE_SPIN_MAX_USES,
    // A finisher: it can follow a class C link, and nothing follows it (even with research Combo).
    comboClass: 'C',
    combosInto: [],
    prefireTime: GALE_SPIN_WINDUP,
    windupMovement: 'swift',
    getRange: (caster) => ({ minRange: 0, maxRange: caster.radius + GALE_SPIN_REACH_PX }),
    aiSettings: { minRange: 0, maxRange: GALE_SPIN_REACH_PX },
    abilityTimings: [
        {
            id: 'windup',
            start: 0,
            end: GALE_SPIN_WINDUP,
            abilityPhase: AbilityPhase.Windup,
            castBehaviours: [winddancerSpellCircle(GALE_SPIN_SPELL_CIRCLE_INTENSITY)],
        },
        {
            // Click to confirm, just before the spin hits; the circle shows the spin's reach.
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
            end: SPIN_END,
            abilityPhase: AbilityPhase.Active,
            timelineLabel: 'Spin',
            castBehaviours: [
                {
                    timingStart: 'start',
                    behaviour: CastBehaviours.Instant((ctx) => {
                        const eng = ctx.engine as unknown as EngineContext;
                        const caster = ctx.caster;
                        // Reach is measured from the caster's edge, so the circle starts at the centre.
                        const reach = spinReach(caster);
                        const spec = galeSpinCut(reach);
                        // On the caster's clock, so the drawn head stays on the blocking head at a pause.
                        eng.addEffect(createWindCut(caster.x, caster.y, spec, { followUnitId: caster.id, ownerUnitId: caster.id }));
                        const rand = moteRng(Math.round(eng.gameTime * 1000) + 1704);
                        for (const line of createWindCutBreeze(caster.x, caster.y, spec, rand, 12)) eng.addEffect(line);

                        damageEnemiesInCircle({
                            engine: eng,
                            caster,
                            center: { x: caster.x, y: caster.y },
                            radius: reach,
                            damage: GALE_SPIN_DAMAGE,
                            abilityId: CARD_ID,
                            attackType: 'melee',
                        });
                    }),
                },
                {
                    timingStart: 'start',
                    timingEnd: 'end',
                    behaviour: CastBehaviours.SpinProjectileBlock({
                        windowSec: GALE_SPIN_SPIN_SEC,
                        // The angle does not depend on the reach, so any reach gives the head curve.
                        headAngleAt: (elapsed) => windCutHeadAngle(galeSpinCut(1), elapsed),
                        headRadius: spinReach,
                        headReachPx: GALE_SPIN_BLOCK_REACH_PX,
                        sparkColor: getThemeById('winddancer').primaryNum,
                    }),
                },
            ],
        },
        {
            id: 'cooldown',
            start: SPIN_END,
            end: GALE_SPIN_DURATION,
            abilityPhase: AbilityPhase.Cooldown,
        },
    ],
    targets: [],

    abilityEvents: {
        [AbilityEventType.ON_ATTACK_HIT]: [
            {
                conditions: [{ type: 'hitResultIs', result: 'hit' }],
                effects: [{ type: 'nudgePrimaryTarget', distance: GALE_SPIN_NUDGE_PX, direction: 'awayFromCaster' }],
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
});

export const GaleSpinCard_1704: CardDef = {
    abilityId: CARD_ID,
};
