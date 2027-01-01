/**
 * Ability - Static base class for all abilities.
 *
 * Abilities are defined as static classes so that we can reference them
 * by ID (stored on the server) and look them up in the AbilityRegistry.
 * Each ability class holds all its properties as statics.
 */

import type { AbilityModifier, PassiveBonuses } from '../../../researchTrees/types';
import type { AbilityReach } from './abilityReach';
import type { TargetDef } from './targeting';
import type { WindupMovementPreset, WindupMovementSpan } from './windupMovement';
import type { ResolvedTarget } from '../game/types';
import type { ActiveAbility } from '../game/types';
import type { Unit } from '../game/units/Unit';
import type { RootbreakStyle } from './rootbreakTelegraph';
import type { AbilityTimingEntry } from './abilityTimings';
import { getDoNotRefundCutoffElapsed } from './abilityTimings';
import type { AbilityEventRule } from './events/AbilityEventRule';
import type { UnitTag } from '../game/units/unitTag';
import type { PassiveDef } from './passiveDef';
import type { WindupLungeConfig } from './WindupLunge';
import type { AbilityKeywordUse } from './keywords/keywordTypes';
import type { ActorAnimationRequest } from '../game/animation/actorAnimation';
import type { BuffParticleAuraDef } from '../game/effects/buffParticleAura';
import type { ComboClass } from './comboCancel/comboClasses';

/** Minimal graphics interface for drawing ability previews (Pixi Graphics–compatible). */
export interface IAbilityPreviewGraphics {
    clear(): void;
    moveTo(x: number, y: number): void;
    lineTo(x: number, y: number): void;
    circle(x: number, y: number, radius: number): void;
    fill(options: { color: number; alpha?: number }): void;
    stroke(options: { color: number; width: number; alpha?: number }): void;
    /** World-space label. Omitted by recorders that only care about shapes. */
    label?(text: string, x: number, y: number, color: number, options?: PreviewLabelOptions): void;
    /**
     * Report that a highlight was just drawn on this unit, so other UI (the battle timeline) marks the same
     * ones. Call it wherever a preview rings a unit it would hit. Forgotten by `clear()`, like the drawing.
     */
    markUnitHighlighted?(unitId: string): void;
}

/** Optional styling for {@link IAbilityPreviewGraphics.label}. */
export interface PreviewLabelOptions {
    /** Resource id (e.g. `'rock'`) whose badge icon (as `ResourceIcon` draws it) follows the text. */
    resourceIcon?: string;
    /** Font size in world px. Defaults to the renderer's preview label size. */
    fontPx?: number;
    /** `'top'` (default): (x, y) is the label's top centre. `'center'`: (x, y) is its middle. */
    anchor?: 'top' | 'center';
}

export interface AbilityRenderOffset {
    x: number;
    y: number;
}

/** Resource cost for using an ability. */
export interface ResourceCost {
    resourceId: string;
    amount: number;
    /** If true, can be used while resource > 0, then pays full amount (may go negative). */
    allowPartialIfPositive?: boolean;
}

/**
 * How a combo chain cheapens an ability (`AbilityStatic.comboCostDiscount`). The earlier casts in the
 * chain ("hits") past the first `startsAfterHits` each take `ratio` off the cost, rounded down:
 * `{ ratio: 1 }` is -1 per earlier hit, `{ ratio: 0.5 }` is -1 per two, and `startsAfterHits: 2`
 * ignores the first two hits.
 */
export interface ComboCostDiscount {
    readonly ratio: number;
    readonly startsAfterHits?: number;
}

/** Where a cast sits in its combo chain, for combo-dependent costs. */
export interface ComboCostContext {
    /** 1 for a fresh cast, 2 for the first follow-up, ... (as `ActiveAbility.comboCount`). */
    readonly comboCount: number;
    /** The ability this cast combos out of (the chain's last link); absent on a fresh cast. */
    readonly previousAbilityId?: string;
}

/** Cost taken off by `discount` for a cast at `comboCount` in its chain (whole points, never negative). */
export function comboCostDiscountFor(discount: ComboCostDiscount, comboCount: number): number {
    const earlierHits = Math.max(0, comboCount - 1);
    const counted = Math.max(0, earlierHits - (discount.startsAfterHits ?? 0));
    // The epsilon keeps ratios like 1/3 * 3 from rounding down to the wrong whole number.
    return Math.max(0, Math.floor(counted * discount.ratio + 1e-9));
}

/** Possible ability states returned by getAbilityStates. */
export enum AbilityState {
    /** Slows the caster's movement. Data: { amount: number } (speed multiplier, e.g. 0.3 = 30% speed). */
    MOVEMENT_PENALTY = 'movement_penalty',
    /** Unit cannot be hit by projectiles. No data. */
    IFRAMES = 'iframes',
}

/** Event hooks for declarative ability rule execution. */
export enum AbilityEventType {
    /** Fires once when the cast starts and `beginActiveCast` has been initialized. */
    ON_CAST_START = 'on_cast_start',
    /** Fires each tick while the cast is active. Use rule conditions to gate timing windows. */
    ON_CAST_TICK = 'on_cast_tick',
    /** Fires once when the cast naturally ends or is removed from the active list. */
    ON_CAST_END = 'on_cast_end',
    /** Fires when this ability's attack successfully damages a target. */
    ON_ATTACK_HIT = 'on_attack_hit',
    /** Fires when this ability is blocked by another active blocking ability. */
    ON_ATTACK_BLOCKED = 'on_attack_blocked',
    /**
     * Fires on the **blocking** ability when it successfully blocks an attack.
     * `caster` = the defending unit; `attackInfo` has attack source coords for retaliation direction.
     * Prefer this over `onBlockSuccess` for new blocking abilities.
     */
    ON_BLOCK_SUCCESS = 'on_block_success',
    /** Fires once when this ability's evade window opens (legacy path for abilities with the `evade` tag). */
    ON_EVADE_START = 'on_evade_start',
    /**
     * Fires when a projectile launched by this ability expires — either because it hit a target
     * or because it reached its max range. `context.projectile` holds the expired projectile;
     * `context.hitUnit` holds the unit that was struck (absent on max-range expiry).
     */
    ON_PROJECTILE_EXPIRED = 'on_projectile_expired',
    /**
     * Fires once for each rock tile this ability's cast breaks (into Gravel) through `TerrainStrike` or
     * `strikeTerrainForCast`. `context.tile` holds the broken tile. Pair with `everyNthEvent` to reward
     * every Nth tile ("per 2 tiles destroyed").
     */
    ON_ROCK_BROKEN = 'on_rock_broken',
}

/**
 * Custom effect handler registered on an ability for use with `{ type: 'custom' }` event effects.
 * The `context` parameter is `AbilityEventRuntimeContext` from `abilities/events/AbilityEventRuntime.ts`
 * typed as `unknown` here to avoid a circular import. Cast it to access fields.
 */
export type AbilityCustomEffectHandler = (
    params: Record<string, unknown> | undefined,
    context: unknown,
) => void;

/** A single active state produced by an ability at a given time. */
export type AbilityStateEntry =
    | { state: AbilityState.MOVEMENT_PENALTY; data: { amount: number } }
    | { state: AbilityState.IFRAMES; data?: Record<string, never> };

