/**
 * Claw - Warrior card. Dodge-like dash toward target with iframes.
 * Damages and knocks back any enemies the caster touches during the dash.
 */

import { AbilityState, AbilityEventType } from '../../abilities/Ability';
import type { AbilityStatic, AbilityStateEntry, AttackBlockedInfo } from '../../abilities/Ability';
import { AbilityPhase } from '../../abilities/abilityTimings';
import { createMovementTargetPreview } from '../../abilities/previewHelpers';
import { resolveTooltipContext } from '../../abilities/abilityModifierHelpers';
import {
	formatTooltipLegacyLines,
	type TooltipTokenBindings,
} from '../../abilities/tooltipTokens';
import type { Unit } from '../../game/units/Unit';
import { type CardDef } from '../types';
import { AbilityGroupId, formatGroupId } from '../AbilityGroupId';
import { CastBehaviours } from '../../abilities/CastBehaviours';
import { nullHitbox } from '../../hitboxes';

const CARD_ID = `${formatGroupId(AbilityGroupId.Warrior)}11` as '0111';
const MAX_USES = 2;
export const CLAW_DURATION = 0.4;
export const CLAW_MAX_DISTANCE = 60; // playtest: -1 tile (was 100)
export const CLAW_COLLISION_STEP = 4;
export const CLAW_DAMAGE = 5;
const DAMAGE = CLAW_DAMAGE;
const KNOCKBACK_TIER = 2;

const TOOLTIP_LINES = [
	'Invulnerable dash that deals {{DAMAGE}} damage to enemies you touch',
	`{Knockback ${KNOCKBACK_TIER}}`,
] as const;

const DASH_LABEL = 'Dash direction';

const TOOLTIP_BINDINGS: TooltipTokenBindings = {
	DAMAGE: { kind: 'damage', base: DAMAGE },
};

const CLAW_IMAGE = `<svg width="64" height="64" xmlns="http://www.w3.org/2000/svg">
  <path d="M20 44 L28 32 L36 40 L44 28 M24 48 L32 36 L40 44" stroke="#6b5b4f" stroke-width="3" fill="none" stroke-linecap="round"/>
  <circle cx="32" cy="32" r="14" fill="#2d2d2d" stroke="#1a1a1a"/>
</svg>`;

function makeClawDash(maxDistance: number) {
	return CastBehaviours.Dash()
		.withMaxDistance(maxDistance)
		.withCollisionStep(CLAW_COLLISION_STEP)
		.withAfterimages(true)
		.addHitbox('caster', { shape: 'circle', range: 'caster' }, {
			damage: DAMAGE,
			attackType: 'melee',
		});
}

export const ClawAbility: AbilityStatic = {
	id: CARD_ID,
	tags: ['melee'],
	name: 'Claw',
	flavorText: 'Bone first, then whatever is behind it.',
	image: CLAW_IMAGE,
	resourceCost: { resourceId: 'movement_points', amount: 1 },
	rechargeTurns: 0,
	maxUses: MAX_USES,
	prefireTime: CLAW_DURATION,
	windupMovement: 'swift',
	abilityTimings: [
		{
			id: 'active',
			start: 0,
			end: CLAW_DURATION,
			abilityPhase: AbilityPhase.Active,
			doNotRefund: true,
			tags: ['iframe'] as const,
			targetDef: { kind: 'select', label: DASH_LABEL, hitbox: nullHitbox, filter: 'any', allowMiss: true },
			behaviour: makeClawDash(CLAW_MAX_DISTANCE),
			emitterDef: {
				mode: 'instant',
				spriteEffectId: 'clawFlash',
				effectDuration: 0.3,
			},
		},
		{ id: 'cooldown', start: CLAW_DURATION, end: CLAW_DURATION + 0.8, abilityPhase: AbilityPhase.Cooldown },
	],
	targets: [],
	aiSettings: { minRange: 0, maxRange: CLAW_MAX_DISTANCE },

	abilityEvents: {
		[AbilityEventType.ON_ATTACK_HIT]: [
			{
				conditions: [{ type: 'always' }],
				effects: [{ type: 'applyKnockbackToPrimaryTarget', tier: KNOCKBACK_TIER, sourceAbilityId: CARD_ID }],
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

	getAbilityStates(currentTime: number): AbilityStateEntry[] {
		if (currentTime < CLAW_DURATION) {
			return [{ state: AbilityState.IFRAMES }];
		}
		return [];
	},

	onAttackBlocked(_engine: unknown, _defender: Unit, _attackInfo: AttackBlockedInfo): void {
		// Melee blocked: no additional behaviour.
	},

	renderTargetingPreviewSelectedTargets: createMovementTargetPreview(CLAW_MAX_DISTANCE, CLAW_COLLISION_STEP),
};

export const ClawCard: CardDef = {
	abilityId: CARD_ID,
};
