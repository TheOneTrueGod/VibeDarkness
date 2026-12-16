/**
 * Lobby Archive "Watch Replay": full-screen replay of an archived lobby's battle.
 *
 * Loads the lobby's tick-0 state and order log (manager endpoint, no lobby join), rebuilds the battle
 * and plays it from start to finish. Story and mission prep are skipped: the replay starts at tick 0
 * of the battle. Controls: play / pause, restart, speed, a scrub bar, and whose view to watch from.
 * Stretches the replay skipped (orders missing from the recording, bridged with a host snapshot) are
 * marked on the scrub bar and counted in the banner.
 */
import React, { useCallback, useEffect, useState } from 'react';
import type { LobbyClient } from '../../../LobbyClient';
import BattleCanvas from '../../../games/minion_battles/ui/components/BattleCanvas';
import { REPLAY_TICKS_PER_SECOND, type ReplayState } from '../../../games/minion_battles/replay/Replay';
import { createReplayView, type ReplayView } from '../../../games/minion_battles/replay/replayView';
import {
    buildArchivedLobbyReplay,
    type ArchivedLobbyReplay,
} from '../../../games/minion_battles/replay/archivedLobbyReplay';
import { TestIds } from '../../../testing/testIds';

const SPEED_OPTIONS = [1, 2, 4, 8] as const;

interface LobbyReplayViewerProps {
    lobbyId: string;
    lobbyClient: LobbyClient;
    onExit: () => void;
}

type LoadState =
    | { status: 'loading' }
    | { status: 'error'; message: string }
    | { status: 'ready'; archived: ArchivedLobbyReplay; view: ReplayView };

function formatClock(ticks: number): string {
    const totalSeconds = Math.max(0, Math.floor(ticks / REPLAY_TICKS_PER_SECOND));
    const minutes = Math.floor(totalSeconds / 60);
    const seconds = totalSeconds % 60;
    return `${minutes}:${String(seconds).padStart(2, '0')}`;
}

const BUTTON =
    'shrink-0 rounded border border-border-custom bg-surface-light px-3 py-1.5 text-xs font-semibold text-white hover:bg-surface-light/80 disabled:opacity-50';

export default function LobbyReplayViewer({ lobbyId, lobbyClient, onExit }: LobbyReplayViewerProps) {
    const [load, setLoad] = useState<LoadState>({ status: 'loading' });

    useEffect(() => {
        let cancelled = false;
        let built: { archived: ArchivedLobbyReplay; view: ReplayView } | null = null;
        setLoad({ status: 'loading' });
        lobbyClient
            .getAdminLobbyReplay(lobbyId)
            .then((data) => {
                if (cancelled) return;
                if (data == null) {
                    setLoad({ status: 'error', message: 'This lobby has no recorded battle to replay.' });
                    return;
                }
                const result = buildArchivedLobbyReplay(data);
                if (!result.ok) {
                    setLoad({ status: 'error', message: result.error });
                    return;
                }
                const archived = result.value;
                const view = createReplayView(archived.replay.getEngine(), archived.mission);
                if (!view) {
                    archived.replay.dispose();
                    setLoad({ status: 'error', message: 'The battle map could not be built.' });
                    return;
                }
                built = { archived, view };
                setLoad({ status: 'ready', archived, view });
                archived.replay.play();
            })
            .catch((err: unknown) => {
                if (cancelled) return;
                setLoad({ status: 'error', message: err instanceof Error ? err.message : 'Failed to load replay' });
            });
        return () => {
            cancelled = true;
            if (built) {
                built.archived.replay.dispose();
                built.view.renderer.destroy();
            }
        };
    }, [lobbyId, lobbyClient]);

    return (
        <div className="fixed inset-0 z-50 flex flex-col bg-surface" data-testid={TestIds.lobbyReplayViewer}>
            {load.status === 'ready' ? (
                <ReplayStage lobbyId={lobbyId} archived={load.archived} view={load.view} onExit={onExit} />
            ) : (
                <div className="flex flex-1 flex-col items-center justify-center gap-4 text-sm">
                    <span className={load.status === 'error' ? 'text-danger' : 'text-muted'}>
                        {load.status === 'error' ? load.message : `Loading replay for ${lobbyId}…`}
                    </span>
                    <button type="button" className={BUTTON} onClick={onExit}>
                        Back to archive
                    </button>
                </div>
            )}
        </div>
    );
}

function ReplayStage({
    lobbyId,
    archived,
    view,
    onExit,
}: {
    lobbyId: string;
    archived: ArchivedLobbyReplay;
    view: ReplayView;
    onExit: () => void;
}) {
    const { replay, mission, players, endTick } = archived;
    const [state, setState] = useState<ReplayState | null>(null);
    const [viewerId, setViewerId] = useState(archived.viewerPlayerId);
    /** Scrub bar position while dragging; the seek happens on release. */
    const [scrubTick, setScrubTick] = useState<number | null>(null);

    useEffect(() => replay.subscribe(setState), [replay]);

    const tick = state?.tick ?? 0;
    const finished = state?.finished ?? false;
    const running = state?.running ?? false;
    const lengthTicks = Math.max(endTick ?? 0, tick);
    // The engine is rebuilt on a backwards seek: read it from the replay each render.
    const engine = replay.getEngine();
    const levelEnded = engine.state.levelEventManager.isTerminal;
    const stalledEarly = state?.endReason === 'stalled' && !levelEnded;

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
                        <span className="font-mono text-xs text-muted">{lobbyId}</span>
                        {gaps.length > 0 ? (
                            <span
                                className="pointer-events-auto text-xs text-warning"
                                title={`Orders missing from the recording; skipped ahead to a saved snapshot: ${gapSummary}`}
                                data-testid={TestIds.lobbyReplayGaps}
                            >
                                {gaps.length === 1 ? '1 gap skipped' : `${gaps.length} gaps skipped`}
                            </span>
                        ) : null}
                    </div>
                </div>
                {finished ? (
                    <div className="pointer-events-none absolute inset-x-0 top-16 flex justify-center px-4">
                        <div
                            className={`max-w-sm rounded-lg border bg-surface/95 px-4 py-3 text-center text-xs text-white shadow-lg ${
                                stalledEarly ? 'border-warning/60' : 'border-border-custom'
                            }`}
                            role="status"
                            data-testid={TestIds.lobbyReplayStatus}
                        >
                            {stalledEarly ? (
                                <>
                                    <p className="font-semibold text-warning">Replay stopped at {formatClock(tick)}</p>
                                    <p className="mt-1 text-muted">
                                        The recorded orders no longer line up with the game, usually because ability
                                        timings changed since this battle was played.
                                    </p>
                                </>
                            ) : (
                                <p className="font-semibold">
                                    {levelEnded ? 'Battle over' : 'End of recording'} at {formatClock(tick)}
                                </p>
                            )}
                        </div>
                    </div>
                ) : null}
            </div>

            <div className="flex shrink-0 flex-wrap items-center gap-3 border-t border-border-custom bg-surface px-4 py-3">
                <button type="button" className={BUTTON} onClick={onExit} data-testid={TestIds.lobbyReplayExit}>
                    Exit replay
                </button>
                <button
                    type="button"
                    className={`${BUTTON} min-w-[6.5rem]`}
                    onClick={togglePlay}
                    data-testid={TestIds.lobbyReplayPlayPause}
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
                        data-testid={TestIds.lobbyReplayScrub}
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
                <span className="shrink-0 font-mono text-xs text-muted" data-testid={TestIds.lobbyReplayClock}>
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
