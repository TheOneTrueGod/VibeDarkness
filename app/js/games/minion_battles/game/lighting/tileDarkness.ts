/**
 * Tile darkness: a per-tile light-absorption field owned by `GameState`.
 *
 * Darkness N on a tile means light entering that tile is N dimmer (see `LightOcclusionCache
 * .getAttenuation` and `computeLightChannelGrid`). It is additive and is serialized with the checkpoint.
 * It stays until DayLight wears it away (`dayLightClearsDarkness.ts`). Change it through
 * `engine.addTileDarkness` / `removeTileDarkness`, not by mutating the field directly.
 */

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

    /** Darkness on a tile; 0 when none. */
    get(col: number, row: number): number {
        return this.amounts.get(`${col},${row}`)?.amount ?? 0;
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

    toJSON(): SerializedTileDarknessEntry[] {
        return this.entries();
    }

    static fromJSON(data: SerializedTileDarknessEntry[] | undefined): TileDarknessField {
        const field = new TileDarknessField();
        for (const e of data ?? []) if (e.amount > 0) field.amounts.set(`${e.col},${e.row}`, { ...e });
        return field;
    }
}