/** Ninjutsu pool config for a specific ability. Controls how (or whether) the ability draws from the global attack budget. */
export interface AbilityNinjutsuConfig {
    /** If true, this ability bypasses the ninjutsu pool entirely (boss specials, defensive abilities). */
    ignore?: boolean;
    /** Pool units consumed when granted. Default: 1. */
    cost?: number;
    /** Post-grant delay as a fraction of ROUND_DURATION. Overrides the mission default when set. */
    overrideDelay?: number;
    /** Which named pool to draw from. Defaults to 'shadow'. */
    type?: string;
}

/** Subset of the AI context available to `AbilityAISettings.canUse`. */
export interface AIAbilityGateContext {
    gameTime: number;
    getUnits(): Unit[];
    getSpecialTiles(): import('../game/specialTiles/SpecialTile').SpecialTile[];
    /** Free-standing light sources (present on the full AI context). */
    getLightSources?(): readonly unknown[];
    /** True when `unitId` has an order queued for this tick or later (e.g. a commanded unit not yet acting). */
    hasPendingOrderForUnit?(unitId: string): boolean;
}

/** AI-specific settings that control when the AI will use this ability. */
export interface AbilityAISettings {
    /** Minimum distance (px) to target for the AI to consider using this ability. */
    minRange: number;
    /** Maximum distance (px) to target for the AI to consider using this ability. */
    maxRange: number;
    /** Max uses per round (for enemies). Omitted = no limit. */
    maxUsesPerRound?: number;
    /** Priority when multiple abilities can be used. Higher = preferred. Default 0. */
    priority?: number;
    /** Ninjutsu pool configuration. Absent = participate in default 'shadow' pool with cost 1. */
    ninjutsu?: AbilityNinjutsuConfig;
    /**
     * Which candidate-enemy pool `pickBestAbility` scores this ability against.
     * - `'lockedTarget'` (default when omitted): only the AI tree's current primary/locked
     *   target is considered — today's behavior for every existing ability.
     * - `'anyNearby'`: any enemy the calling tree node currently perceives is considered (see
     *   that node's `tryQueueAbilityOrder` call site for what "nearby" means there). Use for
     *   reactive/defensive abilities that should trigger off any threat, not just the unit's
     *   pursuit target.
     */
    candidateScope?: 'lockedTarget' | 'anyNearby';
    /**
     * When true, an ability with an empty `targets` array is a valid AI choice even when no enemy is perceived
     * (its work is not about the party: drinking light, tending the area). `canUse` still gates it. Only reached by
     * trees that offer a no-enemy cast (see `gardenNode_idle`).
     */
    castWithoutEnemies?: boolean;
    /**
     * Restricts the AI to a window of each round, as fractions of ROUND_DURATION in [0, 1)
     * (e.g. `{ start: 0.75, end: 1 }` = last quarter). The ability is skipped outside the window.
     */
    roundWindow?: { start: number; end: number };
    /**
     * Restricts the AI to every `every`-th round, counting from round `offset` (default 0): with
     * `{ every: 2 }` the ability is only picked in rounds 0, 2, 4, ... Combine with `roundWindow`
     * for "every other round, mid-round".
     */
    roundInterval?: { every: number; offset?: number };
    /**
     * When true, the AI never picks this ability on its own schedule, only from a granted cast
     * (another ability's `followUp`, or a phase's `grantAiCasts`). See `unitAI/grantedCasts.ts`.
     */
    onlyWhenGranted?: boolean;
    /**
     * Abilities the AI casts right after this one: queuing this ability grants each of them one
     * off-schedule cast (restoring a use). See `unitAI/grantedCasts.ts`.
     */
    followUp?: readonly string[];
    /**
     * When true, the AI only picks this ability if the caster can currently afford its resource
     * costs (`canAffordAbility`). Needed for enemy abilities that spend a resource (e.g. super bars),
     * because the AI otherwise does not check affordability.
     */
    requireAffordable?: boolean;
    /**
     * Extra AI availability gate evaluated by `pickBestAbility` (e.g. "a light source exists").
     * Receives the caster and the AI context; return false to skip the ability this tick.
     */
    canUse?: (caster: Unit, context: AIAbilityGateContext) => boolean;
    /**
     * When true, an ability with an empty `targets` array (self-cast / ground-AoE) is only a
     * valid AI choice when at least one candidate enemy is within `[minRange, maxRange]` of the
     * caster — the same distance check `pickBestAbility` already applies to targeted abilities.
     * Omitted/false preserves legacy behavior: zero-target abilities are considered valid
     * whenever any candidate enemy exists, ignoring `minRange`/`maxRange` entirely. Only
     * genuinely rangeless zero-target abilities (e.g. Alpha Wolf Summon, a self-cast with
     * `maxRange: 0`) should rely on that legacy behavior — any ability with a real max range
     * (ground-target AoEs like Thornbinder Bramble/Thorn Stomp) must set this to true.
     */
    enforceRangeWhenUntargeted?: boolean;
}

export type AbilityKeyword = 'nestedCard';

/** How the per-cast mode control is rendered in battle UI. */
export type AbilityModeToggleStyle = 'cycle' | 'segmentedAbove';

/** Per-cast mode options declared on an ability (distinct from research-granted AbilityModifier). */
export interface AbilityModesConfig {
    modes: readonly string[];
    defaultMode: string;
    /**
     * UI presentation for the mode control.
     * - `cycle` (default): always-visible strip of mode buttons directly under the hand card
     *   (e.g. Lift push/pull); the card shrinks to leave room for it.
     * - `segmentedAbove`: discrete buttons rendered above the card (e.g. Wait S/M/F).
     */
    toggleStyle?: AbilityModeToggleStyle;
    /** Optional short labels for mode toggles (mode id → label, e.g. short → S, pull → Pull). */
    modeLabels?: Readonly<Record<string, string>>;
    /**
     * Optional one-sentence descriptions (mode id → text), shown as the tooltip on each segment of
     * the hand mode strip (`AbilityModeStrip`). Cards with modes should supply labels + descriptions.
     */
    modeDescriptions?: Readonly<Record<string, string>>;
    /**
     * Modes that swap the whole card for another ability (mode id to ability id). While such a mode
     * is selected the bar slot shows and casts that ability instead (e.g. Throw Charged Rock and
     * Throw Rock). Modes not listed keep the slot's own ability. The swapped-in ability gets its own
     * runtime state / recovery but never occupies a bar slot of its own.
     */
    modeAbilityIds?: Readonly<Record<string, string>>;
    /**
     * Mode the slot falls back to when the chosen mode's ability can't be cast right now (no resource,
     * no uses, HP gate). Applies only while that mode is available for the unit and castable.
     */
    fallbackMode?: string;
    /**
     * Modes that exist only when the unit owns that mode's ability card (`modeAbilityIds`). Modes not
     * listed (held-weapon specials, Charged Rock, ...) are always available. The unit's
     * `lockedAbilityModes` removes the ones it doesn't own.
     */
    ownedCardModes?: readonly string[];
}

/** Engine slice handed to `renderActivePreview`. */
export interface ActivePreviewEngineContext {
    darknessUpgradeBonuses?: PassiveBonuses;
    /** The viewer's own unit, for telegraphs that change once they can no longer hit the viewer. */
    getLocalPlayerUnit?(): Unit | undefined;
    /** Live unit lookup, for telegraphs drawn on units that move during the windup. */
    getUnit?(id: string): Unit | undefined;
}

