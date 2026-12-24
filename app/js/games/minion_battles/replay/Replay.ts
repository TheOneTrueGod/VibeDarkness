/**
 * Deterministic battle replay: rebuild a battle from its tick-0 state and replay the order log.
 *
 * Orders feed in the way the live game receives them: an order joins the queue only once its tick is
 * next (`atTick <= gameTick + 1`). Queueing the whole log up front would let pending orders suppress
 * order pauses the live run formed, and the replay would drift (see `replayRoundTrip.test.ts`).
 * When a parallel order pause forms, the queued orders resolve it at once: a replay never waits.
 *
 * Checkpoints (optional) are saved states from the live battle, e.g. the server's host snapshots. When the
 * order log has a hole (the live client dropped an order and resynced from a snapshot), the replay stalls
 * on a pause nobody answered; with checkpoints it jumps to the first one after the stall and carries on,
 * recording the skipped stretch as a {@link ReplayGap}. Seeks also start from the nearest checkpoint.
 *
 * Used by the in-battle Replay button (`useBattleReplay`), the full-screen `ReplayScreen` (the end screens'
 * Watch Replay button and the Lobby Archive) and the admin Replay tab (`ReplayUi`).
 */
import type { BattleOrderRecord, PlayerState } from '../../../types';
import type { IBaseMissionDef } from '../storylines/BaseMissionDef';
import type { BattleOrder, SerializedGameState } from '../game/types';
import type { GameEngine } from '../game/GameEngine';
import type { TerrainManager } from '../terrain/TerrainManager';
import { applySnapshotPortraitOverrides, buildMissionEngineFromSnapshot } from '../game/missionEngineFromSnapshot';
import { reactionClaimOf } from '../game/reactions/claimOrder';

/** Fixed simulation rate the live engine runs at. */
export const REPLAY_TICKS_PER_SECOND = 60;

export interface ReplayState {
    tick: number;
    running: boolean;
    fingerprint: string;
    speed: number;
    /** Tick the replay stops at, or null for an open-ended replay. */
    untilTick: number | null;
    /** True once the replay reached `untilTick` or could not advance (missing orders, level ended). */
    finished: boolean;
    /** Why it finished (see {@link ReplayEndReason}). Null while still going. */
    endReason: ReplayEndReason | null;
    /** Stretches skipped by jumping to a checkpoint, in tick order. */
    gaps: readonly ReplayGap[];
}

/** A stretch the replay could not play from the order log and skipped by loading a later checkpoint. */
export interface ReplayGap {
    /** Tick the replay stalled on. */
    fromTick: number;
    /** Tick of the checkpoint it resumed from. */
    toTick: number;
}

/** A saved battle state the replay can resume from (`state.gameTick` should equal `tick`). */
export interface ReplayCheckpoint {
    tick: number;
    state: SerializedGameState;
}

/**
 * - `ended`: the level reached victory or defeat (also when that is on `untilTick` itself).
 * - `reached`: got to `untilTick` with the battle still going.
 * - `stalled`: a tick could not advance before `untilTick`. Usually an order pause the log has no order
 *   for: the replay's timing drifted from the recorded battle (ability code changed since it was played),
 *   so the pause forms on a tick where nobody gave an order.
 */
export type ReplayEndReason = 'ended' | 'reached' | 'stalled';

/** Order rows a replay consumes: the server log (`BattleOrderRecord`) or any `{ atTick, order }` list. */
export type ReplayOrderRow = Pick<BattleOrderRecord, 'atTick'> & { order: BattleOrder | BattleOrderRecord['order'] };

interface ReplaySharedArgs {
    orders: readonly ReplayOrderRow[];
    /** Stop on reaching this tick (the replay is then `finished`). Omit to play until the log runs out. */
    untilTick?: number;
}

/** Builds the engine for one start point: tick 0, or a checkpoint. */
interface ReplayAnchor {
    tick: number;
    create: () => GameEngine;
}

export interface ReplayMissionArgs extends ReplaySharedArgs {
    initialState: SerializedGameState;
    mission: IBaseMissionDef;
    /** Whose view the replay renders (vision, camera follow). Defaults to the host in `players`. */
    localPlayerId?: string;
    players?: PlayerState[];
    /** Live-battle states to bridge order-log holes and speed up seeks (see the file comment). */
    checkpoints?: readonly ReplayCheckpoint[];
}

