/**
 * Charge Mace — the strike a conjured Armory mace grants.
 *
 * Same swing as Swing Mace: reach, targets, knockback, and timing, at that swing's
 * base damage. Three uses (shared with Whirl), and no recovery. Training Regime does not apply here.
 * Every swing drops a mace token on its impact frame; the last one discards the mace.
 *
 * Timings match Swing Mace:
 *   0.00–0.20  windup
 *   0.20–0.30  hit
 *   0.30–1.65  cooldown
 */

import { defineAbility } from '../../../abilities/defineAbility';
import chargeMaceSvg from '../chargeMace.svg?raw';
import { AbilityPhase, type AbilityTimingInterval } from '../../../abilities/abilityTimings';
import { CastBehaviours } from '../../../abilities/CastBehaviours';
import { MELEE_ATTACK_DEFAULT_IMPACT_AT } from '../../../abilities/CastBehaviours/MeleeAttack';
import { landHeldWeaponStrike } from '../../../game/conjuredWeapons/runtime';
import { DEFAULT_MELEE_LUNGE, DEFAULT_UNIT_RADIUS } from '../../../game/units/unit_defs/unitConstants';
import type { Unit } from '../../../game/units/Unit';
import type { ActiveAbility, ResolvedTarget } from '../../../game/types';
import { type CardDef } from '../../types';
import type { Effect } from '../../../game/effects/Effect';
import { bandAcrossSwing, spawnBandCascade } from '../../../game/effects/fadeCascade';
import { setupWindupLungePayload } from '../../../abilities/WindupLunge';
import {
    createChargeUpConfig,
    spawnRadiusScaledChargeUp,
    type MeleeAnimationProfile,
} from '../../../abilities/meleeAnimationProfile';
import { resolveTooltipContext } from '../../../abilities/abilityModifierHelpers';
import { formatTooltipLegacyLines, type TooltipTokenBindings } from '../../../abilities/tooltipTokens';
import {
    SWING_BAT_BASE_DAMAGE,
    SWING_BAT_COOLDOWN_END,
    SWING_BAT_HIT_END,
    SWING_BAT_HITBOX,
    SWING_BAT_KNOCKBACK_TIER,
    SWING_BAT_SLIDE_BACKWARD,
    SWING_BAT_SLIDE_FORWARD,
    SWING_BAT_WINDUP_END,
} from '../../0115_SwingBat/0115Ability';
import { heldWeaponAbilityModes } from '../../../abilities/heldWeaponModes';
import {
    ARMORY_PRIMARY_COLOR_NUM,
    ARMORY_SWING_CASCADE,
    CHARGE_MACE_ABILITY_ID,
    CHARGE_MACE_MAX_USES,
    WHIRL_ABILITY_ID,
} from '../armoryConstants';

const MAX_TARGETS = SWING_BAT_HITBOX.numTargets;
/** Game time of the swing hit, measured from the start of the cast. */
export const CHARGE_MACE_IMPACT_TIME = SWING_BAT_WINDUP_END
    + MELEE_ATTACK_DEFAULT_IMPACT_AT * (SWING_BAT_HIT_END - SWING_BAT_WINDUP_END);

const CHARGE_MACE_PROFILE: MeleeAnimationProfile = {
    chargeUp: createChargeUpConfig('high', {
        startTime: 0.04,
        endTime: 0.1,
        radius: DEFAULT_UNIT_RADIUS,
        color: ARMORY_PRIMARY_COLOR_NUM,
    }),
};

const TOOLTIP_LINES = [
    `Deal {{DAMAGE}} damage to {{MAX_TARGETS}} enemies and {Knockback ${SWING_BAT_KNOCKBACK_TIER}}`,
] as const;

const TOOLTIP_BINDINGS: TooltipTokenBindings = {
    DAMAGE: { kind: 'damage', base: SWING_BAT_BASE_DAMAGE },
    MAX_TARGETS: { kind: 'plain', value: MAX_TARGETS },
};