/**
 * Declarative windup telegraph rendered generically by `PreviewRenderer`.
 * When set, `Unit.executeAbility` captures the primary target position into
 * `castPayload` at cast start and no per-ability `beginActiveCast` / `renderActivePreview`
 * is needed for the standard shrinking-circle + aim-line visual.
 */
interface ShrinkingCircleTelegraph {
    kind: 'shrinkingCircle';
    /** Starting radius of the shrinking circle in world-space pixels. */
    startRadius: number;
    /** Pixi tint color (e.g. 0xff0000 for red). */
    color: number;
    /** Overall opacity multiplier (0–1). Default 1. */
    alpha?: number;
    /**
     * When true, the windup circle follows the primary unit target until lock breaks
     * (dodge or tether). Pixel targets remain static. Default false unless set by a factory.
     */
    trackTarget?: boolean;
}

interface GrowingLineTelegraph {
    kind: 'growingLine';
    /** Pixi tint color. */
    color: number;
    /** Overall opacity multiplier (0–1). Default 1. */
    alpha?: number;
    /** Line stroke width in pixels. Default 2. */
    lineWidth?: number;
    /** Extra px beyond caster.radius where the stub begins at progress 0. Default 4. */
    startOffset?: number;
    /** When true, the line tracks the target unit until lock breaks. Default false unless set by a factory. */
    trackTarget?: boolean;
}

/**
 * Short lines out from the caster's muzzle along each direction its next volley will fly (the aim turned by each
 * offset), with particles gathering at the muzzle. Drawn over every windup interval that leads straight into an active
 * interval, so a multi-volley cast tells each volley in turn. For fans and spreads whose shots fly past the target.
 * Drawn by `drawAimLinesTelegraph` (`aimLinesTelegraph.ts`).
 */
export interface AimLinesTelegraph {
    kind: 'aimLines';
    /** Pixi tint of the lines. */
    color: number;
    /** Overall opacity multiplier (0–1). Default 1. */
    alpha?: number;
    /** Line stroke width in pixels. Default 2. */
    lineWidth?: number;
    /**
     * Aim offsets in degrees, one line each. A function when they change per volley (`volley` is 0-based, counting
     * the cast's active intervals) or with the battle (`gameState` is the engine).
     */
    offsetsDeg: readonly number[] | ((volley: number, gameState: unknown) => readonly number[]);
    /** Length of each line at full windup (px); the lines grow to it. */
    lengthPx: number;
    /** Where the lines start, in caster radii from its centre (the muzzle). Default 1. */
    muzzleRadii?: number;
    /** Motes gathering into the muzzle over the windup. Omit for none. */
    muzzleParticles?: { color: number; count?: number };
    /** When true, the aim follows the target unit until lock breaks. Default false. */
    trackTarget?: boolean;
}

/**
 * A tell on every ground tile a cast is about to act on, each over its own lead before the tile's moment. The tiles
 * and their times come from the cast's own behaviours (any cast behaviour with `getTileSchedule`, e.g. `GroundTrail`
 * planned by a `GroundTrailPlanner`), so what is told is exactly what is laid. Tiles staggered closer than `leadSec`
 * show at once, each at its own stage. Drawn by `drawGroundTilesTelegraph` (`groundTilesTelegraph.ts`) with the
 * Rootbreak tile painter (`rootbreakTelegraph.ts`); nothing is drawn until the plan exists.
 */
export interface GroundTilesTelegraph {
    kind: 'groundTiles';
    /** Seconds each tile is told before its moment. Default `ROOTBREAK_LEAD_SEC` (0.75). */
    leadSec?: number;
    /** Colours of the Rootbreak tell (e.g. `ROOTBREAK_GARDEN_STYLE`). */
    style: RootbreakStyle;
}

export type AbilityTelegraph = ShrinkingCircleTelegraph | GrowingLineTelegraph | AimLinesTelegraph | GroundTilesTelegraph;

/**
 * Simple capability / classification tags on an ability (distinct from structured `keywords` like nestedCard).
 * Extend this union when new tags are needed.
 */
export type AbilityTag =
    | 'priority'
    | 'meleeTracking'
    | 'evade'
    | 'Entombed'
    | 'Combo'
    | 'RockThrow'
    | 'free'
    | 'basicAttack'
    /** Melee weapon strike; eligible follow-up for "Combos to melee" conditional cancels. */
    | 'melee'
    /** Sword-family strike. Shared by Swing Sword and conjured swords; modifiers stay per ability. */
    | 'sword'
    /**
     * Inherits the Combo of the player's basic weapon attacks: research that gives every weapon's basic ability
     * Combo (Flurry) gives it to these too. Conjured weapon strikes, claws, Collapse.
     */
    | 'weaponCombo'
    /**
     * A weapon ability whatever grants it (a core, research), not only a weapon item: it is listed in the
     * loadout's `weaponAbilityIds`, so it is always brought and takes no pick. Punch and the Training punches that
     * replace it, Swing Mace (from the Light Core) and Laser Sword (from the Weapons Core).
     */
    | 'weaponSkill'
    /** Gravity Locus detonates its field on expiry instead of just fading (Repulse research). */
    | 'GravityRepulse'
    /** Shield of Light burst, when its block ends, that knocks back darkness creatures (Blinding Flare research). */
    | 'LightShieldFlare'
    /** Granted by another ability; not selectable for prep loadouts and does not occupy a slot. */
    | 'secondary';

/** Which order channel an ability occupies. Specials are zero-frame and ride beside a primary. */
export type AbilityActionChannel = 'primary' | 'special';

type AbilityTagResolver = (abilityId: string) => readonly AbilityTag[];

let abilityTagResolver: AbilityTagResolver | null = null;

/** Wired from `AbilityRegistry` after abilities are registered; avoids circular imports into `abilityUses`. */
export function setAbilityTagResolver(resolver: AbilityTagResolver): void {
    abilityTagResolver = resolver;
}

export function getAbilityTagsForId(abilityId: string): readonly AbilityTag[] {
    return abilityTagResolver?.(abilityId) ?? [];
}

export function abilityHasTag(abilityId: string, tag: AbilityTag): boolean {
    return getAbilityTagsForId(abilityId).includes(tag);
}

export interface AbilityKeywordDefs {
    nestedCard: {
        fallbackAbilityId: string;
    };
}

/** Charges that restore uses when something grants them. Recovery over time is `AbilityStatic.recoverySeconds`. */
export type RecoveryChargeType =
    | 'lightCharge'
    | 'energyCharge'
    | 'commandCharge';

export interface AbilityRecoveryRule {
    chargeType: RecoveryChargeType;
    chargesPerRecovery: number;
    usesRecovered: number;
}

export type SwapTrigger =
    | { type: 'buffApplied'; buffType: string };

export type DeactivateTrigger =
    | { type: 'selfExhausted' }
    | { type: 'selfUsed' };

export interface AbilitySwapConfig {
    /** The trigger that causes this ability to activate and push aside `replacesAbilityId`. */
    activateTrigger: SwapTrigger;
    /** The ability ID that this ability replaces when it activates. */
    replacesAbilityId: string;
    /** Uses to grant when activating. Defaults to this ability's own `maxUses`. */
    usesOnActivation?: number;
    /** The trigger that causes this ability to deactivate and restore `replacedAbilityId`. */
    deactivateTrigger: DeactivateTrigger;
}

