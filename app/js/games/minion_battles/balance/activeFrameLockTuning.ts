/**
 * Balance rows applied only when the Active Frame Time Lock rule is on.
 * Empty for now; add rows here (with a `note`) as the mode is rebalanced.
 */
import type { AbilityModifier } from '../../../researchTrees/types';
import type { ActiveFrameLockSpec } from '../abilities/activeFrameLockTypes';

export interface ActiveFrameLockTuningRow {
    /** One of `abilityId` / `tag` is required. */
    abilityId?: string;
    /** An AbilityTag string. */
    tag?: string;
    /** Merged into the unit's ability modifiers like research. */
    modifier?: AbilityModifier;
    lock?: ActiveFrameLockSpec | false;
    /** Why the row exists. */
    note: string;
}

export const ACTIVE_FRAME_LOCK_TUNING: readonly ActiveFrameLockTuningRow[] = [];

let testRows: readonly ActiveFrameLockTuningRow[] | null = null;

/** Tests only: replace the table with `rows`; `null` restores the shipped table. */
export function setActiveFrameLockTuningForTest(rows: readonly ActiveFrameLockTuningRow[] | null): void {
    testRows = rows;
}

function activeRows(): readonly ActiveFrameLockTuningRow[] {
    return testRows ?? ACTIVE_FRAME_LOCK_TUNING;
}

function matches(row: ActiveFrameLockTuningRow, abilityId: string, tags: readonly string[]): boolean {
    return (row.abilityId !== undefined && row.abilityId === abilityId)
        || (row.tag !== undefined && tags.includes(row.tag));
}

/** First matching row that sets `lock`. */
export function getActiveFrameLockOverride(abilityId: string, tags: readonly string[]): ActiveFrameLockSpec | false | undefined {
    for (const row of activeRows()) {
        if (row.lock !== undefined && matches(row, abilityId, tags)) return row.lock;
    }
    return undefined;
}

/** Every matching row's modifier, in table order. */
export function getActiveFrameLockModifiers(abilityId: string, tags: readonly string[]): AbilityModifier[] {
    const out: AbilityModifier[] = [];
    for (const row of activeRows()) {
        if (row.modifier && matches(row, abilityId, tags)) out.push(row.modifier);
    }
    return out;
}
