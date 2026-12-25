import { Container, Graphics } from 'pixi.js';
import { isRenderLayerVisible } from '../../../../../debug/renderVisibilityStore';
import { rayThroughRect, type Point, type WorldRect } from '../../../abilities/strikeShapes';
import { cellsAlongSegment } from '../../../abilities/tileAreaHelpers';
import { CELL_SIZE } from '../../../terrain/TerrainGrid';
import { TERRAIN_PROPERTIES } from '../../../terrain/TerrainType';
import type { AreaSections } from '../../arenas/areaSections';
import { closingAreaLampSpots, closingAreaRect, getClosingArea } from '../../arenas/closingAreaView';
import { getBattleVariable } from '../../battleVariables';
import { ARENA_FIRE_DIRECTOR, type ArenaFireState, type ArenaShot } from '../../directors/arenaFire/arenaFireDirector';
import { CLOSING_AREA_DIRECTOR, type ClosingAreaState } from '../../directors/closingArea/closingAreaDirector';
import { SLOW_SECTION_DIRECTOR, type SlowSectionState } from '../../directors/slowSection/slowSectionDirector';
import type { GameEngine } from '../../GameEngine';
import {
    drawArrowLine,
    drawBars,
    drawClosedFloor,
    drawDoomedFloor,
    drawFallingOrb,
    drawGrindingDust,
    drawHotSlit,
    drawLamps,
    drawLobCircle,
    drawSettleDust,
    drawSlowClock,
    drawSlowSlice,
    drawSlowWarning,
    drawTallyPlate,
    isTallyPlateAlive,
    LAMP_AMBER,
    SETTLE_DUST_SECONDS,
    tallyPlateSpot,
} from './arenaDrawing';

/** The slow slice: part of the ground, but over the darkness (5), so it shows wherever the floor does. */
const Z_ARENA_GROUND = 5.2;
/** Announced shots and floor about to go: over everything lying on the ground (tiles, objects: 6 to 6.5), under units (10). */
const Z_ARENA_WARNINGS = 6.8;
/** The cage: over the warnings and the doodads (3), under chains (9) and units. */
const Z_ARENA_CAGE = 8.8;
/** Orbs still in the air: over units and effects (12). */
const Z_ARENA_AIR = 12.5;

/** Seconds the hatching takes to come up when the bars start, and the dust to die down before they stop. */
const HATCH_FADE_SECONDS = 0.3;
const DUST_FADE_SECONDS = 0.25;

type ArrowShot = Extract<ArenaShot, { kind: 'arrow' }>;
type LobShot = Extract<ArenaShot, { kind: 'lob' }>;

/** One arena as it is right now, read from its directors. Plain data, so it can also be made up (a Storybook entry). */
export interface ArenaScene {
    id: string;
    /** The floor inside the bars, and the one it started with. */
    rect: WorldRect;
    startRect: WorldRect;
    centre: Point;
    /** Null: no lamps hang on the bars. */
    lampColor: number | null;
    /** While the bars move: where they will stop, for how long they have moved, and how long it takes in all. */
    closing: { to: WorldRect; elapsed: number; seconds: number } | null;
    /** `length`: how far the arrow will get (cover or the far bars). */
    arrows: readonly { x: number; y: number; angle: number; length: number; progress: number }[];
    lobs: readonly { x: number; y: number; r: number; progress: number }[];
    slow: readonly {
        sections: AreaSections;
        color: number;
        /** How fast time runs in it. */
        tempo: number;
        slice: number | null;
        next: { slice: number; progress: number } | null;
    }[];
    /** `paidFor`: seconds since the full tally was wiped, while its rows are still coming. */
    tally: { full: number; marks: number; paidFor: number | null } | null;
}

/** What is on screen for one arena, with what its still parts were last drawn from. */
interface ArenaVisual {
    slice: Graphics;
    sliceKey: string;
    ground: Graphics;
    warnings: Graphics;
    cage: Graphics;
    cageKey: string;
    fires: Graphics;
    plate: Graphics;
    plateKey: string;
    air: Graphics;
    /** World time the bars last came to rest, for the dust they throw up. */
    settledAt: number | null;
    wasClosing: boolean;
    /** The tally as last drawn, and the wall time its newest mark was made. */
    marks: number | null;
    markedAt: number;
}