/**
 * Per-ability strike-pause lengths, in seconds.
 * An omitted field uses the default (`DEFAULT_HIT_STOP_SECONDS` for hitstop,
 * `DEFAULT_HIT_STUN_SECONDS` for hitstun). `n * FIXED_DT` is an n-tick hitch at
 * tempo 1. `0` means that side does not pause. `resolveHitImpactSeconds` fills the gaps.
 */
export interface HitImpact {
    /** Hitstop on the striking body. Omit for the default; `0` skips it. */
    hitstopSeconds?: number;
    /** Hitstun on the unit that was hit. Omit for the default; `0` skips it. */
    hitstunSeconds?: number;
}

/** Interrupt handling for an ability's active cast. See `AbilityStatic.interruptPolicy`. */
export interface AbilityInterruptPolicy {
    beforeCooldown?: 'cancel' | 'skipToCooldown';
    duringCooldown?: 'ignore' | 'end';
}

/** Used for every field an ability's `interruptPolicy` leaves out. */
export const DEFAULT_ABILITY_INTERRUPT_POLICY: Required<AbilityInterruptPolicy> = {
    beforeCooldown: 'cancel',
    duringCooldown: 'ignore',
};

/** Merges an ability's `interruptPolicy` over the defaults. */
export function resolveAbilityInterruptPolicy(ability: Pick<AbilityStatic, 'interruptPolicy'>): Required<AbilityInterruptPolicy> {
    return {
        beforeCooldown: ability.interruptPolicy?.beforeCooldown ?? DEFAULT_ABILITY_INTERRUPT_POLICY.beforeCooldown,
        duringCooldown: ability.interruptPolicy?.duringCooldown ?? DEFAULT_ABILITY_INTERRUPT_POLICY.duringCooldown,
    };
}

/** The shape every static ability class must implement. */
/** `AbilityStatic.abilitySource`: the ability originates from the caster's pet(s). */
export interface PetAbilitySource {
    readonly type: 'pet';
    readonly selector: 'nearest' | 'all';
    /** Only free pets (effective cast priority below `Major`) count as sources. */
    readonly requireFree?: true;
    /**
     * Only pets that own this ability id (in `unit.abilities`) count as sources, e.g. a command whose pet
     * ability some pets lack (Displacement Strike: spirit clones have no `0716`). Honoured by
     * `resolveAbilitySourceUnits` and, for an `anchorUnit: 'casterPet'` select, the anchor pet
     * (`resolveCasterPetAnchor`'s `requiresAbilityId`, via `petAnchorOptionsOf`).
     */
    readonly requiresAbilityId?: string;
    /**
     * Pack: the command also goes to up to `count` other pets within `radiusPx` of the picked one, nearest
     * first (`resolveAbilitySourceUnits`). The caster's `abilityModifiers[abilityId].packCountFlat` adds to
     * `count`. Extras pass the same filters as the picked pet (commandable, `requiresAbilityId`,
     * `requireFree`). Only for `selector: 'nearest'`. Tooltip keyword: `{Pack N}` (`keywords/packKeyword.ts`).
     *
     * Not covered yet: commands that pick their pet through `resolveCasterPetAnchor` (Spirit Storm's linked
     * area) act through the anchor pet only.
     */
    readonly pack?: { readonly count: number; readonly radiusPx: number };
}

