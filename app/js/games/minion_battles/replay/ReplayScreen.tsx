/**
 * Full-screen replay of a recorded battle: loads it, then plays it from tick 0. Story and mission prep are
 * skipped. Controls: play / pause, restart, speed, a scrub bar, and whose view to watch from. Stretches the
 * replay skipped (orders missing from the recording, bridged with a host snapshot) are marked on the scrub
 * bar and counted in the banner.
 *
 * It covers whatever opened it, which stays mounted underneath: the end screens (`useEndScreenReplay`) and
 * the Lobby Archive (`LobbyReplayViewer`).
 */
import React, { useCallback, useEffect, useRef, useState } from 'react';
import BattleCanvas from '../ui/components/BattleCanvas';
import { TestIds } from '../../../testing/testIds';
import type { LoadedReplay, LoadReplayResult } from './loadedReplay';
import { REPLAY_TICKS_PER_SECOND, type ReplayState } from './Replay';
import { createReplayView, type ReplayView } from './replayView';

const SPEED_OPTIONS = [1, 2, 4, 8] as const;

interface ReplayScreenProps {
    /** Fetches and builds the replay. Must be stable: a new function loads again. */
    load: () => Promise<LoadReplayResult>;
    onExit: () => void;
    loadingLabel: string;
    /** Leaves the loading / error page. */
    backLabel: string;
    /** Shown after the mission name, e.g. a lobby code. */
    subtitle?: string;
    /** Leave by itself once the replay gets to the end of the battle, instead of holding the last frame. */
    exitAtEnd?: boolean;
}

type LoadState =
    | { status: 'loading' }
    | { status: 'error'; message: string }
    | { status: 'ready'; loaded: LoadedReplay; view: ReplayView };

function formatClock(ticks: number): string {
    const totalSeconds = Math.max(0, Math.floor(ticks / REPLAY_TICKS_PER_SECOND));
    const minutes = Math.floor(totalSeconds / 60);
    const seconds = totalSeconds % 60;
    return `${minutes}:${String(seconds).padStart(2, '0')}`;
}

const BUTTON =
    'shrink-0 rounded border border-border-custom bg-surface-light px-3 py-1.5 text-xs font-semibold text-white hover:bg-surface-light/80 disabled:opacity-50';

export default function ReplayScreen({
    load,
    onExit,
    loadingLabel,
    backLabel,
    subtitle,
    exitAtEnd = false,
}: ReplayScreenProps) {
    const [state, setState] = useState<LoadState>({ status: 'loading' });
    const rootRef = useRef<HTMLDivElement>(null);

    // Take the focus off the button that opened the replay, so Enter does not press it again.
    useEffect(() => rootRef.current?.focus(), []);

    useEffect(() => {
        let cancelled = false;
        let built: { loaded: LoadedReplay; view: ReplayView } | null = null;
        setState({ status: 'loading' });
        load()
            .then((result) => {
                if (!result.ok) {
                    if (!cancelled) setState({ status: 'error', message: result.error });
                    return;
                }
                const loaded = result.value;
                const view = cancelled ? null : createReplayView(loaded.replay.getEngine(), loaded.mission);
                if (!view) {
                    loaded.replay.dispose();
                    if (!cancelled) setState({ status: 'error', message: 'The battle map could not be built.' });
                    return;
                }
                built = { loaded, view };
                setState({ status: 'ready', loaded, view });
                loaded.replay.play();
            })
            .catch((err: unknown) => {
                if (cancelled) return;
                setState({ status: 'error', message: err instanceof Error ? err.message : 'Failed to load replay' });
            });
        return () => {
            cancelled = true;
            if (built) {
                built.loaded.replay.dispose();
                built.view.renderer.destroy();
            }
        };
    }, [load]);

    return (
        <div
            ref={rootRef}
            tabIndex={-1}
            className="fixed inset-0 z-50 flex flex-col bg-surface outline-none"
            data-testid={TestIds.replayScreen}
        >
            {state.status === 'ready' ? (
                <ReplayStage
                    loaded={state.loaded}
                    view={state.view}
                    subtitle={subtitle}
                    exitAtEnd={exitAtEnd}
                    onExit={onExit}
                />
            ) : (
                <div className="flex flex-1 flex-col items-center justify-center gap-4 text-sm">
                    <span className={state.status === 'error' ? 'text-danger' : 'text-muted'}>
                        {state.status === 'error' ? state.message : loadingLabel}
                    </span>
                    <button type="button" className={BUTTON} onClick={onExit}>
                        {backLabel}
                    </button>
                </div>
            )}
        </div>
    );
}

