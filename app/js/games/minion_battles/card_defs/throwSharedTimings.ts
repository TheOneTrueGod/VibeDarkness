/**
 * Shared throw-family timings, More Rock dual-throw pattern, and thrown-weapon research helpers.
 * Used by Throw Rock, Throw Charged Rock, Throw Knife, Blood Shard and Ice Shards (two throws at
 * `QUICK_THROW_PROFILE` pace via `dualThrowPacing`).
 */

import { AbilityState, type AbilityRecoveryRule, type AbilityStateEntry } from '../abilities/Ability';
import { AbilityPhase, type AbilityTimingInterval } from '../abilities/abilityTimings';
import { WINDUP_MOVEMENT_MULTIPLIERS } from '../abilities/windupMovement';
import { hasResearchNode } from '../abilities/abilityModifierHelpers';
import type { AbilityEngineContext } from '../abilities/AbilityEngineContext';
import type { CastBehaviour, CastBehaviourEntry } from '../abilities/castBehaviourTypes';
import { withEntombedWallConditionalCancelAndLinger } from '../abilities/entombed/entombedWallCancel';
import type { TargetDef } from '../abilities/targeting';
import type { SelectTargetDef } from '../abilities/timingTargetDef';
import { nullHitbox, type HitboxSpec } from '../hitboxes';
import type { ActiveAbility } from '../game/types';
import type { Unit } from '../game/units/Unit';
import type { VisualEffectDef } from '../game/effects/visualEffectDef';
import { NODE_MORE_POWER, NODE_MORE_ROCK, WEAPONS_TREE_ID } from '../../../researchTrees/trees/weaponTreeIds';
import type { SpriteProjectileConfig } from '../game/projectiles/projectile_defs/types';
import { THROW_PROJECTILE_SPEED, THROW_RANGE } from './throwNumbers';

export { THROW_PROJECTILE_SPEED, THROW_RANGE };

const ROCK_SPIN_F1_URL = new URL('../assets/projectiles/rock_spin_f1.svg', import.meta.url).href;
const ROCK_SPIN_F2_URL = new URL('../assets/projectiles/rock_spin_f2.svg', import.meta.url).href;
const ROCK_SPIN_F3_URL = new URL('../assets/projectiles/rock_spin_f3.svg', import.meta.url).href;
const ROCK_SPIN_F4_URL = new URL('../assets/projectiles/rock_spin_f4.svg', import.meta.url).href;
/** Pixi scale for the spinning rock projectile sprite (1.0 = native 64px asset size). */
const ROCK_PROJECTILE_SCALE = 0.25;

/** Shared by Throw Rock and anything that fires the same spinning rock (Armory turrets). */
export const THROW_ROCK_SPRITE_CONFIG: SpriteProjectileConfig = {
    sprite: {
        fps: 8,
        scale: ROCK_PROJECTILE_SCALE,
        frameFiles: [ROCK_SPIN_F1_URL, ROCK_SPIN_F2_URL, ROCK_SPIN_F3_URL, ROCK_SPIN_F4_URL],
    },
    loop: true,
    trail: { effectType: 'BulletTrail' },
    animations: [{ type: 'rotation', mode: 'constant', degreesPerSecond: 180 }],
};

/** One timeline cell for the More Rock dual-throw pattern (14 × slice = 1.4s total). */
export const MORE_ROCK_TIME_SLICE = 0.1;
export const MORE_ROCK_FIRST_THROW = 6 * MORE_ROCK_TIME_SLICE;
export const MORE_ROCK_SECOND_THROW = 10 * MORE_ROCK_TIME_SLICE;
export const MORE_ROCK_COOLDOWN_START = 11 * MORE_ROCK_TIME_SLICE;
export const MORE_ROCK_TOTAL_DURATION = 14 * MORE_ROCK_TIME_SLICE;

export const BASE_THROW_WINDUP_END = 0.3;
export const BASE_THROW_ACTIVE_END = 0.4;
export const BASE_THROW_COOLDOWN_END = 1.6;
export const BASE_MOVEMENT_PENALTY_UNTIL = 0.6;
/** Speed multiplier while a throw is winding up / recovering: the `heavy` windup preset. */
export const BASE_THROW_MOVEMENT_PENALTY = WINDUP_MOVEMENT_MULTIPLIERS.heavy;