export interface AbilityStatic {
    /** Unique ability ID. */
    readonly id: string;
    /** Display name. */
    readonly name: string;
    /** Image URL or SVG string for the card. */
    readonly image: string;
    /** Resource cost to use the ability. Null means free. */
    readonly resourceCost: ResourceCost | null;
    /** Optional multi-resource costs. If set, this takes precedence over resourceCost. */
    readonly resourceCosts?: ResourceCost[];
    /**
     * Combo discount: the first resource cost goes down the deeper in a combo chain this ability is cast
     * (`comboCostDiscountFor`). A fresh cast pays full price.
     */
    readonly comboCostDiscount?: ComboCostDiscount;
    /**
     * The toll for comboing out of this ability: a follow-up its combo window admits pays this on top of
     * its own cost (merged into its cost of the same resource). A card the window will not take (the wrong
     * combo class, or nothing, when `combosInto` is empty) does not.
     */
    readonly comboFollowUpCost?: ResourceCost;
    /**
     * Optional HP cost to cast this ability (deducted manually by the ability's cast behaviour,
     * not by the generic resource-cost pipeline). See `hpCostGate` for how affordability is gated.
     */
    readonly hpCost?: number;
    /**
     * Gating rule for `hpCost`. Defaults to `'requireSurplus'` when `hpCost` is set and this is
     * omitted.
     * - `'requireSurplus'`: caster must have `hp > hpCost` to cast (can't drop to 0 or below).
     * - `'floorAtOne'`: always castable regardless of current HP; deduction is clamped so it can't
     *   drop the caster below 1 HP.
     * - `'none'`: no HP-based affordability gating at all.
     */
    readonly hpCostGate?: 'requireSurplus' | 'floorAtOne' | 'none';
    /** Rounds the card spends in exile before returning to deck. */
    readonly rechargeTurns: number;
    /** Base max uses for this ability (default 1 when omitted). */
    readonly maxUses?: number;
    /** Uses available at battle start when different from maxUses (e.g. Energy Blast starts at 0). */
    readonly startingUses?: number;
    /**
     * World seconds to recover one use. Omit for a full set of uses every round (`ROUND_DURATION / max uses`,
     * research included). `null`: uses never come back over time. Haste and slow on the caster do not affect it.
     */
    readonly recoverySeconds?: number | null;
    /**
     * Charge rules that restore uses. With `recoverySeconds` omitted, an ability that has any recovers from
     * its charges only.
     */
    readonly recoveries?: readonly AbilityRecoveryRule[];
    /** Max-uses lookup. Default implementation returns this.maxUses; override for dynamic values. */
    getMaxUses?(): number;
    /** Ordered list of targets the player must select. */
    readonly targets: TargetDef[];
    /** Optional ability keywords that alter card lifecycle behavior. */
    readonly keywords?: Partial<{ [K in AbilityKeyword]: AbilityKeywordDefs[K] }>;
    /** Optional tags (e.g. recovery-charge priority). Distinct from `keywords`. */
    readonly tags?: readonly AbilityTag[];
    /**
     * Active Frame Time Lock override for this ability (omitted = `default` preset, `false` = never locks).
     * Resolved by `abilities/activeFrameLock.ts`; see browser plan 0017.
     */
    readonly activeFrameLock?: import('./activeFrameLockTypes').ActiveFrameLockSpec | false;
    /**
     * Reactable: intervals of this ability may declare a `reactionFrame`, letting players who know Reactions
     * pause and answer it (see `game/reactions/reactionFrame.ts`). Not a CC interrupt.
     */
    readonly reactable?: boolean;
    /**
     * Order channel. `'special'` abilities fill `BattleOrder.specialAction` and never occupy
     * `activeAbilities` (zero-frame). Default `'primary'`.
     */
    readonly actionChannel?: AbilityActionChannel;
    /**
     * Sole sim entry for `actionChannel: 'special'`. Called from OrderManager; must not push
     * an ActiveAbility. Primary-channel abilities leave this undefined.
     */
    applySpecialAction?(
        caster: Unit,
        targets: ResolvedTarget[],
        engine: unknown,
    ): void;
    /** Optional declarative rules keyed by trigger event. */
    readonly abilityEvents?: Partial<Record<AbilityEventType, readonly AbilityEventRule[]>>;
    /**
     * Optional declarative windup telegraph. When set, `Unit.executeAbility` automatically
     * captures the primary target position into `castPayload` at cast start, and
     * `PreviewRenderer` draws an aim line plus a shrinking circle at the target over
     * `prefireTime`. No per-ability `beginActiveCast` or `renderActivePreview` is needed for
     * this visual.
     */
    readonly telegraph?: AbilityTelegraph;
    /**
     * The warning of an enemy's cast shows on unlit floor too. Without it players only see the part that is in the
     * light, like the enemy itself. For fights that take place in the dark, where a big attack has to be readable.
     */
    readonly warningSeenInDark?: boolean;
    /**
     * Optional passive definition. When present, the engine's `processUnitPassives` fires this
     * automatically each tick — no cast order is needed. The unit must have this ability's ID in
     * its `abilities` list but never needs to cast it. See `abilities/passiveDef.ts` for the
     * available trigger types and effects.
     */
    readonly passive?: PassiveDef;
    /**
     * Optional windup lunge. When set, the caster physically steps forward toward the target during
     * the windup phase by up to `lunge.distance` px (reduced by terrain/research modifiers).
     * `defineAbility` automatically extends `getRange.maxRange` and generates `beginActiveCast` to
     * snapshot the lunge target into `castPayload` when this is present.
     */
    readonly lunge?: WindupLungeConfig;
    /**
     * Optional custom effect handlers for `{ type: 'custom' }` effects in `abilityEvents`.
     * Merged with any call-site handlers (call-site wins on key collision).
     * Context is `AbilityEventRuntimeContext`; cast as needed.
     */
    readonly customEffectHandlers?: Record<string, AbilityCustomEffectHandler>;
    /**
     * Optional target resolver. If omitted, callers should use `ability.targets`.
     * Use when target count/labels depend on runtime state (e.g. research).
     */
    getTargets?(caster?: Unit, gameState?: unknown): TargetDef[];
    /** AI settings controlling when this ability is used (range check). */
    readonly aiSettings?: AbilityAISettings;
    /**
     * Whom this ability's attack can hit at all, leaving aside range, timing and passing states (a block, a dodge,
     * being held already). Omitted: anybody. `false`: nobody, it only sets things up (a slowing cloud). A function when
     * it depends on the target, by the rule the hit itself uses. The AI leaves units alone that none of its attacks can
     * hit (`abilities/canStrike.ts`).
     */
    readonly canStrike?: false | ((caster: Unit, target: Unit) => boolean);
    /** Caster must have ALL of these unit tags for the AI to consider using this ability. */
    readonly requiredTags?: readonly UnitTag[];
    /** Caster must have NONE of these unit tags for the AI to consider using this ability. */
    readonly forbiddenTags?: readonly UnitTag[];
    /**
     * Multiplies the attacker's flat damage bonus contribution for this ability.
     * Default behavior is 1; use lower values for multi-hit abilities.
     */
    readonly damageModifierMultiplier?: number;
    /**
     * Maximum extra random duration (seconds) this ability adds to individual cells of a
     * ground/air area effect it creates, so the area doesn't disappear all at once. Cells nearer
     * the area's center bias toward the upper half of `[0, durationJitterInSeconds]`; cells nearer
     * the edge bias toward the lower half (the midpoint, `durationJitterInSeconds / 2`, is implicit
     * and not itself configurable). Use with `engine.generateRandomInteger` for a synced result.
     */
    readonly durationJitterInSeconds?: number;
    /**
     * Declares that this ability's targeting and effect originate from a unit other than the caster.
     * - `type: 'pet'` — resolve from the caster's living pets.
     * - `selector: 'nearest'` — the single pet closest to the aim point (or caster if no aim point).
     * - `selector: 'all'` — all living pets of the caster.
     * Use `resolveAbilitySourceUnits` from `abilities/petCommands.ts` to evaluate at runtime.
     *
     * **Preview rule:** when set, `renderTargetingPreview` must draw from the resolved source unit
     * (via `createPetSourcedMovementPreview`), not from the caster. If the command orders a dash
     * on the source unit, import max distance and collision step from the delegate ability (e.g.
     * Pounce 0702) and use terrain-aware preview helpers — not `createPixelTargetPreview`.
     * - `requireFree: true` — only **free** pets count (not `isUnitBusy`, see `game/units/castPriority.ts`):
     *   'nearest' is then the nearest free pet, 'all' every free pet. Pass the engine to
     *   `resolveAbilitySourceUnits` so it can tell.
     */
    readonly abilitySource?: PetAbilitySource;
    /**
     * Time in seconds before the ability's main effect typically fires (windup / telegraph end).
     * Cast behaviours (`castBehaviours` on `abilityTimings` intervals) do the work; use this (or interval
     * ids from `abilityTimings`) for threshold checks. `AbilityBase` also uses it for the
     * default windup movement (`windupMovement`, medium unless set) until `prefireTime` elapses.
     * Use `0` when the main effect is immediate.
     *
     * Cast **duration** and removal of the active ability entry come from `abilityTimings`
     * (`getTotalAbilityDuration` = `max(end)`), not from `prefireTime` alone.
     */
    readonly prefireTime: number;
    /**
     * How fast the caster may walk during the windup (see `windupMovement.ts`); omitted = `medium`.
     * Read in `getUnitEffectiveSpeed`; prefer this over a custom `getAbilityStates` penalty.
     */
    readonly windupMovement?: WindupMovementPreset;
    /**
     * Cast seconds the primary windup window starts. Omitted = 0, so the preset covers the opening of the
     * cast. Set this when the lock should begin later (after a slide) and the caster walks freely before it.
     */
    readonly windupMovementFrom?: number;
    /**
     * Further movement windows after the primary one (a heavy windup, then stopped through the attack).
     * The slowest window that covers a moment wins. See `windupMovement.ts`.
     */
    readonly movementSpans?: readonly WindupMovementSpan[];
    /** Particle aura the caster wears while this ability is active (e.g. breeze lines on a dash). Render-only. */
    readonly activeParticleAura?: BuffParticleAuraDef;
    /**
     * Combo built into the card, shown as {Combo N}: how many times this ability may appear in one combo chain
     * and still open a combo window (its N+1th appearance ends the chain). Merged with research Combo (larger
     * wins; unlimited wins). See `comboAppearances`.
     */
    readonly innateCombo?: number;
    /** "Combo A": this ability's class for combo follow-ups (`comboCancel/comboClasses.ts`). */
    readonly comboClass?: ComboClass;
    /**
     * "Combos into B or C": only abilities of these classes may follow at this ability's combo window. Empty:
     * nothing may follow (the cast ends the chain). Omitted: any ability may follow.
     */
    readonly combosInto?: readonly ComboClass[];
    /** End of the windup movement window in cast seconds; omitted = `prefireTime`. */
    readonly windupMovementUntil?: number;
    /**
     * Cast-seconds end of the primary movement window for this caster (research that lengthens a spin
     * or a throw). When it returns a number, it replaces `windupMovementUntil` for that caster.
     */
    getWindupMovementUntil?(caster: unknown): number | undefined;
    /**
     * Extra movement windows for this caster, in place of `movementSpans` (a second aimed throw that
     * keeps the caster stopped longer). Return nothing to keep the static spans.
     */
    getMovementSpans?(caster: unknown): readonly WindupMovementSpan[] | undefined;
    /**
     * `abilityTimings` interval `id` after which windup target-tracking stops ("fires").
     * When set, tracking mechanics that would otherwise cut off at `prefireTime` (e.g. the
     * telegraph aim in `telegraphTracking.ts`) instead freeze once the named interval starts.
     * Falls back to `prefireTime` when unset or the id is not found — see
     * `getTrackTargetCutoffElapsed` in `abilityTimings.ts`. Reusable by other "track the target
     * until X" mechanics beyond the telegraph.
     */
    readonly trackTargetUntilLabel?: string;
    /**
     * Called by the engine every tick while the cast is inside a `'tracking'`-tagged timing interval
     * (see `isInTrackingWindow`). Re-aim the cast at its target here (e.g. update `castPayload`); once the
     * tracking window closes the engine stops calling it and the aim holds. Runs after telegraph tracking.
     */
    onTrackingTick?(engine: unknown, caster: Unit, active: ActiveAbility): void;
    /** Bright N tier for light-leaving abilities (see `brightKeyword.ts`). */
    readonly bright?: number;
    /**
     * Reusable keyword uses (see `keywords/`), resolved in order by `runAbilityKeywords`.
     * Named `keywordUses` because `keywords` is already the nestedCard lifecycle map.
     */
    readonly keywordUses?: readonly AbilityKeywordUse[];

