import { Container, Graphics } from 'pixi.js';
import { isRenderLayerVisible } from '../../../../../debug/renderVisibilityStore';
import type { LaneSurgeLive } from '../../../abilities/CastBehaviours/laneSurgeLive';
import type { Point } from '../../../abilities/strikeShapes';
import { CELL_SIZE } from '../../../terrain/TerrainGrid';
import { findNightfallState, getNightfall, type NightfallView } from '../../arenas/nightfallView';
import {
    drawLaneSurge,
    drawRibbons,
    drawShadowBurst,
    listLaneSurges,
    ribbonFlowTail,
    THIN_RIBBON_PX,
} from '../../effect_defs/ribbonPainter';
import type { GameEngine } from '../../GameEngine';
import type { PitchDarkField } from '../../lighting/pitchDark';
import { CORRUPTED_CRYSTAL_LOOK, DARKENED_CRYSTALS } from '../../specialTiles/specialTileLook';
import type { Unit } from '../../units/Unit';
import { getUnitDefEntry, type UnitDefId } from '../../units/unit_defs/unitDef';
import { computeRegionOutlineLoops } from '../regionOutline';

/** The dark itself: over the darkness overlay (5), under what lies on the ground (6) and every warning (6.8, 100). */
const Z_DARK = 5.1;
/** Shadow on the floor: over the ground and its warnings, under corpses and units (10). */
const Z_RIBBONS = 9.2;
/** What happens to a crystal: just over the crystals, which show above everything dark (13.5). */
const Z_CRYSTALS = 13.6;

const VOID = 0x0d0719;
const LIP = 0xa578ff;
const DEEP_VIOLET = 0x8b5cf6;
/** The dark behind the edge, from the rim inwards: it gets blacker in three steps. */
const DEPTHS = [
    { backPx: 0, color: 0x2a1650, alpha: 0.55 },
    { backPx: 16, color: 0x150a2b, alpha: 0.75 },
    { backPx: 34, color: 0x0a0516, alpha: 1 },
] as const;
const DARK_ALPHA = 0.7;
/** One point of the rim every so many px. */
const RIM_STEP_PX = 20;
/** The resting rim moves slowly: this many pictures a second are enough. While it rushes it is drawn every frame. */
const RIM_FPS = 20;
/** Share of a rush in which it rears up, and in which it settles. */
const RUSH_RISE = 0.12;
const RUSH_SETTLE = 0.12;
const CRESTS = 3;

/** Share of a light's dying that the ribbons need to get there. Then they drink. */
const REACH_SHARE = 0.3;
/** A light that has just gone out, and the ribbons that let go of it (world seconds). */
const BREAK_SECONDS = 0.7;
const BREAK_RADIUS_PX = 70;

/** The rim of floor that is pitch dark for a while thins with it over its last second. */
const DARK_FLOOR_THINS_SEC = 1;

/** The dark edge as it is right now. Plain data, so it can also be made up (a Storybook entry). */
export interface DarkEdgeScene {
    axis: 'x' | 'y';
    edgePx: number;
    /** Size of the map across the edge's way (px). */
    acrossPx: number;
    /** 0: it stands or creeps. 1: it breaks over the floor like a wave. */
    rush: number;
}

export interface DeadCrystal extends Point {
    defId: string;
}

export interface NightfallScene {
    edge: DarkEdgeScene | null;
    /**
     * The light going out right now. `from`: whose shadow drinks it; null when there is nobody. `crystal`: def id of the
     * tile when it is a crystal the dark gets into (`DARKENED_CRYSTALS`).
     */
    feeding: { from: Point | null; at: Point; progress: number; crystal: string | null } | null;
    /** Lights that went out a moment ago (`age` in seconds), and where the ribbons that did it came from. */
    breaks: readonly { at: Point; from: Point | null; age: number }[];
    /** Crystals the dark has put out. */
    deadCrystals: readonly DeadCrystal[];
    surges: readonly LaneSurgeLive[];
}

/** A light seen going out. View state: a battle that is restored just then only misses the burst. */
interface LightBreak {
    at: Point;
    from: Point | null;
    since: number;
}

/**
 * Draws the dark and what it does, read live from the game:
 *
 * - the dark behind the edge (`game/arenas/nightfallView.ts`), and the edge as a breaking wave while it rushes;
 * - a light being drunk: ribbons from whoever keeps ahead of the dark (`AttackScriptPhase.aheadOfDark`) to the light;
 * - the run of every `LaneSurge`, in any battle, whoever casts it;
 * - an outline round floor that is pitch dark for a while (its black floor is `TileDarknessRenderer`'s).
 *
 * Ribbons go by world time and stand still while the game waits for an order; the rim goes by wall time and does not.
 * A rush that is only announced is not drawn here: that is the warning of the ability that calls it.
 */
