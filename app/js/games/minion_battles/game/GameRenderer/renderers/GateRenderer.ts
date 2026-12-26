import { Container, Graphics } from 'pixi.js';
import { isRenderLayerVisible } from '../../../../../debug/renderVisibilityStore';
import { TERRAIN_PROPERTIES } from '../../../terrain/TerrainType';
import { GATE_DIRECTOR, type CellArea } from '../../directors/gate/gateDirector';
import type { GameEngine } from '../../GameEngine';
import { drawGate, gateAxis, type GateAxis } from './gateDrawing';

/** Over the floor and the doodads (3), under the darkness (4.5, 5) like the walls beside it, and under units (10). */
const Z_GATES = 3.5;
/** Openness is drawn in this many steps. */
const OPENNESS_STEPS = 32;

interface GateVisual {
    graphics: Graphics;
    /** What it was last drawn from. */
    key: string;
}

/**
 * Draws every gate director's bars from its state (`directors/gate/gateDirector.ts`), read live, so a restored battle
 * shows the same. A gate that never moves (a finished director) is drawn like any other. Each is one still Graphics,
 * redrawn only when its openness step or look changes.
 */
export class GateRenderer {
    private readonly layer = new Container({ label: 'gates', zIndex: Z_GATES, eventMode: 'none' });
    /** By director id. */
    private readonly visuals = new Map<string, GateVisual>();

    constructor(parent: Container) {
        parent.addChild(this.layer);
    }

    render(engine: GameEngine): void {
        this.layer.visible = isRenderLayerVisible('doodads');
        const seen = new Set<string>();
        for (const { id } of engine.directorManager.list()) {
            const state = engine.directorManager.getState(id, GATE_DIRECTOR);
            if (!state) continue;
            seen.add(id);
            const visual = this.visualFor(id);
            const { area, look, openness } = state;
            const step = toStep(openness);
            const axis = area.cols === area.rows ? squareAxis(engine, area) : gateAxis(area);
            const key = `${look}|${step}|${axis}|${area.col},${area.row},${area.cols},${area.rows}`;
            if (key === visual.key) continue;
            visual.key = key;
            visual.graphics.clear();
            drawGate(visual.graphics, { area, look, openness: step / OPENNESS_STEPS, axis });
        }
        for (const [id, visual] of this.visuals) {
            if (seen.has(id)) continue;
            visual.graphics.destroy();
            this.visuals.delete(id);
        }
    }

    destroy(): void {
        this.visuals.clear();
        this.layer.destroy({ children: true });
    }

    private visualFor(id: string): GateVisual {
        const existing = this.visuals.get(id);
        if (existing) return existing;
        const visual: GateVisual = { graphics: new Graphics(), key: '' };
        this.layer.addChild(visual.graphics);
        this.visuals.set(id, visual);
        return visual;
    }
}

/** Only fully shut and fully open land on the end steps: the first means blocked and whole, the last means passable. */
function toStep(openness: number): number {
    if (openness <= 0) return 0;
    if (openness >= 1) return OPENNESS_STEPS;
    return Math.max(1, Math.min(OPENNESS_STEPS - 1, Math.round(openness * OPENNESS_STEPS)));
}

/** A square gate runs between the walls either side of it: up and down only when the walls are above and below. */
function squareAxis({ terrainManager }: GameEngine, { col, row, cols, rows }: CellArea): GateAxis {
    const wall = (c: number, r: number): boolean =>
        !!terrainManager && !TERRAIN_PROPERTIES[terrainManager.getEffectiveTerrainType(c, r)]?.passable;
    return wall(col, row - 1) && wall(col, row + rows) && !(wall(col - 1, row) && wall(col + cols, row))
        ? 'vertical'
        : 'horizontal';
}
