import type { ComponentType } from 'react';

/**
 * One diagram a plan can show with a `> [!DIAGRAM] <id>` block: an SVG flow, timeline or mock-up drawn by
 * `Render` inside an `<svg viewBox="0 0 w h">` (see `PlanDiagramCard`). Ids are global, so prefix them with
 * the plan's topic (`mp-` for multiplayer).
 */
export interface PlanDiagramDef {
    id: string;
    /** Shown above the diagram. */
    title: string;
    /** viewBox width and height. The card scales the diagram to the plan column's width. */
    size: [number, number];
    Render: ComponentType;
}