/**
 * Data-driven throw timeline + movement penalty. Throws never stop movement; instead the
 * caster is slowed to `windupMovementPenalty` during the windup and to `movementPenalty`
 * until `movementPenaltyUntil`. Presets below; new throw families add their own preset.
 */
export interface ThrowTimingProfile {
    windupEnd: number;
    activeEnd: number;
    cooldownEnd: number;
    /** Seconds after cast start until the post-windup slow ends. */
    movementPenaltyUntil: number;
    /** Speed multiplier during the windup (lower = slower). */
    windupMovementPenalty: number;
    /** Speed multiplier after the windup until `movementPenaltyUntil`. */
    movementPenalty: number;
    /** Ability `prefireTime` (tracking cutoff) - matches `windupEnd`. */
    prefireTime: number;
}

/** Default throw (Throw Knife): uniform 30% speed until 0.6s. */
export const BASE_THROW_PROFILE: ThrowTimingProfile = {
    windupEnd: BASE_THROW_WINDUP_END,
    activeEnd: BASE_THROW_ACTIVE_END,
    cooldownEnd: BASE_THROW_COOLDOWN_END,
    movementPenaltyUntil: BASE_MOVEMENT_PENALTY_UNTIL,
    windupMovementPenalty: BASE_THROW_MOVEMENT_PENALTY,
    movementPenalty: BASE_THROW_MOVEMENT_PENALTY,
    prefireTime: BASE_THROW_WINDUP_END,
};

/** Rock throws take 20% longer to wind up than the base throw. */
export const ROCK_THROW_WINDUP_SCALE = 1.2;
const ROCK_THROW_WINDUP_EXTRA = BASE_THROW_WINDUP_END * (ROCK_THROW_WINDUP_SCALE - 1);

/**
 * Rock throws (Throw Rock, Earth Core Throw Rock, Throw Charged Rock): windup is 20% longer
 * (0.3s -> 0.36s, rest of the timeline shifted) and the slow is the `light` windup preset
 * (75% speed) instead of `heavy`. Movement is never stopped outright.
 */
export const ROCK_THROW_MOVEMENT_PENALTY = WINDUP_MOVEMENT_MULTIPLIERS.light;

/** Throw Rock and Throw Charged Rock recover 2 uses each round (not a full refill). */
export const ROCK_THROW_ROUND_RECOVERIES: AbilityRecoveryRule[] = [
    { chargeType: 'roundCharge', chargesPerRecovery: 1, usesRecovered: 2 },
];

export const ROCK_THROW_PROFILE: ThrowTimingProfile = {
    windupEnd: BASE_THROW_WINDUP_END + ROCK_THROW_WINDUP_EXTRA,
    activeEnd: BASE_THROW_ACTIVE_END + ROCK_THROW_WINDUP_EXTRA,
    cooldownEnd: BASE_THROW_COOLDOWN_END + ROCK_THROW_WINDUP_EXTRA,
    movementPenaltyUntil: BASE_MOVEMENT_PENALTY_UNTIL + ROCK_THROW_WINDUP_EXTRA,
    windupMovementPenalty: ROCK_THROW_MOVEMENT_PENALTY,
    movementPenalty: ROCK_THROW_MOVEMENT_PENALTY,
    prefireTime: BASE_THROW_WINDUP_END + ROCK_THROW_WINDUP_EXTRA,
};

/** Quick throws take a third less windup than the base throw and recover sooner. */
export const QUICK_THROW_WINDUP_SCALE = 2 / 3;
const QUICK_THROW_WINDUP_SAVED = BASE_THROW_WINDUP_END * (1 - QUICK_THROW_WINDUP_SCALE);
/** Extra recovery trimmed off quick throws on top of the shorter windup. */
const QUICK_THROW_COOLDOWN_TRIM = 0.3;