function ReplayStage({
    loaded,
    view,
    subtitle,
    exitAtEnd,
    onExit,
}: {
    loaded: LoadedReplay;
    view: ReplayView;
    subtitle?: string;
    exitAtEnd: boolean;
    onExit: () => void;
}) {
    const { replay, mission, players, endTick } = loaded;
    const [state, setState] = useState<ReplayState | null>(null);
    const [viewerId, setViewerId] = useState(loaded.viewerPlayerId);
    /** Scrub bar position while dragging; the seek happens on release. */
    const [scrubTick, setScrubTick] = useState<number | null>(null);

    useEffect(() => replay.subscribe(setState), [replay]);

    const tick = state?.tick ?? 0;
    const finished = state?.finished ?? false;
    const running = state?.running ?? false;
    const endReason = state?.endReason ?? null;
    const stalled = endReason === 'stalled';
    const lengthTicks = Math.max(endTick ?? 0, tick);
    // The engine is rebuilt on a backwards seek: read it from the replay each render.
    const engine = replay.getEngine();

    // A stall holds the last frame with an explanation; the player leaves with Exit replay.
    const leaveNow = exitAtEnd && finished && !stalled;
    useEffect(() => {
        if (leaveNow) onExit();
    }, [leaveNow, onExit]);

    const togglePlay = useCallback(() => {
        if (replay.isFinished()) {
            replay.seek(0);
            replay.play();
        } else if (running) {
            replay.pause();
        } else {
            replay.play();
        }
    }, [replay, running]);

    const commitScrub = useCallback(() => {
        if (scrubTick == null) return;
        replay.seek(scrubTick);
        setScrubTick(null);
    }, [replay, scrubTick]);

    useEffect(() => {
        const onKey = (e: KeyboardEvent) => {
            const target = e.target as HTMLElement | null;
            if (target && (target.tagName === 'INPUT' || target.tagName === 'SELECT' || target.tagName === 'TEXTAREA')) return;
            if (e.key === 'Escape') onExit();
            else if (e.key === ' ') {
                e.preventDefault();
                togglePlay();
            }
        };
        window.addEventListener('keydown', onKey);
        return () => window.removeEventListener('keydown', onKey);
    }, [onExit, togglePlay]);

    const shownTick = scrubTick ?? tick;
    const gaps = state?.gaps ?? [];
    const gapSummary = gaps.map((gap) => `${formatClock(gap.fromTick)}–${formatClock(gap.toTick)}`).join(', ');
    const playLabel = finished ? 'Watch again' : running ? 'Pause' : 'Play';

    return (
        <>
            <div className="relative flex min-h-0 flex-1 flex-col">
                <BattleCanvas engine={engine} camera={view.camera} renderer={view.renderer} />
                <div className="pointer-events-none absolute inset-x-0 top-3 flex justify-center">
                    <div className="flex items-center gap-3 rounded-lg border border-border-custom bg-surface/90 px-3 py-2 shadow-lg">
                        <span className="text-xs font-bold uppercase tracking-wider text-warning">Replay</span>
                        <span className="text-xs text-white">{mission.name}</span>
                        {subtitle ? <span className="font-mono text-xs text-muted">{subtitle}</span> : null}
                        {gaps.length > 0 ? (
                            <span
                                className="pointer-events-auto text-xs text-warning"
                                title={`Orders missing from the recording; skipped ahead to a saved snapshot: ${gapSummary}`}
                                data-testid={TestIds.replayGaps}
                            >
                                {gaps.length === 1 ? '1 gap skipped' : `${gaps.length} gaps skipped`}
                            </span>
                        ) : null}
                    </div>
                </div>
                {finished && !leaveNow ? (
                    <div className="pointer-events-none absolute inset-x-0 top-16 flex justify-center px-4">
                        <div
                            className={`max-w-sm rounded-lg border bg-surface/95 px-4 py-3 text-center text-xs text-white shadow-lg ${
                                stalled ? 'border-warning/60' : 'border-border-custom'
                            }`}
                            role="status"
                            data-testid={TestIds.replayStatus}
                        >
                            {stalled ? (
                                <>
                                    <p className="font-semibold text-warning">Replay stopped at {formatClock(tick)}</p>
                                    <p className="mt-1 text-muted">
                                        The recorded orders no longer line up with the game, usually because ability
                                        timings changed since this battle was played.
                                    </p>
                                </>
                            ) : (
                                <p className="font-semibold">
                                    {endReason === 'ended' ? 'Battle over' : 'End of recording'} at {formatClock(tick)}
                                </p>
                            )}
                        </div>
                    </div>
                ) : null}
            </div>

            <div className="flex shrink-0 flex-wrap items-center gap-3 border-t border-border-custom bg-surface px-4 py-3">
                <button type="button" className={BUTTON} onClick={onExit} data-testid={TestIds.replayExit}>
                    Exit replay
                </button>
                <button
                    type="button"
                    className={`${BUTTON} min-w-[6.5rem]`}
                    onClick={togglePlay}
                    data-testid={TestIds.replayPlayPause}
                >
                    {playLabel}
                </button>
                <button type="button" className={BUTTON} onClick={() => replay.seek(0)} disabled={tick === 0}>
                    Restart
                </button>

                <div className="flex items-center gap-1">
                    {SPEED_OPTIONS.map((speed) => (
                        <button
                            key={speed}
                            type="button"
                            onClick={() => replay.setSpeed(speed)}
                            className={`rounded border px-2 py-1.5 text-xs ${
                                state?.speed === speed
                                    ? 'border-primary bg-primary/25 text-primary'
                                    : 'border-border-custom bg-surface-light text-white'
                            }`}
                        >
                            {speed}x
                        </button>
                    ))}
                </div>

                <div className="relative flex min-w-[10rem] flex-1 items-center">
                    <input
                        type="range"
                        min={0}
                        max={lengthTicks}
                        value={Math.min(shownTick, lengthTicks)}
                        onChange={(e) => setScrubTick(Number(e.target.value))}
                        onPointerUp={commitScrub}
                        onKeyUp={commitScrub}
                        className="w-full accent-warning"
                        aria-label="Replay position"
                        data-testid={TestIds.replayScrub}
                        disabled={lengthTicks === 0}
                    />
                    {lengthTicks > 0
                        ? gaps.map((gap) => (
                              <span
                                  key={`${gap.fromTick}-${gap.toTick}`}
                                  className="pointer-events-none absolute top-1/2 h-1 -translate-y-1/2 rounded bg-danger/80"
                                  style={{
                                      left: `${(gap.fromTick / lengthTicks) * 100}%`,
                                      width: `max(2px, ${((gap.toTick - gap.fromTick) / lengthTicks) * 100}%)`,
                                  }}
                                  title={`Skipped ${formatClock(gap.fromTick)}–${formatClock(gap.toTick)}`}
                              />
                          ))
                        : null}
                </div>
                <span className="shrink-0 font-mono text-xs text-muted" data-testid={TestIds.replayClock}>
                    {formatClock(shownTick)} / {formatClock(lengthTicks)}
                </span>

                {players.length > 1 ? (
                    <label className="flex shrink-0 items-center gap-2 text-xs text-muted">
                        View
                        <select
                            value={viewerId}
                            onChange={(e) => {
                                setViewerId(e.target.value);
                                replay.setLocalPlayerId(e.target.value);
                            }}
                            className="rounded border border-border-custom bg-surface-light px-2 py-1 text-xs text-white"
                        >
                            {players.map((p) => (
                                <option key={p.id} value={p.id}>
                                    {p.name}
                                </option>
                            ))}
                        </select>
                    </label>
                ) : null}
            </div>
        </>
    );
}
