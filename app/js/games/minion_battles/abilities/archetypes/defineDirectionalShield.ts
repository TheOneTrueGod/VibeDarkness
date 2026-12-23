/**
 * defineDirectionalShield — archetype factory for directional blocking abilities.
 *
 * Produces a full `AbilityStatic` from a compact config object, eliminating the
 * repeated wiring of createDirectionalBlockingArc + createShieldActivePreview +
 * createMovementPenaltyStates + createArcTargetPreview that every shield duplicates.
 *
 * Capabilities:
 *  - Auto-generates timing intervals (optional windup / active-block / optional cooldown) from durations.
 *  - Wires getBlockingArc, renderActivePreview, renderTargetingPreview, getAbilityStates
 *    declaratively from config.
 *  - Optional `blockBehaviour` on the block window and a `beginActiveCast` hook.
 *  - Forwards abilityEvents, customEffectHandlers, and all standard AbilityStatic meta.
 *  - Defaults: movementPenalty=0.1, arcDeg=120, innerOffset=5, thicknessPx=10,
 *    fillAlpha=0.9, strokeAlpha=0.9, minRange=10, maxRange=300.
 *  - Colours: omitted `fillColor` / `strokeColor` take the ability's two-tone theme
 *    (fill = primary, stroke = secondary); otherwise the shield helpers' own defaults.
 */

import type { AbilityAISettings, AbilityRecoveryRule, AbilityStatic, AttackBlockedInfo } from '../Ability';
import type { Unit } from '../../game/units/Unit';
import { Effect } from '../../game/effects/Effect';
import { AbilityPhase } from '../abilityTimings';
import type { WindupMovementPreset } from '../windupMovement';
import type { AbilityTimingInterval } from '../abilityTimings';
import type { CastBehaviour, CastBehaviourEntry } from '../castBehaviourTypes';
import { createArcTargetPreview } from '../previewHelpers';
import { nullHitbox } from '../../hitboxes';
import {
    createDirectionalBlockingArc,
    createMovementPenaltyStates,
    createShieldActivePreview,
    DIRECTIONAL_SHIELD_AIM_RANGE,
    DIRECTIONAL_SHIELD_MOVEMENT_PENALTY,
    STANDARD_SHIELD_ARC_DEGREES,
    STANDARD_SHIELD_INNER_OFFSET,
    STANDARD_SHIELD_THICKNESS_PX,
} from '../shieldHelpers';
import { getTwoToneAbilityTheme } from '../../themes/abilityTheme';

// ---------------------------------------------------------------------------
// Config interface
// ---------------------------------------------------------------------------

export interface DirectionalShieldConfig {
    // ---- Identity ----
    id: string;
    name: string;
    image: string;
    tags?: AbilityStatic['tags'];

    // ---- Ability meta ----
    resourceCost?: AbilityStatic['resourceCost'];
    /** Multiple costs (e.g. Charge and Heat). Takes precedence over `resourceCost`. */
    resourceCosts?: AbilityStatic['resourceCosts'];
    rechargeTurns?: number;
    maxUses?: number;
    recoverySeconds?: number | null;
    recoveries?: readonly AbilityRecoveryRule[];

    // ---- Timings ----
    /** Duration of the active blocking window in seconds (not counting `windup`). */
    duration: number;
    /**
     * Seconds into the block when `blockBehaviour` runs (the conjure landing).
     * The block keeps going after this. Omitted runs `blockBehaviour` when the block ends.
     */
    conjureEndAt?: number;
    /**
     * Seconds into the block when the cast pauses. Any ability cancels the rest of the block;
     * Pass resumes it. Omitted means the block runs straight through.
     */
    freeInterruptAt?: number;
    /** Duration of the cooldown phase after the block window (default: 0 = no cooldown). */
    cooldownDuration?: number;
    /** Runs on the block window, e.g. `CastBehaviours.Instant(fn, { at: 'end' })` to act once it closes. */
    blockBehaviour?: CastBehaviour;
    /** Label of the aim pick (default: 'Direction to block'). */
    aimLabel?: string;
    /**
     * A cast-in before the block opens. The aim pick moves onto this window (direction chosen at cast
     * start), every block window shifts later by `duration`, and the arc, preview and movement penalty
     * start when the block does. Omitted = the block opens at cast start (historic behaviour).
     */
    windup?: { duration: number; castBehaviours?: CastBehaviourEntry[] };
    /** Runs once when the block opens (after the windup, if any). */
    blockStartBehaviour?: CastBehaviour;
    /**
     * More behaviours on the first block window, opening with the block (e.g. a spell circle that plays while
     * the block is already up, with its own length via `castSeconds`).
     */
    blockCastBehaviours?: CastBehaviourEntry[];
    /** Tags put on every block window (e.g. `['juggernaut']`). */
    blockTags?: AbilityTimingInterval['tags'];
    /** See `AbilityStatic.clearMovementOnComplete`. */
    clearMovementOnComplete?: boolean;

