/**
 * Bridge between the in-battle Replay button (sidebar header, owned by `GameScreen`) and the battle
 * that plays the replay (`BattlePhase` via `useBattleReplay`).
 *
 * The battle registers a handler while it is mounted; the button reads the snapshot to know
 * whether a replay can start and what to show, and calls {@link toggleBattleReplay}.
 */

export type BattleReplayPhase = 'idle' | 'loading' | 'playing';

export interface BattleReplayControlSnapshot {
    /** True while a battle is mounted that can play a replay. */
    available: boolean;
    phase: BattleReplayPhase;
}

export interface BattleReplayHandler {
    start: () => void;
    stop: () => void;
}

const UNAVAILABLE: BattleReplayControlSnapshot = { available: false, phase: 'idle' };

let handler: BattleReplayHandler | null = null;
let snapshot: BattleReplayControlSnapshot = UNAVAILABLE;
const listeners = new Set<() => void>();

function setSnapshot(next: BattleReplayControlSnapshot): void {
    if (next.available === snapshot.available && next.phase === snapshot.phase) return;
    snapshot = next;
    for (const listener of listeners) listener();
}

/** Battle side: register while mounted. Returns the unregister function. */
export function registerBattleReplayHandler(next: BattleReplayHandler): () => void {
    handler = next;
    setSnapshot({ available: true, phase: 'idle' });
    return () => {
        if (handler !== next) return;
        handler = null;
        setSnapshot(UNAVAILABLE);
    };
}

/** Battle side: report the replay's phase. */
export function setBattleReplayPhase(phase: BattleReplayPhase): void {
    if (!handler) return;
    setSnapshot({ available: true, phase });
}

/** Button side: start a replay, or stop the one that is loading / playing. */
export function toggleBattleReplay(): void {
    if (!handler) return;
    if (snapshot.phase === 'idle') handler.start();
    else handler.stop();
}

export function subscribeBattleReplayControl(listener: () => void): () => void {
    listeners.add(listener);
    return () => {
        listeners.delete(listener);
    };
}

export function getBattleReplayControlSnapshot(): BattleReplayControlSnapshot {
    return snapshot;
}
