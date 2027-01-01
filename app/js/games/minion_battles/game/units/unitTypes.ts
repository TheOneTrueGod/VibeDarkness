import type { RecoveryChargeType } from '../../abilities/abilityUses';
import type { CastBehaviourEntry } from '../../abilities/castBehaviourTypes';
import type { TimingTargetDef } from '../../abilities/timingTargetDef';
import type { ActiveAbility } from '../types';
import type { VisualEffectDef } from '../effects/visualEffectDef';
import type { TeamId } from '../teams';
import type { Unit } from './Unit';
import type { GridPush } from './gridBound';
import type { ItemRoundStartRecoveryCharge } from '../../character_defs/items/types';
import type { PathCell } from '../../terrain/pathCell';
import type { PassiveBonuses } from '../../../../researchTrees/types';

/**
 * What an ephemeral unit does when its `ephemeralDespawnAtGameTime` arrives (see `ephemeralExpiry.ts`):
 * - `'immediate'` — dies on time, even mid-cast (default).
 * - `'finishCast'` — a cast still in action (before its last non-cooldown window ends) runs to that point
 *   first; meanwhile the unit is **lingering**: it thinks no new casts and commands never pick it.
 */
export type EphemeralExpiryPolicy = 'immediate' | 'finishCast';

/**
 * AI behavior settings for enemy units: the distance band they keep from their target. Either bound
 * may be left out; see `unitAI/aiRangeBand.ts` for where the unit then stands.
 */
export interface AISettings {
    /** Minimum desired distance (px) to target. AI backs away if closer. Omit (or 0) for no minimum. */
    minRange?: number;
    /** Maximum desired distance (px) to target. AI approaches if farther. Omit to never approach. */
    maxRange?: number;
    /**
     * Gap (px) to keep between the unit's edge and the target's edge, whatever the size of either. The unit closes in
     * when farther and backs off when closer. Set it instead of `minRange` / `maxRange`, which it overrides.
     */
    edgeDistance?: number;
}

export type DamageModifier = { flatAmt: number; multiplier: number };

export interface UnitCombatSettings {
    damageModifier?: DamageModifier;
}

/** Movement state for a unit. */
export interface UnitMovement {
    /** Grid cells to traverse, each exactly 1 cell (cardinal or diagonal) from the previous. */
    path: PathCell[];
    /** ID of the unit being pursued (undefined for ground-move orders). */
    targetUnitId: string | undefined;
    /** Exact world-pixel destination for the final step (overrides jittered tile centre). */
    targetPixel?: { x: number; y: number };
    /** The gameTick when pathfinding was last computed. */
    pathfindingTick: number;
    /** navEpoch the path was planned/validated at; -1 forces re-validation. Optional until the PathfindingManager lands. */
    navEpoch?: number;
    /** Stop pursuing when within this distance of the target unit (overrides the default `radius + radius + MIN_FOLLOW_RADIUS`). */
    stopRange?: number;
}

/**
 * Durable walk destination. Survives `invalidateMovementPath` (knockback, nudge, wall recovery);
 * cleared by `clearMovement`, empty `setMovement`, arrival at the destination, or a cast that moves its
 * own caster when the walk was ordered before that cast (`endWalkQueuedBeforeCast`).
 */
export interface UnitWalkIntent {
    dest: { col: number; row: number };
    /**
     * Tick this destination was first ordered for: the tick its order takes effect (the batch tick while paused
     * for orders, `OrderManager.getOrderEffectTick`), so it compares cleanly with `ActiveAbility.castTick`.
     * Re-sending the same destination (the order UI
     * re-attaches the standing walk to every order) keeps the original tick. Absent on AI-managed goals and
     * on intents from legacy checkpoints.
     */
    issuedTick?: number;
    targetUnitId?: string;
    targetPixel?: { x: number; y: number };
    /** Stop pursuing when within this distance of the target unit (overrides the default `radius + radius + MIN_FOLLOW_RADIUS`). */
    stopRange?: number;
    /** True when the goal was set through `setWalkGoal` (the PathfindingManager owns the path and keeps a chase goal on its target). Absent for intents derived from an explicit path. */
    managed?: boolean;
    /** Times the unit's walking speed while it walks to this goal. Default 1. Only on goals set through `setWalkGoal`. */
    pace?: number;
}

/** Walk goal for {@link Unit.setWalkGoal}. */
export type UnitWalkGoal =
    | { kind: 'unit'; unitId: string; col: number; row: number; stopRange?: number }   // col/row = the target's current cell
    | { kind: 'cell'; col: number; row: number; targetPixel?: { x: number; y: number }; pace?: number };

/** Source of knockback (for callbacks). Serializable. */
export interface KnockbackSource {
    /** Unit ID that applied the knockback. */
    unitId: string;
    /** Ability ID used. */
    abilityId: string;
}

/** Knockback state on a unit. Serializable. */
export interface KnockbackState {
    /** Direction and magnitude (px) of the knockback. */
    knockbackVector: { x: number; y: number };
    /** Time (seconds) the unit is in the air and cannot move; full vector applied. */
    knockbackAirTime: number;
    /** Time (seconds) after air during which half the vector is applied (slide). */
    knockbackSlideTime: number;
    /** Who applied the knockback (for callbacks). */
    knockbackSource: KnockbackSource;
    /** Time (seconds) this knockback has been active. */
    knockbackElapsed: number;
    /** When true, terrain collision is bypassed so the unit can travel through walls. */
    passThroughTerrain?: boolean;
    /** When true, sweep movement against other living units and emit collision events. */
    collideWithUnits?: boolean;
    /** When true, reflect knockback off blocking terrain instead of halting. */
    bounceOffTerrain?: boolean;
    /**
     * Fraction of total knockback displacement (air + slide) before unit–unit collision
     * activates. Terrain collision is unaffected. Omitted or 0 = check from first tick.
     */
    unitCollisionStartFraction?: number;
    /**
     * When true, the unit has combat iFrames while airborne (until the air phase ends and it lands);
     * the slide after landing is hittable again. Used by grab release throws.
     */
    iFramesWhileAirborne?: boolean;
    /** The push in whole squares, on a grid-bound unit (`gridBound.ts`); set on its first tick. */
    gridPush?: GridPush;
}

