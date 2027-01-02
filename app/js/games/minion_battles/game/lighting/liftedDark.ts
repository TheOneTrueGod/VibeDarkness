/**
 * Dark floor that is lifted for now: while a source (the chandelier) holds cells here, tile darkness and timed pitch
 * dark on them do nothing and are not drawn. Nothing is taken away. Their time runs on, and what is left of them is back
 * as soon as the source lets go of the cell. What lies behind the dark edge cannot be lifted.
 *
 * Owned by `GameState`, read by both fields. Change it through `engine.liftDarkFloor`.
 */

import type { GridCell } from '../../terrain/playerMovePath';

/** The cells each source holds, by its id. */
export type SerializedLiftedDark = Record<string, { col: number; row: number }[]>;

const keyOf = ({ col, row }: GridCell): string => `${col},${row}`;

export class LiftedDark {
    private readonly bySource = new Map<string, Map<string, GridCell>>();

    /** From now on this source holds these cells and no others. Returns the cells that this lifted or let go. */
    hold(sourceId: string, cells: readonly GridCell[]): GridCell[] {
        const before = this.bySource.get(sourceId);
        const held = new Map(cells.map((cell) => [keyOf(cell), { col: cell.col, row: cell.row }]));
        const touched = [...held.values(), ...(before?.values() ?? [])];
        const wasLifted = touched.map(({ col, row }) => this.has(col, row));
        if (held.size > 0) this.bySource.set(sourceId, held);
        else this.bySource.delete(sourceId);
        return touched.filter(({ col, row }, i) => this.has(col, row) !== wasLifted[i]);
    }

    has(col: number, row: number): boolean {
        if (this.bySource.size === 0) return false;
        const key = `${col},${row}`;
        for (const held of this.bySource.values()) if (held.has(key)) return true;
        return false;
    }

    isEmpty(): boolean {
        return this.bySource.size === 0;
    }

    toJSON(): SerializedLiftedDark {
        return Object.fromEntries([...this.bySource].map(([id, held]) => [id, [...held.values()].map((cell) => ({ ...cell }))]));
    }

    static fromJSON(data: SerializedLiftedDark | undefined): LiftedDark {
        const lifted = new LiftedDark();
        for (const [sourceId, cells] of Object.entries(data ?? {})) lifted.hold(sourceId, cells);
        return lifted;
    }
}