/**
 * Quick throws (Blood Shard): a flick rather than a wind-up throw. Windup 0.3s -> 0.2s with the
 * rest of the timeline shifted earlier, a shorter recovery, and the standard 30% slow.
 */
export const QUICK_THROW_PROFILE: ThrowTimingProfile = {
    windupEnd: BASE_THROW_WINDUP_END - QUICK_THROW_WINDUP_SAVED,
    activeEnd: BASE_THROW_ACTIVE_END - QUICK_THROW_WINDUP_SAVED,
    cooldownEnd: BASE_THROW_COOLDOWN_END - QUICK_THROW_WINDUP_SAVED - QUICK_THROW_COOLDOWN_TRIM,
    movementPenaltyUntil: BASE_MOVEMENT_PENALTY_UNTIL - QUICK_THROW_WINDUP_SAVED,
    windupMovementPenalty: BASE_THROW_MOVEMENT_PENALTY,
    movementPenalty: BASE_THROW_MOVEMENT_PENALTY,
    prefireTime: BASE_THROW_WINDUP_END - QUICK_THROW_WINDUP_SAVED,
};

export const ONE_PIXEL_TARGET: TargetDef[] = [{ type: 'pixel', label: 'Target location' }];
export const TWO_PIXEL_TARGETS: TargetDef[] = [
    { type: 'pixel', label: 'Target location' },
    { type: 'pixel', label: 'Second target (More Rock)' },
];

export type ThrowCastPayload = {
    movementPenaltyUntil: number;
    /** Optional heavier slow while winding up (until `windupPenaltyUntil`). */
    windupPenaltyUntil?: number;
    windupMovementPenalty?: number;
    movementPenalty?: number;
};

export interface EntombedTimingOpts {
    cancelIntervalId: string;
    cooldownIntervalId: string;
    lingerIdPrefix?: string;
}

export function getCrystalRocksResearch(
    engine: AbilityEngineContext | undefined,
    caster?: Unit,
): Set<string> {
    const ownerId = caster?.ownerId
        ?? (engine as AbilityEngineContext & { localPlayerId?: string } | undefined)?.localPlayerId
        ?? '';
    if (ownerId && engine?.getPlayerResearchNodes) {
        return new Set(engine.getPlayerResearchNodes(ownerId, WEAPONS_TREE_ID));
    }
    // Research hover passes a snapshot bag instead of a battle engine.
    const trees = (engine as { researchTrees?: Record<string, readonly string[] | undefined> } | undefined)?.researchTrees;
    if (!trees) return new Set<string>();
    return new Set(trees[WEAPONS_TREE_ID] ?? []);
}

export function hasMoreRockResearch(research: Set<string>): boolean {
    return research.has(NODE_MORE_ROCK);
}

export function hasMorePowerResearch(research: Set<string>): boolean {
    return research.has(NODE_MORE_POWER);
}

export function hasResearchNodeInCrystalRocks(
    engine: AbilityEngineContext | undefined,
    caster: Unit | undefined,
    nodeId: string,
): boolean {
    return hasResearchNode(engine, caster, WEAPONS_TREE_ID, nodeId);
}

/** One-shot projectile launch at the start of an Active interval. */
export function throwLaunchAtWindowStart(
    behaviour: CastBehaviour,
    targetIndex = 0,
): CastBehaviourEntry[] {
    return [{ timingStart: 'start', targetIndex, behaviour }];
}

export interface BuildThrowBaseTimingsOpts {
    /** Timeline preset; explicit `windupEnd`/`activeEnd`/`cooldownEnd` override it. */
    profile?: ThrowTimingProfile;
    windupEnd?: number;
    activeEnd?: number;
    cooldownEnd?: number;
    windupLabel?: string;
    activeLabel?: string;
    cooldownLabel?: string;
    launchBehaviour?: CastBehaviour;
    /** Extra one-shot behaviours when the windup starts (e.g. a windup VFX). */
    windupBehaviours?: CastBehaviour[];
    /** Extra one-shot behaviours at the release frame alongside the launch (e.g. paying an HP cost). */
    releaseBehaviours?: CastBehaviour[];
    /** Visual effects at the projectile's hit / expiry point. */
    onProjectileHit?: VisualEffectDef[];
    entombed?: EntombedTimingOpts;
    /** Override the select hitbox (default `nullHitbox`). */
    selectHitbox?: HitboxSpec;
    /** Select filter (default `'any'`). */
    selectFilter?: SelectTargetDef['filter'];
    lockOnMode?: SelectTargetDef['lockOnMode'];
}

