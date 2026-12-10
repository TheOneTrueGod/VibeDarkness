import { useEffect, useRef, useState } from 'react';
import {
    attentionStage,
    heldAttentionStage,
    msUntilNextStage,
    DEFAULT_ATTENTION_IDLE_MS,
    DEFAULT_ATTENTION_MIN_PROMPT_MS,
    type AttentionLevel,
} from './playerAttention';

/** Input events that count as the player being at the keyboard / mouse. */
const ACTIVITY_EVENTS = ['pointermove', 'pointerdown', 'keydown', 'wheel', 'touchstart'] as const;

export interface AttentionStageOptions {
    /** A shown stage stays at least this long. Default {@link DEFAULT_ATTENTION_MIN_PROMPT_MS}. */
    minPromptMs?: number;
    /** Change to re-arm (restart the quiet timer), e.g. a new turn number. */
    armKey?: string | number;
}

export interface AttentionStageState {
    /** Stage reached (see `attentionStage`); -1 when not armed or before the first threshold. */
    stage: number;
    /** The tab is hidden or the window is not focused. */
    away: boolean;
}

function isPageAway(): boolean {
    if (typeof document === 'undefined') return false;
    return document.hidden || !document.hasFocus();
}

const UNARMED: AttentionStageState = { stage: -1, away: false };

/**
 * The stage of a staged prompt while `armed` (e.g. while it is the local player's turn): stage `i` begins
 * once the player has been quiet for `thresholdsMs[i]` (ascending). The quiet timer starts when arming and
 * restarts on any input, so a player who acts quickly stays on the early stages. One timer at a time, no
 * polling; mouse moves only touch a local variable unless a later stage is showing.
 */
export function useAttentionStage(
    armed: boolean,
    thresholdsMs: readonly number[],
    options: AttentionStageOptions = {},
): AttentionStageState {
    const minPromptMs = options.minPromptMs ?? DEFAULT_ATTENTION_MIN_PROMPT_MS;
    const [state, setState] = useState<AttentionStageState>(UNARMED);
    const stateRef = useRef<AttentionStageState>(UNARMED);
    const thresholdsKey = thresholdsMs.join(',');

    useEffect(() => {
        const set = (next: AttentionStageState) => {
            if (next.stage === stateRef.current.stage && next.away === stateRef.current.away) return;
            stateRef.current = next;
            setState(next);
        };
        if (!armed) {
            set(UNARMED);
            return;
        }
        const thresholds = thresholdsKey.split(',').map(Number);
        const armedAt = Date.now();
        let lastActivityAt: number | null = null;
        let raisedAt: number | null = null;
        let timer: ReturnType<typeof setTimeout> | null = null;
        stateRef.current = UNARMED;

        const recompute = () => {
            if (timer != null) clearTimeout(timer);
            timer = null;
            const now = Date.now();
            const away = isPageAway();
            const input = { now, armedAt, lastActivityAt, pageAway: away, thresholdsMs: thresholds };
            const raw = attentionStage(input);
            const prev = stateRef.current.stage;
            const held = heldAttentionStage(raw, prev, raisedAt, now, minPromptMs);
            if (held > prev) raisedAt = now;
            set({ stage: held, away });
            const wait = held !== raw ? minPromptMs - (now - (raisedAt ?? now)) : msUntilNextStage(input);
            if (wait != null) timer = setTimeout(recompute, Math.max(16, wait));
        };

        const onActivity = () => {
            lastActivityAt = Date.now();
            // On a stage that shows from the start (threshold 0), or before any, activity cannot lower it: the
            // pending timer re-checks and reschedules itself, so there is nothing to do per move.
            const stage = stateRef.current.stage;
            if (stage >= 0 && thresholds[stage]! > 0) recompute();
        };
        const onPageChange = () => {
            // Coming back to the page counts as looking at it.
            if (!isPageAway()) lastActivityAt = Date.now();
            recompute();
        };

        for (const ev of ACTIVITY_EVENTS) window.addEventListener(ev, onActivity, { passive: true });
        document.addEventListener('visibilitychange', onPageChange);
        window.addEventListener('blur', onPageChange);
        window.addEventListener('focus', onPageChange);
        recompute();
        return () => {
            if (timer != null) clearTimeout(timer);
            for (const ev of ACTIVITY_EVENTS) window.removeEventListener(ev, onActivity);
            document.removeEventListener('visibilitychange', onPageChange);
            window.removeEventListener('blur', onPageChange);
            window.removeEventListener('focus', onPageChange);
        };
    }, [armed, thresholdsKey, minPromptMs, options.armKey]);

    return armed ? state : UNARMED;
}

/**
 * The local player's {@link AttentionLevel} while `armed`; always `attentive` when not armed. A one-threshold
 * {@link useAttentionStage}.
 */
export function usePlayerAttention(
    armed: boolean,
    options: AttentionStageOptions & { idleMs?: number } = {},
): AttentionLevel {
    const { stage, away } = useAttentionStage(armed, [options.idleMs ?? DEFAULT_ATTENTION_IDLE_MS], options);
    if (!armed) return 'attentive';
    if (away) return 'away';
    return stage >= 0 ? 'idle' : 'attentive';
}

/**
 * While `active`, alternates the tab title with `text` once a second (and restores it after), so a player on
 * another tab sees the game wants them. Costs nothing on screen for a player who is looking.
 */
export function useTabTitleNudge(active: boolean, text: string): void {
    useEffect(() => {
        if (!active || typeof document === 'undefined') return;
        const original = document.title;
        let on = false;
        const id = setInterval(() => {
            on = !on;
            document.title = on ? text : original;
        }, 1000);
        return () => {
            clearInterval(id);
            document.title = original;
        };
    }, [active, text]);
}
