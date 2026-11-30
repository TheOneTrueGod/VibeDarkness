import React from 'react';
import BattleCanvas from '../../components/BattleCanvas';
import { REPLAY_TICKS_PER_SECOND } from '../../../replay/Replay';
import type { BattleReplayProgress, BattleReplayView } from './useBattleReplay';

interface BattleReplayOverlayProps {
    view: BattleReplayView;
    progress: BattleReplayProgress | null;
    onExit: () => void;
}

function formatClock(ticks: number): string {
    const totalSeconds = Math.max(0, Math.floor(ticks / REPLAY_TICKS_PER_SECOND));
    const minutes = Math.floor(totalSeconds / 60);
    const seconds = totalSeconds % 60;
    return `${minutes}:${String(seconds).padStart(2, '0')}`;
}

/** Replay canvas drawn over the live battle canvas, with a progress banner and an exit button. */
export default function BattleReplayOverlay({ view, progress, onExit }: BattleReplayOverlayProps) {
    const tick = progress?.tick ?? 0;
    const untilTick = progress?.untilTick ?? 0;
    const fraction = untilTick > 0 ? Math.min(1, tick / untilTick) : 1;
    return (
        <div className="absolute inset-0 z-30 flex flex-col bg-surface" data-testid="battle-replay-overlay">
            <BattleCanvas engine={view.engine} camera={view.camera} renderer={view.renderer} />
            <div className="pointer-events-none absolute inset-x-0 top-3 flex justify-center">
                <div className="pointer-events-auto flex items-center gap-3 whitespace-nowrap rounded-lg border border-border-custom bg-surface/90 px-3 py-2 shadow-lg">
                    <span className="text-xs font-bold uppercase tracking-wider text-warning">Replay</span>
                    <div className="hidden h-1.5 w-32 overflow-hidden rounded bg-surface-light lg:block">
                        <div className="h-full bg-warning" style={{ width: `${fraction * 100}%` }} />
                    </div>
                    <span className="font-mono text-xs text-muted">
                        {formatClock(tick)} / {formatClock(untilTick)}
                    </span>
                    <button
                        type="button"
                        className="shrink-0 rounded bg-surface-light px-2 py-1 text-xs font-semibold text-white hover:bg-surface-light/80"
                        onClick={onExit}
                    >
                        Exit replay
                    </button>
                </div>
            </div>
            {progress?.stalled ? (
                <div className="pointer-events-none absolute inset-x-0 top-16 flex justify-center px-4">
                    <div
                        className="max-w-sm rounded-lg border border-warning/60 bg-surface/95 px-4 py-3 text-center text-xs text-white shadow-lg"
                        role="status"
                    >
                        <p className="font-semibold text-warning">Replay stopped at {formatClock(tick)}</p>
                        <p className="mt-1 text-muted">
                            The recorded orders no longer line up with the game, usually because ability timings
                            changed since this battle was played. Exit to return to the live battle.
                        </p>
                    </div>
                </div>
            ) : null}
        </div>
    );
}