export class NightfallRenderer {
    private readonly dark = new Container({ label: 'nightfall-dark', zIndex: Z_DARK, eventMode: 'none' });
    private readonly depth = new Graphics();
    private readonly floorRim = new Graphics();
    private readonly ribbons = new Graphics({ label: 'nightfall-ribbons', zIndex: Z_RIBBONS, eventMode: 'none' });
    private readonly crystals = new Container({ label: 'nightfall-crystals', zIndex: Z_CRYSTALS, eventMode: 'none' });
    private readonly deadCrystals = new Graphics();
    private readonly dyingCrystal = new Graphics();
    /** What each still picture was last drawn from. */
    private edgeKey = '';
    private deadKey = '';
    private floorKey = '';
    private ribbonsDrawn = false;
    private dyingDrawn = false;

    private breaks: LightBreak[] = [];
    /** How many lights were dead in the last frame, and the state they were counted in. */
    private deadSeen: { count: number; of: unknown } | null = null;
    private lastFeeding: { col: number; row: number; from: Point | null } | null = null;

    constructor(gameContainer: Container) {
        this.dark.addChild(this.depth, this.floorRim);
        this.crystals.addChild(this.deadCrystals, this.dyingCrystal);
        gameContainer.addChild(this.dark, this.ribbons, this.crystals);
    }

    render(engine: GameEngine): void {
        const visible = isRenderLayerVisible('terrainEffects');
        this.dark.visible = visible;
        this.ribbons.visible = visible;
        this.crystals.visible = visible && isRenderLayerVisible('specialTiles');
        this.renderScene(this.readScene(engine), engine.gameTime, performance.now() / 1000);
        this.drawDarkFloor(engine.state.pitchDark, engine.gameTime);
    }

    /** Draw this and nothing else. Both times are in seconds. */
    renderScene(scene: NightfallScene, gameTime: number, wallTime: number): void {
        this.drawEdge(scene.edge, wallTime);
        this.drawRibbonsOf(scene, gameTime);
        this.drawCrystals(scene, wallTime);
    }

    /** The outline of floor that is pitch dark until some time. One for each time, so each patch fades on its own. */
    drawDarkFloor(field: PitchDarkField, gameTime: number): void {
        const edge = field.getEdge();
        const patches = new Map<number, { col: number; row: number }[]>();
        for (const { col, row, until } of field.timedCells()) {
            if (edge && ((edge.axis === 'x' ? col : row) + 0.5) * CELL_SIZE < edge.atPx) continue;
            const patch = patches.get(until);
            if (patch) patch.push({ col, row });
            else patches.set(until, [{ col, row }]);
        }
        const key = [...patches].map(([until, cells]) => `${until}:${cells.length}:${thinning(until, gameTime)}`).join() + field.epoch;
        if (key === this.floorKey) return;
        this.floorKey = key;
        const g = this.floorRim;
        g.clear();
        for (const [until, cells] of patches) {
            const alpha = thinning(until, gameTime);
            for (const { col, row } of cells) g.rect(col * CELL_SIZE, row * CELL_SIZE, CELL_SIZE, CELL_SIZE);
            g.fill({ color: VOID, alpha: 0.45 * alpha });
            for (const loop of computeRegionOutlineLoops(cells)) {
                g.poly(loop.flatMap(({ x, y }) => [x * CELL_SIZE, y * CELL_SIZE]), true);
                g.stroke({ color: DEEP_VIOLET, width: 2, alpha: 0.75 * alpha });
            }
        }
    }

    destroy(): void {
        this.dark.destroy({ children: true });
        this.ribbons.destroy();
        this.crystals.destroy({ children: true });
    }

    // --- Reading the game --------------------------------------------------------------------

