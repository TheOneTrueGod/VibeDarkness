/**
 * Close swing: a light hit all the way round him that shoves whoever stood beside him. Never chosen by his AI: the
 * `proximityCast` component casts it on a hero who stays close, beside whatever else he is doing, and it slows neither
 * his walk nor that other cast.
 */

import type { AbilityStatic } from '../../abilities/Ability';
import { AbilityPhase } from '../../abilities/abilityTimings';
import { CastBehaviours } from '../../abilities/CastBehaviours';
import { renderShapeStrikeTelegraph } from '../../abilities/CastBehaviours/ShapeStrikeBehaviour';
import { defineAbility } from '../../abilities/defineAbility';
import { Effect } from '../../game/effects/Effect';
import { COMPONENT_CAST } from './aim';
import type { GaolerAttackText } from './bigAttack';

const SWING_EFFECT_SEC = 0.35;

export interface CloseSwingDef extends GaolerAttackText {
    numbers: { radius: number; damage: number; windupSec: number; recoverSec: number; shovePx: number };
    color: number;
    /** Effect type of what comes round as it lands. `effectRadius` is its reach. */
    effectType: string;
}

export function defineCloseSwing({ id, name, image, windupLabel, tooltip, numbers, color, effectType }: CloseSwingDef): AbilityStatic {
    const { radius, damage, windupSec, recoverSec, shovePx } = numbers;
    const swing = CastBehaviours.ShapeStrike({
        damage,
        shapes: ({ caster }) => [{ kind: 'circle', x: caster.x, y: caster.y, r: radius }],
        tracking: true,
        light: true,
        color,
        shovePx,
    }).withOnLand(({ caster, engine }) => {
        engine.addEffect(new Effect({
            x: caster.x,
            y: caster.y,
            duration: SWING_EFFECT_SEC,
            effectType,
            effectRadius: radius,
        }));
    });
    return defineAbility({
        id,
        name,
        image,
        resourceCost: null,
        rechargeTurns: 0,
        maxUses: 1,
        prefireTime: windupSec,
        windupMovement: 'swift',
        abilityTimings: [
            {
                id: 'closeSwing',
                start: 0,
                end: windupSec,
                abilityPhase: AbilityPhase.Active,
                timelineDanger: 'end',
                timelineLabel: windupLabel,
                doNotRefund: true,
                behaviour: swing,
            },
            {
                id: 'closeSwingRest',
                start: windupSec,
                end: windupSec + recoverSec,
                abilityPhase: AbilityPhase.Cooldown,
            },
        ],
        targets: [],
        aiSettings: COMPONENT_CAST,
        getRange: () => ({ minRange: 0, maxRange: radius }),
        // Light: it banks no injury, and the hit holds up neither him in the middle of another attack nor the hero.
        injuryRatio: 0,
        hitImpact: { hitstopSeconds: 0, hitstunSeconds: 0 },
        getDamage: () => damage,
        renderActivePreview: renderShapeStrikeTelegraph,
        getTooltipText: () => [tooltip],
    });
}
