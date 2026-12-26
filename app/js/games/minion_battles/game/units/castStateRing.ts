/**
 * Cast-state ring: what a unit's ring shows, from its running casts. Two kinds of unit have one:
 * characters with `UnitDefEntry.castStateRing` (drawn inside the body), and player-controlled units in a real
 * time battle (drawn around the body, only while recovering: how long until they can act again).
 *
 * - **Acting** (a cast is winding up or striking): `fraction` fills 0 → 1 over the cast up to its cooldown,
 *   so the ring is full exactly when the unit stops being busy (see `castPriority.ts`).
 * - **Recovering** (only cooldowns left): `fraction` is the cooldown remaining, 1 → 0, so the ring drains.
 * - **Ready** (no casts): `null`, no ring.
 *
 * Overlapping casts: acting wins over recovering; among acting casts the least-filled one shows, among
 * recovering casts the one that ends last. Elapsed time is the unit's local clock, so haste/slow apply.
 * Render-only: reads state, keeps none.
 */
import type { ActiveAbility } from '../types';
import type { Unit } from './Unit';
import { getAbility } from '../../abilities/AbilityRegistry';
import {
    AbilityPhase,
    normalizeAbilityTimingsToIntervals,
    resolveAbilityTimingEntries,
} from '../../abilities/abilityTimings';
import { getCastElapsed } from '../time/actorClock';
import { hasCastStateRing } from './unit_defs/unitDef';

export interface CastStateRing {
    kind: 'acting' | 'recovering';
    /** Acting: filled share (0 → 1). Recovering: cooldown remaining (1 → 0). */
    fraction: number;
}

/** Where a unit's ring is drawn: just inside the body edge, or around the body. */
export type CastStateRingPlacement = 'inside' | 'around';

export interface UnitCastStateRing extends CastStateRing {
    placement: CastStateRingPlacement;
}

export interface CastStateRingEngine {
    readonly gameTime: number;
    readonly battleRules: { readonly realTime: boolean };
}

function isCooldown(phase: AbilityPhase | undefined): boolean {
    return phase === AbilityPhase.Cooldown || phase === AbilityPhase.CoopCooldown;
}

export interface CastBusyWindow {
    /** Seconds into the cast, on the caster's local clock. */
    elapsed: number;
    /** When its cooldown begins (its end, without one): until then the unit is acting. */
    busyEnd: number;
    end: number;
}

/** How far a running cast is and when it stops being an action, or null for an ability with no timings. */
export function getCastBusyWindow(unit: Unit, active: ActiveAbility, engine: { gameTime: number }): CastBusyWindow | null {
    const ability = getAbility(active.abilityId);
    if (!ability) return null;
    const intervals = normalizeAbilityTimingsToIntervals(resolveAbilityTimingEntries(ability, unit, engine));
    if (intervals.length === 0) return null;
    const end = Math.max(...intervals.map((it) => it.end));
    const cooldowns = intervals.filter((it) => isCooldown(it.abilityPhase));
    const busyEnd = cooldowns.length > 0 ? Math.min(...cooldowns.map((it) => it.start)) : end;
    return { elapsed: Math.max(0, getCastElapsed(unit, active, engine)), busyEnd, end };
}

/** The ring to show for `unit`, or `null` when it has none (not a unit with a ring, or ready). */
export function getCastStateRing(unit: Unit, engine: CastStateRingEngine): UnitCastStateRing | null {
    if (hasCastStateRing(unit.characterId)) {
        const state = getCastState(unit, engine);
        return state && { ...state, placement: 'inside' };
    }
    if (engine.battleRules.realTime && unit.isPlayerControlled()) {
        const state = getCastState(unit, engine);
        return state?.kind === 'recovering' ? { ...state, placement: 'around' } : null;
    }
    return null;
}

/** Whether `unit` is acting or recovering, and how far along it is; `null` when it is ready. */
export function getCastState(unit: Unit, engine: { gameTime: number }): CastStateRing | null {
    let acting: number | null = null;
    let recovering: number | null = null;
    let recoveringSeconds = 0;
    for (const active of unit.activeAbilities) {
        const window = getCastBusyWindow(unit, active, engine);
        if (!window) continue;
        const { elapsed, busyEnd, end } = window;
        if (elapsed < busyEnd) {
            const filled = busyEnd > 0 ? elapsed / busyEnd : 1;
            acting = acting === null ? filled : Math.min(acting, filled);
        } else if (end > busyEnd && elapsed < end) {
            const seconds = end - elapsed;
            if (seconds > recoveringSeconds) {
                recoveringSeconds = seconds;
                recovering = seconds / (end - busyEnd);
            }
        }
    }
    if (acting !== null) return { kind: 'acting', fraction: acting };
    if (recovering !== null) return { kind: 'recovering', fraction: recovering };
    return null;
}
