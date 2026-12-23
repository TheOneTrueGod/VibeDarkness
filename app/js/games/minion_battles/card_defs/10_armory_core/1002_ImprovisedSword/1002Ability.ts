/**
 * Charge Sword — the strike a conjured Armory sword grants.
 *
 * Same slash as Swing Sword (damage, reach, thinner band, longer lunge, bleed, non-interrupting nudge, windup movement), three uses
 * (shared with Throw Sword), and no recovery. Every slash drops a sword token on its impact frame, and the last one discards the
 * weapon. Each token exists then; its resting picture stays hidden until the toss finishes.
 * Tagged melee and sword. Swing Sword modifiers do not apply here.
 *
 * Timings match Swing Sword:
 *   0.00–0.20  windup
 *   0.20–0.30  slash
 *   0.30–1.30  cooldown
 */

import { AbilityEventType } from '../../../abilities/Ability';
import { defineAbility } from '../../../abilities/defineAbility';
import chargeSwordSvg from '../chargeSword.svg?raw';
import { AbilityPhase, type AbilityTimingInterval } from '../../../abilities/abilityTimings';
import { CastBehaviours } from '../../../abilities/CastBehaviours';
import { MELEE_ATTACK_DEFAULT_IMPACT_AT } from '../../../abilities/CastBehaviours/MeleeAttack';
import { landHeldWeaponStrike } from '../../../game/conjuredWeapons/runtime';
import { bandAcrossSwing, spawnBandCascade } from '../../../game/effects/fadeCascade';
import {
    SWING_SWORD_BLEED_STACKS,
    SWING_SWORD_HITBOX,
    SWING_SWORD_NUDGE_PX,
    SWING_SWORD_NUDGE_SECONDS,
    SWING_SWORD_LUNGE,
    SwingSwordAbility,
} from '../../0112_SwingSword/0112Ability';
import type { Unit } from '../../../game/units/Unit';
import type { ActiveAbility, ResolvedTarget } from '../../../game/types';
import { type CardDef } from '../../types';
import { resolveTooltipContext } from '../../../abilities/abilityModifierHelpers';
import { formatTooltipLegacyLines, type TooltipTokenBindings } from '../../../abilities/tooltipTokens';
import { heldWeaponAbilityModes } from '../../../abilities/heldWeaponModes';
import {
    ARMORY_SWING_CASCADE,
    IMPROVISED_SWORD_ABILITY_ID,
    IMPROVISED_SWORD_MAX_USES,
    THROW_SWORD_ABILITY_ID,
} from '../armoryConstants';
import {
    IMPROVISED_SWORD_COOLDOWN_END,
    IMPROVISED_SWORD_DAMAGE,
    IMPROVISED_SWORD_SLASH_END,
    IMPROVISED_SWORD_SLASH_START,
} from './1002Constants';

const MAX_TARGETS = SWING_SWORD_HITBOX.numTargets;
/** Game time of the slash hit, measured from the start of the cast. */
export const IMPROVISED_SWORD_IMPACT_TIME = IMPROVISED_SWORD_SLASH_START
    + MELEE_ATTACK_DEFAULT_IMPACT_AT * (IMPROVISED_SWORD_SLASH_END - IMPROVISED_SWORD_SLASH_START);

const TOOLTIP_LINES = [
    `Deal {{DAMAGE}} damage to {{MAX_TARGETS}} enemies and nudge them. {Bleed ${SWING_SWORD_BLEED_STACKS}}`,
] as const;

const TOOLTIP_BINDINGS: TooltipTokenBindings = {
    DAMAGE: { kind: 'damage', base: IMPROVISED_SWORD_DAMAGE },
    MAX_TARGETS: { kind: 'plain', value: MAX_TARGETS },
};

