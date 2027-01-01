/**
 * Grid-bound units (`UnitTag.GridBound`): units that only ever stand on cell centres, such as the chess pieces. They
 * can be crowd-controlled like anyone else, but whatever moves them by force moves them whole squares:
 *
 * - **Knockback and pull** (`updateUnitKnockback` hands over to {@link tickGridPush}): the push snaps to one of 8
 *   directions and becomes {@link gridPushSquares} squares. Where it ends is settled before the unit moves, and other
 *   units count that square as taken from then on, so two pushes never share one. If something is in the way the
 *   unit stops on the square before it and **both take {@link GRID_BUMP_DAMAGE}** (`grid_bump`). Nobody is hurt by
 *   a push from their own side, and a pull that ends at the puller is no bump. A push too short for a square does
 *   nothing: no move, no interrupt.
 * - **A carry through the air** (`hoverFlight.ts`, `LiftedBuff`) ends on the nearest free square ({@link nearestFreeCell}).
 * - **Nudges** and grabs do nothing to them (`unitNudge.ts`, `tryApplyGrab.ts`).
 *
 * What a square is, and which one a unit has claimed by its own move, comes from the systems that own such units
 * through {@link registerGridRules} (`components/boardPiece.ts` for boards). Without rules every walkable cell is one.
 * Those systems import this file, so it imports nothing that leads back to them.
 */

import type { TerrainManager } from '../../terrain/TerrainManager';
import { CELL_SIZE } from '../../terrain/TerrainGrid';
import { KNOCKBACK_TOTAL_DISPLACEMENT_FACTOR } from '../../crowdControl/ccConstants';
import type { EventBus } from '../EventBus';
import { areAllies } from '../teams';
import type { Unit } from './Unit';
import { isGridBound } from './unitTag';
import type { KnockbackSource, KnockbackState } from './unitTypes';

export interface GridCell {
    col: number;
    row: number;
}

/** Damage to a grid-bound unit pushed into something, and to the unit it was pushed into. */
export const GRID_BUMP_DAMAGE = 6;
/** How far (squares) a landing looks for a free square before it settles for the one below it. */
const LANDING_SEARCH_SQUARES = 12;

export interface GridRules {
    /** Whether `unit` may stand on `cell` (its board's edge). True when these rules have nothing to say. */
    isSquare?(unit: Unit, cell: GridCell): boolean;
    /** The cell `unit` is moving itself to, or null. */
    claimedCell?(unit: Unit): GridCell | null;
}

const registeredRules: GridRules[] = [];

export function registerGridRules(rules: GridRules): void {
    registeredRules.push(rules);
}

export interface GridContext {
    units?: readonly Unit[];
    terrainManager?: TerrainManager | null;
}

export function cellOf(at: { x: number; y: number }): GridCell {
    return { col: Math.floor(at.x / CELL_SIZE), row: Math.floor(at.y / CELL_SIZE) };
}

export function centreOfCell(cell: GridCell): { x: number; y: number } {
    return { x: cell.col * CELL_SIZE + CELL_SIZE / 2, y: cell.row * CELL_SIZE + CELL_SIZE / 2 };
}

const sameGridCell = (a: GridCell, b: GridCell): boolean => a.col === b.col && a.row === b.row;

/**
 * The cell a unit takes up. For a grid-bound one that is where it is being pushed, dropped or moving itself to; null
 * while it flies over the others.
 */
export function claimedCell(unit: Unit): GridCell | null {
    if (!isGridBound(unit)) return ownMoveCell(unit) ?? cellOf(unit);
    const push = unit.knockback?.gridPush;
    if (push) return stepFrom(push, push.steps);
    const flight = unit.hoverFlight;
    if (flight?.landing) return { col: flight.landing.col, row: flight.landing.row };
    if (flight) return flight.phase === 'flight' ? null : cellOf(unit);
    return ownMoveCell(unit) ?? cellOf(unit);
}