    /**
     * CrowdSpacing mass resolver: while this ability is in an `AbilityPhase.Windup` interval the caster is
     * braced (acts as a wall, never pushed). Default `true`; set `false` for windups that should still be
     * jostled. See `game/crowdSpacing/mass/crowdBracing.ts`.
     */
    readonly crowdBraceDuringWindup?: boolean;

    /**
     * How an interrupt (stun, knockback, wall-unstick) treats this cast. Applied by
     * `interruptUnitAbilities` in `game/units/unitAbilityLifecycle.ts`.
     * Omitted fields use `DEFAULT_ABILITY_INTERRUPT_POLICY` (see `resolveAbilityInterruptPolicy`).
     *
     * - `beforeCooldown: 'cancel'` (default): refund the cost and remove the cast.
     * - `beforeCooldown: 'skipToCooldown'`: no refund; snap the cast to the start of its
     *   Cooldown/CoopCooldown interval so the full cooldown still runs. Falls back to `cancel`
     *   when the ability has no cooldown interval.
     * - `duringCooldown: 'ignore'` (default): the cooldown runs out and the cast is kept.
     * - `duringCooldown: 'end'`: end the cast immediately (no refund). Effects the cast already
     *   launched (projectiles, terrain) are unaffected.
     */
    readonly interruptPolicy?: AbilityInterruptPolicy;

    /**
     * Optional strike pauses, in seconds. An omitted field uses the default.
     * `n * FIXED_DT` is an n-tick hitch at tempo 1. `0` means that side does not pause.
     */
    readonly hitImpact?: HitImpact;

    /**
     * Fraction of the HP this ability's attacks remove that a player unit banks as injury. Omitted =
     * `DEFAULT_DAMAGE_INJURY_RATIO`. Passed to damage by `attackInjuryOptions` (`game/units/injury.ts`).
     */
    readonly injuryRatio?: number;

    /**
     * Optional per-cast mode toggle (e.g. push/pull). Mode is committed on the BattleOrder and
     * copied to ActiveAbility at cast start — behaviours read `ctx.abilityMode`, not UI state.
     */
    readonly abilityModes?: AbilityModesConfig;

    /**
     * Half-open timing intervals for UI (timeline, segmented cooldown ring) and duration (`max(end)`).
     * Required on every ability; use `abilities/abilityTimings.ts` helpers.
     */
    readonly abilityTimings: AbilityTimingEntry[];

    /**
     * Optional. When provided (with `caster` / `gameState`), overrides `abilityTimings` for that cast
     * (timeline, `getTotalAbilityDurationForCast`). Registry tests and static fallbacks still use `abilityTimings`.
     */
    getAbilityTimings?(caster?: Unit, gameState?: unknown): AbilityTimingEntry[];

    /**
     * Get tooltip lines for the card UI.
     *
     * Prefer named tokens + binders for numbers affected by research (Mighty, Training flat):
     * templates with `{{DAMAGE}}` / `{{MAX_TARGETS}}` etc., a `TooltipTokenBindings` map, and
     * `formatTooltipLines(lines, bindings, resolveTooltipContext(gameState, { ability: this }))`.
     * Pass the resulting `TooltipSegment[][]` to AbilityTooltip via `segmentLines`, or bridge
     * as legacy `{value}` / `{text:#hex}` strings during migration.
     *
     * Legacy: use `{value}` in a line for dynamic parts (e.g. "Hit {1} enemy for {8} damage").
     * Dynamic segments are rendered in a distinct colour. Unmigrated abilities may keep `{N}`.
     *
     * `gameState` is the battle engine in combat, or a research bag
     * (`{ researchTrees, researchNodeLevels }`) on character select so out-of-battle tooltips
     * can resolve the same damage modifier as mission spawn.
     */
    getTooltipText(gameState?: unknown): string[];

    /**
     * Optional. One short line about what using the card feels like, shown under the card text on
     * hover. No mechanics: those belong in `getTooltipText` (see writing-style-abilities STYLE.md).
     */
    flavorText?: string;

    /**
     * Optional. Resolves this ability's base damage for display / cast helpers when a caster
     * is available. Prefer `getAbilityDamageForDisplay` (full flat + mult + stackSize path).
     * When `caster` is omitted, returns the raw ability number with no modifiers applied.
     */
    getDamage?(caster?: Unit): number;

    /**
     * Optional. Called exactly once when an active ability entry is created (same tick as the order
     * that started the cast). Use for one-time setup (snapshots, resolved positions) and store data on
     * `active.castPayload` instead of relying on the first tick or phase boundaries.
     */
    beginActiveCast?(
        engine: unknown,
        caster: Unit,
        targets: ResolvedTarget[],
        active: ActiveAbility,
    ): void;

    /**
     * Return active ability states at the given elapsed time (e.g. movement penalties, blocking).
     * Used by the engine alongside other unit logic; it does **not** control when the cast ends.
     * The active ability entry is removed when elapsed time reaches `getTotalAbilityDuration` from
     * `abilityTimings`, regardless of whether this method returns an empty list earlier or later.
     */
    getAbilityStates(currentTime: number): AbilityStateEntry[];

    /**
     * Optional. When implemented, `Unit` prefers this over `getAbilityStates` so per-cast data
     * (e.g. `castPayload` from `beginActiveCast`) can affect movement penalties and similar.
     */
    getAbilityStatesForActive?(currentTime: number, active: ActiveAbility): AbilityStateEntry[];

    /**
     * Optional. Render a preview while the ability is active (e.g. enemy telegraph).
     * Visible to all players. Called each frame until the ability ends.
     */
    renderActivePreview?(
        gr: IAbilityPreviewGraphics,
        caster: Unit,
        activeAbility: ActiveAbility,
        /** Cast "now" on the caster's clock (`localNow(caster, engine.gameTime)`), NOT world time. Use `getCastElapsedAt(activeAbility, gameTime)`. */
        gameTime: number,
        /**
         * Engine context for previews that depend on run-wide state (e.g. darkness upgrades) or on the
         * viewer (e.g. a charge telegraph greys out once it has already hit the local player's unit).
         */
        engine?: ActivePreviewEngineContext,
    ): void;

