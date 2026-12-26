import { AbilityBase } from '../AbilityBase';
import type { AbilityRecoveryRule, AbilityAISettings, AbilityNinjutsuConfig } from '../Ability';
import { AbilityPhase, trackingWindowEnd, withJuggernautBeforeCooldown, type AbilityTimingInterval } from '../abilityTimings';
import type { AbilityStatic, ActivePreviewEngineContext, IAbilityPreviewGraphics, AttackBlockedInfo } from '../Ability';
import type { CastBehaviourEntry } from '../castBehaviourTypes';
import type { UnitTag } from '../../game/units/unitTag';
import type { AbilityEngineContext } from '../AbilityEngineContext';
import type { Unit } from '../../game/units/Unit';
import { isBetterHitPick } from '../../game/units/hitPriority';
import type { TargetDef } from '../targeting';
import type { ActiveAbility, ResolvedTarget } from '../../game/types';
import type { CardDef } from '../../card_defs/types';
import { computeLungeChargeDirection } from '../behaviors/LungeMovement';
import { CastBehaviours } from '../CastBehaviours';
import type { ChargeBehaviour } from '../CastBehaviours/ChargeBehaviour';
import { Effect } from '../../game/effects/Effect';
import { tryApplyKnockbackByTier } from '../../crowdControl/knockbackKeywords';
import {
	chargeCapsuleTelegraphWidth,
	createChargeCapsuleTargetPreview,
	drawChargeCapsuleTimingTelegraph,
	sweepTelegraphColorForViewer,
	type ChargeTelegraphGrowth,
} from '../previewHelpers';
import { getDirectionFromTo } from '../targetHelpers';
import { formatTooltipLegacyLines } from '../tooltipTokens';
import { resolveTooltipContext } from '../abilityModifierHelpers';
import { getCastElapsedAt } from '../../game/time/actorClock';
import type { GrabDef } from '../../crowdControl/grab/grabTypes';
import { unitHasActiveEvade } from '../targetLockTracking';
import { canHit, type HitRule } from '../../game/hitRule';

export interface ChargeNote {
	targetId: string;
	targetX: number;
	targetY: number;
	lungeStartX: number;
	lungeStartY: number;
	/** Fixed lunge direction (aim + jitter) from cast start; omitted in older saves. */
	chargeDirX?: number;
	chargeDirY?: number;
	/** World origin for the lunge segment; set on first tick after windup (live caster position). */
	lungeOriginX?: number;
	lungeOriginY?: number;
	hitTargetIds: string[];
	/** Set when a grab charge's grab lands (see `ChargeBehaviour.withGrab`). */
	grabbedUnitId?: string;
}