/**
 * Draws the arena directors' state: the bars, lamps and slits of a closing area, the arrows and lobs its walls have
 * announced, the slow slice of its floor and the owner's tally plate. Everything is read live from the directors, so a
 * restored battle shows the same warnings, and nothing is drawn in a mission without a closing area.
 *
 * Warnings run on world time and stand still while the game waits for an order; lamps, clock hands and glows run on
 * wall time and do not. The cage and the slow slice are only redrawn when they change (every frame while the bars move).
 */
export class ArenaRenderer {
    private readonly ground = layer('arena-ground', Z_ARENA_GROUND);
    private readonly warnings = layer('arena-warnings', Z_ARENA_WARNINGS);
    private readonly cage = layer('arena-cage', Z_ARENA_CAGE);
    private readonly air = layer('arena-air', Z_ARENA_AIR);
    /** By closing area id. */
    private readonly visuals = new Map<string, ArenaVisual>();

    constructor(gameContainer: Container) {
        gameContainer.addChild(this.ground, this.warnings, this.cage, this.air);
    }

    render(engine: GameEngine): void {
        const showsWarnings = isRenderLayerVisible('terrainEffects');
        this.ground.visible = showsWarnings;
        this.warnings.visible = showsWarnings;
        this.air.visible = showsWarnings;
        this.cage.visible = isRenderLayerVisible('doodads');
        this.renderScenes(readArenaScenes(engine), engine.gameTime, performance.now() / 1000);
    }

    /** Draw these arenas and drop any other. Both times are in seconds. */
    renderScenes(scenes: readonly ArenaScene[], gameTime: number, wallTime: number): void {
        for (const [id, visual] of this.visuals) {
            if (scenes.some((s) => s.id === id)) continue;
            for (const g of graphicsOf(visual)) g.destroy();
            this.visuals.delete(id);
        }
        for (const scene of scenes) {
            const visual = this.visualFor(scene.id);
            drawGround(visual, scene, wallTime);
            drawWarnings(visual, scene);
            drawCage(visual, scene, gameTime, wallTime);
            drawPlate(visual, scene, wallTime);
        }
    }

    private visualFor(id: string): ArenaVisual {
        const existing = this.visuals.get(id);
        if (existing) return existing;
        const visual: ArenaVisual = {
            slice: new Graphics(),
            sliceKey: '',
            ground: new Graphics(),
            warnings: new Graphics(),
            cage: new Graphics(),
            cageKey: '',
            fires: new Graphics(),
            plate: new Graphics(),
            plateKey: '',
            air: new Graphics(),
            settledAt: null,
            wasClosing: false,
            marks: null,
            markedAt: -Infinity,
        };
        this.ground.addChild(visual.slice, visual.ground);
        this.warnings.addChild(visual.warnings);
        this.cage.addChild(visual.cage, visual.fires, visual.plate);
        this.air.addChild(visual.air);
        this.visuals.set(id, visual);
        return visual;
    }

    destroy(): void {
        this.visuals.clear();
        for (const container of [this.ground, this.warnings, this.cage, this.air]) container.destroy({ children: true });
    }
}

function layer(label: string, zIndex: number): Container {
    return new Container({ label, zIndex, eventMode: 'none' });
}

function graphicsOf({ slice, ground, warnings, cage, fires, plate, air }: ArenaVisual): Graphics[] {
    return [slice, ground, warnings, cage, fires, plate, air];
}

// --- Drawing one arena ---------------------------------------------------------------

function drawGround(visual: ArenaVisual, scene: ArenaScene, wallTime: number): void {
    const { rect, centre, slow } = scene;
    const slices = slow.map((s) => s.slice).join();
    const key = slow.length === 0 ? '' : `${slices}|${rectKey(rect)}`;
    if (key !== visual.sliceKey) {
        visual.sliceKey = key;
        visual.slice.clear();
        for (const { sections, slice, color } of slow) {
            if (slice !== null) drawSlowSlice(visual.slice, sections, centre, slice, rect, color);
        }
    }
    visual.ground.clear();
    for (const { sections, slice, next, color, tempo } of slow) {
        if (slice !== null) drawSlowClock(visual.ground, sections, centre, slice, rect, color, wallTime * tempo);
        if (next) drawSlowWarning(visual.ground, sections, centre, next.slice, rect, color, next.progress);
    }
}

