import React from 'react';

interface GameLoadingProps {
    /** Status line under the spinner. */
    message?: string | null;
}

function Spinner() {
    return <div className="w-16 h-16 mx-auto border-4 border-primary border-t-transparent rounded-full animate-spin" />;
}

/**
 * Full-size centered spinner: entering a lobby, refreshing inside one, and loading a battle all use this,
 * so moving between those steps keeps one steady screen instead of a different one at each step.
 */
export function GameLoadingScreen({ message = 'Loading game…' }: GameLoadingProps) {
    return (
        <div className="w-full h-full min-h-0 flex flex-1 items-center justify-center" aria-busy="true" aria-live="polite">
            <div className="text-center space-y-4">
                <Spinner />
                {message && <p className="text-sm text-muted">{message}</p>}
            </div>
        </div>
    );
}

/** Dimmed card drawn over a game that is already on screen (resync). */
export function GameLoadingOverlay({ message, className = '' }: GameLoadingProps & { className?: string }) {
    return (
        <div
            className={`absolute inset-0 z-20 flex flex-col items-center justify-center bg-black/40 ${className}`}
            style={{ pointerEvents: 'auto' }}
            aria-busy="true"
            aria-live="polite"
        >
            <div className="flex flex-col items-center gap-4 px-6 py-6 bg-surface rounded-xl border border-border-custom shadow-xl">
                <Spinner />
                {message && <p className="text-muted">{message}</p>}
            </div>
        </div>
    );
}