    private readScene(engine: GameEngine): NightfallScene {
        const surges = [...listLaneSurges(engine.units), ...engine.state.laneSurges.listLive()];
        const view = getNightfall(engine);
        if (!view) {
            this.breaks = [];
            this.deadSeen = null;
            this.lastFeeding = null;
            return { edge: null, feeding: null, breaks: [], deadCrystals: [], surges };
        }
        const { feeding } = view;
        const dead = findNightfallState(engine)?.dead ?? [];
        const crystalAt = ({ col, row }: { col: number; row: number }) =>
            engine.specialTiles.find((t) => t.col === col && t.row === row && t.hp > 0 && DARKENED_CRYSTALS[t.defId]);
        this.noticeBreaks(dead, engine);
        const from = feeding ? shadowSource(engine, view.edgePx, view.axis) : null;
        this.lastFeeding = feeding && { col: feeding.col, row: feeding.row, from };

        const grid = engine.terrainManager?.grid;
        return {
            edge: {
                axis: view.axis,
                edgePx: view.edgePx,
                acrossPx: grid ? (view.axis === 'x' ? grid.height : grid.width) * CELL_SIZE : 0,
                rush: rushHeight(view.rush),
            },
            feeding: feeding && { from, at: middleOf(feeding), progress: feeding.progress, crystal: crystalAt(feeding)?.defId ?? null },
            breaks: this.breaks.map(({ at, from: source, since }) => ({ at, from: source, age: engine.gameTime - since })),
            // One that has been lit again since is no longer dead.
            deadCrystals: dead.flatMap((cell) => {
                const tile = crystalAt(cell);
                return tile?.dormant ? [{ ...middleOf(cell), defId: tile.defId }] : [];
            }),
            surges,
        };
    }

    /** Remember every light that has gone out since the last frame. */
    private noticeBreaks(dead: readonly { col: number; row: number }[], engine: GameEngine): void {
        const now = engine.gameTime;
        const of = engine.directorManager;
        const seen = this.deadSeen;
        this.deadSeen = { count: dead.length, of };
        // Another battle, or one that has gone back in time.
        if (!seen || seen.of !== of || dead.length < seen.count) {
            this.breaks = [];
            return;
        }
        this.breaks = this.breaks.filter(({ since }) => now >= since && now - since < BREAK_SECONDS);
        for (const cell of dead.slice(seen.count)) {
            const { lastFeeding } = this;
            const wasDrunk = lastFeeding?.col === cell.col && lastFeeding.row === cell.row;
            this.breaks.push({ at: middleOf(cell), from: wasDrunk ? lastFeeding.from : null, since: now });
        }
    }

    // --- Drawing -------------------------------------------------------------------------------

    private drawEdge(edge: DarkEdgeScene | null, wallTime: number): void {
        const step = !edge || edge.rush > 0 ? wallTime : Math.floor(wallTime * RIM_FPS) / RIM_FPS;
        const key = edge && edge.edgePx > 0 ? `${edge.axis}${edge.edgePx.toFixed(1)}|${edge.acrossPx}|${edge.rush}|${step}` : '';
        if (key === this.edgeKey) return;
        this.edgeKey = key;
        this.depth.clear();
        if (edge && key) drawDarkEdge(this.depth, edge, step);
    }

    private drawRibbonsOf({ feeding, breaks, surges }: NightfallScene, time: number): void {
        const some = surges.length > 0 || feeding !== null || breaks.length > 0;
        if (!some && !this.ribbonsDrawn) return;
        const g = this.ribbons;
        g.clear();
        this.ribbonsDrawn = some;
        for (const surge of surges) drawLaneSurge(g, surge, time);
        if (feeding?.from) {
            drawRibbons(g, { from: feeding.from, to: feeding.at, head: feeding.progress / REACH_SHARE, width: THIN_RIBBON_PX, time });
        }
        for (const { from, at, age } of breaks) {
            if (from) drawRibbons(g, { from, to: at, head: 1, tail: ribbonFlowTail(age), width: THIN_RIBBON_PX, time });
        }
    }

    private drawCrystals({ feeding, breaks, deadCrystals }: NightfallScene, wallTime: number): void {
        const deadKey = deadCrystals.map(({ x, y }) => `${x},${y}`).join();
        if (deadKey !== this.deadKey) {
            this.deadKey = deadKey;
            this.deadCrystals.clear();
            for (const dead of deadCrystals) drawCorruption(this.deadCrystals, dead, dead.defId, 1);
        }
        const some = feeding !== null || breaks.length > 0;
        if (!some && !this.dyingDrawn) return;
        const g = this.dyingCrystal;
        g.clear();
        this.dyingDrawn = some;
        if (feeding) {
            const drunk = Math.max(0, (feeding.progress - REACH_SHARE) / (1 - REACH_SHARE));
            if (drunk > 0) {
                // It flickers, more and more, and loses.
                const flicker = 0.12 * Math.sin(wallTime * 23) * Math.sin(wallTime * 7.3) * (1 - drunk);
                const k = Math.max(0, Math.min(1, drunk + flicker));
                g.circle(feeding.at.x, feeding.at.y, 24 - 12 * k);
                g.stroke({ color: LIP, width: 1.5, alpha: 0.3 + 0.5 * k });
                if (feeding.crystal) drawCorruption(g, feeding.at, feeding.crystal, k);
            }
        }
        for (const { at, age } of breaks) drawShadowBurst(g, at, BREAK_RADIUS_PX, age / BREAK_SECONDS, at.x + at.y);
    }
}

