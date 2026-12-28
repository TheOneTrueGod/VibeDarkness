/**
 * RealtimeStatusPlaque - takes the turn plaque's place in a real-time battle: round number, what the battle
 * is doing (running, paused, waiting for someone), world speed and a Pause button for mouse and touch.
 * One fixed height, so the card row below never moves; "Continue without" buttons float above it.
 * `variant="strip"` is the same as a 32px header row for a panel, with a line under it in the tone's colour.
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
    /** Default 'plaque'. */
    variant?: 'plaque' | 'strip';
    /** Drawn after Pause, inside the strip (the Options gear). Strip only. */
    trailing?: React.ReactNode;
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
const TONE_STRIP_CLASS: Record<RealtimeStatusView['tone'], string> = {
    running: 'border-emerald-500/80',
    paused: 'border-amber-400/80',
    waiting: 'border-amber-400/80',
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
    variant = 'plaque',
    trailing,
}: RealtimeStatusPlaqueProps) {
    const strip = variant === 'strip';
    const view = realtimeStatusView(status, players, localPlayerId, basePace);
    const PauseIcon = view.pauseButton.label === 'Resume' ? Play : Pause;
    const line = `h-1 min-w-[8px] flex-1 from-transparent ${TONE_LINE_CLASS[view.tone]}`;

    const continueButtons = view.continueButtons.length > 0 && (
        <div
            className={`pointer-events-none absolute left-1/2 z-[70] flex -translate-x-1/2 flex-col items-center gap-1 ${
                // The strip sits inside a panel: clear its top edge.
                strip ? 'bottom-[calc(100%+14px)]' : 'bottom-full mb-1'
            }`}
        >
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
    );
    const controls = (
        <>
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
                // Two lines must fit the strip's height, so it is set tighter.
                className={`line-clamp-2 min-w-0 flex-1 text-center font-bold ${
                    strip ? 'text-[11px] leading-[13px]' : 'text-xs leading-4'
                } ${TONE_TEXT_CLASS[view.tone]}`}
                title={strip ? (notice ?? view.message) : undefined}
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
                className={`flex h-6 flex-none items-center justify-center gap-1 rounded-full border text-xs font-bold uppercase tracking-wide transition-colors ${
                    strip ? 'w-20' : 'w-24'
                } ${
                    view.pauseButton.enabled
                        ? 'cursor-pointer border-emerald-500/80 bg-emerald-900/60 text-emerald-200 hover:bg-emerald-800/80'
                        : 'cursor-not-allowed border-dark-600 bg-dark-800 text-gray-500'
                }`}
            >
                <PauseIcon className="h-3 w-3" strokeWidth={2.5} aria-hidden="true" />
                {view.pauseButton.label}
            </button>
        </>
    );

    if (strip) {
        return (
            <div data-classname="RealtimeStatusPlaque" className="relative w-full shrink-0">
                {continueButtons}
                <div className={`flex h-8 w-full items-center gap-2 border-b-2 pb-1 ${TONE_STRIP_CLASS[view.tone]}`}>
                    {controls}
                    {trailing}
                </div>
            </div>
        );
    }

    return (
        <div data-classname="RealtimeStatusPlaque" className="relative flex w-full shrink-0 items-center">
            {continueButtons}
            <div className={`bg-gradient-to-r ${line}`} />
            <div
                className={`mx-2 flex w-[min(34rem,calc(100%-2rem))] items-center gap-2 rounded-full border-2 bg-surface-light px-2 ${TONE_BORDER_CLASS[view.tone]}`}
                style={{ height: PLAQUE_MIN_HEIGHT_PX + 4 }}
            >
                {controls}
            </div>
            <div className={`bg-gradient-to-l ${line}`} />
        </div>
    );
}