    // ---- Movement ----
    /** Movement speed reduction while blocking (default: 0.1). */
    movementPenalty?: number;
    /** How fast the caster walks during the windup; see `windupMovement.ts`. Omitted = the archetype's default. */
    windupMovement?: WindupMovementPreset;
    /** End of the windup movement window in cast seconds. Omitted = `prefireTime`. */
    windupMovementUntil?: number;

    // ---- Visual ----
    /** Full blocking arc in degrees (default: 120). */
    arcDeg?: number;
    /** Pixels from caster.radius to the inner edge of the arc (default: 5). */
    innerOffset?: number;
    /** Arc wedge thickness in pixels (default: 10). */
    thicknessPx?: number;
    /** Default: the theme primary when the ability's group has a two-tone theme, else the helper default. */
    fillColor?: number;
    fillAlpha?: number;
    /** Default: the theme secondary when the ability's group has a two-tone theme, else the helper default. */
    strokeColor?: number;
    strokeAlpha?: number;

    // ---- AI ----
    minRange?: number;
    maxRange?: number;
    /** Extra AI settings (priority, per-round cap, candidate scope, gates) merged over the range defaults. */
    aiSettings?: Partial<AbilityAISettings>;

    // ---- Juice ----
    /**
     * Visual payoff when the shield blocks a hit: a spark burst on the shield face toward the attack,
     * plus optional floating text. Purely visual. Omitted = no block visual (historic behaviour).
     */
    blockImpact?: DirectionalShieldBlockImpact;

    // ---- Hooks ----
    /** Called when the cast starts, before the block window opens. */
    beginActiveCast?: AbilityStatic['beginActiveCast'];

    // ---- Events ----
    abilityEvents?: AbilityStatic['abilityEvents'];
    customEffectHandlers?: AbilityStatic['customEffectHandlers'];

    // ---- Tooltip ----
    getTooltipText: (gameState?: unknown) => string[];
    /** Card flavour line; see `AbilityStatic.flavorText`. */
    flavorText?: string;
}

export interface DirectionalShieldBlockImpact {
    sparkColor: number;
    /** Floating text over the blocker (e.g. 'CLANG!'). */
    text?: string;
    textColor?: number;
}

/** `COLLISION_CLASH_EFFECT_TYPE` in `game/effect_defs/impactEffects.ts` (string here to keep pixi out of ability code). */
const BLOCK_SPARK_EFFECT_TYPE = 'CollisionClash';
const BLOCK_SPARK_DURATION_SEC = 0.35;
const BLOCK_TEXT_DURATION_SEC = 0.8;

/** Spark burst on the shield face toward the attack source, plus optional floating text. */
function spawnBlockImpact(
    engine: unknown,
    defender: Unit,
    attackInfo: AttackBlockedInfo,
    impact: DirectionalShieldBlockImpact,
    faceDistance: number,
): void {
    const eng = engine as { addEffect?: (effect: Effect) => void };
    if (!eng.addEffect) return;
    const sx = attackInfo.attackSourceX ?? defender.x + 1;
    const sy = attackInfo.attackSourceY ?? defender.y;
    const angle = Math.atan2(sy - defender.y, sx - defender.x);
    const x = defender.x + Math.cos(angle) * faceDistance;
    const y = defender.y + Math.sin(angle) * faceDistance;
    eng.addEffect(new Effect({
        x,
        y,
        duration: BLOCK_SPARK_DURATION_SEC,
        effectType: BLOCK_SPARK_EFFECT_TYPE,
        effectData: { color: impact.sparkColor },
    }));
    if (impact.text) {
        eng.addEffect(new Effect({
            x,
            y: y - 10,
            duration: BLOCK_TEXT_DURATION_SEC,
            effectType: 'FloatingText',
            effectData: {
                text: impact.text,
                color: impact.textColor ?? impact.sparkColor,
                originX: x,
                originY: y - 10,
                dirX: Math.cos(angle) * 0.4,
                dirY: -1,
                flightPx: 30,
                arcPx: 14,
            },
        }));
    }
}

// ---------------------------------------------------------------------------
// Factory
// ---------------------------------------------------------------------------

const DEFAULT_AIM_LABEL = 'Direction to block';

interface ShieldAimSelect {
    kind: 'select';
    label: string;
    hitbox: typeof nullHitbox;
    filter: 'any';
    allowMiss: true;
}

