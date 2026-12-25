/**
 * Key Ring - the Jailor does not like company: he swings his keys all the way round, a light hit that shoves whoever
 * stood beside him. Never chosen by his AI: the `proximityCast` component casts it on a hero who stays close, beside
 * whatever else he is doing, and it slows neither his walk nor that other cast. Light, so it is no mark on his tally.
 */

import type { AbilityStatic } from '../../../abilities/Ability';
import { AbilityPhase } from '../../../abilities/abilityTimings';
import { CastBehaviours } from '../../../abilities/CastBehaviours';
import { renderShapeStrikeTelegraph } from '../../../abilities/CastBehaviours/ShapeStrikeBehaviour';
import { defineAbility } from '../../../abilities/defineAbility';
import { KEY_SWING_EFFECT_TYPE } from '../../../game/effect_defs/jailorEffects';
import { Effect } from '../../../game/effects/Effect';
import type { CardDef } from '../../types';
import { JAILOR_IRON, JAILOR_KEYS, JAILOR_KEYS_ID } from '../jailorConstants';

const SWING_EFFECT_SEC = 0.35;

const IMAGE = `<svg width="64" height="64" xmlns="http://www.w3.org/2000/svg">
  <circle cx="32" cy="32" r="30" fill="#14171d"/>
  <path d="M51 20 A23 23 0 1 1 30 9" stroke="#ffb44d" stroke-width="2" fill="none" opacity="0.45" stroke-linecap="round"/>
  <circle cx="32" cy="24" r="8" fill="none" stroke="#9aa1ab" stroke-width="3"/>
  <path d="M28 31 L20 50 M20 50 L26 52 M22 45 L27 47" stroke="#ffb44d" stroke-width="3" fill="none" stroke-linecap="round"/>
  <path d="M33 32 L35 54 M35 54 L41 53 M34 48 L39 47" stroke="#ffb44d" stroke-width="3" fill="none" stroke-linecap="round"/>
  <path d="M38 30 L49 44 M49 44 L53 40 M45 39 L49 36" stroke="#ffb44d" stroke-width="3" fill="none" stroke-linecap="round"/>
</svg>`;

const swing = CastBehaviours.ShapeStrike({
    damage: JAILOR_KEYS.damage,
    shapes: ({ caster }) => [{ kind: 'circle', x: caster.x, y: caster.y, r: JAILOR_KEYS.radius }],
    tracking: true,
    light: true,
    color: JAILOR_IRON,
    shovePx: JAILOR_KEYS.shovePx,
}).withOnLand(({ caster, engine }) => {
    engine.addEffect(new Effect({
        x: caster.x,
        y: caster.y,
        duration: SWING_EFFECT_SEC,
        effectType: KEY_SWING_EFFECT_TYPE,
        effectRadius: JAILOR_KEYS.radius,
    }));
});

export const KeyRingAbility_1912: AbilityStatic = defineAbility({
    id: JAILOR_KEYS_ID,
    name: 'Key Ring',
    image: IMAGE,
    resourceCost: null,
    rechargeTurns: 0,
    maxUses: 1,
    prefireTime: JAILOR_KEYS.windupSec,
    windupMovement: 'swift',
    abilityTimings: [
        {
            id: 'keySwing',
            start: 0,
            end: JAILOR_KEYS.windupSec,
            abilityPhase: AbilityPhase.Active,
            timelineDanger: 'end',
            timelineLabel: 'Keys come round',
            doNotRefund: true,
            behaviour: swing,
        },
        {
            id: 'keySwingRest',
            start: JAILOR_KEYS.windupSec,
            end: JAILOR_KEYS.windupSec + JAILOR_KEYS.recoverSec,
            abilityPhase: AbilityPhase.Cooldown,
        },
    ],
    targets: [],
    // Cast by the `proximityCast` component, never by ability picking.
    aiSettings: { minRange: 0, maxRange: 0, ninjutsu: { ignore: true }, canUse: () => false },
    getRange: () => ({ minRange: 0, maxRange: JAILOR_KEYS.radius }),
    // Light: it banks no injury, and the hit holds up neither him in the middle of another attack nor the hero.
    injuryRatio: 0,
    hitImpact: { hitstopSeconds: 0, hitstunSeconds: 0 },
    getDamage: () => JAILOR_KEYS.damage,
    renderActivePreview: renderShapeStrikeTelegraph,
    getTooltipText: () => [
        `Stay beside him and he swings his keys all the way round: {${JAILOR_KEYS.damage}} damage and a shove.`,
    ],
});

export const KeyRingCard_1912: CardDef = { abilityId: JAILOR_KEYS_ID };