export interface ReplayEngineFactoryArgs extends ReplaySharedArgs {
    /** Builds a fresh tick-0 engine (also called again on a backwards seek). */
    createEngine: () => GameEngine;
    /** Checkpoint engines, by the tick each one starts on. */
    checkpoints?: readonly { tick: number; createEngine: () => GameEngine }[];
}

export type ReplayConstructorArgs = ReplayMissionArgs | ReplayEngineFactoryArgs;

type ReplayListener = (state: ReplayState) => void;

function getDefaultLocalPlayerId(players: readonly PlayerState[] | undefined): string {
    const hostPlayer = players?.find((p) => p.isHost);
    return hostPlayer?.id ?? players?.[0]?.id ?? '1';
}

/** Mission engine factory for a replay: tick-0 state, mission config, portraits. */
export function createMissionReplayEngine(args: ReplayMissionArgs): { engine: GameEngine; terrainManager: TerrainManager } {
    const localPlayerId = args.localPlayerId ?? getDefaultLocalPlayerId(args.players);
    // Restore tick 0 exactly as saved: the live battle's first order pause forms after tick 1 runs,
    // so an inferred tick-1 pause would wait for an order the log does not have.
    const { engine, terrainManager } = buildMissionEngineFromSnapshot(args.mission, args.initialState, localPlayerId, {
        inferMissingOrderPause: false,
    });
    applySnapshotPortraitOverrides(engine, args.initialState);
    // The live battle owns the debug tick history; a replay must not interleave its own ticks into it.
    engine.recordTickStateHistory = false;
    // A loaded snapshot may carry a pending deferred pause / accumulated time; start clean.
    engine.clearDeferredOrderPauseAndAccumulator();
    // Nothing un-pauses a replay engine the way the battle shell does; the replay drives it directly.
    if (engine.waitingForOrders == null) engine.isPaused = false;
    return { engine, terrainManager };
}

function anchorsFromArgs(args: ReplayConstructorArgs): ReplayAnchor[] {
    if ('createEngine' in args) {
        const checkpoints = (args.checkpoints ?? []).map((c) => ({ tick: c.tick, create: c.createEngine }));
        return [{ tick: 0, create: args.createEngine }, ...checkpoints];
    }
    const checkpoints = (args.checkpoints ?? []).map((checkpoint) => ({
        tick: checkpoint.tick,
        create: () => {
            const { engine } = createMissionReplayEngine({ ...args, initialState: checkpoint.state });
            // A snapshot without its own portrait map keeps the ones the battle started with.
            applySnapshotPortraitOverrides(engine, args.initialState);
            applySnapshotPortraitOverrides(engine, checkpoint.state);
            return engine;
        },
    }));
    return [{ tick: 0, create: () => createMissionReplayEngine(args).engine }, ...checkpoints];
}

export class Replay {
    private readonly orders: ReplayOrderRow[];
    /** Start points by tick: tick 0 first, then checkpoints (unique ticks, ascending). */
    private readonly anchors: ReplayAnchor[];
    private readonly untilTick: number | null;
    private readonly gaps: ReplayGap[] = [];
    private engine: GameEngine;
    /** Index of the first order in {@link orders} not yet queued on {@link engine}. */
    private nextOrderIndex = 0;
    private finished = false;
    private endReason: ReplayEndReason | null = null;
    private readonly listeners = new Set<ReplayListener>();
    private running = false;
    private speed = 1;
    private rafId: number | null = null;
    private lastFrameTimeMs: number | null = null;
    private stepRemainder = 0;
    /** Whose view to render, set by {@link setLocalPlayerId}; re-applied to every rebuilt engine. */
    private localPlayerIdOverride: string | null = null;

    constructor(args: ReplayConstructorArgs) {
        // Stable sort: rows on the same tick keep log order (a later row replaces an earlier one per unit).
        this.orders = [...args.orders].sort((a, b) => a.atTick - b.atTick);
        this.untilTick = args.untilTick != null ? Math.max(0, Math.floor(args.untilTick)) : null;
        const [start, ...checkpoints] = anchorsFromArgs(args);
        const byTick = new Map<number, ReplayAnchor>();
        for (const checkpoint of checkpoints) {
            const tick = Math.floor(checkpoint.tick);
            if (tick > 0) byTick.set(tick, { ...checkpoint, tick });
        }
        this.anchors = [start, ...[...byTick.values()].sort((a, b) => a.tick - b.tick)];
        this.engine = this.buildEngine(start);
        this.emit();
    }

