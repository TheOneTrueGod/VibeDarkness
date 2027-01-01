/**
 * Runtime tags on battle {@link Unit} instances (visibility, UI, etc.).
 * Serialized on checkpoints when present; unknown strings from JSON are dropped.
 */

import type { Unit } from './Unit';

export enum UnitTag {
    /** Player near a living Crystal; enemies treat this unit as not visible for targeting. */
    ProtectedByCrystal = 'protectedByCrystal',
    /** Boss unit — e.g. arcade boss HP bar in battle UI. */
    Boss = 'boss',
    /** Boar enemy — used for objective marker targeting. */
    Boar = 'boar',
    /**
     * Takes no damage and shows no health bar, but is still a body: it is aimed at, counts as hit, blocks, and can be
     * pushed, lifted or flung (what it collides with is hurt, it is not). Picked last (`units/hitPriority.ts`).
     */
    Invincible = 'invincible',
    /**
     * Nothing touches it: never aimed at or hit, takes no damage, is not moved by force or crowd-controlled, and has
     * no unit collision. For a state a unit enters and leaves (burrowed). A character that is always so sets
     * `UnitDefEntry.intangible`. See `Unit.isIntangible()`.
     */
    Intangible = 'intangible',
    /** Boss is enraged — triggers alternate ability set and increased aggression. */
    Enraged = 'enraged',
    /** Stationary structure (e.g. a lanternite_nest, swarm_nest or Garden Heart node) — AI targeting plus
     *  CrowdSpacing anchor (occupies space, never displaced). Immune to knockback and
     *  other forced movement, and to stuns and every other hard CC (see {@link isImmuneToHardCc}). */
    Structure = 'structure',
    /**
     * Heavy / boss-scale unit that occupies CrowdSpacing space but is never displaced by it.
     * Independent of {@link UnitTag.Boss} — apply wherever a unit must stand its ground.
     */
    CrowdSpacingAnchor = 'crowdSpacingAnchor',
    /**
     * Unit does not participate in CrowdSpacing at all — neither displaced nor displacing others.
     * Applied to fixed test-fixture probes (e.g. `testing/fixtures/targetDummies.ts`) whose exact,
     * unmoving position deterministic hitbox/timing assertions depend on.
     */
    CrowdSpacingExempt = 'crowdSpacingExempt',
    /**
     * Illusory copy of another unit (e.g. Displacer clones). Clones are not bosses, never count
     * toward `eliminateAllEnemies`, and their casts never re-trigger clone-mirroring abilities.
     */
    Clone = 'clone',
    /**
     * Boss that still shows its normal (small) world health bar, overriding the usual
     * {@link UnitTag.Boss} bar-hiding. Lets the Displacer Spirit look identical to its clones.
     */
    ShowHpBar = 'showHpBar',
    /** Cannot bleed: bleed stacks are never applied (`applyBleedStack`), e.g. the Garden Heart's plants. */
    BleedImmune = 'bleedImmune',
    /**
     * Ignores every hard CC (stun, stagger, lift), forced movement (knockback, pull) and CC interrupts,
     * before armour is consulted: armour is never spent and `ExposedBuff` never applies. See {@link isCcImmune}.
     */
    CcImmune = 'ccImmune',
    /**
     * Kin of the Garden Heart (the Heart, its nodes, seeds and Hive spawn). Plain tag: the only meaning is the
     * `allExceptKin` hit rule (Wild attacks), which spares units carrying it. See `game/hitRule.ts`.
     */
    GardenKin = 'gardenKin',
    /** A Garden Heart node kind (Thornspitter, Pod Mortar, Gloam Lily, Hive Gourd, Creeper); objective and marker targeting. */
    GardenNode = 'gardenNode',
    /**
     * A board piece (the chess army; units with the `boardPiece` component, see `game/boardPieces/`). Plain tag
     * for objective and marker targeting, e.g. "clear the board" (`noLivingUnitWithTag`).
     */
    BoardPiece = 'board_piece',
    /**
     * The unit is in a scripted cutscene (e.g. a mission finale): it takes no damage or HP loss of any kind
     * (hits, DoTs, HP drains) and never owes orders, so the battle plays on without pausing for it.
     * See {@link isInCutscene}. Applied by the `addUnitTag` trigger action.
     */
    Cutscene = 'cutscene',
    /**
     * Only ever stands on cell centres (chess pieces): a push moves it whole squares and a fall lands it on a free one.
     * Unlike a structure it can be knocked back, flung and stunned. Rules in `units/gridBound.ts`.
     */
    GridBound = 'gridBound',
    /** Leaves no corpse even when its def says it does: it was used up, not killed (e.g. a scout that became a nest). */
    NoCorpse = 'noCorpse',
    /** Units an objective counts, e.g. the tokens of a kill-count onslaught (`unitsWithTagKilled`). */
    ObjectiveTarget = 'objectiveTarget',
}

