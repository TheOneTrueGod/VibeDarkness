/**
 * The live floor of a closing area (`directors/closingArea`), for everything that has to know where its bars are:
 * arena fire, sections of the floor, abilities that reach "to the wall", and the renderer. Read-only.
 */

import type { WorldRect } from '../../abilities/strikeShapes';
import type { DirectorManager } from '../directors/DirectorManager';
import { CLOSING_AREA_DIRECTOR, closingAreaRect } from '../directors/closingArea/closingAreaDirector';

export { closingAreaLampSpots, closingAreaRect, openSpotInside } from '../directors/closingArea/closingAreaDirector';

export interface ClosingAreaView {
    id: string;
    /** The floor inside the bars right now. */
    rect: WorldRect;
    /** The floor it started with. */
    startRect: WorldRect;
    centre: { x: number; y: number };
    /** Set while the bars move: where they will stop. */
    closingTo: WorldRect | null;
}

/**
 * The battle's closing area `id` (default: its first one), or null when the mission has none. `host` is the engine or
 * any engine context; a bare test stub without directors has none.
 */
export function getClosingArea(host: unknown, id?: string): ClosingAreaView | null {
    const directors = (host as { directorManager?: DirectorManager } | null | undefined)?.directorManager;
    if (!directors) return null;
    const inst = id !== undefined ? directors.get(id) : directors.list().find((d) => d.def === CLOSING_AREA_DIRECTOR);
    const state = inst ? directors.getState(inst.id, CLOSING_AREA_DIRECTOR) : undefined;
    if (!inst || !state) return null;
    const startRect = closingAreaRect(state.area, 0);
    return {
        id: inst.id,
        rect: closingAreaRect(state.area, state.insetTiles),
        startRect,
        centre: { x: startRect.x + startRect.w / 2, y: startRect.y + startRect.h / 2 },
        closingTo: state.closing ? closingAreaRect(state.area, state.closing.toTiles) : null,
    };
}
