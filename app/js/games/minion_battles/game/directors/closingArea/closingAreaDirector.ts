/**
 * Closing area director: a square of floor walled by moving bars that closes in ring by ring as a unit loses health.
 *
 * - The floor starts as `area` (mission-global tiles). Each step moves every side in to `insetTiles` from the start
 *   over `closeSeconds` of world time; a step that comes due while the bars move waits for them.
 * - While they move, the bars push every living unit inwards (no damage, casts go on), and bodies lying in the way, so
 *   a fallen hero can still be reached. Units outside the start area are left alone.
 * - When they stop, the ring they crossed is repainted with `sealTerrain`, so nobody walks back out. Whoever turns up
 *   in it later (back from exile, at the end of a leap planned before) is put back inside the same way.
 * - The middle never moves. Other systems read the live floor with `getClosingArea` (`game/arenas/closingAreaView.ts`).
 * - `lamps` hang on the bars and move in with them, so the floor stays lit.
 */

import type { WorldRect } from '../../../abilities/strikeShapes';
import { CELL_SIZE } from '../../../terrain/TerrainGrid';
import type { TerrainManager } from '../../../terrain/TerrainManager';
import type { TerrainType } from '../../../terrain/TerrainType';
import { cellCentre } from '../../boardPieces/boardView';
import type { EngineContext } from '../../EngineContext';
import { LightSource } from '../../lightSources/LightSource';
import type { Unit } from '../../units/Unit';
import { defineDirectorType, type DirectorContext } from '../directorTypes';

export const CLOSING_AREA_DIRECTOR_TYPE = 'closingArea' as const;

export interface ClosingAreaStep {
    /** Fraction of the owner's max health (0-1) at or below which the bars move. */
    healthBelow: number;
    /** Whole tiles in from the starting floor, on every side. Never less than the step before. */
    insetTiles: number;
}

export interface ClosingAreaLamps {
    lightAmount: number;
    radiusTiles: number;
    color?: number;
}

export interface ClosingAreaDirectorConfig {
    type: typeof CLOSING_AREA_DIRECTOR_TYPE;
    id: string;
    /** The starting floor, in mission-global tiles. */
    area: { col: number; row: number; cols: number; rows: number };
    /** The unit whose health closes it (the first living one of this character). After its death no new step starts. */
    ownerCharacterId: string;
    /** In the order they happen. */
    steps: readonly ClosingAreaStep[];
    closeSeconds: number;
    sealTerrain: TerrainType;
    lamps?: ClosingAreaLamps;
}

export interface ClosingAreaState {
    area: { col: number; row: number; cols: number; rows: number };
    ownerCharacterId: string;
    steps: ClosingAreaStep[];
    closeSeconds: number;
    sealTerrain: TerrainType;
    lamps?: ClosingAreaLamps;
    /** Steps already started. */
    stepsStarted: number;
    /** Tiles in from the starting floor right now (fractional while the bars move). */
    insetTiles: number;
    /** The move under way, or null. `startedAt` is world time. */
    closing: { fromTiles: number; toTiles: number; startedAt: number } | null;
    /** Ids of the lamps' light sources, in the order of `closingAreaLampSpots`. */
    lampIds: string[];
}

interface Point {
    x: number;
    y: number;
}

/** Closest a unit's centre may be to the bars or to the edge of a solid tile, so it never counts as inside one. */
const EDGE_PX = 1;
/** Absorbs float drift, so a move ends on its whole tile. */
const ARRIVED_TILES = 1e-9;
/** A walk to a spot behind the bars is over this close to them (a walk without an exact spot aims up to 6 px off). */
const WALK_ARRIVED_PX = 8;
/** Rounds a lamp lasts: with `noDecay`, the whole battle at full strength. */
const LAMP_ROUNDS_TOTAL = 9999;
/** The light's own marker is faint: whoever draws the bars draws the lamp. */
const LAMP_MARKER_ALPHA = 0.4;

// --- Geometry --------------------------------------------------------------------