function drawWarnings(visual: ArenaVisual, { rect, closing, arrows, lobs }: ArenaScene): void {
    const { warnings, air } = visual;
    warnings.clear();
    air.clear();
    if (closing) drawDoomedFloor(warnings, rect, closing.to, Math.min(1, closing.elapsed / HATCH_FADE_SECONDS));
    for (const lob of lobs) {
        drawLobCircle(warnings, lob, lob.progress, rect);
        drawFallingOrb(air, lob, lob.progress);
    }
    for (const { x, y, angle, length, progress } of arrows) drawArrowLine(warnings, { x, y }, angle, length, progress);
}

function drawCage(visual: ArenaVisual, scene: ArenaScene, gameTime: number, wallTime: number): void {
    const { rect, startRect, closing, lampColor, arrows } = scene;
    const key = `${rectKey(rect)}|${closing ? closing.elapsed : ''}`;
    if (key !== visual.cageKey) {
        visual.cageKey = key;
        visual.cage.clear();
        drawClosedFloor(visual.cage, startRect, rect);
        drawBars(visual.cage, rect, closing?.elapsed);
    }

    if (visual.wasClosing && !closing) visual.settledAt = gameTime;
    visual.wasClosing = closing !== null;

    const g = visual.fires;
    g.clear();
    if (lampColor !== null) drawLamps(g, rect, closingAreaLampSpots(rect), lampColor, wallTime);
    for (const { x, y, angle, progress } of arrows) drawHotSlit(g, rect, { x, y }, angle, progress);
    if (closing) {
        const left = closing.seconds - closing.elapsed;
        drawGrindingDust(g, rect, closing.elapsed, Math.min(1, left / DUST_FADE_SECONDS));
    } else if (visual.settledAt !== null) {
        const age = gameTime - visual.settledAt;
        // A rewound battle can be earlier than the moment the bars stopped.
        if (age < 0 || age >= SETTLE_DUST_SECONDS) visual.settledAt = null;
        else drawSettleDust(g, rect, age);
    }
}

function drawPlate(visual: ArenaVisual, { rect, tally }: ArenaScene, wallTime: number): void {
    const { plate } = visual;
    plate.visible = tally !== null;
    if (!tally) {
        visual.marks = null;
        return;
    }
    if (visual.marks !== null && tally.marks > visual.marks) visual.markedAt = wallTime;
    visual.marks = tally.marks;
    const spot = tallyPlateSpot(rect);
    plate.position.set(spot.x, spot.y);

    const look = { ...tally, newestAge: wallTime - visual.markedAt, time: wallTime };
    const key = isTallyPlateAlive(look) ? `${wallTime}` : `still|${tally.marks}|${tally.full}`;
    if (key === visual.plateKey) return;
    visual.plateKey = key;
    plate.clear();
    drawTallyPlate(plate, look);
}

/** For comparing what a drawing was made from, to a tenth of a pixel. */
function rectKey({ x, y, w, h }: WorldRect): string {
    return [x, y, w, h].map((v) => Math.round(v * 10)).join();
}

// --- Reading the directors -----------------------------------------------------------