/**
 * Block windows. A conjure landing and a free interrupt split the block without shortening it.
 * `offset` shifts every window (the windup length); `aimSelect` is omitted when the windup carries the aim.
 */
function buildShieldBlockTimings(opts: {
    duration: number;
    aimSelect?: ShieldAimSelect;
    blockBehaviour?: CastBehaviour;
    blockStartBehaviour?: CastBehaviour;
    blockCastBehaviours?: CastBehaviourEntry[];
    blockTags?: AbilityTimingInterval['tags'];
    offset?: number;
    conjureEndAt?: number;
    freeInterruptAt?: number;
}): AbilityTimingInterval[] {
    const { duration, aimSelect, blockBehaviour } = opts;
    const o = opts.offset ?? 0;
    const aim = aimSelect ? { targetDef: aimSelect } : {};
    const conjureEnd = opts.conjureEndAt;
    const interruptAt = opts.freeInterruptAt;
    const conjureLandsEarly = conjureEnd != null && conjureEnd > 0 && conjureEnd < duration;
    const pausesMidBlock = interruptAt != null && interruptAt > 0 && interruptAt < duration
        && (!conjureLandsEarly || interruptAt > conjureEnd);

    let intervals: AbilityTimingInterval[];
    if (conjureLandsEarly && pausesMidBlock && interruptAt != null && conjureEnd != null) {
        intervals = [
            {
                id: 'conjure',
                start: o,
                end: o + conjureEnd,
                abilityPhase: AbilityPhase.Active,
                doNotRefund: true,
                ...aim,
                ...(blockBehaviour ? { behaviour: blockBehaviour } : {}),
            },
            {
                id: 'juggernaut',
                start: o + conjureEnd,
                end: o + interruptAt,
                abilityPhase: AbilityPhase.Active,
                conditionalCancel: { condition: () => true },
            },
            {
                id: 'hold',
                start: o + interruptAt,
                end: o + duration,
                abilityPhase: AbilityPhase.Active,
            },
        ];
    } else if (pausesMidBlock && interruptAt != null) {
        intervals = [
            {
                id: 'juggernaut',
                start: o,
                end: o + interruptAt,
                abilityPhase: AbilityPhase.Active,
                doNotRefund: true,
                ...aim,
                conditionalCancel: { condition: () => true },
            },
            {
                id: 'hold',
                start: o + interruptAt,
                end: o + duration,
                abilityPhase: AbilityPhase.Active,
                ...(blockBehaviour ? { behaviour: blockBehaviour } : {}),
            },
        ];
    } else {
        intervals = [
            {
                id: 'juggernaut',
                start: o,
                end: o + duration,
                abilityPhase: AbilityPhase.Active,
                doNotRefund: true,
                ...aim,
                ...(blockBehaviour ? { behaviour: blockBehaviour } : {}),
            },
        ];
    }

    if (opts.blockStartBehaviour || opts.blockCastBehaviours?.length) {
        // The shorthand `behaviour` is ignored once `castBehaviours` is set, so spell it out.
        const { behaviour: existing, ...first } = intervals[0]!;
        const entries: CastBehaviourEntry[] = [];
        if (existing) entries.push({ timingStart: 'start', timingEnd: 'end', behaviour: existing });
        if (opts.blockStartBehaviour) entries.push({ timingStart: 'start', behaviour: opts.blockStartBehaviour });
        entries.push(...(opts.blockCastBehaviours ?? []));
        intervals[0] = { ...first, castBehaviours: entries };
    }
    if (opts.blockTags) {
        const tags = opts.blockTags;
        intervals = intervals.map((it) => ({ ...it, tags }));
    }
    return intervals;
}

/**
 * Fill and stroke the shield will draw with. Explicit config colours win; omitted ones come from the
 * ability's two-tone theme. A key left out means the shield helpers' own default.
 */
export function resolveDirectionalShieldColors(
    config: Pick<DirectionalShieldConfig, 'id' | 'fillColor' | 'strokeColor'>,
): { fillColor?: number; strokeColor?: number } {
    const theme = getTwoToneAbilityTheme(config.id);
    const fillColor = config.fillColor ?? theme?.primaryNum;
    const strokeColor = config.strokeColor ?? theme?.secondaryNum;
    return {
        ...(fillColor !== undefined ? { fillColor } : {}),
        ...(strokeColor !== undefined ? { strokeColor } : {}),
    };
}