/** World rectangle of an area `insetTiles` in from its starting floor. */
export function closingAreaRect(area: ClosingAreaState['area'], insetTiles: number): WorldRect {
    return {
        x: (area.col + insetTiles) * CELL_SIZE,
        y: (area.row + insetTiles) * CELL_SIZE,
        w: (area.cols - insetTiles * 2) * CELL_SIZE,
        h: (area.rows - insetTiles * 2) * CELL_SIZE,
    };
}

/** Where the lamps hang: every corner and the middle of every side, clockwise from the top left, just inside the bars. */
export function closingAreaLampSpots(rect: WorldRect): Point[] {
    const left = rect.x + EDGE_PX;
    const top = rect.y + EDGE_PX;
    const right = rect.x + rect.w - EDGE_PX;
    const bottom = rect.y + rect.h - EDGE_PX;
    const midX = rect.x + rect.w / 2;
    const midY = rect.y + rect.h / 2;
    return [
        { x: left, y: top },
        { x: midX, y: top },
        { x: right, y: top },
        { x: right, y: midY },
        { x: right, y: bottom },
        { x: midX, y: bottom },
        { x: left, y: bottom },
        { x: left, y: midY },
    ];
}

/** `rect` with `px` taken off every side; a rectangle too small for that shrinks to its middle. */
function shrink(rect: WorldRect, px: number): WorldRect {
    const w = Math.max(0, rect.w - px * 2);
    const h = Math.max(0, rect.h - px * 2);
    return { x: rect.x + (rect.w - w) / 2, y: rect.y + (rect.h - h) / 2, w, h };
}

function contains(rect: WorldRect, at: Point): boolean {
    return at.x >= rect.x && at.y >= rect.y && at.x < rect.x + rect.w && at.y < rect.y + rect.h;
}

function clampInto(rect: WorldRect, at: Point): Point {
    return {
        x: Math.max(rect.x, Math.min(rect.x + rect.w, at.x)),
        y: Math.max(rect.y, Math.min(rect.y + rect.h, at.y)),
    };
}

/** The spot nearest (x, y) that is inside `rect` and not on a solid tile, or null when `rect` holds no open ground. */
export function openSpotInside(
    terrain: Pick<TerrainManager, 'isPassable'>,
    rect: WorldRect,
    x: number,
    y: number,
): Point | null {
    const wanted = clampInto(rect, { x, y });
    if (terrain.isPassable(wanted.x, wanted.y)) return wanted;
    let best: Point | null = null;
    let bestDist = Infinity;
    for (let row = Math.floor(rect.y / CELL_SIZE); row * CELL_SIZE <= rect.y + rect.h; row++) {
        for (let col = Math.floor(rect.x / CELL_SIZE); col * CELL_SIZE <= rect.x + rect.w; col++) {
            const minX = Math.max(rect.x, col * CELL_SIZE + EDGE_PX);
            const minY = Math.max(rect.y, row * CELL_SIZE + EDGE_PX);
            const maxX = Math.min(rect.x + rect.w, (col + 1) * CELL_SIZE - EDGE_PX);
            const maxY = Math.min(rect.y + rect.h, (row + 1) * CELL_SIZE - EDGE_PX);
            if (minX > maxX || minY > maxY) continue;
            const spot = clampInto({ x: minX, y: minY, w: maxX - minX, h: maxY - minY }, wanted);
            const dist = Math.hypot(spot.x - wanted.x, spot.y - wanted.y);
            if (dist >= bestDist || !terrain.isPassable(spot.x, spot.y)) continue;
            best = spot;
            bestDist = dist;
        }
    }
    return best;
}

// --- Pushing ---------------------------------------------------------------------

/** Everyone the bars can push: the living, and the bodies of the fallen. */
function bodiesOf(engine: EngineContext): Unit[] {
    return [...engine.units.filter((u) => u.isAlive()), ...engine.getCorpses().map((c) => c.unit)];
}

