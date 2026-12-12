/**
 * React key for `BattlePhase`. A new key remounts it, which builds a fresh engine from the given state.
 *
 * Only an admin Restart changes it (`battleRestartCount` is bumped on every restart). Checkpoint fields
 * (`synchash` / `gameTick`) are deliberately left out: they arrive in the lobby state right after the host
 * saves its initial snapshot, or whenever GameSync full-fetches (e.g. the tab becomes visible again).
 * Keying on them remounted the battle and replayed the whole loading screen; BattleNet already keeps a
 * running battle in sync without a remount.
 */
export function battlePhaseKey(state: Record<string, unknown> | null | undefined): string {
    const restartCount = state?.battleRestartCount ?? 0;
    return `battle-r${String(restartCount)}`;
}
