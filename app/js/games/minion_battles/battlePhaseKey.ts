/**
 * React key for `BattlePhase`. A new key remounts it, which builds a fresh engine from the given state.
 *
 * - `battleRestartCount` changes on every admin Restart. A restart strips `synchash` and `gameTick`
 *   from the server state, so without the counter two restarts in a row give the same key and the
 *   old engine keeps running.
 * - `synchash` / `gameTick` change when the client full-fetches a new checkpoint (resync).
 */
export function battlePhaseKey(state: Record<string, unknown> | null | undefined): string {
    const restartCount = state?.battleRestartCount ?? 0;
    const checkpoint = state?.synchash ?? state?.gameTick ?? state?.game_tick ?? 'init';
    return `battle-r${String(restartCount)}-${String(checkpoint)}`;
}