/** Bring a unit inside `live`, its centre at least `pad` px from the bars and never on a solid tile. */
function pushInside(engine: EngineContext, live: WorldRect, unit: Unit, pad: number): void {
    const reach = shrink(live, Math.max(EDGE_PX, pad));
    let to = clampInto(reach, unit);
    if (to.x === unit.x && to.y === unit.y) return;
    // In flight it may pass over a solid tile; on foot it goes round.
    if (engine.terrainManager && !unit.inFlightThisTick) {
        to = openSpotInside(engine.terrainManager, reach, to.x, to.y) ?? to;
    }
    unit.x = to.x;
    unit.y = to.y;
}

/**
 * A walk ordered to a spot behind the bars ends at them, so nobody runs on the spot (and a turn does not wait for it).
 * Goals the AI or a chase keeps up to date are left to them.
 */
function endWalkAtBars(unit: Unit, live: WorldRect, sealed: boolean): void {
    const walk = unit.walkIntent;
    if (!walk || walk.managed || walk.targetUnitId !== undefined) return;
    const end = walk.targetPixel ?? cellCentre(walk.dest);
    const near = clampInto(shrink(live, unit.radius), end);
    if (near.x === end.x && near.y === end.y) return;
    if (Math.hypot(unit.x - near.x, unit.y - near.y) <= WALK_ARRIVED_PX) unit.clearMovement();
    // The exact spot is gone: the route is planned again, to the open tile nearest it.
    else if (sealed && !contains(live, end)) delete walk.targetPixel;
}

/** Repaint the ring between two whole-tile insets. */
function sealRing(state: ClosingAreaState, terrain: TerrainManager, fromTiles: number, toTiles: number): void {
    const { col, row, cols, rows } = state.area;
    for (let r = fromTiles; r < rows - fromTiles; r++) {
        for (let c = fromTiles; c < cols - fromTiles; c++) {
            if (c >= toTiles && c < cols - toTiles && r >= toTiles && r < rows - toTiles) continue;
            terrain.replaceFloorTile(col + c, row + r, state.sealTerrain);
        }
    }
}

// --- The bars --------------------------------------------------------------------

/**
 * Move the bars on by one tick. They advance by the tick's own world time rather than by the clock, so they stand
 * still through anything that holds the directors (a story pause) instead of jumping ahead after it.
 */
function moveBars(state: ClosingAreaState, ctx: DirectorContext): void {
    const { closing } = state;
    if (!closing) return;
    const { engine } = ctx;
    const tilesPerSec = (closing.toTiles - closing.fromTiles) / state.closeSeconds;
    state.insetTiles = Math.min(closing.toTiles, state.insetTiles + tilesPerSec * ctx.dt);
    const arrived = closing.toTiles - state.insetTiles < ARRIVED_TILES;
    if (arrived) {
        state.insetTiles = closing.toTiles;
        state.closing = null;
    }

    const start = closingAreaRect(state.area, 0);
    const live = closingAreaRect(state.area, state.insetTiles);
    // Between moves a unit may stand with half its body over the edge of the floor. The bars catch the rest of it as
    // they come in, so it is pushed along instead of jumping a body's width when they start.
    const caught = arrived ? Infinity : (state.insetTiles - closing.fromTiles) * CELL_SIZE;
    for (const unit of bodiesOf(engine)) {
        if (!contains(start, unit)) continue;
        pushInside(engine, live, unit, Math.min(unit.radius, caught));
        endWalkAtBars(unit, live, arrived);
    }
    if (arrived && engine.terrainManager) {
        sealRing(state, engine.terrainManager, closing.fromTiles, closing.toTiles);
    }
}

/** While the bars rest: put whoever ended up in the closed ring back inside. Flying over it is fine. */
function returnStrays(state: ClosingAreaState, engine: EngineContext): void {
    if (state.insetTiles <= 0) return;
    const start = closingAreaRect(state.area, 0);
    const live = closingAreaRect(state.area, state.insetTiles);
    for (const unit of bodiesOf(engine)) {
        if (unit.inFlightThisTick || contains(live, unit) || !contains(start, unit)) continue;
        pushInside(engine, live, unit, unit.radius);
    }
}