const slash = CastBehaviours.MeleeAttack()
    .withHitbox(SWING_SWORD_HITBOX)
    .withSlide({ forwardDistance: 9, backwardDistance: 4 })
    .withImpactVFX((ctx, _hitUnits, aimX, aimY) => {
        const ep = SWING_SWORD_HITBOX.getEndpoints(ctx.caster, aimX, aimY);
        // The Armory swing style: a very quick cascade of fading sections along the hitbox bar.
        spawnBandCascade(ctx.engine, bandAcrossSwing(ep, SWING_SWORD_HITBOX.thickness), ARMORY_SWING_CASCADE);
        landHeldWeaponStrike(ctx.caster, ctx.engine, IMPROVISED_SWORD_ABILITY_ID, {
            x: (ep.leftX + ep.rightX) / 2,
            y: (ep.leftY + ep.rightY) / 2,
        });
    })
    .withDamage(IMPROVISED_SWORD_DAMAGE)
    .withNudge(SWING_SWORD_NUDGE_PX, SWING_SWORD_NUDGE_SECONDS);

const ABILITY_TIMINGS: AbilityTimingInterval[] = [
    { id: 'windup', start: 0, end: IMPROVISED_SWORD_SLASH_START, abilityPhase: AbilityPhase.Windup },
    {
        id: 'slash',
        start: IMPROVISED_SWORD_SLASH_START,
        end: IMPROVISED_SWORD_SLASH_END,
        abilityPhase: AbilityPhase.Active,
        doNotRefund: true,
        targetDef: { kind: 'select', label: 'Target', hitbox: SWING_SWORD_HITBOX, filter: 'enemy', allowMiss: true },
        behaviour: slash,
    },
    { id: 'cooldown', start: IMPROVISED_SWORD_SLASH_END, end: IMPROVISED_SWORD_COOLDOWN_END, abilityPhase: AbilityPhase.Cooldown },
];

export const ImprovisedSwordAbility = defineAbility({
    id: IMPROVISED_SWORD_ABILITY_ID,
    tags: ['melee', 'sword', 'weaponCombo'],
    name: 'Charge Sword',
    flavorText: 'You slash with the blade you just made, and it bites like steel.',
    image: chargeSwordSvg,
    resourceCost: null,
    resourceCosts: [],
    rechargeTurns: 1,
    maxUses: IMPROVISED_SWORD_MAX_USES,
    recoverySeconds: null,
    prefireTime: IMPROVISED_SWORD_SLASH_START,
    targets: [],
    abilityTimings: ABILITY_TIMINGS,
    aiSettings: { minRange: 0, maxRange: SWING_SWORD_HITBOX.maxRange + SWING_SWORD_LUNGE },
    lunge: { distance: SWING_SWORD_LUNGE },
    // Like Swing Sword: stopped through the windup, released on the lunge.
    windupMovement: 'stopped',
    windupMovementUntil: IMPROVISED_SWORD_SLASH_START,
    abilityModes: heldWeaponAbilityModes({
        releaseAbilityId: THROW_SWORD_ABILITY_ID,
        strikeLabel: 'Sword',
        specialLabel: 'Throw',
        strikeDescription: 'Slash with the conjured sword',
        specialDescription: 'Throw the conjured sword',
    }),
    abilityEvents: {
        [AbilityEventType.ON_ATTACK_HIT]: [
            {
                conditions: [{ type: 'hitResultIs', result: 'hit' }],
                effects: [{ type: 'applyBleedToPrimaryTarget', stacks: SWING_SWORD_BLEED_STACKS }],
            },
        ],
    },
    getTooltipText(gameState?: unknown): string[] {
        return formatTooltipLegacyLines(
            TOOLTIP_LINES,
            TOOLTIP_BINDINGS,
            resolveTooltipContext(gameState, { ability: { id: IMPROVISED_SWORD_ABILITY_ID } }),
        );
    },
    beginActiveCast(engine: unknown, caster: Unit, targets: ResolvedTarget[], active: ActiveAbility): void {
        SwingSwordAbility.beginActiveCast?.(engine, caster, targets, active);
    },
});

export const ImprovisedSwordCard: CardDef = {
    abilityId: IMPROVISED_SWORD_ABILITY_ID,
};