function throwSelectTargetDef(
    label: string,
    opts: Pick<BuildThrowBaseTimingsOpts, 'selectHitbox' | 'selectFilter' | 'lockOnMode'>,
): SelectTargetDef {
    return {
        kind: 'select',
        label,
        hitbox: opts.selectHitbox ?? nullHitbox,
        filter: opts.selectFilter ?? 'any',
        allowMiss: true,
        ...(opts.lockOnMode ? { lockOnMode: opts.lockOnMode } : {}),
    };
}

export function buildThrowBaseTimings(opts: BuildThrowBaseTimingsOpts = {}): AbilityTimingInterval[] {
    const profile = opts.profile ?? BASE_THROW_PROFILE;
    const windupEnd = opts.windupEnd ?? profile.windupEnd;
    const activeEnd = opts.activeEnd ?? profile.activeEnd;
    const cooldownEnd = opts.cooldownEnd ?? profile.cooldownEnd;
    const launch = opts.launchBehaviour;
    const windupEntries: CastBehaviourEntry[] = (opts.windupBehaviours ?? [])
        .map((behaviour): CastBehaviourEntry => ({ timingStart: 'start', behaviour }));
    const releaseEntries: CastBehaviourEntry[] = [
        ...(launch ? throwLaunchAtWindowStart(launch, 0) : []),
        ...(opts.releaseBehaviours ?? []).map((behaviour): CastBehaviourEntry => ({ timingStart: 'start', behaviour })),
    ];

    const raw: AbilityTimingInterval[] = [
        {
            id: 'windup',
            start: 0,
            end: windupEnd,
            abilityPhase: AbilityPhase.Windup,
            timelineLabel: opts.windupLabel ?? 'Startup',
            timelineDescription: 'Winding up to throw.',
            ...(windupEntries.length > 0 ? { castBehaviours: windupEntries } : {}),
        },
        {
            id: 'active',
            start: windupEnd,
            end: activeEnd,
            abilityPhase: AbilityPhase.Active,
            doNotRefund: true,
            timelineLabel: opts.activeLabel ?? 'Active',
            timelineDescription: 'Release frame — projectile is thrown.',
            // Picked right before the throw (same as More Rock), not up front at cast start.
            targetDef: { ...throwSelectTargetDef('Target location', opts), pickAtEntry: true },
            ...(releaseEntries.length > 0 ? { castBehaviours: releaseEntries } : {}),
            ...(opts.onProjectileHit ? { onProjectileHit: opts.onProjectileHit } : {}),
        },
        {
            id: 'cooldown',
            start: activeEnd,
            end: cooldownEnd,
            abilityPhase: AbilityPhase.Cooldown,
            timelineLabel: opts.cooldownLabel ?? 'Cooldown',
            timelineDescription: 'Recovering after the throw.',
        },
    ];

    // Combo (research grant) is applied generically by `resolveAbilityTimingEntries`.
    if (opts.entombed) return withEntombedWallConditionalCancelAndLinger(raw, opts.entombed);
    return raw;
}

/**
 * When each part of a two-throw cast happens (seconds from cast start). `MORE_ROCK_PACING` is the
 * More Rock timeline; `dualThrowPacing(profile)` derives one from a single-throw profile.
 */
export interface DualThrowPacing {
    firstThrow: number;
    /** Length of each release frame. */
    slice: number;
    secondThrow: number;
    cooldownStart: number;
    totalDuration: number;
    /** The windup slow lasts until `firstThrow`; the standard slow until this. */
    movementPenaltyUntil: number;
}

