import type { HitboxSpec } from '../hitboxes/HitboxSpec';
import type { IAbilityPreviewGraphics } from './Ability';
import type { Unit } from '../game/units/Unit';
import type { ResolvedTarget } from '../game/types';
import type { SelectStepLunge } from './stepLunge';
import type { UnitTag } from '../game/units/unitTag';
import type { TargetLife, TargetPlayers } from './targetPool';
import type { TileOffset } from '../hitboxes/TileAreaHitboxSpec';

/** AI auto-resolution for a select step (see `buildAiSelectTargets`). */
export type SelectTargetAiHint =
    | { kind: 'pixelFromAnchor'; direction: 'awayFromCaster'; distance: 'maxFromAnchor' };

/** Player clicks to select a target via this hitbox. */
export interface SelectTargetDef {
    kind: 'select';
    label: string;
    hitbox: HitboxSpec;
    filter: 'enemy' | 'ally' | 'any';
    /**
     * Whether this step picks living units (`'living'`, default), corpses (`'corpse'`) or both (`'any'`).
     * A committed corpse is a normal `unit` target; behaviours read it with `engine.getCorpse(unitId)`.
     */
    targetLife?: TargetLife;
    /** Whether this step picks player characters, non-players, or both (`'any'`, default). Applied with `filter`. */
    targetPlayers?: TargetPlayers;
    /** Units carrying any of these tags can never be picked (e.g. `UnitTag.Structure` for forced movement). */
    excludeUnitTags?: readonly UnitTag[];
    /**
     * Only units of these `characterId`s can be picked (e.g. `['lanternite_nest']` for Word: Command). Applied with
     * `filter`, so pair it with `filter: 'any'` when the unit may be on any team.
     */
    requireCharacterIds?: readonly string[];
    allowMiss?: boolean;
    /**
     * Ask for this pick when the select's interval is about to enter, even when it is the cast's
     * first select. By default a first pixel-aim (`nullHitbox`) pick is collected up front, before
     * the cast starts (see `findPreviewDeferredSelectLabel`). Only affects selects with `start > 0`.
     */
    pickAtEntry?: boolean;
    /**
     * Confirmation whose aim is the caster's position. The pointer does not move the shape.
     * Lock-on highlights still come from the hitbox (units in range). Any click confirms.
     * Place the select after windup (`start > 0`, not a `nullHitbox`) so ITS plays the windup,
     * then pauses on this step. Example: Whirl's ring.
     */
    confirmAtCaster?: boolean;
    /**
     * Ask for this pick in the same pause as the previous one, before the cast order is queued
     * and before any simulation time passes. The previous select is the one collected up front.
     */
    chainImmediately?: boolean;
    /**
     * Let the caster be a valid candidate for this select step (e.g. a self-castable
     * `filter: 'ally'` heal). Requires the paired hitbox to also opt in (e.g.
     * `unitRangeHitbox(range, minRange, true)`) — this flag alone does not surface the
     * caster if the hitbox itself already excluded them from the raw candidate list.
     * Defaults to false (every hitbox excludes the caster by convention).
     */
    includeSelf?: boolean;
    /**
     * How many targets this timing window is expected to hit simultaneously.
     * Drives the preview highlight count. Defaults to the hitbox's own `numTargets`
     * (i.e. `selectDef.hitbox.numTargets`), which is itself 1 unless overridden.
     * Set explicitly only when the targetDef highlight count should differ from the hitbox default.
     */
    numTargets?: number;
    /**
     * How committed lock-on IDs are treated at resolve time.
     * - `'tether'` (default when omitted): melee-style forgiveness — locked units may still
     *   count when outside the hitbox but within the tether bubble.
     * - `'strictHitbox'`: committed units count only if still inside the hitbox at resolve
     *   (no tether). Remaining slots fill from other in-shape units (priority fill).
     */
    lockOnMode?: 'tether' | 'strictHitbox';
    /**
     * The step faces the point the player clicked, never its first lock-on (Collapse's cone). Committed-order
     * previews then draw the hitbox at the click (`resolveCommittedSelectAim`), as the cast will release it;
     * the cast itself reads the click with `resolveSelectStepAim`. Default: the step follows its lock-on.
     */
    aimAtClick?: boolean;
    /**
     * Extra hitboxes resolved on the same select click (e.g. Imbued Mace light cone).
     * Order.targets convention: `[primary0..P-1, companion0..C-1, …, aimPixel]`.
     * Preview/commit append companion candidates after primary; resolve uses strict fill
     * per companion unless that path opts into tether separately.
     */
    companionHitboxes?: Array<{
        hitbox: HitboxSpec;
        numTargets?: number;
        filter?: SelectTargetDef['filter'];
        /**
         * True when this companion strikes even if the primary hitbox has no target (e.g. Bloody
         * Claws' second claw). The preview then always draws it. Default false: drawn only when the
         * primary would connect (e.g. Imbued Mace's light cone).
         */
        independent?: boolean;
    }>;
    /**
     * Extra px beyond (caster.radius + target.radius) at which the windup telegraph tether breaks.
     * When set, the telegraph freezes when distance > caster.radius + target.radius + maxLockOnExtra,
     * rather than using the hitbox-derived default (hitboxMaxRange + 100px).
     */
    maxLockOnExtra?: number;
    /**
     * `label` of an earlier `SelectTargetDef` on this ability (by declaration order in
     * `abilityTimings`). This step's pixel pick — clamp radius, preview line origin, and
     * AI landing resolution — are relative to that prior step's resolved target (e.g. the
     * unit locked in step 1), not the caster.
     */
    anchorLabel?: string;
    /**
     * Anchor this step's pixel pick on a unit instead of an earlier pick: `'casterPet'` is the caster's
     * nearest free living pet (falling back to the nearest pet when none is free; e.g. Spirit Storm repositions
     * the spirit within range of where it stands).
     * Resolved live, so the clamp follows the pet if it moved during the windup. Use with
     * `maxRangeFromAnchor`; wins over `anchorLabel` when both are set.
     */
    anchorUnit?: 'casterPet';
    /** Max distance (px) from the anchor unit center for pixel picks. */
    maxRangeFromAnchor?: number;
    /** Min distance (px) from the anchor for pixel picks (avoids zero-vector launches). */
    minRangeFromAnchor?: number;
    /**
     * When false, a pixel pick beyond the ability's max range stays where it was clicked so
     * `validatePick` can reject it. Omitted means the pick is pulled onto the range ring.
     * Anchor clamps (`maxRangeFromAnchor`) still apply.
     */
    clampPixelToRange?: boolean;
    /** Optional AI auto-resolution for this select step. */
    aiHint?: SelectTargetAiHint;
    /**
     * Rejects a player pick that is illegal for reasons the hitbox cannot see (e.g. terrain).
     * Called with the pick after range clamping, unless `clampPixelToRange` is false. Returning
     * false ignores the click and keeps the targeting cursor active. Must be a pure function of
     * `engine` state and the arguments.
     */
    validatePick?(ctx: {
        caster: Unit;
        engine: unknown;
        pick: ResolvedTarget;
        collectedTargets: Record<string, ResolvedTarget>;
    }): boolean;
    /**
     * Limits how far this pick may turn from an earlier pick (e.g. combo follow-ups that can
     * only swing slightly further round). The aim direction from the caster is clamped to within
     * `maxDegrees` either side of the direction to the target committed for `fromLabel`; the clamp
     * applies to lock-on, preview and the committed aim alike (`constrainSelectAim`).
     */
    turnLimit?: SelectTurnLimit;
    /**
     * Extra drawing for this step's preview at the current aim, on top of the hitbox: both while
     * targeting and for committed-order ghosts (`renderSelectTargetDef`). Use it to forecast what the
     * pick will do there, e.g. Gather Stone's rock label and the enemies Grinding Debris will hit.
     * Must only read `engine` state; `aim` is the hitbox's aim (after lunge and turn-limit clamps).
     */
    renderPreviewExtras?(
        gr: IAbilityPreviewGraphics,
        ctx: { caster: Unit; aim: { x: number; y: number }; engine: unknown },
    ): void;
    /**
     * Step lunge: at the start of this step's interval the caster physically steps toward this step's
     * own target (up to `distance` px, over `duration` s, only as far as needed to bring it within the
     * hitbox's reach). For multi-strike abilities; single-strike abilities use the ability-level
     * windup lunge (`AbilityStatic.lunge`). See `abilities/stepLunge.ts`.
     */
    lunge?: SelectStepLunge;
}