const swing = CastBehaviours.MeleeAttack()
    .withHitbox(SWING_BAT_HITBOX)
    .withSlide({ forwardDistance: SWING_BAT_SLIDE_FORWARD, backwardDistance: SWING_BAT_SLIDE_BACKWARD })
    .withImpactVFX((ctx, _hitUnits, aimX, aimY) => {
        const ep = SWING_BAT_HITBOX.getEndpoints(ctx.caster, aimX, aimY);
        // The Armory swing style: a very quick cascade of fading sections along the hitbox bar.
        spawnBandCascade(ctx.engine, bandAcrossSwing(ep, SWING_BAT_HITBOX.thickness), ARMORY_SWING_CASCADE);
        landHeldWeaponStrike(ctx.caster, ctx.engine, CHARGE_MACE_ABILITY_ID, {
            x: (ep.leftX + ep.rightX) / 2,
            y: (ep.leftY + ep.rightY) / 2,
        });
    })
    .withDamage(SWING_BAT_BASE_DAMAGE)
    .withKnockback(SWING_BAT_KNOCKBACK_TIER);

const ABILITY_TIMINGS: AbilityTimingInterval[] = [
    { id: 'windup', start: 0, end: SWING_BAT_WINDUP_END, abilityPhase: AbilityPhase.Windup },
    {
        id: 'hit',
        start: SWING_BAT_WINDUP_END,
        end: SWING_BAT_HIT_END,
        abilityPhase: AbilityPhase.Active,
        doNotRefund: true,
        targetDef: { kind: 'select', label: 'Target', hitbox: SWING_BAT_HITBOX, filter: 'enemy', allowMiss: true },
        behaviour: swing,
    },
    { id: 'cooldown', start: SWING_BAT_HIT_END, end: SWING_BAT_COOLDOWN_END, abilityPhase: AbilityPhase.Cooldown },
];

export const ChargeMaceAbility_1006 = defineAbility({
    id: CHARGE_MACE_ABILITY_ID,
    tags: ['melee', 'weaponCombo'],
    name: 'Charge Mace',
    flavorText: 'You bring the mace down, and it lands with all the weight you gave it.',
    image: chargeMaceSvg,
    resourceCost: null,
    resourceCosts: [],
    rechargeTurns: 1,
    maxUses: CHARGE_MACE_MAX_USES,
    recoverySeconds: null,
    prefireTime: SWING_BAT_WINDUP_END,
    targets: [],
    abilityTimings: ABILITY_TIMINGS,
    aiSettings: { minRange: 0, maxRange: SWING_BAT_HITBOX.maxRange + DEFAULT_MELEE_LUNGE },
    lunge: { distance: DEFAULT_MELEE_LUNGE },
    windupMovement: 'stopped',
    abilityModes: heldWeaponAbilityModes({
        releaseAbilityId: WHIRL_ABILITY_ID,
        strikeLabel: 'Mace',
        specialLabel: 'Whirl',
        strikeDescription: 'Swing the conjured mace',
        specialDescription: 'Spin and hit everyone around you',
    }),
    getTooltipText(gameState?: unknown): string[] {
        return formatTooltipLegacyLines(
            TOOLTIP_LINES,
            TOOLTIP_BINDINGS,
            resolveTooltipContext(gameState, { ability: { id: CHARGE_MACE_ABILITY_ID } }),
        );
    },
    beginActiveCast(engine: unknown, caster: Unit, targets: ResolvedTarget[], active: ActiveAbility): void {
        setupWindupLungePayload(engine, caster, targets, active, { distance: DEFAULT_MELEE_LUNGE }, SWING_BAT_HITBOX.maxRange);
        spawnRadiusScaledChargeUp(engine as { addEffect(effect: Effect): void }, caster, CHARGE_MACE_PROFILE);
    },
});

export const ChargeMaceCard: CardDef = {
    abilityId: CHARGE_MACE_ABILITY_ID,
};
