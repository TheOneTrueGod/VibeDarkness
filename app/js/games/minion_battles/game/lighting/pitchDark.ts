/**
 * Pitch dark: floor where no light reaches, whatever shines on it. Owned by `GameState`.
 *
 * Two ways a cell can be pitch dark:
 * - **For a while** (`addCells`): until a world time. Devoured floor, a patch of falling dark.
 * - **Behind the dark edge** (`setEdge`): one straight line across the map; every cell whose centre is behind it. The
 *   `nightfall` director moves it.
 *
 * Not the same as tile darkness (`tileDarkness.ts`), which dims the light that enters a tile and stays until DayLight
 * wears it away. Pitch dark ignores every light, also DayLight, and ends by itself. Light passes over it: it is no wall.
 *
 * Cells that are dark for a while can be lifted for now (`liftedDark.ts`): then they are not dark, until they are let go.
 *
 * Change it through `engine.addPitchDark` / `engine.setDarkEdge`. Read it through `engine.isPitchDark`, or just ask for
 * the light: `LightingSystem` answers 0 on these cells.
 */

import { CELL_SIZE } from '../../terrain/TerrainGrid';
import type { GridCell } from '../../terrain/playerMovePath';
import { LiftedDark } from './liftedDark';

/** Everything below `atPx` (world px) on `axis` is dark: the dark comes from the west (`x`) or from the north (`y`). */
export interface DarkEdge {
    axis: 'x' | 'y';
    atPx: number;
}

export interface SerializedPitchDark {
    cells?: { col: number; row: number; until: number }[];
    edge?: DarkEdge;
}

/** How many columns (or rows) an edge covers: those whose centre is behind it. */
function coveredBy(edge: DarkEdge | null): number {
    return edge ? Math.max(0, Math.ceil(edge.atPx / CELL_SIZE - 0.5)) : 0;
}

export class PitchDarkField {
    /** World time each cell is dark until, by `col,row`. */
    private readonly cells = new Map<string, { col: number; row: number; until: number }>();
    private edge: DarkEdge | null = null;
    private _epoch = 0;

    constructor(private readonly lifted = new LiftedDark()) {}

    /**
     * Bumped whenever a cell turns dark or light again (not for every px the edge moves); caches key on it. The light
     * itself needs no cache here: walls' masks and tile darkness do not depend on pitch dark, so a moving edge
     * rebuilds none of them.
     */
    get epoch(): number {
        return this._epoch;
    }

    /** Dark until `untilTime` (world time). A cell that is dark for longer already stays so. */
    addCells(cells: readonly GridCell[], untilTime: number): void {
        for (const { col, row } of cells) {
            const key = `${col},${row}`;
            const entry = this.cells.get(key);
            if (!entry) {
                this.cells.set(key, { col, row, until: untilTime });
                this._epoch++;
            } else if (untilTime > entry.until) entry.until = untilTime;
        }
    }

    /** These cells were lifted or let go. */
    onLiftChanged(cells: readonly GridCell[]): void {
        if (cells.some(({ col, row }) => this.cells.has(`${col},${row}`))) this._epoch++;
    }

    setEdge(edge: DarkEdge | null): void {
        const covered = coveredBy(edge);
        const moved = covered !== coveredBy(this.edge) || (covered > 0 && edge?.axis !== this.edge?.axis);
        this.edge = edge ? { ...edge } : null;
        if (moved) this._epoch++;
    }

    getEdge(): DarkEdge | null {
        return this.edge;
    }

    /** Lets go of cells whose time is over. */
    expire(gameTime: number): void {
        for (const [key, { until }] of this.cells) {
            if (until > gameTime) continue;
            this.cells.delete(key);
            this._epoch++;
        }
    }

    isDark(col: number, row: number): boolean {
        if (this.edge && (this.edge.axis === 'x' ? col : row) < coveredBy(this.edge)) return true;
        return this.cells.size > 0 && this.cells.has(`${col},${row}`) && !this.lifted.has(col, row);
    }

    isEmpty(): boolean {
        return this.edge === null && this.cells.size === 0;
    }

    /** Cells that are dark for a while, and until when: not those behind the edge, nor any that are lifted. For drawing. */
    timedCells(): { col: number; row: number; until: number }[] {
        return [...this.cells.values()].filter(({ col, row }) => !this.lifted.has(col, row));
    }

    toJSON(): SerializedPitchDark {
        return {
            ...(this.cells.size > 0 ? { cells: [...this.cells.values()].map((c) => ({ ...c })) } : {}),
            ...(this.edge ? { edge: { ...this.edge } } : {}),
        };
    }

    static fromJSON(data: SerializedPitchDark | undefined, lifted?: LiftedDark): PitchDarkField {
        const field = new PitchDarkField(lifted);
        for (const { col, row, until } of data?.cells ?? []) field.addCells([{ col, row }], until);
        field.setEdge(data?.edge ?? null);
        return field;
    }
}