/** Start the next step once the owner's health has reached it and the bars are at rest. */
function startNextStep(state: ClosingAreaState, ctx: DirectorContext): void {
    const next = state.steps[state.stepsStarted];
    if (!next || state.closing) return;
    const owner = ctx.engine.units.find((u) => u.characterId === state.ownerCharacterId && u.isAlive());
    if (!owner || owner.hp / owner.maxHp > next.healthBelow) return;
    state.stepsStarted++;
    state.closing = { fromTiles: state.insetTiles, toTiles: next.insetTiles, startedAt: ctx.gameTime };
}

/**
 * Keep the lamps burning at their places. They belong to nobody, so no ability can pick them up, and one that an enemy
 * drained is lit again on the next tick. The light grid reads their tile, so it only changes when they cross into one.
 */
function hangLamps(state: ClosingAreaState, engine: EngineContext): void {
    const { lamps } = state;
    if (!lamps) return;
    const spots = closingAreaLampSpots(closingAreaRect(state.area, state.insetTiles));
    state.lampIds.forEach((id, i) => {
        const { x, y } = spots[i]!;
        const lamp = engine.lightSources.find((ls) => ls.id === id);
        if (lamp) {
            Object.assign(lamp, { x, y, active: true, lightAmount: lamps.lightAmount });
            return;
        }
        engine.addLightSource(
            new LightSource({
                id,
                x,
                y,
                lightAmount: lamps.lightAmount,
                radius: lamps.radiusTiles,
                color: lamps.color,
                visualAlphaScale: LAMP_MARKER_ALPHA,
                decay: {
                    roundCreated: engine.roundNumber,
                    initialLightAmount: lamps.lightAmount,
                    initialRadius: lamps.radiusTiles,
                    roundsTotal: LAMP_ROUNDS_TOTAL,
                    noDecay: true,
                },
            }),
        );
    });
}

function checkConfig({ id, area, steps, closeSeconds }: ClosingAreaDirectorConfig): void {
    if (!(closeSeconds > 0)) throw new Error(`closingArea ${id}: closeSeconds must be above 0`);
    let last = 0;
    for (const { insetTiles } of steps) {
        if (!Number.isInteger(insetTiles) || insetTiles < last) {
            throw new Error(`closingArea ${id}: insetTiles must be whole tiles and never shrink`);
        }
        last = insetTiles;
    }
    if (last * 2 >= Math.min(area.cols, area.rows)) throw new Error(`closingArea ${id}: the last step leaves no floor`);
}

export const CLOSING_AREA_DIRECTOR = defineDirectorType<ClosingAreaDirectorConfig, ClosingAreaState>({
    id: CLOSING_AREA_DIRECTOR_TYPE,
    create(config, ctx) {
        checkConfig(config);
        const state: ClosingAreaState = {
            area: { ...config.area },
            ownerCharacterId: config.ownerCharacterId,
            steps: config.steps.map((s) => ({ ...s })),
            closeSeconds: config.closeSeconds,
            sealTerrain: config.sealTerrain,
            ...(config.lamps ? { lamps: { ...config.lamps } } : {}),
            stepsStarted: 0,
            insetTiles: 0,
            closing: null,
            lampIds: config.lamps
                ? closingAreaLampSpots(closingAreaRect(config.area, 0)).map((_, i) => `${config.id}:lamp:${i}`)
                : [],
        };
        // Lit before the first tick, so the mission's opening light pass already sees them.
        hangLamps(state, ctx.engine);
        return state;
    },
    tick(state, ctx) {
        if (state.closing) moveBars(state, ctx);
        else returnStrays(state, ctx.engine);
        startNextStep(state, ctx);
        hangLamps(state, ctx.engine);
    },
    toJSON: (state) => structuredClone(state) as unknown as Record<string, unknown>,
    fromJSON: (data) => structuredClone(data) as unknown as ClosingAreaState,
});