/** True while the unit carries {@link UnitTag.Cutscene}: immune to all HP loss and never owes orders. */
export function isInCutscene(unit: Pick<Unit, 'tags'>): boolean {
    return unit.tags.includes(UnitTag.Cutscene);
}

/** Bosses hide their world HP bar (they use the boss HUD) unless tagged {@link UnitTag.ShowHpBar}. */
export function hidesWorldHpBar(unit: Unit): boolean {
    return unit.tags.includes(UnitTag.Boss) && !unit.tags.includes(UnitTag.ShowHpBar);
}

const UNIT_TAG_VALUES = new Set<string>(Object.values(UnitTag));

/** Returns true if `value` is a known {@link UnitTag}. */
export function isUnitTag(value: string): value is UnitTag {
    return UNIT_TAG_VALUES.has(value);
}

/** Parse checkpoint / wire `tags` into only known enum values. */
export function parseUnitTagsFromJSON(raw: unknown): UnitTag[] {
    if (!Array.isArray(raw)) return [];
    const out: UnitTag[] = [];
    for (const item of raw) {
        if (typeof item === 'string' && isUnitTag(item)) out.push(item);
    }
    return out;
}

export function hasUnitTag(unit: Unit, tag: UnitTag): boolean {
    return unit.tags.includes(tag);
}

/** Structures and Intangible units cannot be knockbacked, pulled, nudged, lifted, or otherwise forcibly displaced. */
export function isImmuneToForcedMovement(unit: Unit): boolean {
    return hasUnitTag(unit, UnitTag.Structure) || unit.isIntangible();
}

/** See {@link UnitTag.GridBound}. */
export function isGridBound(unit: Unit): boolean {
    return hasUnitTag(unit, UnitTag.GridBound);
}

/** A unit that never walks anywhere: a structure, or one that only moves square to square. */
export function neverWalks(unit: Unit): boolean {
    return hasUnitTag(unit, UnitTag.Structure) || isGridBound(unit);
}

/** Units that ignore all crowd control ({@link UnitTag.CcImmune}); checked at the top of every shared CC gate. */
export function isCcImmune(unit: Unit): boolean {
    return hasUnitTag(unit, UnitTag.CcImmune);
}

/**
 * Units no hard CC (stun, stagger, grab, lift) can land on: {@link UnitTag.CcImmune} units, structures and
 * Intangible units.
 * Checked at the top of the shared hard-CC gate, so no armour is spent and `ExposedBuff` never applies.
 * Unlike `CcImmune`, a structure can still be interrupted by a plain CC interrupt.
 */
export function isImmuneToHardCc(unit: Unit): boolean {
    return isCcImmune(unit) || hasUnitTag(unit, UnitTag.Structure) || unit.isIntangible();
}

/** Units that never take bleed stacks ({@link UnitTag.BleedImmune}). */
export function isImmuneToBleed(unit: Unit): boolean {
    return hasUnitTag(unit, UnitTag.BleedImmune);
}

/** Clones are illusions: excluded from "eliminate all enemies" conditions. */
export function isCloneUnit(unit: Unit): boolean {
    return hasUnitTag(unit, UnitTag.Clone);
}

export function addUnitTag(unit: Unit, tag: UnitTag): void {
    if (!unit.tags.includes(tag)) {
        unit.tags = [...unit.tags, tag];
    }
}

export function removeUnitTag(unit: Unit, tag: UnitTag): void {
    unit.tags = unit.tags.filter((t) => t !== tag);
}