    /** Build the engine for `anchor` and point the order cursor just past it. */
    private buildEngine(anchor: ReplayAnchor): GameEngine {
        const engine = anchor.create();
        if (this.localPlayerIdOverride != null) engine.localPlayerId = this.localPlayerIdOverride;
        // Orders up to a checkpoint's tick already ran: it holds their effects and its own order queue.
        const ranThrough = anchor === this.anchors[0] ? -1 : anchor.tick;
        const next = this.orders.findIndex((row) => row.atTick > ranThrough);
        this.nextOrderIndex = next === -1 ? this.orders.length : next;
        return engine;
    }

    private loadAnchor(anchor: ReplayAnchor): void {
        this.engine.destroy();
        this.engine = this.buildEngine(anchor);
        this.finished = false;
        this.endReason = null;
    }

    /** Latest start point at or before `tick` (tick 0 when no checkpoint fits). */
    private anchorAtOrBefore(tick: number): ReplayAnchor {
        let best = this.anchors[0];
        for (const anchor of this.anchors) {
            if (anchor.tick <= tick) best = anchor;
        }
        return best;
    }

    /** First checkpoint after `tick` that is still within the replay's range. */
    private checkpointAfter(tick: number): ReplayAnchor | null {
        for (const anchor of this.anchors) {
            if (anchor === this.anchors[0] || anchor.tick <= tick) continue;
            if (this.untilTick != null && anchor.tick > this.untilTick) return null;
            return anchor;
        }
        return null;
    }

    private recordGap(fromTick: number, toTick: number): void {
        if (this.gaps.some((gap) => gap.fromTick === fromTick && gap.toTick === toTick)) return;
        this.gaps.push({ fromTick, toTick });
        this.gaps.sort((a, b) => a.fromTick - b.fromTick);
    }

    private getState(): ReplayState {
        return {
            tick: this.engine.gameTick,
            running: this.running,
            fingerprint: this.getCurrentFingerprint(),
            speed: this.speed,
            untilTick: this.untilTick,
            finished: this.finished,
            endReason: this.endReason,
            gaps: [...this.gaps],
        };
    }

    private emit(): void {
        const state = this.getState();
        for (const listener of this.listeners) {
            listener(state);
        }
    }

    /** Queue every order whose tick is next (or past): what the live game holds before running that tick. */
    private queueDueOrders(): void {
        const horizon = this.engine.gameTick + 1;
        const orderMgr = this.engine.state.orderMgr;
        while (this.nextOrderIndex < this.orders.length && this.orders[this.nextOrderIndex].atTick <= horizon) {
            const row = this.orders[this.nextOrderIndex];
            this.nextOrderIndex += 1;
            const claim = reactionClaimOf(row.order);
            if (claim) {
                orderMgr.queueReactionClaim(row.atTick, claim.planeId, claim.unitId);
            } else {
                orderMgr.queueOrder(row.atTick, row.order as BattleOrder);
            }
        }
    }

    /** Resolve a formed order pause from the queued orders (no-op when not paused or orders are missing). */
    private resolveOrderPause(): void {
        if (this.engine.waitingForOrders == null) return;
        this.queueDueOrders();
        this.engine.tryResumeParallel();
    }

