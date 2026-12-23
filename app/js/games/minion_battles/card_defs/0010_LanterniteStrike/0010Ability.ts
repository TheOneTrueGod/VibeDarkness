/**
 * LanterniteStrike — short-range light pulse fired by Lanternite units while patrolling.
 * Quick windup, single-target projectile (a green thorn), no card needed (unit ability only).
 * Migrated to CastBehaviours.ProjectileLaunch() on the fire interval.
 */

import { ROUND_DURATION } from '../../game/gameConstants';
import type { AbilityStatic, AttackBlockedInfo, IAbilityPreviewGraphics } from '../../abilities/Ability';
import { AbilityPhase } from '../../abilities/abilityTimings';
import type { TargetDef } from '../../abilities/targeting';
import type { ActiveAbility } from '../../game/types';
import type { Unit } from '../../game/units/Unit';
import { LANTERNITE_STRIKE_ATTACKS_PER_ROUND, LANTERNITE_STRIKE_ID } from './0010Constants';
import { getPixelTargetPosition, getDirectionFromTo } from '../../abilities/targetHelpers';
import { asTelegraphPayload } from '../../abilities/telegraphTracking';
import { deactivateProjectileOnBlock } from '../../abilities/effectHelpers';
import { CastBehaviours } from '../../abilities/CastBehaviours';
import { defineAbility } from '../../abilities/defineAbility';
import { resolveTooltipContext } from '../../abilities/abilityModifierHelpers';
import {
    formatTooltipLegacyLines,
    type TooltipTokenBindings,
} from '../../abilities/tooltipTokens';
import { getCastElapsedAt } from '../../game/time/actorClock';
import { GREEN_THORN_PROJECTILE_TYPE } from '../../game/projectiles/projectile_defs/thornDef';

export { LANTERNITE_STRIKE_ID, LANTERNITE_STRIKE_ATTACKS_PER_ROUND };

const LOCK_TIME = 0.5;
const PREFIRE_TIME = 0.4;
/** Short window so ProjectileLaunch (fires at window open) lands the shot at PREFIRE_TIME, not at LOCK_TIME. */
const FIRE_END = PREFIRE_TIME + 0.1;
/** Recovery after the shot. Shorter than a quarter round, so each strike ends inside its own quarter. */
const COOLDOWN_END = 2;
const PROJECTILE_SPEED = 700;
const MAX_DISTANCE = 200;
/** How far the strike projectile flies before expiring (twice the aim range). */
const MAX_PROJECTILE_DISTANCE = MAX_DISTANCE * 2;
const DAMAGE = 2;
const LIGHT_COLOR = 0xffe080;
/** One strike at a time; the quarter-round charge brings it back, pacing strikes to one per quarter round. */
const MAX_USES = 1;

const TOOLTIP_LINES = [
    'Emits a light pulse dealing {{DAMAGE}} damage',
] as const;

const TOOLTIP_BINDINGS: TooltipTokenBindings = {
    DAMAGE: { kind: 'damage', base: DAMAGE },
};

export const LanterniteStrikeAbility: AbilityStatic = defineAbility({
    id: LANTERNITE_STRIKE_ID,
    name: 'Lanternite Strike',
    image: '',
    resourceCost: null,
    rechargeTurns: 0,
    maxUses: MAX_USES,
    // One strike at a time, paced to the strikes per round.
    recoverySeconds: ROUND_DURATION / LANTERNITE_STRIKE_ATTACKS_PER_ROUND,
    prefireTime: PREFIRE_TIME,
    windupMovement: 'swift',
    abilityTimings: [
        { id: 'aim', start: 0, end: LOCK_TIME, abilityPhase: AbilityPhase.Windup },
        { id: 'charge', start: LOCK_TIME, end: PREFIRE_TIME, abilityPhase: AbilityPhase.Active, doNotRefund: true },
        {
            id: 'fire',
            start: PREFIRE_TIME,
            end: FIRE_END,
            abilityPhase: AbilityPhase.Active,
            behaviour: CastBehaviours.ProjectileLaunch()
                // A green thorn, point first.
                .withProjectileType(GREEN_THORN_PROJECTILE_TYPE)
                .withSpeed(PROJECTILE_SPEED)
                .withMaxRange(MAX_PROJECTILE_DISTANCE)
                .withBaseDamage(DAMAGE),
        },
        { id: 'cooldown', start: FIRE_END, end: COOLDOWN_END, abilityPhase: AbilityPhase.Cooldown },
    ],
    targets: [{ type: 'unit', label: 'Target' }] as TargetDef[],
    // Tracks the live target position through the aim/charge windup (freezing on evade or
    // tether-break) instead of firing at wherever the target was when the AI queued the attack.
    telegraph: { kind: 'growingLine', color: LIGHT_COLOR, trackTarget: true },
    aiSettings: { minRange: 0, maxRange: MAX_DISTANCE, maxUsesPerRound: LANTERNITE_STRIKE_ATTACKS_PER_ROUND },
    getRange: (_caster: Unit) => ({ minRange: 0, maxRange: MAX_DISTANCE }),

    /** Base damage per hit (before modifiers); read by damage-per-round estimates. */
    getDamage(): number {
        return DAMAGE;
    },

    getTooltipText(gameState?: unknown): string[] {
        return formatTooltipLegacyLines(
            TOOLTIP_LINES,
            TOOLTIP_BINDINGS,
            resolveTooltipContext(gameState, { ability: { id: LANTERNITE_STRIKE_ID } }),
        );
    },

    onAttackBlocked(_engine: unknown, _defender: Unit, attackInfo: AttackBlockedInfo): void {
        deactivateProjectileOnBlock(attackInfo);
    },

    renderActivePreview(
        gr: IAbilityPreviewGraphics,
        caster: Unit,
        activeAbility: ActiveAbility,
        gameTime: number,
    ): void {
        const elapsed = getCastElapsedAt(activeAbility, gameTime);
        if (elapsed >= PREFIRE_TIME) return;

        const payload = asTelegraphPayload(activeAbility.castPayload);
        const target = payload
            ? { x: payload.telegraphTargetX, y: payload.telegraphTargetY }
            : getPixelTargetPosition(activeAbility.targets, 0);
        if (!target) return;

        const { dirX: ux, dirY: uy, dist } = getDirectionFromTo(caster.x, caster.y, target.x, target.y);
        if (dist === 0) return;
        const lineLen = Math.min(MAX_DISTANCE, dist);
        const progress = elapsed < LOCK_TIME ? elapsed / LOCK_TIME : 1;

        gr.moveTo(caster.x, caster.y);
        gr.lineTo(caster.x + ux * lineLen, caster.y + uy * lineLen);
        gr.stroke({ color: LIGHT_COLOR, width: 2, alpha: 0.3 + 0.5 * progress });
    },

    renderTargetingPreview(gr: IAbilityPreviewGraphics, caster: Unit): void {
        gr.circle(caster.x, caster.y, MAX_DISTANCE);
        gr.stroke({ width: 1, color: LIGHT_COLOR, alpha: 0.35 });
    },
});
