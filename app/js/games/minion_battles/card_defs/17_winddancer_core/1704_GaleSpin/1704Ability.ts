/**
 * Gale Spin - the Winddancer's answer to being surrounded.
 *
 * Design: a long charge under the Eye of the storm circle, during which the caster keeps walking at full
 * speed (Swift), then one Cyclone spin: a full-circle wind cut that damages every enemy within
 * GALE_SPIN_REACH_PX of the caster's edge and nudges each of them outward. The nudge never interrupts, so
 * it clears space rather than cancelling casts. It is the tree's one spell-circle cast.
 */

import { AbilityEventType } from '../../../abilities/Ability';
import { AbilityPhase } from '../../../abilities/abilityTimings';
import { CastBehaviours } from '../../../abilities/CastBehaviours';
import { defineAbility } from '../../../abilities/defineAbility';
import { resolveTooltipContext } from '../../../abilities/abilityModifierHelpers';
import { damageEnemiesInCircle } from '../../../abilities/targetHelpers';
import { formatTooltipLegacyLines, type TooltipTokenBindings } from '../../../abilities/tooltipTokens';
import { moteRng } from '../../../game/effects/motes';
import { WIND_CUT_PRESETS, createWindCut, createWindCutBreeze, windCutColors, type WindCutSpec } from '../../../game/effects/windCut';
import type { EngineContext } from '../../../game/EngineContext';
import { type CardDef } from '../../types';
import {
    GALE_SPIN_ABILITY_ID,
    GALE_SPIN_DAMAGE,
    GALE_SPIN_DURATION,
    GALE_SPIN_MAX_USES,
    GALE_SPIN_NUDGE_PX,
    GALE_SPIN_REACH_PX,
    GALE_SPIN_SPELL_CIRCLE_INTENSITY,
    GALE_SPIN_WINDUP,
} from '../winddancerConstants';
import { winddancerSpellCircle } from '../winddancerSpellCircle';
import GALE_SPIN_IMAGE from './galeSpin.svg?raw';

const CARD_ID = GALE_SPIN_ABILITY_ID;

/** Seconds the hit window lasts (the spin lands at its start). */
const SPIN_ACTIVE_SEC = 0.1;
const SPIN_END = GALE_SPIN_WINDUP + SPIN_ACTIVE_SEC;

const TOOLTIP_LINES = ['Spin, dealing {{DAMAGE}} damage to nearby enemies and pushing them away.'] as const;

const TOOLTIP_BINDINGS: TooltipTokenBindings = {
    DAMAGE: { kind: 'damage', base: GALE_SPIN_DAMAGE },
};

export const GaleSpinAbility_1704 = defineAbility({
    id: CARD_ID,
    name: 'Gale Spin',
    image: GALE_SPIN_IMAGE,
    resourceCost: null,
    rechargeTurns: 1,
    maxUses: GALE_SPIN_MAX_USES,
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
            id: 'spin',
            start: GALE_SPIN_WINDUP,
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
                        const reach = caster.radius + GALE_SPIN_REACH_PX;
                        const spec: WindCutSpec = {
                            ...WIND_CUT_PRESETS.cycloneSpin(reach),
                            facing: 0,
                            colors: windCutColors(),
                        };
                        eng.addEffect(createWindCut(caster.x, caster.y, spec, { followUnitId: caster.id }));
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