    /**
     * Advance until `targetTick`. Stops early (and marks the replay finished) when the level ends, at
     * `untilTick`, or when a tick fails to advance: the log has no orders for a pause and no checkpoint follows.
     * A stall with a later checkpoint jumps to it (which may pass `targetTick`).
     */
    private advanceTo(targetTick: number): void {
        while (this.engine.gameTick < targetTick && !this.finished) {
            if (this.untilTick != null && this.engine.gameTick >= this.untilTick) {
                this.finish('reached');
                break;
            }
            this.resolveOrderPause();
            this.queueDueOrders();
            const before = this.engine.gameTick;
            this.engine.stepSimulationFixedTicks(1);
            if (this.engine.state.levelEventManager.isTerminal) {
                this.finish('ended');
                break;
            }
            this.resolveOrderPause();
            if (this.engine.gameTick === before) {
                const next = this.checkpointAfter(before);
                if (next) {
                    this.recordGap(before, next.tick);
                    this.loadAnchor(next);
                    continue;
                }
                this.finish('stalled');
                break;
            }
        }
        if (!this.finished && this.untilTick != null && this.engine.gameTick >= this.untilTick) {
            this.finish('reached');
        }
        if (this.finished && this.running) {
            this.running = false;
            this.stopRaf();
        }
    }

    private finish(reason: ReplayEndReason): void {
        this.finished = true;
        this.endReason = reason;
    }

    private stopRaf(): void {
        if (this.rafId != null) {
            cancelAnimationFrame(this.rafId);
            this.rafId = null;
        }
        this.lastFrameTimeMs = null;
        this.stepRemainder = 0;
    }

    private tick = (ts: number): void => {
        if (!this.running) return;
        if (this.lastFrameTimeMs == null) {
            this.lastFrameTimeMs = ts;
        }
        // Cap a frame at 100 ms (tab hidden / hitch) like the live loop, so a replay never bursts ahead.
        const elapsedSeconds = Math.min(0.1, Math.max(0, (ts - this.lastFrameTimeMs) / 1000));
        this.lastFrameTimeMs = ts;
        this.stepRemainder += elapsedSeconds * REPLAY_TICKS_PER_SECOND * this.speed;
        const steps = Math.floor(this.stepRemainder);
        if (steps > 0) {
            this.stepRemainder -= steps;
            this.advanceTo(this.engine.gameTick + steps);
            this.emit();
        }
        if (this.running) {
            this.rafId = requestAnimationFrame(this.tick);
        }
    };

    setSpeed(speed: number): void {
        if (!Number.isFinite(speed) || speed <= 0) return;
        this.speed = speed;
        this.emit();
    }

    play(): void {
        if (this.running || this.finished) return;
        this.running = true;
        this.lastFrameTimeMs = null;
        this.stepRemainder = 0;
        this.emit();
        this.rafId = requestAnimationFrame(this.tick);
    }

    pause(): void {
        if (!this.running) return;
        this.running = false;
        this.stopRaf();
        this.emit();
    }

    step(n = 1): void {
        const safeN = Math.max(0, Math.floor(n));
        if (safeN === 0) return;
        this.advanceTo(this.engine.gameTick + safeN);
        this.emit();
    }

    seek(tick: number): void {
        const safeTick = Math.max(0, Math.floor(tick));
        const currentTick = this.engine.gameTick;
        if (safeTick === currentTick) return;
        // Backwards, or forwards past a checkpoint: start from the nearest checkpoint instead of stepping.
        const anchor = this.anchorAtOrBefore(safeTick);
        if (safeTick < currentTick || anchor.tick > currentTick) {
            this.loadAnchor(anchor);
        }
        this.advanceTo(safeTick);
        this.emit();
    }

    /**
     * Watch from another player's view (vision, camera follow). Only the viewpoint changes: the
     * simulation does not read the local player, so the replay stays on the same tick and fingerprint.
     */
    setLocalPlayerId(playerId: string): void {
        this.localPlayerIdOverride = playerId;
        this.engine.localPlayerId = playerId;
        this.emit();
    }

    getUntilTick(): number | null {
        return this.untilTick;
    }

    getCurrentFingerprint(): string {
        return this.engine.getRuntimeFingerprintHex();
    }

    getEngine(): GameEngine {
        return this.engine;
    }

    getSpeed(): number {
        return this.speed;
    }

    isFinished(): boolean {
        return this.finished;
    }

    getEndReason(): ReplayEndReason | null {
        return this.endReason;
    }

    getGaps(): readonly ReplayGap[] {
        return this.gaps;
    }

    subscribe(cb: ReplayListener): () => void {
        this.listeners.add(cb);
        cb(this.getState());
        return () => {
            this.listeners.delete(cb);
        };
    }

    dispose(): void {
        this.running = false;
        this.stopRaf();
        this.listeners.clear();
        this.engine.destroy();
    }
}