export interface ChargeAttackConfig {
	id: string;
	name: string;
	image: string;
	damage: number;
	windupTime: number;
	lungeDuration: number;
	cooldownDuration: number;
	baseMaxRange: number;
	aiMaxRange: number;
	capsuleRadiusMultiplier: number;
	knockbackTierOnBlock?: number;
	/** Active cast capsule tint; width is unused (preview thickness follows `capsuleRadiusMultiplier`). */
	preview: { color: number; width: number };
	effectType: string;
	effectDuration: number;
	tooltipText: string;
	requiredTags?: readonly UnitTag[];
	forbiddenTags?: readonly UnitTag[];
	maxUses?: number;
	recoverySeconds?: number | null;
	recoveries?: readonly AbilityRecoveryRule[];
	/** Ninjutsu pool config for this ability. Use `{ ignore: true }` for boss abilities that bypass the pool. */
	aiNinjutsu?: AbilityNinjutsuConfig;
	/**
	 * Fraction (0-1) of the windup tagged `'tracking'`: the lunge keeps re-aiming at its target unit during it
	 * (orange on the timeline), then holds its aim for the rest of the windup. Needs a unit to track (a unit
	 * target, or a pixel aim with `trackUnitId`, which AI orders set). Default 0 (aim fixed at cast start).
	 */
	trackingFraction?: number;
	/** Tag the whole windup `'juggernaut'` (hard-CC immune while winding up; see `isUnitInJuggernautWindow`). Default false. */
	juggernautWindup?: boolean;
	/** Grab the first enemy hit instead of damaging everything crossed (see `ChargeBehaviour.withGrab`). */
	grab?: GrabDef;
	/**
	 * Who the charge may hit (default hostile), passed to the charge via `ChargeBehaviour.withHitRule`. A Wild
	 * rule (`wildHitRule`) hits every unit except kin, on any team. Also filters `trackTarget: 'nearestInRange'`.
	 */
	hitRule?: HitRule;
	/** The lunge ends at the first unit it hits (`ChargeBehaviour.withStopOnFirstHit`). Default false. */
	stopOnFirstHit?: boolean;
	/** Seconds the charger stays where its lunge ended (an Active `'latch'` interval after the lunge). Default 0 (none). */
	latchSeconds?: number;
	/**
	 * Tethered chargers (`nodeTree` Stem): the lunge and the latch stretch the leash (`CastBehaviours.StretchLeash`,
	 * reach = `baseMaxRange + caster.radius`), then an Active `'reel'` interval of this length pulls the charger back
	 * inside its leash (`CastBehaviours.ReelToLeash`). Does nothing for an untethered charger. Default 0 (none).
	 */
	reelToLeashSeconds?: number;
	/**
	 * Who `'tracking'` windup ticks re-aim at. `'castTarget'` (default): the unit picked at cast start.
	 * `'nearestInRange'`: each tracking tick picks the nearest living, targetable unit within
	 * `getRange(caster).maxRange` that the charge may hit (`canHit` with `hitRule`, default hostile; never the
	 * caster itself), stores its id in `note.targetId`, and re-aims at it; with none in range it keeps the last aim.
	 */
	trackTarget?: 'castTarget' | 'nearestInRange';
	/**
	 * No AI aim jitter: the lunge goes straight at the last tracked point (where its aim locked, with
	 * `trackingFraction` < 1).
	 */
	preciseAim?: boolean;
	/**
	 * How the windup telegraph's timing rectangle grows (`ChargeTelegraphGrowth`). `'trackThenLength'` shows the
	 * aim locking in: the rectangle widens while the charge is still tracking (`trackingFraction`), then only
	 * lengthens until the lunge. Default `'length'`.
	 */
	telegraphGrowth?: ChargeTelegraphGrowth;
}

/** Interval id of the tracking part of a charge windup (`trackingFraction`). */
export const CHARGE_TRACKING_INTERVAL_ID = 'windup_tracking';
/** Interval id of the lunge (Active; carries the Charge behaviour). */
export const CHARGE_LUNGE_INTERVAL_ID = 'lunge';
/** Interval id of the latch after the lunge (`latchSeconds`; Active). */
export const CHARGE_LATCH_INTERVAL_ID = 'latch';
/** Interval id of the reel back inside the leash (`reelToLeashSeconds`; Active). */
export const CHARGE_REEL_INTERVAL_ID = 'reel';

export class ChargeAttack extends AbilityBase<ChargeNote> {
	readonly id: string;
	readonly name: string;
	readonly image: string;
	readonly resourceCost = null;
	readonly rechargeTurns = 0;
	readonly prefireTime: number;
	readonly abilityTimings: AbilityTimingInterval[];
	readonly targets: TargetDef[];
	readonly aiSettings: AbilityAISettings;
	readonly renderTargetingPreview: AbilityStatic['renderTargetingPreview'];
	readonly requiredTags?: readonly UnitTag[];
	readonly forbiddenTags?: readonly UnitTag[];
	readonly maxUses: number;
	readonly recoverySeconds?: number | null;
	readonly recoveries?: readonly AbilityRecoveryRule[];
	readonly interruptPolicy = { beforeCooldown: 'skipToCooldown' as const };

