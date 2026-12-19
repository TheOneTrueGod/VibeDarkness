/**
 * Minion Battles per-player battle options (this browser's localStorage).
 *
 * **ITS playahead (sequential targeting)**, toggled from the battle Options card (gear next to Pass).
 * On (the default): clicking an ability with select steps starts an Interactive Targeting Session
 * that plays ahead and asks for each pick when the cast reaches it. Off: clicking the ability asks
 * for every target up front (`AbilityTargetingTool`) and submits one full order. It only changes how
 * this player builds orders; the engine and other players see ordinary orders either way.
 *
 * **Pause for final move** (Options card; needs playahead): the playahead pauses once more at the cast's
 * decision point (the end of its active frames, or its Combo window, where it is the move pause only when
 * no combo follows) so the player can queue a move. See `game/interaction/finalMovePause.ts`.
 *
 * **Turn prompt** (Options card; on by default): while it is this player's turn, the plaque glows, and if they
 * stay idle the cards ripple and then the screen edges glow. See `ui/components/turnPrompt/turnPromptStyles.tsx`.
 *
 * **Auto-pass final move** (Debug Toggles): answers that pause at once, as if Move was pressed.
 */

import { createStoredToggle } from './storedToggle';

const sequentialTargeting = createStoredToggle('vibedarkness.debug.disableSequentialTargeting', true);
const pauseForFinalMove = createStoredToggle('vibedarkness.options.pauseForFinalMove', false);
const autoPassFinalMove = createStoredToggle('vibedarkness.debug.autoPassFinalMove', false);
const turnPrompt = createStoredToggle('vibedarkness.options.turnPrompt', true);

/** True when this player uses ITS playahead (default). False: all targets are picked up front. */
export function isSequentialTargetingEnabled(): boolean {
    return sequentialTargeting.get();
}
export const setSequentialTargetingEnabled = sequentialTargeting.set;
export const subscribeSequentialTargetingEnabled = sequentialTargeting.subscribe;

/** The stored "pause for final move" choice (ignores playahead; see {@link isPauseForFinalMoveActive}). */
export function isPauseForFinalMoveEnabled(): boolean {
    return pauseForFinalMove.get();
}
export const setPauseForFinalMoveEnabled = pauseForFinalMove.set;
export const subscribePauseForFinalMoveEnabled = pauseForFinalMove.subscribe;

/** True when previews should pause for the final move: the option is on and playahead is on. */
export function isPauseForFinalMoveActive(): boolean {
    return sequentialTargeting.get() && pauseForFinalMove.get();
}

/** True when the idle "your turn" prompt is shown (default). */
export function isTurnPromptEnabled(): boolean {
    return turnPrompt.get();
}
export const setTurnPromptEnabled = turnPrompt.set;
export const subscribeTurnPromptEnabled = turnPrompt.subscribe;

/** Debug: answer the final-move pause at once (as if Move was pressed). */
export function isAutoPassFinalMoveEnabled(): boolean {
    return autoPassFinalMove.get();
}
export const setAutoPassFinalMoveEnabled = autoPassFinalMove.set;
export const subscribeAutoPassFinalMoveEnabled = autoPassFinalMove.subscribe;