function ownMoveCell(unit: Unit): GridCell | null {
    for (const rules of registeredRules) {
        const cell = rules.claimedCell?.(unit);
        if (cell) return cell;
    }
    return null;
}

/** Whether `cell` is one of the squares `unit` may stand on, whoever is there. */
export function isGridSquare(unit: Unit, cell: GridCell): boolean {
    return registeredRules.every((rules) => rules.isSquare?.(unit, cell) ?? true);
}

/** Whoever else takes up `cell`, heroes included. */
function occupantOf(unit: Unit, cell: GridCell, ctx: GridContext): Unit | undefined {
    return ctx.units?.find((other) => {
        if (other === unit || !other.active || !other.isAlive() || other.isUntargetable()) return false;
        const claimed = claimedCell(other);
        return claimed !== null && sameGridCell(claimed, cell);
    });
}

function isGround(unit: Unit, cell: GridCell, ctx: GridContext): boolean {
    const { x, y } = centreOfCell(cell);
    return isGridSquare(unit, cell) && (ctx.terrainManager?.isPassable(x, y) ?? true);
}

function isFreeCell(unit: Unit, cell: GridCell, ctx: GridContext): boolean {
    return isGround(unit, cell, ctx) && !occupantOf(unit, cell, ctx);
}

/** The free square nearest to `at` (ties: the upper, then the left one); the cell at `at` itself when there is none. */
export function nearestFreeCell(unit: Unit, at: { x: number; y: number }, ctx: GridContext): GridCell {
    const centre = cellOf(at);
    let best: GridCell | null = null;
    let bestDist = Infinity;
    for (let ring = 0; ring <= LANDING_SEARCH_SQUARES; ring++) {
        // Nothing in this ring or a later one can be nearer than what was found.
        if (best && (ring - 0.5) * CELL_SIZE > bestDist) break;
        for (let dr = -ring; dr <= ring; dr++) {
            for (let dc = -ring; dc <= ring; dc++) {
                if (Math.max(Math.abs(dc), Math.abs(dr)) !== ring) continue;
                const cell = { col: centre.col + dc, row: centre.row + dr };
                const mid = centreOfCell(cell);
                const dist = Math.hypot(mid.x - at.x, mid.y - at.y);
                if (dist >= bestDist - 1e-6 || !isFreeCell(unit, cell, ctx)) continue;
                best = cell;
                bestDist = dist;
            }
        }
    }
    return best ?? centre;
}

/** Stand a grid-bound unit on the middle of its square, or of the nearest free one when that is taken. */
export function settleOnGrid(unit: Unit, ctx: GridContext, at: { x: number; y: number } = unit): void {
    Object.assign(unit, centreOfCell(nearestFreeCell(unit, at, ctx)));
}

// ---- Pushes ----

/** A knockback on a grid-bound unit, once it has been turned into squares. Serialized with the knockback. */
export interface GridPush {
    /** The square it set off from, and where the unit stood (a push can catch it between two squares). */
    col: number;
    row: number;
    startX: number;
    startY: number;
    /** One step. */
    dc: number;
    dr: number;
    /** Squares the push is worth, which sets its speed, and the squares it gets. */
    wanted: number;
    steps: number;
    /** It is stopped short, by this unit if there is one. */
    blocked: boolean;
    blockerId?: string;
    /** The bump has been dealt. */
    bumped?: boolean;
}

/** Whole squares a knockback vector is worth to a grid-bound unit: its total distance, rounded. */
export function gridPushSquares(vector: { x: number; y: number }): number {
    return Math.round((Math.hypot(vector.x, vector.y) * KNOCKBACK_TOTAL_DISPLACEMENT_FACTOR) / CELL_SIZE);
}

function stepFrom(push: GridPush, steps: number): GridCell {
    return { col: push.col + push.dc * steps, row: push.row + push.dr * steps };
}