/** See `SelectTargetDef.turnLimit`. */
export interface SelectTurnLimit {
    /** `label` of an earlier select step on the same ability. */
    fromLabel: string;
    /** Max turn either side of that step's aim, in degrees. */
    maxDegrees: number;
}

/**
 * Pause ITS after windup (or whenever this interval enters) so the player can confirm
 * or undo. Click does not change ability geometry — preview draws `radius` at the
 * ability source (caster, or pet when `abilitySource: 'pet'`).
 *
 * Preview only: it carries no pick, so a real cast runs straight through it and an order may omit it.
 */
export interface ConfirmRadiusTargetDef {
    kind: 'confirmRadius';
    label: string;
    /** Preview circle radius in world px. */
    radius: number;
    /**
     * Tile footprint to preview instead of the circle: these offsets around the source's tile (e.g. a
     * `tileShapes.disc` shared with the ability's tile-based payoff, so the preview shows the exact tiles).
     */
    tileShape?: readonly TileOffset[];
    /** When true (default), any click confirms. */
    allowMiss?: boolean;
}

/** Reuse a target that was committed by an earlier SelectTargetDef timing. */
export interface HitTargetDef {
    kind: 'hit';
    labels: string[];
}

export type TimingTargetDef = SelectTargetDef | ConfirmRadiusTargetDef | HitTargetDef;

/** Target defs that pause ITS for player input (select lock-on or confirm-radius). */
export type InteractiveTargetDef = SelectTargetDef | ConfirmRadiusTargetDef;

export function isSelectTargetDef(d: TimingTargetDef): d is SelectTargetDef { return d.kind === 'select'; }
export function isConfirmRadiusTargetDef(d: TimingTargetDef): d is ConfirmRadiusTargetDef {
    return d.kind === 'confirmRadius';
}
export function isInteractiveTargetDef(d: TimingTargetDef): d is InteractiveTargetDef {
    return d.kind === 'select' || d.kind === 'confirmRadius';
}
export function isHitTargetDef(d: TimingTargetDef): d is HitTargetDef    { return d.kind === 'hit'; }