	private readonly config: ChargeAttackConfig;
	private readonly charge: ChargeBehaviour<ChargeNote>;
	/** End of windup interval (exclusive); same as lunge phase start. */
	private readonly windupEnd: number;
	/** Cast seconds the telegraph widens until (`telegraphGrowth: 'trackThenLength'`); 0 for plain length growth. */
	private readonly telegraphTrackingEnd: number;

	constructor(config: ChargeAttackConfig) {
		super();
		this.config = config;
		this.id = config.id;
		this.name = config.name;
		this.image = config.image;
		this.charge = this.buildChargeBehaviour();
		const w = config.windupTime;
		const l = config.lungeDuration;
		const cd = config.cooldownDuration;
		this.windupEnd = w;
		this.prefireTime = w + l;
		const trackEnd = w * Math.min(1, Math.max(0, config.trackingFraction ?? 0));
		const baseWindup: AbilityTimingInterval[] = trackEnd > 0
			? [
				{
					id: CHARGE_TRACKING_INTERVAL_ID,
					start: 0,
					end: trackEnd,
					abilityPhase: AbilityPhase.Windup,
					tags: ['tracking'] as const,
					doNotRefund: true,
				},
				...(trackEnd < w ? [{ id: 'windup', start: trackEnd, end: w, abilityPhase: AbilityPhase.Windup }] : []),
			]
			: [{ id: 'windup', start: 0, end: w, abilityPhase: AbilityPhase.Windup, doNotRefund: true }];
		const windup = config.juggernautWindup ? withJuggernautBeforeCooldown(baseWindup) : baseWindup;
		const latch = Math.max(0, config.latchSeconds ?? 0);
		const reel = Math.max(0, config.reelToLeashSeconds ?? 0);
		const lungeEnd = w + l;
		const latchEnd = lungeEnd + latch;
		const reelEnd = latchEnd + reel;
		// With a reel, the lunge and latch may stretch a Stem past its leash; the reel pulls the charger back.
		const stretch = (reachPx: number | ((caster: Unit) => number)): CastBehaviourEntry[] => (reel > 0
			? [{
				timingStart: 'start',
				timingEnd: 'end',
				behaviour: CastBehaviours.StretchLeash({
					reachPx: typeof reachPx === 'number' ? reachPx : (ctx) => reachPx(ctx.caster),
				}),
			}]
			: []);
		this.abilityTimings = [
			...windup,
			{
				id: CHARGE_LUNGE_INTERVAL_ID,
				start: w,
				end: lungeEnd,
				abilityPhase: AbilityPhase.Active,
				castBehaviours: [
					// Listed first so the stretch is in place before the lunge's first move.
					...stretch((caster) => config.baseMaxRange + caster.radius),
					{ timingStart: 'start', timingEnd: 'end', behaviour: this.charge },
				],
			},
			...(latch > 0
				? [{
					id: CHARGE_LATCH_INTERVAL_ID,
					start: lungeEnd,
					end: latchEnd,
					abilityPhase: AbilityPhase.Active,
					// Holds where the lunge ended: reach 0 keeps the stretch at least the current length.
					...(reel > 0 ? { castBehaviours: stretch(0) } : {}),
				}]
				: []),
			...(reel > 0
				? [{
					id: CHARGE_REEL_INTERVAL_ID,
					start: latchEnd,
					end: reelEnd,
					abilityPhase: AbilityPhase.Active,
					castBehaviours: [{ timingStart: 'start', timingEnd: 'end', behaviour: CastBehaviours.ReelToLeash() }] as CastBehaviourEntry[],
				}]
				: []),
			{ id: 'cooldown', start: reelEnd, end: reelEnd + cd, abilityPhase: AbilityPhase.Cooldown },
		];
		this.telegraphTrackingEnd = config.telegraphGrowth === 'trackThenLength'
			? trackingWindowEnd(this.abilityTimings)
			: 0;
		this.targets = [{ type: 'pixel', label: 'Charge direction' }] as TargetDef[];
		this.aiSettings = {
			minRange: 0,
			maxRange: config.aiMaxRange,
			...(config.aiNinjutsu ? { ninjutsu: config.aiNinjutsu } : {}),
		};
		this.renderTargetingPreview = createChargeCapsuleTargetPreview({
			getDashLength: (caster: Unit) => config.baseMaxRange + caster.radius,
			getCapsuleThickness: (caster: Unit) =>
				chargeCapsuleTelegraphWidth(caster.radius * config.capsuleRadiusMultiplier),
		});
		if (config.requiredTags) this.requiredTags = config.requiredTags;
		if (config.forbiddenTags) this.forbiddenTags = config.forbiddenTags;
		this.maxUses = config.maxUses ?? 1;
		if (config.recoverySeconds !== undefined) this.recoverySeconds = config.recoverySeconds;
		if (config.recoveries) this.recoveries = config.recoveries;
	}