/** Every closing area of the battle with what happens in it. */
export function readArenaScenes(engine: GameEngine): ArenaScene[] {
    const directors = engine.directorManager;
    const areas = directors.list().filter((d) => d.def === CLOSING_AREA_DIRECTOR);
    if (areas.length === 0) return [];
    const fires: ArenaFireState[] = [];
    const slows: SlowSectionState[] = [];
    for (const { id } of directors.list()) {
        const fire = directors.getState(id, ARENA_FIRE_DIRECTOR);
        const slow = directors.getState(id, SLOW_SECTION_DIRECTOR);
        if (fire) fires.push(fire);
        if (slow) slows.push(slow);
    }
    return areas.flatMap(({ id }) => {
        const state = directors.getState(id, CLOSING_AREA_DIRECTOR);
        const view = getClosingArea(engine, id);
        if (!state || !view) return [];
        const { rect, startRect, centre } = view;
        const areaFires = fires.filter((f) => f.config.areaId === id);
        const shots = areaFires.flatMap((f) => f.shots);
        const withTally = areaFires.find((f) => f.config.tally);
        return [
            {
                id,
                rect,
                startRect,
                centre,
                lampColor: state.lamps ? (state.lamps.color ?? LAMP_AMBER) : null,
                closing: readClosing(state),
                arrows: shots
                    .filter((s): s is ArrowShot => s.kind === 'arrow')
                    .map((s) => ({
                        x: s.x,
                        y: s.y,
                        angle: s.angle,
                        length: arrowReach(engine, rect, s),
                        progress: warned(engine.gameTime, s.announcedAt, s.firesAt),
                    })),
                lobs: shots
                    .filter((s): s is LobShot => s.kind === 'lob')
                    .map((s) => ({ x: s.x, y: s.y, r: s.r, progress: warned(engine.gameTime, s.announcedAt, s.firesAt) })),
                slow: slows.filter((s) => s.config.areaId === id).map((s) => readSlow(s, engine.gameTime)),
                tally: withTally ? readTally(engine, withTally) : null,
            },
        ];
    });
}

/** How far (0-1) through its warning something is. */
function warned(now: number, from: number, to: number): number {
    return to > from ? Math.max(0, Math.min(1, (now - from) / (to - from))) : 1;
}

/** Taken from how far the bars have come, not from the clock: they stand still in a story pause. */
function readClosing({ area, closing, insetTiles, closeSeconds }: ClosingAreaState): ArenaScene['closing'] {
    if (!closing) return null;
    const way = closing.toTiles - closing.fromTiles;
    const elapsed = way > 0 ? ((insetTiles - closing.fromTiles) / way) * closeSeconds : closeSeconds;
    return { to: closingAreaRect(area, closing.toTiles), elapsed, seconds: closeSeconds };
}

function readSlow({ config, slice, next }: SlowSectionState, now: number): ArenaScene['slow'][number] {
    const { sections, color, tempo } = config;
    return {
        sections,
        color,
        tempo,
        slice,
        next: next ? { slice: next.slice, progress: warned(now, next.announcedAt, next.at) } : null,
    };
}

function readTally(engine: GameEngine, { config, payback }: ArenaFireState): ArenaScene['tally'] {
    const { tally } = config;
    if (!tally) return null;
    let paidFor: number | null = null;
    if (payback) {
        // The first row comes one beat after the wipe, so the next row's time tells when that was.
        const beat = tally.volleySeconds / tally.volleys;
        const rowsFired = tally.volleys - payback.volleysLeft;
        paidFor = Math.max(0, engine.gameTime - (payback.nextAt - (rowsFired + 1) * beat));
    }
    return { full: tally.full, marks: getBattleVariable(engine, tally.variable), paidFor };
}

/** How far an announced arrow will fly: to the first solid tile on its way (it stops there), else to the far bars. */
function arrowReach({ terrainManager }: GameEngine, rect: WorldRect, { x, y, angle }: ArrowShot): number {
    const dx = Math.cos(angle);
    const dy = Math.sin(angle);
    const across = rayThroughRect(rect, { x, y }, dx, dy)?.exit ?? 0;
    if (!terrainManager) return across;
    for (const { col, row } of cellsAlongSegment({ x, y }, { x: x + dx * across, y: y + dy * across })) {
        if (!TERRAIN_PROPERTIES[terrainManager.getEffectiveTerrainType(col, row)]?.blocksProjectiles) continue;
        const cell = { x: col * CELL_SIZE, y: row * CELL_SIZE, w: CELL_SIZE, h: CELL_SIZE };
        return Math.min(across, rayThroughRect(cell, { x, y }, dx, dy)?.enter ?? across);
    }
    return across;
}
