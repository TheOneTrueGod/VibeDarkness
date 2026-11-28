/**
 * Tile darkness: a per-tile light-absorption field owned by `GameState`.
 *
 * Darkness N on a tile means light entering that tile is N dimmer (see `LightOcclusionCache
 * .getAttenuation` and `computeLightChannelGrid`). It is additive, never decays, and is serialized
 * with the checkpoint. Add it through `engine.addTileDarkness`, not by mutating the field directly.
 */

export interface SerializedTileDarknessEntry {
    col: number;
    row: number;
    amount: number;
}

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
        } else {
            this.amounts.set(key, { col, row, amount });
        }
        this._epoch++;
        return this.amounts.get(key)!.amount;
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
            .map((e) => ({ col: e.col, row: e.row, amount: e.amount }))
            .sort((a, b) => a.row - b.row || a.col - b.col);
    }

    toJSON(): SerializedTileDarknessEntry[] {
        return this.entries();
    }

    static fromJSON(data: SerializedTileDarknessEntry[] | undefined): TileDarknessField {
        const field = new TileDarknessField();
        for (const e of data ?? []) field.add(e.col, e.row, e.amount);
        return field;
    }
}
