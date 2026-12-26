import { Container, Graphics } from 'pixi.js';
import { isRenderLayerVisible } from '../../../../../debug/renderVisibilityStore';
import type { Point, WorldRect } from '../../../abilities/strikeShapes';
import { JAILOR_IRON, JAILOR_RED } from '../../../card_defs/19_enemy_jailor/jailorConstants';
import { CELL_SIZE } from '../../../terrain/TerrainGrid';
import { TERRAIN_PROPERTIES } from '../../../terrain/TerrainType';
import { touchesCellArea, type CellArea } from '../../directors/gate/gateDirector';
import {
    isStruckAt,
    safeShelters,
    SHELTER_STRIKE_DIRECTOR,
    type ShelterStrikeState,
} from '../../directors/shelterStrike/shelterStrikeDirector';
import type { GameEngine } from '../../GameEngine';
import {
    drawClosingRing,
    drawDarkSwell,
    drawDarkWater,
    drawDoomedCells,
    drawDoomedEdge,
    drawSafeLight,
    STRIKE_SECONDS,
    strikeRise,
    type SafeSpot,
    type ShelterCell,
} from './shelterDrawing';

/** The struck floor and the lamplight: over the darkness (5) and what lies on the ground, under corpses and units (10). */
const Z_SHELTER_FLOOR = 6.7;
/** Clocks: over units and effects (12). */
const Z_SHELTER_CLOCKS = 12.6;

/** The rim grows in this many steps, so it is not redrawn every frame. */
const EDGE_STEPS = 40;
/** How far over a unit's head its clock hangs. */
const HEAD_CLEARANCE_PX = 34;

/** One strike as it is right now. Plain data, so it can also be made up (a Storybook entry). */
export interface ShelterScene {
    id: string;
    /** `warning`: it is coming. `locked`: it has landed and the safe shelters are shut. */
    phase: 'warning' | 'locked';
    /** World seconds since the phase began, and how long it lasts. */
    elapsed: number;
    seconds: number;
    /** Changes with every strike and every other choice of safe shelters: what is drawn once is drawn again. */
    key: string;
    safe: readonly SafeSpot[];
    /** The struck cells. Only asked for when something is built. */
    struck: () => ShelterCell[];
    /** Where the clock over the ringer's head hangs, if there is one. */
    ringer: Point | null;
}

interface ShelterVisual {
    floor: Container;
    doomed: Graphics;
    edge: Graphics;
    water: Graphics;
    swell: Graphics;
    light: Graphics;
    clocks: Graphics;
    key: string;
    edgeStep: number;
    cells: ShelterCell[];
}

/**
 * Draws a `shelterStrike` director from its state, read live, so a restored battle shows the same: the floor that is
 * about to be struck, the shelters that are safe, and the clocks that say when. Nothing is drawn while none is coming.
 */
export class ShelterRenderer {
    private readonly floor = new Container({ label: 'shelter-floor', zIndex: Z_SHELTER_FLOOR, eventMode: 'none' });
    private readonly clocks = new Container({ label: 'shelter-clocks', zIndex: Z_SHELTER_CLOCKS, eventMode: 'none' });
    /** By director id. */
    private readonly visuals = new Map<string, ShelterVisual>();

    constructor(gameContainer: Container) {
        gameContainer.addChild(this.floor, this.clocks);
    }

    render(engine: GameEngine): void {
        const visible = isRenderLayerVisible('terrainEffects');
        this.floor.visible = visible;
        this.clocks.visible = visible;
        this.renderScenes(readShelterScenes(engine));
    }

    /** Draw these strikes and drop any other. */
    renderScenes(scenes: readonly ShelterScene[]): void {
        for (const [id, visual] of this.visuals) {
            if (scenes.some((s) => s.id === id)) continue;
            visual.floor.destroy({ children: true });
            visual.clocks.destroy();
            this.visuals.delete(id);
        }
        for (const scene of scenes) drawScene(this.visualFor(scene.id), scene);
    }

    destroy(): void {
        this.visuals.clear();
        this.floor.destroy({ children: true });
        this.clocks.destroy({ children: true });
    }

    private visualFor(id: string): ShelterVisual {
        const existing = this.visuals.get(id);
        if (existing) return existing;
        const visual: ShelterVisual = {
            floor: new Container(),
            doomed: new Graphics(),
            edge: new Graphics(),
            water: new Graphics(),
            swell: new Graphics(),
            light: new Graphics(),
            clocks: new Graphics(),
            key: '',
            edgeStep: -1,
            cells: [],
        };
        // The light lies over the rim and the water: a safe shelter is never dimmed.
        visual.floor.addChild(visual.doomed, visual.edge, visual.water, visual.swell, visual.light);
        this.floor.addChild(visual.floor);
        this.clocks.addChild(visual.clocks);
        this.visuals.set(id, visual);
        return visual;
    }
}