	get cardDef(): CardDef {
		return { abilityId: this.config.id };
	}

	/** Lunge plus path damage (or a grab) over the lunge window; clears the note when the lunge ends. */
	private buildChargeBehaviour(): ChargeBehaviour<ChargeNote> {
		const config = this.config;
		const behaviour = CastBehaviours.Charge<ChargeNote>({
			maxRange: config.baseMaxRange,
			lungeDuration: config.lungeDuration,
			capsuleRadiusMultiplier: config.capsuleRadiusMultiplier,
			damage: config.damage,
			getNote: (ctx) => this.getChargeNote(ctx.caster, { castPayload: ctx.castPayload }),
		})
			.withBlockSource('approach')
			.withStopOnBlocked()
			.withClearNoteOnEnd()
			.withOnHit((unit, ctx) => {
				const eng = ctx.engine;
				const angleRad = (eng.generateRandomInteger(0, 359) * Math.PI) / 180;
				const radiusFactor = eng.generateRandomInteger(0, 100) / 100;
				const offsetR = unit.radius * 0.5 * radiusFactor;
				eng.addEffect(new Effect({
					x: unit.x + Math.cos(angleRad) * offsetR,
					y: unit.y + Math.sin(angleRad) * offsetR,
					duration: config.effectDuration,
					effectType: config.effectType,
					effectRadius: ctx.caster.radius * 2,
				}));
			});
		if (config.hitRule) behaviour.withHitRule(config.hitRule);
		if (config.stopOnFirstHit) behaviour.withStopOnFirstHit();
		return config.grab ? behaviour.withGrab(config.grab) : behaviour;
	}

	canStrike(caster: Unit, target: Unit): boolean {
		return this.charge.canStrike(caster, target);
	}

	/** Base damage per hit (before modifiers), including a grab's release damage; read by damage-per-round estimates. */
	getDamage(): number {
		return this.config.damage + (this.config.grab?.release.damage ?? 0);
	}

	/**
	 * `'tracking'` windup: re-aim the lunge at the tracked unit from the caster's current position. Stops
	 * following (aim holds) while the target is dodging, once it is gone, or when nothing is tracked. With
	 * `trackTarget: 'nearestInRange'` the tracked unit is re-picked every tick (see `findNearestHittableInRange`).
	 */
	onTrackingTick(engine: unknown, caster: Unit, active: ActiveAbility): void {
		const note = this.getChargeNote(caster, active);
		if (!note) return;
		const eng = engine as AbilityEngineContext;
		const target = this.config.trackTarget === 'nearestInRange'
			? this.findNearestHittableInRange(eng, caster)
			: this.findCastTarget(eng, note);
		if (!target) return;
		note.targetId = target.id;
		note.targetX = target.x;
		note.targetY = target.y;
		note.lungeStartX = caster.x;
		note.lungeStartY = caster.y;
		const { dirX, dirY } = computeLungeChargeDirection(
			caster, caster.x, caster.y, target.x, target.y, { jitter: !this.config.preciseAim },
		);
		note.chargeDirX = dirX;
		note.chargeDirY = dirY;
	}

