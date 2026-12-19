/**
 * Mesh orders, host side ("sequencer"). Owned by {@link BattleNet} on the host only
 * (see `docs/plans/mesh-orders-host-sequencer.md`, "Host").
 *
 * - A joiner sends `battle-order` over the mesh. The host checks it (the idHash must match the sender, the canonical
 *   plane must be open at `atTick`, the unit must be a waiter owned by the sender), records it in the
 *   {@link MeshBatchLedger}, enqueues it for persistence under the sender's player id, replies with
 *   `battle-order-result` and applies it through the normal remote path. Every `battle-order` gets a reply; a
 *   duplicate (already in the ledger or already applied) is acked again without a second apply or persist.
 * - BattleNet feeds every row the host applies or records to {@link MeshOrderSequencer.noteRow}, from every source.
 * - When the host's engine resolves a batch, {@link MeshOrderSequencer.handleBatchResolved} broadcasts
 *   `battle-batch-closed` once for that tick with the ledger's rows and the host fingerprint at `atTick - 1`, then
 *   closes the tick in the ledger. Persistence keeps running in the background; the broadcast never waits on it.
 *
 * Validation uses `session.getCanonicalOpenPlane()` (the ITS mark's plane while the host previews), so a host that is
 * previewing ahead still judges orders against the plane the joiners are waiting on.
 */

import { hashOrderId } from './helpers/orderHashing';
import { MeshBatchLedger } from './meshBatchLedger';
import type {
    BattleOrderMeshMessage,
    BattleSessionHandle,
    MeshOrderRejectReason,
    MeshOrderRow,
} from './types';
import type { WaitingForOrders } from '../types';

export interface MeshOrderSequencerDeps {
    /** The host. */
    playerId: string;
    /** Reads `getCanonicalOpenPlane` (falls back to `getWaitingForOrdersBatch`) and `getFingerprintRange`. */
    session: BattleSessionHandle;
    /** Broadcast over the mesh. Null when there is no mesh: nothing is sent, the ledger still works. */
    send: ((message: BattleOrderMeshMessage) => void) | null;
    /** `BattleNet.appliedOrderIdHashes`: true when the host already applied this row. */
    isAlreadyApplied: (idHash: string) => boolean;
    /** BattleNet apply funnel (`applyRemoteOrders`; it also calls {@link MeshOrderSequencer.noteRow}). */
    applyRow: (row: MeshOrderRow) => void;
    /** Enqueue an accepted joiner row in the host persist queue under `row.playerId`. */
    persistRelayedRow: (row: MeshOrderRow) => void;
    /** Optional lobby-log line for diagnostics. */
    log?: (message: string, context: Record<string, unknown>) => void;
}

type BattleOrderRequest = Extract<BattleOrderMeshMessage, { kind: 'battle-order' }>;

export class MeshOrderSequencer {
    private readonly ledger: MeshBatchLedger;

    constructor(private readonly deps: MeshOrderSequencerDeps) {
        this.ledger = new MeshBatchLedger({
            onEvictTick: (atTick, rowCount) =>
                this.log('diag: mesh batch ledger evicted an open tick', { atTick, rowCount }),
        });
    }

    // ---------------------------------------------------------------- inbound

    /** Mesh inbound. Acts only on `battle-order` from another player; always replies with `battle-order-result`. */
    handleMessage(fromPlayerId: string, message: BattleOrderMeshMessage): void {
        if (message.kind !== 'battle-order') return;
        if (fromPlayerId === this.deps.playerId) return;
        this.decide(fromPlayerId, message);
    }

    // ---------------------------------------------------------------- BattleNet hooks

    /** Record a row the host applied or recorded (any source). Rows for an already-closed tick are logged and dropped. */
    noteRow(row: MeshOrderRow): void {
        const outcome = this.ledger.record(row);
        if (outcome === 'tick-closed') {
            this.log('diag: mesh ledger row after its batch closed', {
                atTick: row.atTick,
                idHash: row.idHash,
                rowPlayerId: row.playerId,
                unitId: row.order.unitId,
            });
        }
    }

