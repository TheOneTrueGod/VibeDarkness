/**
 * Mesh orders, host side: every order row the host applied or recorded for each still-open batch tick, so that
 * when a batch resolves the host can broadcast `battle-batch-closed` with exactly the rows of that batch
 * (see `docs/plans/mesh-orders-host-sequencer.md`, "Ledger").
 *
 * - Rows come from every source (the host's own submits and in-place commits, mesh rows, HTTP-fetched rows, reaction
 *   claims, admin commands); claim and admin rows (`unitId` like `admin:<id>`) are ordinary rows.
 * - One row per `(playerId, order.unitId, atTick)`: a later row replaces an earlier one, except that a finalized row
 *   is never replaced by a draft (the same rule as `dedupeOrderOverlay` on the server).
 * - {@link MeshBatchLedger.has} also knows idHashes a later row superseded, so a late duplicate of a replaced draft is
 *   still recognised as seen.
 * - {@link MeshBatchLedger.close} drops a tick and everything older; rows for a closed tick are ignored afterwards.
 *   At most `maxTicks` open ticks are kept (the oldest is dropped first).
 */

import { MESH_BATCH_LEDGER_MAX_TICKS } from './constants';
import type { MeshOrderRow } from './types';

/** What {@link MeshBatchLedger.record} did with a row. */
export type MeshBatchLedgerRecordOutcome =
    /** Stored (new key, or it replaced an earlier row for the same key). */
    | 'recorded'
    /** The same idHash was already recorded for this tick. */
    | 'duplicate'
    /** A draft arrived for a key that already holds a finalized row; the finalized row stays. */
    | 'kept-finalized'
    /** The row's tick is already closed; nothing stored. */
    | 'tick-closed'
    /** The row opened a new tick older than every open tick while the ledger was full; nothing stored. */
    | 'evicted';

interface TickEntry {
    /** Current row per `(playerId, unitId)`. */
    rows: Map<string, MeshOrderRow>;
    /** Every idHash recorded at this tick, including superseded ones. */
    seen: Set<string>;
}

export interface MeshBatchLedgerOptions {
    /** Most open ticks kept (default {@link MESH_BATCH_LEDGER_MAX_TICKS}). */
    maxTicks?: number;
    /** Called when the cap drops an open tick that was never closed. */
    onEvictTick?: (atTick: number, rowCount: number) => void;
}

function rowKey(row: MeshOrderRow): string {
    return `${row.playerId}|${row.order.unitId}`;
}

function compareStrings(a: string, b: string): number {
    if (a < b) return -1;
    if (a > b) return 1;
    return 0;
}

export class MeshBatchLedger {
    private readonly ticks = new Map<number, TickEntry>();
    /** idHash → tick, for {@link has}. */
    private readonly idHashTick = new Map<string, number>();
    /** Highest closed tick; rows at or below it are ignored. */
    private closedThroughTick = -Infinity;
    private readonly maxTicks: number;
    private readonly onEvictTick: ((atTick: number, rowCount: number) => void) | undefined;

    constructor(opts: MeshBatchLedgerOptions = {}) {
        this.maxTicks = Math.max(1, opts.maxTicks ?? MESH_BATCH_LEDGER_MAX_TICKS);
        this.onEvictTick = opts.onEvictTick;
    }

    /** Record a row the host applied or recorded (idempotent per idHash). */
    record(row: MeshOrderRow): MeshBatchLedgerRecordOutcome {
        if (this.isClosed(row.atTick)) return 'tick-closed';
        let entry = this.ticks.get(row.atTick);
        if (!entry) {
            entry = { rows: new Map(), seen: new Set() };
            this.ticks.set(row.atTick, entry);
            this.enforceCap();
            // The cap may have dropped the tick just added (it was the oldest).
            if (!this.ticks.has(row.atTick)) return 'evicted';
        }
        if (entry.seen.has(row.idHash)) return 'duplicate';
        entry.seen.add(row.idHash);
        this.idHashTick.set(row.idHash, row.atTick);
        const key = rowKey(row);
        const existing = entry.rows.get(key);
        if (existing && existing.finalized && !row.finalized) return 'kept-finalized';
        entry.rows.set(key, row);
        return 'recorded';
    }

    /** True when this idHash was recorded at a still-open tick (current or superseded row). */
    has(idHash: string): boolean {
        return this.idHashTick.has(idHash);
    }

    /** The rows of one batch, ordered by `playerId`, then `order.unitId`. */
    rowsFor(atTick: number): MeshOrderRow[] {
        const entry = this.ticks.get(atTick);
        if (!entry) return [];
        return [...entry.rows.values()].sort(
            (a, b) => compareStrings(a.playerId, b.playerId) || compareStrings(a.order.unitId, b.order.unitId),
        );
    }

    /** True once `atTick` (or a later tick) has been closed. */
    isClosed(atTick: number): boolean {
        return atTick <= this.closedThroughTick;
    }

    /** Highest closed tick, or null before the first close. */
    getClosedThroughTick(): number | null {
        return Number.isFinite(this.closedThroughTick) ? this.closedThroughTick : null;
    }

    /** Close `atTick`: drop its rows and every older tick's; later rows for those ticks are ignored. */
    close(atTick: number): void {
        if (atTick > this.closedThroughTick) this.closedThroughTick = atTick;
        for (const tick of [...this.ticks.keys()]) {
            if (tick <= atTick) this.dropTick(tick);
        }
    }

    /** Forget everything, including the closed watermark (desync recovery). */
    reset(): void {
        this.ticks.clear();
        this.idHashTick.clear();
        this.closedThroughTick = -Infinity;
    }

    /** Open ticks (ascending) with their current row counts, for diagnostics. */
    getOpenTicks(): Array<{ atTick: number; rows: number }> {
        return [...this.ticks.entries()]
            .sort((a, b) => a[0] - b[0])
            .map(([atTick, entry]) => ({ atTick, rows: entry.rows.size }));
    }

    private enforceCap(): void {
        while (this.ticks.size > this.maxTicks) {
            let oldest = Infinity;
            for (const tick of this.ticks.keys()) oldest = Math.min(oldest, tick);
            const rowCount = this.ticks.get(oldest)?.rows.size ?? 0;
            this.dropTick(oldest);
            this.onEvictTick?.(oldest, rowCount);
        }
    }

    private dropTick(tick: number): void {
        const entry = this.ticks.get(tick);
        if (!entry) return;
        for (const idHash of entry.seen) {
            if (this.idHashTick.get(idHash) === tick) this.idHashTick.delete(idHash);
        }
        this.ticks.delete(tick);
    }
}