export const MORE_ROCK_PACING: DualThrowPacing = {
    firstThrow: MORE_ROCK_FIRST_THROW,
    slice: MORE_ROCK_TIME_SLICE,
    secondThrow: MORE_ROCK_SECOND_THROW,
    cooldownStart: MORE_ROCK_COOLDOWN_START,
    totalDuration: MORE_ROCK_TOTAL_DURATION,
    movementPenaltyUntil: MORE_ROCK_SECOND_THROW,
};

/**
 * Two throws at a single-throw profile's pace: the first releases at `windupEnd`, the second after
 * another windup of the same length, then the profile's own recovery (shifted by the extra throw).
 * `QUICK_THROW_PROFILE` gives throws at 0.2 s and 0.5 s and a 1.5 s cast.
 */
export function dualThrowPacing(profile: ThrowTimingProfile): DualThrowPacing {
    const slice = profile.activeEnd - profile.windupEnd;
    const secondThrow = profile.activeEnd + profile.windupEnd;
    const extra = secondThrow - profile.windupEnd;
    return {
        firstThrow: profile.windupEnd,
        slice,
        secondThrow,
        cooldownStart: secondThrow + slice,
        totalDuration: profile.cooldownEnd + extra,
        movementPenaltyUntil: profile.movementPenaltyUntil + extra,
    };
}

export interface BuildMoreRockTimingsOpts {
    launchBehaviour: CastBehaviour;
    /** Timeline; default `MORE_ROCK_PACING`. */
    pacing?: DualThrowPacing;
    /** Extra one-shot behaviours when the first windup starts (e.g. a windup VFX). */
    windupBehaviours?: CastBehaviour[];
    /** Extra one-shot behaviours at each release, aimed at that throw's target (e.g. a second launch). */
    releaseBehaviours?: CastBehaviour[];
    /** Visual effects at each projectile's hit / expiry point. */
    onProjectileHit?: VisualEffectDef[];
    /** Label of the second pick (default `'Second target (More Rock)'`). */
    secondTargetLabel?: string;
    entombed?: EntombedTimingOpts;
    selectHitbox?: HitboxSpec;
    selectFilter?: SelectTargetDef['filter'];
    lockOnMode?: SelectTargetDef['lockOnMode'];
}

/** Timeline: windup / throw / short windup / throw / cooldown (`::::::=:::=...`). */
export function buildMoreRockTimings(opts: BuildMoreRockTimingsOpts): AbilityTimingInterval[] {
    const { launchBehaviour, entombed } = opts;
    const pacing = opts.pacing ?? MORE_ROCK_PACING;
    const selectOpts = {
        selectHitbox: opts.selectHitbox,
        selectFilter: opts.selectFilter,
        lockOnMode: opts.lockOnMode,
    };
    const windupEntries: CastBehaviourEntry[] = (opts.windupBehaviours ?? [])
        .map((behaviour): CastBehaviourEntry => ({ timingStart: 'start', behaviour }));
    const releaseEntries = (targetIndex: number): CastBehaviourEntry[] => [
        ...throwLaunchAtWindowStart(launchBehaviour, targetIndex),
        ...(opts.releaseBehaviours ?? [])
            .map((behaviour): CastBehaviourEntry => ({ timingStart: 'start', targetIndex, behaviour })),
    ];
    const onHit = opts.onProjectileHit ? { onProjectileHit: opts.onProjectileHit } : {};
    const raw: AbilityTimingInterval[] = [
        {
            id: 'windup_1',
            start: 0,
            end: pacing.firstThrow,
            abilityPhase: AbilityPhase.Windup,
            timelineLabel: 'Startup',
            timelineDescription: 'Winding up for the first throw.',
            ...(windupEntries.length > 0 ? { castBehaviours: windupEntries } : {}),
        },
        {
            id: 'active_1',
            start: pacing.firstThrow,
            end: pacing.firstThrow + pacing.slice,
            abilityPhase: AbilityPhase.Active,
            doNotRefund: true,
            timelineLabel: 'First throw',
            timelineDescription: 'First projectile is in flight.',
            // Picked right before the throw, like the second target, not up front at cast start.
            targetDef: { ...throwSelectTargetDef('Target location', selectOpts), pickAtEntry: true },
            castBehaviours: releaseEntries(0),
            ...onHit,
        },
        {
            id: 'windup_2',
            start: pacing.firstThrow + pacing.slice,
            end: pacing.secondThrow,
            abilityPhase: AbilityPhase.Windup,
            timelineLabel: 'Quick windup',
            timelineDescription: 'Brief pause before the second throw.',
        },
        {
            id: 'active_2',
            start: pacing.secondThrow,
            end: pacing.secondThrow + pacing.slice,
            abilityPhase: AbilityPhase.Active,
            timelineLabel: 'Second throw',
            timelineDescription: 'Second projectile is in flight.',
            targetDef: throwSelectTargetDef(opts.secondTargetLabel ?? 'Second target (More Rock)', selectOpts),
            castBehaviours: releaseEntries(1),
            ...onHit,
        },
        {
            id: 'cooldown',
            start: pacing.cooldownStart,
            end: pacing.totalDuration,
            abilityPhase: AbilityPhase.Cooldown,
            timelineLabel: 'Cooldown',
            timelineDescription: 'Recovering after both throws.',
        },
    ];

    if (entombed) return withEntombedWallConditionalCancelAndLinger(raw, entombed);
    return raw;
}

