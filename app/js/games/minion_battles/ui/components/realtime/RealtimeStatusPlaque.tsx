/**
 * RealtimeStatusPlaque - takes the turn plaque's place in a real-time battle: round number, what the battle
 * is doing (running, paused, waiting for someone), world speed and a Pause button for mouse and touch.
 * One fixed height, so the card row below never moves; "Continue without" buttons float above it.
 */
import React from 'react';
import { Clock, Pause, Play } from 'lucide-react';
import type { RealtimeStatus } from '../../../game/realtimenet/realtimeNetTypes';
import { PLAQUE_MIN_HEIGHT_PX } from '../battleUiSlots/battleBottomBarLayout';
import { realtimeStatusView, type RealtimeStatusPlayers, type RealtimeStatusView } from './realtimeStatusView';

export interface RealtimeStatusPlaqueProps {
    status: RealtimeStatus;
    players: RealtimeStatusPlayers;
    localPlayerId: string;
    /** Live world speed, 1 = normal. */
    basePace: number;
    roundNumber: number;
    onTogglePause: () => void;
    onContinueWithout: (playerId: string) => void;
    /** Drawn in place of the speed readout (the admin speed control). */
    speedControl?: React.ReactNode;
    /** Replaces the status message, for a problem `RealtimeStatus` can't describe. */
    notice?: string | null;
}

const TONE_BORDER_CLASS: Record<RealtimeStatusView['tone'], string> = {
    running: 'border-emerald-500/90',
    paused: 'border-amber-400/90',
    waiting: 'border-amber-400/90',
};
const TONE_LINE_CLASS: Record<RealtimeStatusView['tone'], string> = {
    running: 'via-emerald-500/90 to-emerald-500/90',
    paused: 'via-amber-400/90 to-amber-400/90',
    waiting: 'via-amber-400/90 to-amber-400/90',
};
const TONE_TEXT_CLASS: Record<RealtimeStatusView['tone'], string> = {
    running: 'text-gray-300',
    paused: 'text-amber-200',
    waiting: 'text-amber-200',
};

export default function RealtimeStatusPlaque({
    status,
    players,
    localPlayerId,
    basePace,
    roundNumber,
    onTogglePause,
    onContinueWithout,
    speedControl,
    notice,
}: RealtimeStatusPlaqueProps) {
    const view = realtimeStatusView(status, players, localPlayerId, basePace);
    const PauseIcon = view.pauseButton.label === 'Resume' ? Play : Pause;
    const line = `h-1 min-w-[8px] flex-1 from-transparent ${TONE_LINE_CLASS[view.tone]}`;

    return (
        <div data-classname="RealtimeStatusPlaque" className="relative flex w-full shrink-0 items-center">
            {view.continueButtons.length > 0 && (
                <div className="pointer-events-none absolute bottom-full left-1/2 z-[70] mb-1 flex -translate-x-1/2 flex-col items-center gap-1">
                    {view.continueButtons.map((button) => (
                        <button
                            key={button.playerId}
                            type="button"
                            onClick={() => onContinueWithout(button.playerId)}
                            className="pointer-events-auto cursor-pointer whitespace-nowrap rounded-full border border-amber-500/80 bg-amber-950/95 px-3 py-1 text-xs font-bold text-amber-100 hover:bg-amber-900"
                        >
                            {button.label}
                        </button>
                    ))}
                </div>
            )}
            <div className={`bg-gradient-to-r ${line}`} />
            <div
                className={`mx-2 flex w-[min(34rem,calc(100%-2rem))] items-center gap-2 rounded-full border-2 bg-surface-light px-2 ${TONE_BORDER_CLASS[view.tone]}`}
                style={{ height: PLAQUE_MIN_HEIGHT_PX + 4 }}
            >
                <span
                    className="flex h-6 w-14 flex-none items-center justify-center gap-1 rounded-full border border-emerald-500/60 bg-dark-800 text-xs font-bold text-emerald-100"
                    title={`Round ${roundNumber}`}
                    aria-label={`Round ${roundNumber}`}
                >
                    {roundNumber}
                    <Clock className="h-3 w-3" strokeWidth={2.5} aria-hidden="true" />
                </span>
                <span
                    role="status"
                    className={`line-clamp-2 min-w-0 flex-1 text-center text-xs font-bold leading-4 ${TONE_TEXT_CLASS[view.tone]}`}
                >
                    {notice ?? view.message}
                </span>
                {speedControl ?? (
                    <span className="flex-none text-xs tabular-nums text-gray-400" title="World speed">
                        {view.speedLabel}
                    </span>
                )}
                <button
                    type="button"
                    onClick={onTogglePause}
                    // Keeps keyboard focus on the battle, so Space stays the battle's pause key.
                    onMouseDown={(e) => e.preventDefault()}
                    disabled={!view.pauseButton.enabled}
                    aria-keyshortcuts="Space"
                    className={`flex h-6 w-24 flex-none items-center justify-center gap-1 rounded-full border text-xs font-bold uppercase tracking-wide transition-colors ${
                        view.pauseButton.enabled
                            ? 'cursor-pointer border-emerald-500/80 bg-emerald-900/60 text-emerald-200 hover:bg-emerald-800/80'
                            : 'cursor-not-allowed border-dark-600 bg-dark-800 text-gray-500'
                    }`}
                >
                    <PauseIcon className="h-3 w-3" strokeWidth={2.5} aria-hidden="true" />
                    {view.pauseButton.label}
                </button>
            </div>
            <div className={`bg-gradient-to-l ${line}`} />
        </div>
    );
}