    /**
     * Optional. When true, this ability's launched projectile renders its own active-preview
     * telegraph via `renderProjectilePreview` for as long as it's in flight — independent of the
     * casting unit's ActiveAbility/interrupt state. Use for lobbed AoE abilities whose impact
     * preview must keep showing even if the caster is interrupted or killed mid-flight.
     */
    projectileRendersActivePreview?: boolean;

    /**
     * Optional. Companion to `projectileRendersActivePreview` — renders the preview for one
     * in-flight projectile (looked up via `Projectile.sourceAbilityId`), called each frame while
     * the projectile is active.
     */
    renderProjectilePreview?(
        gr: IAbilityPreviewGraphics,
        projectile: unknown,
        gameTime: number,
    ): void;

    /**
     * Optional. Returns a visual-only world-space offset for the caster while this cast is active.
     * This does not mutate simulation position, collision, or pathing.
     */
    getCasterRenderOffset?(
        caster: Unit,
        activeAbility: ActiveAbility,
        gameTime: number,
        gameState?: unknown,
    ): AbilityRenderOffset | null;

    /**
     * Optional. If provided, player-targeting range is validated (min/max distance).
     * For unit targets, distance is caster-to-target-unit center.
     */
    getRange?(caster: Unit): { minRange: number; maxRange: number } | null;

    /**
     * Optional. Range, area and target count for the tooltip reach row, for an ability whose numbers do not
     * sit on its select hitbox (a field laid by a buff, a summon). Each field set here replaces the one
     * `getAbilityReach` derives (`abilities/abilityReach.ts`); `mod` is the caster's research modifier.
     */
    getReach?(mod: AbilityModifier): Partial<AbilityReach>;

    /**
     * Optional. Render targeting preview using Pixi Graphics (range rings, crosshair, etc.).
     * Called each frame while the player is selecting a target.
     */
    renderTargetingPreview?(
        gr: IAbilityPreviewGraphics,
        caster: Unit,
        currentTargets: ResolvedTarget[],
        mouseWorld: { x: number; y: number },
        units: Unit[],
        gameState?: unknown,
    ): void;

    /**
     * Optional. Extra preview drawn after a select-target hitbox preview, both while targeting and
     * for committed-order ghosts (e.g. the turrets Whirl would echo). For extras that need the aim, use
     * `SelectTargetDef.renderPreviewExtras`.
     */
    renderSelectTargetPreviewExtras?(
        gr: IAbilityPreviewGraphics,
        caster: Unit,
        gameState?: unknown,
    ): void;

    /**
     * Optional. Drawn with the invalid-pick cross. Deploy Turret and Repair Post use it for the
     * scrap count under that cross while the caster is short of dropped weapons.
     */
    renderInvalidSelectCaption?(
        gr: IAbilityPreviewGraphics,
        caster: Unit,
        aim: { x: number; y: number },
        gameState: unknown,
        select: { label: string },
    ): void;

    /**
     * Optional. Render additional targeting preview for already-selected targets (for multi-target abilities).
     * Called immediately after renderTargetingPreview, once per frame while selecting targets.
     * `abilityMode` is the mode the cast will use (the slot's picked mode, or the order's / cast's committed
     * one) when known, so mode-dependent shapes preview correctly; undefined means the default mode.
     */
    renderTargetingPreviewSelectedTargets?(
        gr: IAbilityPreviewGraphics,
        caster: Unit,
        currentTargets: ResolvedTarget[],
        mouseWorld: { x: number; y: number },
        units: Unit[],
        gameState?: unknown,
        abilityMode?: string,
    ): void;

    /**
     * Optional. Called when a select click is stored, including picks collected before the cast
     * starts. Use it for visuals that should begin on that click rather than on a later tick.
     */
    onPreviewSelectCollected?(
        engine: unknown,
        caster: Unit,
        label: string,
        target: ResolvedTarget,
    ): void;

    /**
     * Optional. If this ability is currently providing a block (e.g. Raise Shield), return the arc in radians.
     * The arc is the range of angles (from the defender's perspective) from which an attack will be blocked.
     * Called when checking if an attack can be blocked; only blocking abilities implement this.
     */
    getBlockingArc?(
        caster: Unit,
        activeAbility: ActiveAbility,
        currentTime: number,
    ): { arcStartAngle: number; arcEndAngle: number } | null;

    /**
     * Optional. Called on this ability when its attack is blocked by a blocking ability (e.g. Raise Shield).
     * Each ability implements the behaviour when its attack is blocked: e.g. projectile abilities
     * destroy the projectile, melee abilities do nothing, charging abilities knock back the attacker.
     * Blocking abilities (the defender) never need to implement this — omit it entirely.
     */
    onAttackBlocked?(
        engine: unknown,
        defender: Unit,
        attackInfo: AttackBlockedInfo,
    ): void;

    /**
     * Optional. Called by projectile logic when a projectile reaches max range or hits a target.
     * Use this for on-expire side effects like explosions.
     */
    onProjectileExpired?(
        engine: unknown,
        caster: Unit,
        projectile: unknown,
        hitUnitId?: string,
    ): void;

    /**
     * Optional. Like `onProjectileExpired`, for a projectile whose caster is gone (killed and cleared from the
     * field while it was in flight). Without it such a projectile expires with no effect. The projectile still
     * carries `sourceTeamId`, `sourceUnitId` and `expireData`; use this when the effect should land regardless.
     */
    onProjectileExpiredWithoutCaster?(engine: unknown, projectile: unknown, hitUnitId?: string): void;

    /**
     * @deprecated Prefer `abilityEvents[AbilityEventType.ON_BLOCK_SUCCESS]` rules for new abilities.
     * Called on the blocking ability when it successfully blocks an attack.
     * Receives the engine, defender (unit holding the shield), and attackInfo (includes attackSourceX/Y for retaliation direction).
     */
    onBlockSuccess?(engine: unknown, defender: Unit, attackInfo: AttackBlockedInfo): void;

    /**
     * Optional. Called at round start for each alive unit that has this ability.
     * Use for passive round-start effects (e.g. armour from terrain, resource charges).
     */
    onRoundStart?(unit: Unit, engine: import('../game/EngineContext').EngineContext): void;
    /** Swap network config. When present, this ability starts hidden and activates via the swap evaluator. */
    readonly swapConfig?: AbilitySwapConfig;
    /**
     * Companion ability IDs granted free with this primary pick (do not occupy a prep slot).
     * Companions should usually carry the `secondary` tag. Example: Gather Light → Imbued Mace.
     */
    readonly attachedAbilityIds?: readonly string[];
    /**
     * Clip played on the actor that performs this ability. The actor stores the request.
     * Only a renderer that knows the type and variant draws it.
     */
    readonly animation?: ActorAnimationRequest;
}

/** Information about an attack that was blocked. */
export interface AttackBlockedInfo {
    type: 'projectile' | 'melee' | 'charging';
    /** Present for projectile: the projectile. The attacking ability should deactivate it (e.g. set active = false). */
    projectile?: unknown;
    /** Unit ID of the attacker. */
    sourceUnitId?: string;
    /** World position of the attack source (projectile position or attacker position). Used for retaliation direction. */
    attackSourceX?: number;
    attackSourceY?: number;
    /**
     * Id of the attacking ability. `dealAttackDamage` tags the hit's `damage_taken` with it
     * (`source: { kind: 'ability', abilityId }`) unless the caller passes its own `source`.
     */
    abilityId?: string;
}

