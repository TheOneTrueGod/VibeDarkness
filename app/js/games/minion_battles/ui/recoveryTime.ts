/** Below this many seconds left, the countdown on a use pip shows tenths. */
export const RECOVERY_COUNTDOWN_TENTHS_BELOW_SECONDS = 2;

/** Time left on a recovering use: nearest 0.1 below 2 seconds ("1.4"), nearest second from there up ("7"). */
export function formatRecoveryCountdown(secondsLeft: number): string {
    return secondsLeft < RECOVERY_COUNTDOWN_TENTHS_BELOW_SECONDS
        ? Math.max(0, secondsLeft).toFixed(1)
        : String(Math.round(secondsLeft));
}

/** Time one use takes to recover, to the nearest 0.1: "2.5s", "10s". */
export function formatRecoverySeconds(seconds: number): string {
    return `${Math.round(seconds * 10) / 10}s`;
}
