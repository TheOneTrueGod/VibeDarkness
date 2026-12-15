/**
 * Unit stacks: one token (`Unit.stackSize` > 1) stands for several creatures of the same kind.
 *
 * - `hp`/`maxHp` belong to the front member; damage that kills it carries into the next one
 *   (`applyDamageToUnitDetailed` in `unitDamage.ts`), and each death lowers `stackSize` by one.
 * - A stack is one target: multi-target attacks hit it at most once (`assignHitSlots`) and knockback
 *   moves the whole token.
 * - Damage dealt scales with the count through {@link getStackDamageMultiplier}.
 *
 * Tuning lives here so the curve can change without touching combat code.
 */

/** Stack damage curve. Each member after the first adds `bonusPerExtraMember` × base damage. */
export const STACK_DAMAGE_SCALING = {
    /** 0.2 → a stack of 2 deals 1.2×, 5 deals 1.8×, 6 deals 2×. */
    bonusPerExtraMember: 0.2,
} as const;

/** Damage multiplier for a stack of `stackSize` (1 for a lone unit; never below 1). */
export function getStackDamageMultiplier(stackSize: number): number {
    const extraMembers = Math.max(0, Math.floor(stackSize) - 1);
    return 1 + extraMembers * STACK_DAMAGE_SCALING.bonusPerExtraMember;
}

/** One stack-size outline tier: applies while `stackSize < below`. */
export interface StackOutlineTier {
    readonly name: string;
    /** Exclusive upper bound; the last tier uses `Infinity`. */
    readonly below: number;
    readonly color: number;
    /** Alpha of the band inside the unit's edge (`STACK_OUTLINE_INSET`); the outside band is always opaque. Default 1. */
    readonly innerAlpha?: number;
}

/**
 * Outline colour per stack size, ordered by `below`. Stacks of 1 get no outline. Tune thresholds/colours here.
 */
export const STACK_OUTLINE_TIERS: readonly StackOutlineTier[] = [
    { name: 'light gray', below: 10, color: 0xd1d5db, innerAlpha: 0.5 },
    { name: 'dark gray', below: 25, color: 0x4b5563 },
    { name: 'bronze', below: 50, color: 0xcd7f32 },
    { name: 'silver', below: 75, color: 0xe5e7eb },
    { name: 'gold', below: Infinity, color: 0xfacc15 },
];

/** The stack outline straddles the unit's edge: this many px inside its radius… */
export const STACK_OUTLINE_INSET = 1;
/** …and this many px outside it. */
export const STACK_OUTLINE_OUTSET = 2;

/** Outline tier for a stack of `stackSize`, or null for a lone unit (size 1 or less). */
export function stackOutlineTier(stackSize: number): StackOutlineTier | null {
    if (!(stackSize > 1)) return null;
    for (const tier of STACK_OUTLINE_TIERS) if (stackSize < tier.below) return tier;
    return STACK_OUTLINE_TIERS[STACK_OUTLINE_TIERS.length - 1];
}