export function defineDirectionalShield(config: DirectionalShieldConfig): AbilityStatic {
    const duration = config.duration;
    const cooldownDuration = config.cooldownDuration ?? 0;
    const movementPenalty = config.movementPenalty ?? DIRECTIONAL_SHIELD_MOVEMENT_PENALTY;
    const arcDeg = config.arcDeg ?? STANDARD_SHIELD_ARC_DEGREES;
    const halfArcRad = (arcDeg * Math.PI) / 180 / 2;
    const innerOffset = config.innerOffset ?? STANDARD_SHIELD_INNER_OFFSET;
    const thicknessPx = config.thicknessPx ?? STANDARD_SHIELD_THICKNESS_PX;
    const fillAlpha = config.fillAlpha ?? 0.9;
    const strokeAlpha = config.strokeAlpha ?? 0.9;

    const aimSelect = {
        kind: 'select' as const,
        label: config.aimLabel ?? DEFAULT_AIM_LABEL,
        hitbox: nullHitbox,
        filter: 'any' as const,
        allowMiss: true as const,
    };
    const windupDuration = config.windup?.duration ?? 0;
    const blockEnd = windupDuration + duration;
    const abilityTimings: AbilityTimingInterval[] = [];
    if (config.windup) {
        abilityTimings.push({
            id: 'windup',
            start: 0,
            end: windupDuration,
            abilityPhase: AbilityPhase.Windup,
            targetDef: aimSelect,
            ...(config.windup.castBehaviours ? { castBehaviours: config.windup.castBehaviours } : {}),
        });
    }
    abilityTimings.push(...buildShieldBlockTimings({
        duration,
        aimSelect: config.windup ? undefined : aimSelect,
        blockBehaviour: config.blockBehaviour,
        blockStartBehaviour: config.blockStartBehaviour,
        blockCastBehaviours: config.blockCastBehaviours,
        blockTags: config.blockTags,
        offset: windupDuration,
        conjureEndAt: config.conjureEndAt,
        freeInterruptAt: config.freeInterruptAt,
    }));
    if (cooldownDuration > 0) {
        abilityTimings.push({
            id: 'cooldown',
            start: blockEnd,
            end: blockEnd + cooldownDuration,
            abilityPhase: AbilityPhase.Cooldown,
        });
    }

    const colorOverrides = resolveDirectionalShieldColors(config);

    const ability: AbilityStatic = {
        id: config.id,
        name: config.name,
        image: config.image,
        ...(config.tags !== undefined ? { tags: config.tags } : {}),
        resourceCost: config.resourceCost ?? null,
        ...(config.resourceCosts !== undefined ? { resourceCosts: config.resourceCosts } : {}),
        rechargeTurns: config.rechargeTurns ?? 0,
        maxUses: config.maxUses,
        recoverySeconds: config.recoverySeconds,
        recoveries: config.recoveries,
        prefireTime: blockEnd,
        ...(config.windupMovement !== undefined ? { windupMovement: config.windupMovement } : {}),
        ...(config.windupMovementUntil !== undefined ? { windupMovementUntil: config.windupMovementUntil } : {}),
        targets: [],
        aiSettings: {
            minRange: config.minRange ?? 10,
            maxRange: config.maxRange ?? DIRECTIONAL_SHIELD_AIM_RANGE,
            ...config.aiSettings,
        },
        abilityTimings,

        getTooltipText: config.getTooltipText,
        flavorText: config.flavorText,

        ...(config.clearMovementOnComplete !== undefined
            ? { clearMovementOnComplete: config.clearMovementOnComplete }
            : {}),

        getAbilityStates: createMovementPenaltyStates(movementPenalty, blockEnd),

        getBlockingArc: createDirectionalBlockingArc({
            blockStart: windupDuration,
            blockDuration: blockEnd,
            halfArcRad,
        }),

        renderActivePreview: createShieldActivePreview({
            blockStart: windupDuration,
            blockDuration: blockEnd,
            halfArcRad,
            innerOffset,
            thicknessPx,
            fillAlpha,
            strokeAlpha,
            ...colorOverrides,
        }),

        renderTargetingPreviewSelectedTargets: createArcTargetPreview({
            arcDeg,
            innerOffset,
            outerThickness: thicknessPx,
            fillAlpha,
            strokeAlpha,
            ...colorOverrides,
        }),

        onAttackBlocked(): void {},

        ...(config.blockImpact !== undefined
            ? {
                onBlockSuccess(engine: unknown, defender: Unit, attackInfo: AttackBlockedInfo): void {
                    const impact = config.blockImpact!;
                    spawnBlockImpact(engine, defender, attackInfo, impact, defender.radius + innerOffset + thicknessPx / 2);
                },
            }
            : {}),

        ...(config.beginActiveCast !== undefined ? { beginActiveCast: config.beginActiveCast } : {}),

        ...(config.abilityEvents !== undefined ? { abilityEvents: config.abilityEvents } : {}),
        ...(config.customEffectHandlers !== undefined ? { customEffectHandlers: config.customEffectHandlers } : {}),
    };

    return ability;
}
