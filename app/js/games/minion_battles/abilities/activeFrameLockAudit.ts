/**
 * Lock-length audit for the Active Frame Time Lock (browser plan 0017, Step 11 of
 * `docs/plans/active-frame-time-lock.md`): one row per ability a card uses, showing how long its caster
 * moves while everything else is frozen, so a balance pass can spot abilities that hold the lock too long.
 *
 * Pure: reads each ability's lock window and spec source, never mutates anything. Shown by the Storybook
 * entry "Active Frame Lock audit".
 */
import { getAbility } from './AbilityRegistry';
import { resolveActiveFrameLockSpec, resolveActiveFrameLockWindow, type ActiveFrameLockSpecSource } from './activeFrameLock';
import { CARD_DEF_MAP } from '../card_defs';

/** Caster seconds above this are flagged `long`. */
export const ACTIVE_FRAME_LOCK_LONG_CASTER_SECONDS = 1.0;

/** `long`: the caster moves longer than {@link ACTIVE_FRAME_LOCK_LONG_CASTER_SECONDS}. `none`: the cast never locks. */
export type ActiveFrameLockAuditFlag = 'long' | 'none';

export interface ActiveFrameLockAuditRow {
    abilityId: string;
    name: string;
    /** Cast seconds at which the lock opens; null when the cast never locks. */
    openAt: number | null;
    /** Cast seconds at which the caster freezes; null when the cast never locks. */
    casterUntil: number | null;
    /** `casterUntil - openAt`: how long the caster alone moves (0 when the cast never locks). */
    casterSeconds: number;
    waitForChildren: boolean;
    /** Where the lock spec came from. */
    source: ActiveFrameLockSpecSource;
    flag: ActiveFrameLockAuditFlag | null;
}

/** One row of the audit for an ability, or null when the id is not registered. */
export function auditActiveFrameLockAbility(abilityId: string): ActiveFrameLockAuditRow | null {
    const ability = getAbility(abilityId);
    if (!ability) return null;
    const { source } = resolveActiveFrameLockSpec(ability);
    const window = resolveActiveFrameLockWindow(ability, undefined, undefined);
    if (!window) {
        return {
            abilityId,
            name: ability.name,
            openAt: null,
            casterUntil: null,
            casterSeconds: 0,
            waitForChildren: false,
            source,
            flag: 'none',
        };
    }
    const casterSeconds = window.casterUntil - window.openAt;
    return {
        abilityId,
        name: ability.name,
        openAt: window.openAt,
        casterUntil: window.casterUntil,
        casterSeconds,
        waitForChildren: window.waitForChildren,
        source,
        flag: casterSeconds > ACTIVE_FRAME_LOCK_LONG_CASTER_SECONDS ? 'long' : null,
    };
}

/** One row per distinct ability a registered card activates, in card order. */
export function buildActiveFrameLockAudit(): ActiveFrameLockAuditRow[] {
    const seen = new Set<string>();
    const rows: ActiveFrameLockAuditRow[] = [];
    for (const abilityId of CARD_DEF_MAP.keys()) {
        if (seen.has(abilityId)) continue;
        seen.add(abilityId);
        const row = auditActiveFrameLockAbility(abilityId);
        if (row) rows.push(row);
    }
    return rows;
}
