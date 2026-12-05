/**
 * Claw - Warrior card. Dodge-like dash toward target with iframes.
 * Damages and knocks back any enemies the caster touches during the dash.
 */

import { AbilityState, AbilityEventType } from '../../abilities/Ability';
import type { AbilityStatic, AbilityStateEntry, AttackBlockedInfo } from '../../abilities/Ability';
import { AbilityPhase, isAbilityTimingInterval } from '../../abilities/abilityTimings';
import { createMovementTargetPreview } from '../../abilities/previewHelpers';
import { hasResearchNode, resolveTooltipContext } from '../../abilities/abilityModifierHelpers';
import {
	formatTooltipLegacyLines,
	type TooltipTokenBindings,
} from '../../abilities/tooltipTokens';
import type { Unit } from '../../game/units/Unit';
import { type CardDef } from '../types';
import { AbilityGroupId, formatGroupId } from '../AbilityGroupId';
import { CastBehaviours } from '../../abilities/CastBehaviours';
import { nullHitbox } from '../../hitboxes';
import type { AbilityEngineContext } from '../../abilities/AbilityEngineContext';
import { EARTH_NODE_CLAW_HURL, EARTH_TREE_ID } from '../../../../researchTrees/trees/earth';
import { clawDashWithHurl, clawHurlDashEnd } from '../05_earth_core/clawHurl';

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

const HURL_TOOLTIP_LINE = 'Throw a charged rock mid-dash';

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

function clawHurlResearched(engine: AbilityEngineContext | undefined, caster: Unit | undefined): boolean {
	return hasResearchNode(engine, caster, EARTH_TREE_ID, EARTH_NODE_CLAW_HURL);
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

	getAbilityTimings(caster, gameState) {
		if (!clawHurlResearched(gameState as AbilityEngineContext | undefined, caster)) {
			return ClawAbility.abilityTimings;
		}
		const dash = ClawAbility.abilityTimings[0];
		if (!dash || !('targetDef' in dash) || !dash.targetDef || dash.targetDef.kind !== 'select') {
			return ClawAbility.abilityTimings;
		}
		const found = ClawAbility.abilityTimings.find(
			(entry) => isAbilityTimingInterval(entry) && entry.id === 'cooldown',
		);
		const cooldown = found && isAbilityTimingInterval(found) ? found : undefined;
		return clawDashWithHurl({
			duration: CLAW_DURATION,
			fullDistance: CLAW_MAX_DISTANCE,
			dashLabel: DASH_LABEL,
			dashSelect: dash.targetDef,
			makeDash: makeClawDash,
			firstHalf: { emitterDef: dash.emitterDef },
			after: (dashEnd) => cooldown
				? [{
					id: 'cooldown',
					start: dashEnd,
					end: dashEnd + (cooldown.end - cooldown.start),
					abilityPhase: AbilityPhase.Cooldown,
				}]
				: [],
		});
	},

	beginActiveCast(engine, caster, _targets, active) {
		active.castPayload = { hurl: clawHurlResearched(engine as AbilityEngineContext, caster) };
	},

	getTooltipText(gameState?: unknown): string[] {
		const lines = clawHurlResearched(gameState as AbilityEngineContext | undefined, undefined)
			? [...TOOLTIP_LINES, HURL_TOOLTIP_LINE]
			: TOOLTIP_LINES;
		return formatTooltipLegacyLines(
			lines,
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

	getAbilityStatesForActive(currentTime, active): AbilityStateEntry[] {
		const hurl = (active.castPayload as { hurl?: boolean } | undefined)?.hurl === true;
		const end = hurl ? clawHurlDashEnd(CLAW_DURATION) : CLAW_DURATION;
		if (currentTime < end) return [{ state: AbilityState.IFRAMES }];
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