	/** The unit picked at cast start, while it can still be followed (alive, targetable, not dodging). */
	private findCastTarget(eng: AbilityEngineContext, note: ChargeNote): Unit | null {
		if (!note.targetId) return null;
		const target = eng.getUnit(note.targetId);
		if (!target?.isAlive() || target.isUntargetable() || unitHasActiveEvade(target)) return null;
		return target;
	}

	/**
	 * Nearest living, targetable, non-dodging unit (centre distance) within `getRange(caster).maxRange` that the
	 * charge may hit under its `hitRule`; never the caster. Ties keep the first in `engine.units` order. Null when none.
	 */
	private findNearestHittableInRange(eng: AbilityEngineContext, caster: Unit): Unit | null {
		const maxRange = this.getRange(caster).maxRange;
		let best: Unit | null = null;
		let bestDist = Infinity;
		for (const unit of eng.units) {
			if (unit.id === caster.id) continue;
			if (!unit.isAlive() || unit.isUntargetable() || unitHasActiveEvade(unit)) continue;
			if (!canHit(this.config.hitRule, caster.teamId, unit)) continue;
			const dist = Math.hypot(unit.x - caster.x, unit.y - caster.y);
			if (dist > maxRange || !isBetterHitPick(unit, dist, best, bestDist)) continue;
			best = unit;
			bestDist = dist;
		}
		return best;
	}

	getTooltipText(gameState?: unknown): string[] {
		const base = this.getDamage();
		const template = this.config.tooltipText.includes('{{DAMAGE}}')
			? this.config.tooltipText
			: this.config.tooltipText.split(`{${base}}`).join('{{DAMAGE}}');
		return formatTooltipLegacyLines(
			[template],
			{ DAMAGE: { kind: 'damage', base } },
			resolveTooltipContext(gameState, { ability: { id: this.id } }),
		);
	}

	getRange(caster: Unit): { minRange: number; maxRange: number } {
		return { minRange: 0, maxRange: this.config.baseMaxRange + caster.radius };
	}

	beginActiveCast(engine: unknown, caster: Unit, targets: ResolvedTarget[], active: ActiveAbility): void {
		const eng = engine as AbilityEngineContext;
		const note = this.buildChargeNoteFromTargets(eng, caster, targets);
		if (note) {
			active.castPayload = note;
			this.setAbilityNote(caster, note);
		}
	}

	renderActivePreview(
		gr: IAbilityPreviewGraphics,
		caster: Unit,
		activeAbility: ActiveAbility,
		gameTime: number,
		engine?: ActivePreviewEngineContext,
	): void {
		const elapsed = getCastElapsedAt(activeAbility, gameTime);
		if (elapsed < 0 || elapsed >= this.prefireTime) return;

		const note = this.getChargeNote(caster, activeAbility);
		if (!note || note.grabbedUnitId !== undefined) return;

		let ux: number;
		let uy: number;
		if (note.chargeDirX !== undefined && note.chargeDirY !== undefined) {
			ux = note.chargeDirX;
			uy = note.chargeDirY;
		} else {
			const d = getDirectionFromTo(
				note.lungeStartX, note.lungeStartY, note.targetX, note.targetY,
			);
			if (d.dist === 0) return;
			ux = d.dirX;
			uy = d.dirY;
		}

		const inActiveFrames = elapsed > this.windupEnd;
		const pctDone = (elapsed - this.windupEnd) / (this.prefireTime - this.windupEnd);

		const lineLen =
			caster.radius + (this.config.baseMaxRange
			* (inActiveFrames ? (1 - pctDone) : 1));
		const ox = caster.x;
		const oy = caster.y;
		const endX = ox + ux * lineLen;
		const endY = oy + uy * lineLen;

		const capsuleWidth = chargeCapsuleTelegraphWidth(caster.radius * this.config.capsuleRadiusMultiplier);
		const c = sweepTelegraphColorForViewer(this.config.preview.color, note.hitTargetIds, engine);
		drawChargeCapsuleTimingTelegraph(
			gr,
			ox,
			oy,
			endX,
			endY,
			capsuleWidth,
			elapsed,
			this.windupEnd,
			c,
			{ trackingEnd: this.telegraphTrackingEnd },
		);
	}