/**
 * Check whether a unit can afford the resource cost for an ability.
 */
export function canAffordAbility(unit: Unit, ability: AbilityStatic): boolean {
    for (const cost of getAbilityResourceCosts(ability, unit)) {
        const resource = unit.getResource(cost.resourceId);
        if (!resource) return false;
        if (cost.allowPartialIfPositive) {
            if (resource.current <= 0) return false;
            continue;
        }
        if (!resource.canAfford(cost.amount)) return false;
    }
    return true;
}

/**
 * Spend the resource cost for an ability. Returns false if cannot afford.
 */
export function spendAbilityCost(unit: Unit, ability: AbilityStatic): boolean {
    const costs = getAbilityResourceCosts(ability, unit);
    if (costs.length === 0) return true;
    if (!canAffordAbility(unit, ability)) return false;
    // Inverted costs (Heat) are paid last, so a host they take slots from (Charge) has already paid its own.
    const ordered = [...costs].sort(
        (a, b) => Number(unit.getResource(a.resourceId)?.inverted ?? false) - Number(unit.getResource(b.resourceId)?.inverted ?? false),
    );
    for (const cost of ordered) {
        const resource = unit.getResource(cost.resourceId);
        if (!resource) return false;
        if (cost.allowPartialIfPositive) {
            resource.current -= cost.amount;
            continue;
        }
        if (!resource.spend(cost.amount)) return false;
    }
    return true;
}

/**
 * Refund the resource cost for an ability (e.g. when the ability is interrupted).
 * `elapsed` is how far into the cast the interruption happened; if it's at or past the
 * ability's `doNotRefund` cutoff (see `getDoNotRefundCutoffElapsed`), no refund is given.
 */
export function refundAbilityCost(
    unit: Unit,
    ability: AbilityStatic,
    elapsed: number,
    /** The cast being refunded: its combo place prices the refund. Omitted: refunds a fresh cast's cost. */
    cast?: ComboChainPlace,
): void {
    if (elapsed >= getDoNotRefundCutoffElapsed(ability, unit)) return;
    const costs = getAbilityResourceCosts(ability, unit, cast ? comboCostContextOfCast(cast) : null);
    // Inverted costs (Heat) are refunded first, so the slots they free can take the host's (Charge's) refund.
    const ordered = [...costs].sort(
        (a, b) => Number(unit.getResource(b.resourceId)?.inverted ?? false) - Number(unit.getResource(a.resourceId)?.inverted ?? false),
    );
    for (const cost of ordered) {
        const resource = unit.getResource(cost.resourceId);
        if (resource) resource.add(cost.amount);
    }
}

/** Resolve runtime targets for an ability (dynamic if provided, otherwise static). */
export function getAbilityTargets(ability: AbilityStatic, caster?: Unit, gameState?: unknown): TargetDef[] {
    return ability.getTargets ? ability.getTargets(caster, gameState) : ability.targets;
}

/** The combo fields of a cast (`ActiveAbility`) that price it. */
export type ComboChainPlace = Pick<ActiveAbility, 'comboCount' | 'comboChainIds'>;

/** The combo place a running (or paused) cast was cast at. */
export function comboCostContextOfCast(cast: ComboChainPlace): ComboCostContext {
    const chain = cast.comboChainIds;
    return {
        comboCount: cast.comboCount ?? 1,
        ...(chain && chain.length > 0 ? { previousAbilityId: chain[chain.length - 1] } : {}),
    };
}

/**
 * The combo place of the unit's next cast: a follow-up already chosen (`pendingComboCount`, set by
 * `OrderManager` once a conditional-cancel pick is made), or the one it would be while a cast is paused at
 * its combo window (every conditional-cancel follow-up is a combo link). Null: a fresh cast.
 */
export function nextCastComboCostContext(unit: Unit): ComboCostContext | null {
    if (unit.pendingComboCount !== undefined) {
        const chain = unit.pendingComboChainIds;
        return {
            comboCount: unit.pendingComboCount,
            ...(chain && chain.length > 0 ? { previousAbilityId: chain[chain.length - 1] } : {}),
        };
    }
    // Optional chaining: light test doubles of a Unit may carry no cast list.
    const paused = unit.activeAbilities?.find((a) => a.conditionalCancelPaused === true);
    if (!paused) return null;
    return { comboCount: (paused.comboCount ?? 1) + 1, previousAbilityId: paused.abilityId };
}

type AbilityCostLookup = (abilityId: string) => Pick<AbilityStatic, 'comboFollowUpCost' | 'combosInto'> | undefined;

/**
 * Whether a follow-up pays the previous link's combo toll. `combosInto` omitted means the window takes any
 * ability. A list admits only those combo classes, and an empty list admits none.
 */
function comboTollAppliesTo(
    previous: Pick<AbilityStatic, 'combosInto'> | undefined,
    candidate: Pick<AbilityStatic, 'comboClass'>,
): boolean {
    const into = previous?.combosInto;
    if (into === undefined) return true;
    return candidate.comboClass !== undefined && into.includes(candidate.comboClass);
}

let abilityCostLookup: AbilityCostLookup | null = null;

/** Wired from `AbilityRegistry` (like `setAbilityTagResolver`) so the previous link's combo toll can be read. */
export function setAbilityCostLookup(lookup: AbilityCostLookup): void {
    abilityCostLookup = lookup;
}

/**
 * The resource costs of casting `ability`: its base cost(s), plus the unit's `resourceCostFlat`, minus its
 * `comboCostDiscount` at this combo place, plus the previous link's `comboFollowUpCost` when this ability
 * is one its combo window admits.
 *
 * `combo` is the cast's place in a combo chain. Omitted: the unit's next cast (`nextCastComboCostContext`),
 * which is what affordability, spending and the card's cost pips want. Null: a fresh cast.
 */
export function getAbilityResourceCosts(
    ability: AbilityStatic,
    unit?: Unit,
    combo?: ComboCostContext | null,
): ResourceCost[] {
    const costs = ability.resourceCosts && ability.resourceCosts.length > 0
        ? ability.resourceCosts.map((cost) => ({ ...cost }))
        : ability.resourceCost
            ? [{ ...ability.resourceCost }]
            : [];
    const extra = unit?.abilityModifiers?.[ability.id]?.resourceCostFlat ?? 0;
    if (extra !== 0 && costs.length > 0) {
        costs[0] = { ...costs[0], amount: costs[0].amount + extra };
    }
    const place = combo === undefined ? (unit ? nextCastComboCostContext(unit) : null) : combo;
    if (!place) return costs;
    if (ability.comboCostDiscount && costs.length > 0) {
        const discount = comboCostDiscountFor(ability.comboCostDiscount, place.comboCount);
        if (discount > 0) costs[0] = { ...costs[0], amount: Math.max(0, costs[0].amount - discount) };
    }
    const previous = place.previousAbilityId ? abilityCostLookup?.(place.previousAbilityId) : undefined;
    const toll = previous?.comboFollowUpCost;
    if (toll && toll.amount !== 0 && comboTollAppliesTo(previous, ability)) {
        const same = costs.findIndex((cost) => cost.resourceId === toll.resourceId);
        if (same >= 0) costs[same] = { ...costs[same], amount: costs[same].amount + toll.amount };
        else costs.push({ ...toll });
    }
    return costs;
}