    /**
     * The host's engine resolved the batch at `atTick` (`BattleNet.mergeAppliedOrdersForBatch`). Broadcast
     * `battle-batch-closed` once for that tick, then close it in the ledger. A repeat call for the same (or an older)
     * tick is a no-op.
     */
    handleBatchResolved(atTick: number): void {
        if (this.ledger.isClosed(atTick)) return;
        if (this.deps.send) {
            const fingerprintTick = atTick - 1;
            const fingerprint =
                fingerprintTick >= 0
                    ? (this.deps.session.getFingerprintRange(fingerprintTick, fingerprintTick)[0]?.fp ?? null)
                    : null;
            this.sendSafe({
                kind: 'battle-batch-closed',
                atTick,
                rows: this.ledger.rowsFor(atTick),
                fingerprintTick,
                fingerprint,
            });
        }
        this.ledger.close(atTick);
    }

    /** Desync recovery entry: forget the ledger and the closed watermark. */
    resetForRecovery(): void {
        this.ledger.reset();
    }

    /** Sync debug bridge. */
    getDiag(): { openTicks: Array<{ atTick: number; rows: number }>; closedThroughTick: number | null } {
        return { openTicks: this.ledger.getOpenTicks(), closedThroughTick: this.ledger.getClosedThroughTick() };
    }

    // ---------------------------------------------------------------- decide

    private decide(fromPlayerId: string, message: BattleOrderRequest): void {
        const { atTick, idHash, order } = message;
        if (hashOrderId(fromPlayerId, atTick, order) !== idHash) {
            this.reply(message, 'bad_id_hash');
            return;
        }
        if (this.ledger.has(idHash) || this.deps.isAlreadyApplied(idHash)) {
            this.reply(message, null); // duplicate: ack again, nothing else
            return;
        }
        const reason = this.judge(fromPlayerId, message);
        if (reason) {
            this.reply(message, reason);
            return;
        }
        const row: MeshOrderRow = {
            atTick,
            playerId: fromPlayerId,
            idHash,
            order,
            finalized: message.finalized === true,
        };
        // Ledger first: applying the last order of a batch can resolve it synchronously, and the batch-closed
        // broadcast must already include this row. Persist next, so the host's merge gating sees the relayed append.
        this.ledger.record(row);
        this.deps.persistRelayedRow(row);
        this.reply(message, null);
        try {
            this.deps.applyRow(row);
        } catch (err) {
            console.warn('[MeshOrderSequencer] applyRow failed', err);
            this.log('diag: mesh order apply failed after accept', {
                atTick,
                idHash,
                rowPlayerId: fromPlayerId,
                unitId: order.unitId,
                error: err instanceof Error ? err.message : String(err),
            });
        }
    }

    /** Same rule as `submitPlayerOrderFor`, against the canonical plane. Null when the order may be applied. */
    private judge(fromPlayerId: string, message: BattleOrderRequest): MeshOrderRejectReason | null {
        const plane = this.canonicalOpenPlane();
        if (!plane || plane.atTick < message.atTick) return 'not_open_yet';
        if (plane.atTick > message.atTick) return 'tick_in_past';
        const waiter = plane.waiters.find((w) => w.unitId === message.order.unitId);
        if (!waiter) return 'not_waiter';
        if (waiter.ownerId !== fromPlayerId) return 'not_unit_owner';
        return null;
    }

    // ---------------------------------------------------------------- helpers

    private canonicalOpenPlane(): WaitingForOrders | null {
        const { session } = this.deps;
        if (session.getCanonicalOpenPlane) return session.getCanonicalOpenPlane();
        return session.getWaitingForOrdersBatch();
    }

    private reply(message: BattleOrderRequest, reason: MeshOrderRejectReason | null): void {
        this.sendSafe(
            reason === null
                ? { kind: 'battle-order-result', idHash: message.idHash, atTick: message.atTick, accepted: true }
                : {
                      kind: 'battle-order-result',
                      idHash: message.idHash,
                      atTick: message.atTick,
                      accepted: false,
                      reason,
                  },
        );
    }

    private sendSafe(message: BattleOrderMeshMessage): void {
        try {
            this.deps.send?.(message);
        } catch (err) {
            console.warn('[MeshOrderSequencer] send failed', err);
        }
    }

    private log(message: string, context: Record<string, unknown>): void {
        try {
            this.deps.log?.(message, context);
        } catch {
            // diagnostics only
        }
    }
}
