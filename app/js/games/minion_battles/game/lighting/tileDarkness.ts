/**
 * Tile darkness: a per-tile light-absorption field owned by `GameState`.
 *
 * Darkness N on a tile means light entering that tile is N dimmer (see `LightOcclusionCache
 * .getAttenuation` and `computeLightChannelGrid`). It is additive and is serialized with the checkpoint.
 * It stays until DayLight wears it away (`dayLightClearsDarkness.ts`). Change it through
 * `engine.addTileDarkness` / `removeTileDarkness`, not by mutating the field directly.
 *
 * While a tile is lifted (`liftedDark.ts`) its darkness is still there, but dims nothing and is not drawn.
 */

import type { GridCell } from '../../terrain/playerMovePath';
import { LiftedDark } from './liftedDark';

export interface SerializedTileDarknessEntry {
    col: number;
    row: number;
    amount: number;
    /** How dark it was when darkness was last added. Left out while the tile is still that dark. */
    full?: number;
}

/** What is left below this is rounding, not darkness. */
const CLEAR_BELOW = 1e-6;

export class TileDarknessField {
    private readonly amounts = new Map<string, SerializedTileDarknessEntry>();
    private _epoch = 0;

    constructor(private readonly lifted = new LiftedDark()) {}

    /** Bumped on every change; caches key on it. */
    get epoch(): number {
        return this._epoch;
    }

    /** Adds darkness to a tile and returns its new total. Ignores `amount <= 0` (returns the current total). */
    add(col: number, row: number, amount: number): number {
        if (!(amount > 0)) return this.get(col, row);
        const key = `${col},${row}`;
        const entry = this.amounts.get(key);
        if (entry) {
            entry.amount += amount;
            delete entry.full;
        } else {
            this.amounts.set(key, { col, row, amount });
        }
        this._epoch++;
        return this.amounts.get(key)!.amount;
    }

    /** Takes darkness off a tile and returns what is left. Ignores `amount <= 0`. */
    remove(col: number, row: number, amount: number): number {
        const key = `${col},${row}`;
        const entry = this.amounts.get(key);
        if (!entry || !(amount > 0)) return entry?.amount ?? 0;
        entry.full ??= entry.amount;
        entry.amount -= amount;
        this._epoch++;
        if (entry.amount > CLEAR_BELOW) return entry.amount;
        this.amounts.delete(key);
        return 0;
    }

    /** Darkness on a tile, lifted or not; 0 when none. */
    get(col: number, row: number): number {
        return this.amounts.get(`${col},${row}`)?.amount ?? 0;
    }

    /** How much a tile dims light right now: its darkness, or 0 while it is lifted. */
    dimmingAt(col: number, row: number): number {
        return this.lifted.has(col, row) ? 0 : this.get(col, row);
    }

    /** These tiles were lifted or let go. */
    onLiftChanged(cells: readonly GridCell[]): void {
        if (cells.some(({ col, row }) => this.amounts.has(`${col},${row}`))) this._epoch++;
    }

    isEmpty(): boolean {
        return this.amounts.size === 0;
    }

    /** Every darkened tile in a stable order (row, then col) so iteration is deterministic. */
    entries(): SerializedTileDarknessEntry[] {
        return [...this.amounts.values()]
            .map((e) => ({ ...e }))
            .sort((a, b) => a.row - b.row || a.col - b.col);
    }

    /** The tiles that dim light right now. For drawing. */
    shownEntries(): SerializedTileDarknessEntry[] {
        return this.entries().filter(({ col, row }) => !this.lifted.has(col, row));
    }

    toJSON(): SerializedTileDarknessEntry[] {
        return this.entries();
    }

    static fromJSON(data: SerializedTileDarknessEntry[] | undefined, lifted?: LiftedDark): TileDarknessField {
        const field = new TileDarknessField(lifted);
        for (const e of data ?? []) if (e.amount > 0) field.amounts.set(`${e.col},${e.row}`, { ...e });
        return field;
    }
}
