/**
 * Player attention: is the local player looking at the battle and acting, or has the game been waiting on
 * them? Drives staged prompts (e.g. the turn prompt ladder), so attentive players only ever see the first,
 * quiet stage.
 *
 * Pure rules here; the browser wiring is `usePlayerAttention.ts`.
 */

/**
 * - `attentive`: the player acted (mouse, keys, wheel, touch) within `idleMs` of now, or the wait began less
 *   than `idleMs` ago.
 * - `idle`: the page is visible but nothing happened for `idleMs`.
 * - `away`: the tab is hidden or the window lost focus. Counts at once: the player cannot see the page.
 */
export type AttentionLevel = 'attentive' | 'idle' | 'away';

/** Default quiet time before a waiting player counts as idle. */
export const DEFAULT_ATTENTION_IDLE_MS = 4000;
/** Once a stage shows, it stays at least this long, so a twitch of the mouse does not flicker it away. */
export const DEFAULT_ATTENTION_MIN_PROMPT_MS = 1200;

export interface AttentionInput {
    now: number;
    /** When the wait began (e.g. the turn started). Activity before this does not count. */
    armedAt: number;
    /** Last input event, or null when none yet. */
    lastActivityAt: number | null;
    /** The tab is hidden or the window is not focused. */
    pageAway: boolean;
    /**
     * Quiet time at which each stage begins, ascending; stage `i` starts once quiet for `thresholdsMs[i]`.
     * The first is usually 0 (the stage shown as soon as the wait begins).
     */
    thresholdsMs: readonly number[];
}

/** Ms the player has been quiet since the wait began (or since their last input, if later). */
export function quietMs({ now, armedAt, lastActivityAt }: Pick<AttentionInput, 'now' | 'armedAt' | 'lastActivityAt'>): number {
    const since = lastActivityAt != null && lastActivityAt > armedAt ? lastActivityAt : armedAt;
    return Math.max(0, now - since);
}

/**
 * Index of the stage reached: the last threshold the quiet time has passed, -1 before the first. Away jumps
 * straight to the last stage: the player cannot see the page, so everything is up when they come back.
 */
export function attentionStage(input: AttentionInput): number {
    const last = input.thresholdsMs.length - 1;
    if (input.pageAway) return last;
    const q = quietMs(input);
    let stage = -1;
    for (let i = 0; i <= last; i++) {
        if (q >= input.thresholdsMs[i]!) stage = i;
    }
    return stage;
}

/**
 * Ms until {@link attentionStage} next rises without new input, or null when it will not change on its own.
 * For scheduling one timer instead of polling.
 */
export function msUntilNextStage(input: AttentionInput): number | null {
    if (input.pageAway) return null;
    const q = quietMs(input);
    const next = input.thresholdsMs.find((t) => t > q);
    return next == null ? null : next - q;
}

/**
 * Holds a shown stage for `minPromptMs`: dropping back is delayed until the stage has been up that long.
 * `raisedAt` is when the stage last rose (null when it never did).
 */
export function heldAttentionStage(raw: number, previous: number, raisedAt: number | null, now: number, minPromptMs: number): number {
    if (raw >= previous || raisedAt == null) return raw;
    return now - raisedAt < minPromptMs ? previous : raw;
}

/** The {@link AttentionLevel} for a single idle threshold. */
export function attentionLevel(input: Omit<AttentionInput, 'thresholdsMs'> & { idleMs: number }): AttentionLevel {
    if (input.pageAway) return 'away';
    return quietMs(input) >= input.idleMs ? 'idle' : 'attentive';
}