function planGridPush(unit: Unit, vector: { x: number; y: number }, ctx: GridContext): GridPush {
    const eighth = Math.round(Math.atan2(vector.y, vector.x) / (Math.PI / 4)) * (Math.PI / 4);
    const wanted = gridPushSquares(vector);
    const push: GridPush = {
        ...cellOf(unit),
        startX: unit.x,
        startY: unit.y,
        dc: Math.round(Math.cos(eighth)),
        dr: Math.round(Math.sin(eighth)),
        wanted,
        steps: wanted,
        blocked: false,
    };
    shortenGridPush(unit, push, 1, ctx);
    return push;
}

/** Stop the push before the first square, from its `from`th on, that is not free. */
function shortenGridPush(unit: Unit, push: GridPush, from: number, ctx: GridContext): void {
    for (let i = from; i <= push.steps; i++) {
        const cell = stepFrom(push, i);
        const blocker = occupantOf(unit, cell, ctx);
        if (!blocker && isGround(unit, cell, ctx)) continue;
        push.steps = i - 1;
        push.blocked = true;
        if (blocker) push.blockerId = blocker.id;
        else delete push.blockerId;
        return;
    }
}

export interface GridPushContext extends GridContext {
    eventBus?: EventBus;
    gameTime?: number;
}

/**
 * One tick of a knockback on a grid-bound unit. `travelled` is the share (0 to 1) of the knockback's distance covered
 * by the end of this tick, `over` whether its time is up.
 */
export function tickGridPush(unit: Unit, k: KnockbackState, travelled: number, over: boolean, ctx: GridPushContext): void {
    const isNew = !k.gridPush;
    const push = (k.gridPush ??= planGridPush(unit, k.knockbackVector, ctx));
    // Somebody may have stepped into the way since. The square it is already sliding onto is its own.
    if (!isNew && !push.blocked) shortenGridPush(unit, push, Math.ceil(squaresSlid(unit, push)) + 1, ctx);

    const slid = Math.min(travelled * push.wanted, push.steps);
    const from = centreOfCell(push);
    // What it was off its square's centre by is made up on the way.
    const off = push.steps > 0 ? 1 - slid / push.steps : 0;
    unit.x = from.x + push.dc * slid * CELL_SIZE + (push.startX - from.x) * off;
    unit.y = from.y + push.dr * slid * CELL_SIZE + (push.startY - from.y) * off;

    if (push.blocked && !push.bumped && slid >= push.steps - 1e-6) {
        push.bumped = true;
        bump(unit, push, k.knockbackSource, ctx);
    }
    if (!over) return;
    unit.knockback = null;
    settleOnGrid(unit, ctx);
}

/** Squares from the push's first one to where the unit is now. */
function squaresSlid(unit: Unit, push: GridPush): number {
    const from = centreOfCell(push);
    const px = push.dc !== 0 ? (unit.x - from.x) * push.dc : (unit.y - from.y) * push.dr;
    return Math.max(0, px / CELL_SIZE - 1e-6);
}

function bump(unit: Unit, push: GridPush, source: KnockbackSource, ctx: GridPushContext): void {
    // Pulled up against whoever pulled it: it has arrived.
    if (push.blockerId === source.unitId || !ctx.eventBus) return;
    const pusher = ctx.units?.find((u) => u.id === source.unitId);
    const blocker = ctx.units?.find((u) => u.id === push.blockerId);
    for (const hit of [unit, blocker]) {
        if (!hit?.isAlive() || hit.hasIFrames(ctx.gameTime ?? 0)) continue;
        if (pusher && areAllies(pusher.teamId, hit.teamId)) continue;
        hit.takeDamage(GRID_BUMP_DAMAGE, source.unitId, ctx.eventBus, {
            source: { kind: 'ability', abilityId: source.abilityId },
        });
    }
    const last = centreOfCell(stepFrom(push, push.steps));
    ctx.eventBus.emit('grid_bump', {
        unitId: unit.id,
        ...(blocker ? { blockerId: blocker.id } : {}),
        impact: { x: last.x + (push.dc * CELL_SIZE) / 2, y: last.y + (push.dr * CELL_SIZE) / 2 },
        source,
    });
}