	onAttackBlocked(engine: unknown, defender: Unit, attackInfo: AttackBlockedInfo): void {
		const tier = this.config.knockbackTierOnBlock;
		if (tier != null) {
			if (attackInfo.type !== 'charging' || !attackInfo.sourceUnitId) return;
			const eng = engine as {
				getUnit?(id: string): Unit | undefined;
				eventBus: unknown;
				gameTime?: number;
				roundNumber?: number;
				endBlockedCast?(unitId: string, abilityId: string): void;
			};
			const attacker = eng.getUnit?.(attackInfo.sourceUnitId);
			if (!attacker) return;
			tryApplyKnockbackByTier(
				attacker,
				tier,
				{ unitId: defender.id, abilityId: this.config.id },
				defender.x,
				defender.y,
				{
					gameTime: eng.gameTime ?? 0,
					roundNumber: eng.roundNumber ?? 1,
					eventBus: eng.eventBus,
				},
			);
			// The charge bounces off: it spends its cooldown, so the attacker cannot charge again at once.
			eng.endBlockedCast?.(attackInfo.sourceUnitId, this.config.id);
			attacker.clearAbilityNote();
		}
	}

	/** Prefer `active.castPayload`; fall back to unit ability note (older checkpoints). */
	private getChargeNote(caster: Unit, active?: Pick<ActiveAbility, 'castPayload'>): ChargeNote | null {
		const payload = active?.castPayload;
		if (payload && typeof payload === 'object' && 'lungeStartX' in payload) {
			return payload as ChargeNote;
		}
		return this.getAbilityNote(caster);
	}

	private buildChargeNoteFromTargets(
		eng: AbilityEngineContext,
		caster: Unit,
		targets: ResolvedTarget[],
	): ChargeNote | null {
		const aim = resolveChargeAimPoint(eng, targets);
		if (!aim) return null;

		const lungeStartX = caster.x;
		const lungeStartY = caster.y;
		const { dirX: chargeDirX, dirY: chargeDirY } = computeLungeChargeDirection(
			caster, lungeStartX, lungeStartY, aim.targetX, aim.targetY, { jitter: !this.config.preciseAim },
		);
		return {
			targetId: aim.targetId,
			targetX: aim.targetX,
			targetY: aim.targetY,
			lungeStartX,
			lungeStartY,
			chargeDirX,
			chargeDirY,
			hitTargetIds: [],
		};
	}
}

/**
 * Resolve ground (pixel) or legacy unit aim for charge templates. A pixel aim taken from a unit
 * (`trackUnitId`, set on AI orders) keeps that unit's id so follow-up dashes can re-aim at it.
 */
export function resolveChargeAimPoint(
	eng: AbilityEngineContext,
	targets: ResolvedTarget[],
): { targetId: string; targetX: number; targetY: number } | null {
	const targetDef = targets[0];
	if (targetDef?.type === 'pixel' && targetDef.position) {
		return {
			targetId: targetDef.trackUnitId ?? '',
			targetX: targetDef.position.x,
			targetY: targetDef.position.y,
		};
	}
	if (targetDef?.type === 'unit' && targetDef.unitId) {
		const targetUnit = eng.getUnit(targetDef.unitId);
		if (targetUnit?.isAlive()) {
			return {
				targetId: targetDef.unitId,
				targetX: targetUnit.x,
				targetY: targetUnit.y,
			};
		}
	}
	return null;
}