function drawScene(visual: ShelterVisual, { phase, elapsed, seconds, key, safe, struck, ringer }: ShelterScene): void {
    const { doomed, edge, water, swell, light, clocks } = visual;
    if (key !== visual.key) {
        visual.key = key;
        visual.edgeStep = -1;
        visual.cells = struck();
        doomed.clear();
        water.clear();
        light.clear();
        drawDoomedCells(doomed, visual.cells);
        drawDarkWater(water, visual.cells);
        for (const spot of safe) drawSafeLight(light, spot);
    }

    const warning = phase === 'warning';
    const progress = seconds > 0 ? Math.max(0, Math.min(1, elapsed / seconds)) : 1;
    doomed.visible = warning;
    edge.visible = warning;
    // The floor goes dark quickly, then holds.
    doomed.alpha = Math.min(1, 0.4 + progress * 3);
    const step = warning ? Math.round(progress * EDGE_STEPS) : -1;
    if (step !== visual.edgeStep) {
        visual.edgeStep = step;
        edge.clear();
        if (step >= 0) drawDoomedEdge(edge, visual.cells, step / EDGE_STEPS);
    }

    const struckNow = !warning && elapsed < STRIKE_SECONDS;
    water.visible = struckNow;
    swell.clear();
    if (struckNow) {
        water.alpha = strikeRise(elapsed);
        drawDarkSwell(swell, visual.cells, elapsed);
    }

    clocks.clear();
    if (!warning) return;
    for (const { doorway } of safe) {
        drawClosingRing(clocks, { x: doorway.x + doorway.w / 2, y: doorway.y + doorway.h / 2 }, progress, JAILOR_IRON);
    }
    if (ringer) drawClosingRing(clocks, ringer, progress, JAILOR_RED);
}

// --- Reading the directors -----------------------------------------------------------

function worldRect({ col, row, cols, rows }: CellArea): WorldRect {
    return { x: col * CELL_SIZE, y: row * CELL_SIZE, w: cols * CELL_SIZE, h: rows * CELL_SIZE };
}

/**
 * Every cell of the area where the strike would land and somebody could stand. A shelter's doorway counts however its
 * gate is, so a battle restored while the gates are shut shows the same.
 */
function struckCells(state: ShelterStrikeState, isFloor: (col: number, row: number) => boolean): ShelterCell[] {
    const cells = new Map<string, ShelterCell>();
    const { area, shelters } = state.config;
    for (const { col, row, cols, rows } of area) {
        for (let r = row; r < row + rows; r++) {
            for (let c = col; c < col + cols; c++) {
                const middle = { x: (c + 0.5) * CELL_SIZE, y: (r + 0.5) * CELL_SIZE };
                if (!isStruckAt(state, middle)) continue;
                if (!isFloor(c, r) && !shelters.some((s) => touchesCellArea(s.doorway, middle))) continue;
                cells.set(`${c},${r}`, { col: c, row: r });
            }
        }
    }
    return [...cells.values()];
}

/** One director's state as a scene; null while nothing of it is on screen. */
export function shelterScene(
    state: ShelterStrikeState,
    gameTime: number,
    isFloor: (col: number, row: number) => boolean,
    ringer: { x: number; y: number; radius: number } | null,
): ShelterScene | null {
    const { config, phase, since, until, safe, begun } = state;
    if (phase !== 'warning' && phase !== 'locked') return null;
    return {
        id: config.id,
        phase,
        elapsed: Math.max(0, gameTime - since),
        seconds: until - since,
        key: `${begun}|${safe.join()}`,
        safe: safeShelters(state).map(({ area, doorway }) => ({ floor: worldRect(area), doorway: worldRect(doorway) })),
        struck: () => struckCells(state, isFloor),
        ringer: ringer && { x: ringer.x, y: ringer.y - ringer.radius - HEAD_CLEARANCE_PX },
    };
}

/** Every strike of the battle that is coming or has just landed. */
function readShelterScenes(engine: GameEngine): ShelterScene[] {
    const isFloor = (col: number, row: number): boolean => {
        const terrain = engine.terrainManager;
        return !terrain || !!TERRAIN_PROPERTIES[terrain.getEffectiveTerrainType(col, row)]?.passable;
    };
    return engine.directorManager.list().flatMap(({ id }) => {
        const state = engine.directorManager.getState(id, SHELTER_STRIKE_DIRECTOR);
        if (!state) return [];
        const { clockOverCharacterId } = state.config;
        const ringer =
            clockOverCharacterId === undefined
                ? null
                : (engine.units.find((u) => u.characterId === clockOverCharacterId && u.isAlive()) ?? null);
        return shelterScene(state, engine.gameTime, isFloor, ringer) ?? [];
    });
}