/** Parameters for applying knockback to a unit. */
export interface ApplyKnockbackParams {
    knockbackVector: { x: number; y: number };
    knockbackAirTime: number;
    knockbackSlideTime: number;
    knockbackSource: KnockbackSource;
    /** When true, terrain collision is bypassed so the unit can travel through walls. */
    passThroughTerrain?: boolean;
    /** When true, sweep movement against other living units and emit collision events. */
    collideWithUnits?: boolean;
    /** When true, reflect knockback off blocking terrain instead of halting. */
    bounceOffTerrain?: boolean;
    /**
     * Fraction of total knockback displacement (air + slide) before unit–unit collision
     * activates. Terrain collision is unaffected. Omitted or 0 = check from first tick.
     */
    unitCollisionStartFraction?: number;
    /**
     * When true, the unit has combat iFrames while airborne (until the air phase ends and it lands);
     * the slide after landing is hittable again. Used by grab release throws.
     */
    iFramesWhileAirborne?: boolean;
}

/** Non-interrupting nudge state on a unit. Serializable. */
export interface NudgeState {
    /** Total displacement vector (px) applied linearly over nudgeDuration. */
    nudgeVector: { x: number; y: number };
    /** Time (seconds) over which the full vector is applied. */
    nudgeDuration: number;
    /** Time (seconds) this nudge has been active. */
    nudgeElapsed: number;
}

export interface UnitAbilityRuntimeState {
    currentUses: number;
    maxUses: number;
    recoveryChargesByType: Partial<Record<RecoveryChargeType, number>>;
    /** World seconds counted toward the next recovered use (`tickAbilityRecovery`). 0 or unset at max uses. */
    recoveryElapsed?: number;
    /** False when this ability is hidden by the swap network (not shown in UI, not usable). Defaults to true. */
    active: boolean;
    /** The ability ID this ability pushed aside when it activated. Null when not currently swapped in. */
    replacedAbilityId: string | null;
    /** Round the passive fire counter belongs to. Set only when the passive has `maxPerRound`. */
    passiveFiresRound?: number;
    /** Times this ability's passive has fired during `passiveFiresRound`. */
    passiveFires?: number;
}

/** Constructor config for {@link Unit}. */
export interface UnitConfig {
    id?: string;
    x: number;
    y: number;
    hp: number;
    maxHp?: number;
    speed: number;
    teamId: TeamId;
    ownerId: string;
    characterId: string;
    portraitId?: string;
    name: string;
    abilities?: string[];
    aiSettings?: AISettings | null;
    /** UnitAITree ID for AI. Default 'default'. */
    unitAITreeId?: string;
    /** Explicit radius override. When omitted, radius resolves from the unit def's size (portrait for players). */
    radius?: number;
    /** Stamina stat. */
    stamina?: number;
    /** Optional per-unit combat tuning values. */
    combatSettings?: UnitCombatSettings;
    /** Aggregated passive research bonuses (computed at mission start). */
    passiveBonuses?: PassiveBonuses;
    /** Item passives: recovery charges granted at every round start (copied from equipped items). */
    roundStartRecoveryCharges?: ItemRoundStartRecoveryCharge[];
    ephemeralDespawnAtGameTime?: number | null;
    /** What happens at `ephemeralDespawnAtGameTime` (default `'immediate'`). */
    ephemeralExpiryPolicy?: EphemeralExpiryPolicy;
    /** Number of units in this stack (default 1). */
    stackSize?: number;
}

/** Active sustained CastBehaviour record keyed by `${intervalId}_${behaviourIdx}`. Runtime-only. */
/**
 * Key of a cast behaviour's record on its unit. It names the ability, so two casts that run at once (a boss swinging
 * his keys during a slam) keep their records apart even when their windows share an id.
 */
export function castBehaviourRecordKey(abilityId: string, behaviourKey: string): string {
    return `${abilityId}:${behaviourKey}`;
}

export interface ActiveCastBehaviourRecord {
    /** `${intervalId}_${behaviourIdx}`: the entry's key within its own cast (`castBehaviourPayloads`). Default the record's key. */
    behaviourKey?: string;
    entry: CastBehaviourEntry;
    intervalStart: number;
    intervalEnd: number;
    caster: Unit;
    active: ActiveAbility;
    /** targetDef from the parent timing interval, for resolving targetsByLabel. */
    targetDef?: TimingTargetDef;
    /** Visual effects to fire at the first tick for instant abilities that don't launch a projectile. */
    onProjectileHit?: VisualEffectDef[];
    /** When true, fire onProjectileHit at the first sustained tick (instant abilities). */
    fireOnHitAtFirstTick?: boolean;
    /**
     * True once the window has had its first tick. Records rebuilt after a snapshot restore are
     * mid-window, so they start true. The interval-exit tick reads it: a window that has not had its
     * first tick yet (it entered and exited on one tick) gets `isFirstTick` there.
     */
    firstTickDone?: boolean;
}
