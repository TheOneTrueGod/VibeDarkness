/**
 * MovePauseCardsOverlay - a prompt laid over the (disabled) hand at the ITS final-move pause
 * ("Pause for final move"): the cards cannot be used there, so it says what the game is waiting for.
 *
 * Always mounted so it can fade: it eases in, and drops out almost at once when the pause is answered,
 * so it never lingers over the cards once the player has moved on.
 */
import React from 'react';
import { Footprints } from 'lucide-react';

/** Main prompt line. */
export const MOVE_PAUSE_PROMPT_TEXT = 'Pick a movement target and end your turn';
/** How to do it. */
export const MOVE_PAUSE_PROMPT_HINT = 'Right-click the map, then press Move (Space)';
/** Turn plaque at a move pause plane (the ITS final-move pause, an Active Frame Time Lock move-only release). */
export const MOVE_PAUSE_PLAQUE_LABEL = {
    text: 'Choose Move',
    title: 'Right-click to queue a move, then press Move (Space)',
} as const;

const FADE_IN_MS = 260;
const FADE_OUT_MS = 70;

export default function MovePauseCardsOverlay({ visible }: { visible: boolean }) {
    return (
        <div
            data-testid="move-pause-cards-overlay"
            aria-hidden={!visible}
            className="pointer-events-none absolute inset-0 z-30 flex items-center justify-center rounded-md bg-dark-900/55"
            style={{
                opacity: visible ? 1 : 0,
                transition: `opacity ${visible ? FADE_IN_MS : FADE_OUT_MS}ms ${visible ? 'ease-out' : 'linear'}`,
            }}
        >
            <div
                role={visible ? 'status' : undefined}
                className="flex items-center gap-3 rounded-lg border border-sky-300/60 bg-sky-950/90 px-4 py-2 text-sky-50 shadow-lg"
                style={{
                    transform: visible ? 'translateY(0)' : 'translateY(4px)',
                    transition: `transform ${visible ? FADE_IN_MS : FADE_OUT_MS}ms ease-out`,
                }}
            >
                <Footprints className="h-5 w-5 shrink-0 text-sky-300" aria-hidden />
                <div className="flex flex-col leading-tight">
                    <span className="text-sm font-semibold">{MOVE_PAUSE_PROMPT_TEXT}</span>
                    <span className="text-xs text-sky-200/80">{MOVE_PAUSE_PROMPT_HINT}</span>
                </div>
            </div>
        </div>
    );
}
