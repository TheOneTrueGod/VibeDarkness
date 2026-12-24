/** Decides when the engine's frame loop may run the next tick. `engine.tickPacer` is null in turn-based battles. */
export interface TickPacer {
    /** Called right before the loop runs `nextTick`. False: do not run it now. May queue inputs for `nextTick`. */
    beforeTick(nextTick: number): boolean;
    /** Multiplies the frame time fed to the loop (catch-up / slow-down). 1 = normal. */
    timeScale(): number;
    /** True while the battle is stopped on purpose (paused, waiting), so effects hold as at a pause plane. */
    isHalted(): boolean;
}
