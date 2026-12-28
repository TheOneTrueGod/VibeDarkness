/**
 * A rune's edge and a gear slot's ring are its uses: one stretch of the outline each, clockwise from the top.
 * Pure, and in shares (0 to 1) of the whole outline, so both shapes read the same numbers.
 */
import type { UseDiamondState } from '../abilityUseDiamondStates';
import { RUNE_H_PX, RUNE_W_PX } from '../battleDock/battleDockLayout';

export interface OutlineSpan {
    from: number;
    to: number;
}

export interface UseStretch extends OutlineSpan {
    state: UseDiamondState;
}

export interface UseEdge {
    stretches: UseStretch[];
    /** How much of the use coming back is filled, over that use's stretch. Null: nothing is coming back. */
    recovering: OutlineSpan | null;
}

/** With many uses the clear space gives way, so a stretch keeps at least this share of its slot. */
const MIN_STRETCH_SHARE = 0.5;

/**
 * The stretches for `states` (from `getUseDiamondStates`). `gap` is the clear share of the outline between two
 * uses. `recoveryFraction` (0 to 1, or null) fills the first empty stretch.
 */
export function buildUseEdge(states: readonly UseDiamondState[], recoveryFraction: number | null, gap: number): UseEdge {
    const slot = 1 / Math.max(1, states.length);
    const clear = states.length > 1 ? Math.min(gap, slot * (1 - MIN_STRETCH_SHARE)) : 0;
    const stretches = states.map((state, i) => ({ state, from: i * slot + clear / 2, to: (i + 1) * slot - clear / 2 }));
    const target = recoveryFraction === null ? undefined : stretches.find((s) => s.state === 'empty');
    const filled = Math.max(0, Math.min(1, recoveryFraction ?? 0));
    return {
        stretches,
        recovering: target && filled > 0 ? { from: target.from, to: target.from + (target.to - target.from) * filled } : null,
    };
}

/** Pointy hexagon outline from the top, clockwise, `inset` px inside the rune. */
export function runeHexPath(inset: number): string {
    const r = RUNE_W_PX - inset;
    const b = RUNE_H_PX - inset;
    const q = (b - inset) / 4;
    return `M${RUNE_W_PX / 2} ${inset}L${r} ${inset + q}V${b - q}L${RUNE_W_PX / 2} ${b}L${inset} ${b - q}V${inset + q}Z`;
}

/** Dash settings that draw only `span` of a path with `pathLength={1}`. The whole outline needs none, so its corner joins up. */
export function spanDash({ from, to }: OutlineSpan): { strokeDasharray?: string; strokeDashoffset?: number } {
    if (to - from >= 0.9999) return {};
    return { strokeDasharray: `${to - from} 1`, strokeDashoffset: -from };
}