export function beginThrowCastPayload(
    hasMoreRock: boolean,
    profile: ThrowTimingProfile = BASE_THROW_PROFILE,
): ThrowCastPayload {
    return {
        movementPenaltyUntil: hasMoreRock ? MORE_ROCK_SECOND_THROW : profile.movementPenaltyUntil,
        windupPenaltyUntil: hasMoreRock ? MORE_ROCK_FIRST_THROW : profile.windupEnd,
        windupMovementPenalty: profile.windupMovementPenalty,
        movementPenalty: profile.movementPenalty,
    };
}

function penaltyEntry(amount: number): AbilityStateEntry[] {
    return [{ state: AbilityState.MOVEMENT_PENALTY, data: { amount } }];
}

/**
 * Movement-penalty states for a live throw. Reads the per-cast payload set in `beginActiveCast`;
 * with no payload (cast not begun through the engine) it falls back to `profile`.
 */
export function throwMovementPenaltyStatesForActive(
    currentTime: number,
    active: ActiveAbility,
    profile: ThrowTimingProfile = BASE_THROW_PROFILE,
): AbilityStateEntry[] {
    const payload = active.castPayload as ThrowCastPayload | undefined;
    if (!payload) return throwMovementPenaltyStates(currentTime, profile);
    const until = payload.movementPenaltyUntil ?? profile.movementPenaltyUntil;
    const amount = payload.movementPenalty ?? profile.movementPenalty;
    if (
        payload.windupPenaltyUntil !== undefined
        && payload.windupMovementPenalty !== undefined
        && currentTime < payload.windupPenaltyUntil
    ) {
        return penaltyEntry(payload.windupMovementPenalty);
    }
    if (currentTime < until) return penaltyEntry(amount);
    return [];
}

/** Movement-penalty states for a throw at `currentTime` under `profile` (no per-cast payload). */
export function throwMovementPenaltyStates(
    currentTime: number,
    profile: ThrowTimingProfile = BASE_THROW_PROFILE,
): AbilityStateEntry[] {
    if (currentTime < profile.windupEnd) return penaltyEntry(profile.windupMovementPenalty);
    if (currentTime < profile.movementPenaltyUntil) return penaltyEntry(profile.movementPenalty);
    return [];
}

/** Movement-penalty states for a two-throw cast that always throws twice (no per-cast payload). */
export function dualThrowMovementPenaltyStates(
    currentTime: number,
    pacing: DualThrowPacing,
    profile: ThrowTimingProfile = BASE_THROW_PROFILE,
): AbilityStateEntry[] {
    if (currentTime < pacing.firstThrow) return penaltyEntry(profile.windupMovementPenalty);
    if (currentTime < pacing.movementPenaltyUntil) return penaltyEntry(profile.movementPenalty);
    return [];
}