function middleOf({ col, row }: { col: number; row: number }): Point {
    return { x: (col + 0.5) * CELL_SIZE, y: (row + 0.5) * CELL_SIZE };
}

/** Whose shadow goes for the lights: the unit that keeps its place in front of the dark, the nearest to it of several. */
function shadowSource({ units }: GameEngine, edgePx: number, axis: 'x' | 'y'): Point | null {
    let best: Unit | null = null;
    for (const unit of units) {
        if (!unit.isAlive() || !unit.active) continue;
        const script = getUnitDefEntry(unit.characterId as UnitDefId)?.attackScript;
        if (!script?.phases.some((phase) => phase.aheadOfDark)) continue;
        if (!best || Math.abs(unit[axis] - edgePx) < Math.abs(best[axis] - edgePx)) best = unit;
    }
    return best && { x: best.x, y: best.y };
}

/** How high the wave stands: it rears up as the rush begins and settles as it ends. */
export function rushHeight(rush: NightfallView['rush']): number {
    if (!rush) return 0;
    return Math.max(0, Math.min(1, 0.35 + rush.progress / RUSH_RISE, (1 - rush.progress) / RUSH_SETTLE));
}

/** 1, then down to 0 in ten steps over the last second, so that it is not drawn again every frame. */
function thinning(until: number, gameTime: number): number {
    return Math.max(0, Math.min(1, Math.ceil(((until - gameTime) / DARK_FLOOR_THINS_SEC) * 10) / 10));
}

/** Everything the dark has taken, up to its ragged edge. */
function drawDarkEdge(g: Graphics, { axis, edgePx, acrossPx, rush }: DarkEdgeScene, wallTime: number): void {
    // The wave runs faster than the resting rim.
    const time = rush > 0 ? wallTime * 2 : wallTime;
    const wild = 1 + rush * 1.3;
    const rimAt = (s: number): number =>
        edgePx
        + (Math.sin(s * 0.03 + time * 1.4) * 8 + Math.sin(s * 0.011 - time * 0.9) * 9) * wild
        + rush * Math.abs(Math.sin(s * 0.052 + time * 5)) * 16;
    const steps = Math.ceil(acrossPx / RIM_STEP_PX);
    /** The rim, `back` px behind itself and shifted by `shift` px across, as a flat point list. */
    const rim = (back: number, shift = 0): number[] => {
        const points: number[] = [];
        for (let i = 0; i <= steps; i++) {
            const s = Math.min(acrossPx, i * RIM_STEP_PX);
            const along = Math.max(0, rimAt(s + shift) - back);
            points.push(...(axis === 'y' ? [s, along] : [along, s]));
        }
        return points;
    };
    for (const { backPx, color, alpha } of DEPTHS) {
        g.poly([0, 0, ...rim(backPx), ...(axis === 'y' ? [acrossPx, 0] : [0, acrossPx])], true);
        g.fill({ color, alpha: (DARK_ALPHA + rush * 0.2) * alpha });
    }
    const lip = rim(0);
    if (rush > 0) {
        g.poly(lip, false);
        g.stroke({ color: LIP, width: 12, alpha: 0.25 * rush, join: 'round' });
    }
    g.poly(lip, false);
    g.stroke({ color: LIP, width: 2.5 + rush * 3, alpha: 0.6 + 0.35 * rush, join: 'round' });
    // Crests behind the first one, only while it runs.
    for (let i = 1; i <= CRESTS && rush > 0.05; i++) {
        g.poly(rim(i * 26, i * 37), false);
        g.stroke({ color: DEEP_VIOLET, width: 3, alpha: rush * (0.6 - i * 0.14), join: 'round' });
    }
}

/** A crystal the dark has got into: dark violet over the amber, `k` of the way. */
function drawCorruption(g: Graphics, { x, y }: Point, defId: string, k: number): void {
    const shape = DARKENED_CRYSTALS[defId];
    if (!shape) return;
    const place = (points: readonly (readonly [number, number])[]): number[] => points.flatMap(([dx, dy]) => [x + dx, y + dy]);
    for (const body of shape.bodies) {
        g.poly(place(body), true);
        g.fill({ color: CORRUPTED_CRYSTAL_LOOK.corruptTint, alpha: k });
        g.stroke({ color: LIP, width: 1.5, alpha: k });
    }
    g.poly(place(shape.facet), true);
    g.fill({ color: 0x8f5bd8, alpha: 0.45 * k });
}
