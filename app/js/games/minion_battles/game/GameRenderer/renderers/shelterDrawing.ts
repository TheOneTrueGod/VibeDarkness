/**
 * How a shelter strike looks (`game/directors/shelterStrike`): the floor that is about to be struck, the lamplight of
 * the shelters that are safe, the clocks that close, and the dark that comes up out of the floor.
 *
 * Pure drawing on a caller's Graphics, in world px. Nothing here clears the Graphics or reads game state: progress
 * comes in as numbers and scatter comes from fixed seeds. `ShelterRenderer` decides what is drawn when.
 */

import type { Graphics } from 'pixi.js';
import type { Point, WorldRect } from '../../../abilities/strikeShapes';
import { JAILOR_IRON, JAILOR_RED } from '../../../card_defs/19_enemy_jailor/jailorConstants';
import { CELL_SIZE } from '../../../terrain/TerrainGrid';

export interface ShelterCell {
    col: number;
    row: number;
}

/** A shelter that is safe: the floor inside it and its doorway, which is not. */
export interface SafeSpot {
    floor: WorldRect;
    doorway: WorldRect;
}

/** World seconds the dark takes to come up and sink back after the strike. */
export const STRIKE_SECONDS = 0.9;
const RISE_SECONDS = 0.2;
const HOLD_SECONDS = 0.45;

const DOOMED_DARK = 0x05030a;
/** Black water: no violet. */
const WATER_BLACK = 0x02040a;
const WATER_CREST = 0x46536b;
const LAMPLIGHT = 0xffd28a;
const CLOCK_BACK = 0x0b0a0e;

const HATCH_EVERY_PX = 14;
const EDGE_MIN_PX = 2;
const EDGE_MAX_PX = 10;
/** How far light falls out of a doorway, in cells, and how many steps it fades in. */
const SPILL_CELLS = 1.8;
const SPILL_STEPS = 4;
const CLOCK_PX = 15;

const TAU = Math.PI * 2;

/** A fixed "random" number in [0, 1) for a few small integers. */
function scatter(a: number, b: number, c = 0): number {
    let h = (Math.imul(a + 1, 73856093) ^ Math.imul(b + 1, 19349663) ^ Math.imul(c + 1, 83492791)) >>> 0;
    h = Math.imul(h ^ (h >>> 13), 0x5bd1e995) >>> 0;
    return ((h ^ (h >>> 15)) >>> 0) / 0x100000000;
}

function cellKey(col: number, row: number): string {
    return `${col},${row}`;
}

function fillCells(g: Graphics, cells: readonly ShelterCell[], color: number, alpha: number): void {
    if (cells.length === 0) return;
    for (const { col, row } of cells) g.rect(col * CELL_SIZE, row * CELL_SIZE, CELL_SIZE, CELL_SIZE);
    g.fill({ color, alpha });
}

// --- The warning ---------------------------------------------------------------------

/** The floor that will be struck: gone dark, and hatched in red. Does not change while the warning runs. */
export function drawDoomedCells(g: Graphics, cells: readonly ShelterCell[]): void {
    if (cells.length === 0) return;
    fillCells(g, cells, DOOMED_DARK, 0.5);
    fillCells(g, cells, JAILOR_RED, 0.12);
    // Diagonals on one grid for the whole floor (x + y = c), so they run on from cell to cell.
    for (const { col, row } of cells) {
        const x = col * CELL_SIZE;
        const y = row * CELL_SIZE;
        const first = Math.ceil((x + y) / HATCH_EVERY_PX) * HATCH_EVERY_PX;
        for (let c = first; c < x + y + CELL_SIZE * 2; c += HATCH_EVERY_PX) {
            const from = Math.max(x, c - y - CELL_SIZE);
            const to = Math.min(x + CELL_SIZE, c - y);
            if (to - from < 0.5) continue;
            g.moveTo(from, c - from).lineTo(to, c - to);
        }
    }
    g.stroke({ width: 2, color: JAILOR_RED, alpha: 0.34 });
}

/** The red rim round the struck floor, on its inner side, thicker the nearer the strike (`progress` 0-1). */
export function drawDoomedEdge(g: Graphics, cells: readonly ShelterCell[], progress: number): void {
    if (cells.length === 0) return;
    const struck = new Set(cells.map((c) => cellKey(c.col, c.row)));
    const width = EDGE_MIN_PX + (EDGE_MAX_PX - EDGE_MIN_PX) * progress;
    const trace = (thick: number): void => {
        for (const { col, row } of cells) {
            const x = col * CELL_SIZE;
            const y = row * CELL_SIZE;
            if (!struck.has(cellKey(col, row - 1))) g.rect(x, y, CELL_SIZE, thick);
            if (!struck.has(cellKey(col, row + 1))) g.rect(x, y + CELL_SIZE - thick, CELL_SIZE, thick);
            if (!struck.has(cellKey(col - 1, row))) g.rect(x, y, thick, CELL_SIZE);
            if (!struck.has(cellKey(col + 1, row))) g.rect(x + CELL_SIZE - thick, y, thick, CELL_SIZE);
        }
    };
    trace(width * 2);
    g.fill({ color: JAILOR_RED, alpha: 0.18 });
    trace(width);
    g.fill({ color: JAILOR_RED, alpha: 0.55 + 0.4 * progress });
}

// --- Lamplight -----------------------------------------------------------------------

/** The way out of a shelter: from the middle of its floor towards its doorway, along one axis. */
function wayOut({ floor, doorway }: SafeSpot): Point {
    const dx = doorway.x + doorway.w / 2 - (floor.x + floor.w / 2);
    const dy = doorway.y + doorway.h / 2 - (floor.y + floor.h / 2);
    // Which side of the floor the doorway lies beyond.
    return Math.abs(dx) / floor.w > Math.abs(dy) / floor.h ? { x: Math.sign(dx), y: 0 } : { x: 0, y: Math.sign(dy) };
}

/** Warm light on a safe floor, and falling out through its doorway so it can be seen from along the corridor. */
export function drawSafeLight(g: Graphics, spot: SafeSpot): void {
    const { floor, doorway } = spot;
    const { x, y, w, h } = floor;
    g.rect(x, y, w, h).fill({ color: JAILOR_IRON, alpha: 0.3 });
    for (const k of [0.95, 0.68, 0.4]) {
        g.ellipse(x + w / 2, y + h / 2, (w / 2) * k, (h / 2) * k).fill({ color: LAMPLIGHT, alpha: 0.1 });
    }

    // The spill: a fan from the outer side of the doorway, widening as it fades.
    const out = wayOut(spot);
    const across = { x: -out.y, y: out.x };
    const middle = {
        x: doorway.x + doorway.w / 2 + (out.x * doorway.w) / 2,
        y: doorway.y + doorway.h / 2 + (out.y * doorway.h) / 2,
    };
    const half = (out.x !== 0 ? doorway.h : doorway.w) / 2;
    const at = (along: number, side: number): Point => ({
        x: middle.x + out.x * along + across.x * side,
        y: middle.y + out.y * along + across.y * side,
    });
    g.rect(doorway.x, doorway.y, doorway.w, doorway.h).fill({ color: JAILOR_IRON, alpha: 0.16 });
    for (let step = 1; step <= SPILL_STEPS; step++) {
        const reach = (SPILL_CELLS * CELL_SIZE * step) / SPILL_STEPS;
        const wide = half + reach * 0.6;
        g.poly([at(0, -half), at(reach, -wide), at(reach, wide), at(0, half)], true);
        g.fill({ color: JAILOR_IRON, alpha: 0.1 });
    }

    g.rect(x + 2, y + 2, w - 4, h - 4).stroke({ width: 4, color: JAILOR_IRON, alpha: 0.95 });
}

/** A clock with no numbers: a ring that closes, clockwise from the top, as `progress` goes to 1. */
export function drawClosingRing(g: Graphics, at: Point, progress: number, color: number): void {
    const { x, y } = at;
    g.circle(x, y, CLOCK_PX + 4).fill({ color: CLOCK_BACK, alpha: 0.82 });
    g.circle(x, y, CLOCK_PX).stroke({ width: 5, color, alpha: 0.22 });
    if (progress <= 0) return;
    const from = -Math.PI / 2;
    const to = from + TAU * Math.min(1, progress);
    g.moveTo(x, y - CLOCK_PX).arc(x, y, CLOCK_PX, from, to).stroke({ width: 5, color });
}

// --- The strike ----------------------------------------------------------------------

/** How high the dark stands (0-1) `seconds` after the strike. */
export function strikeRise(seconds: number): number {
    if (seconds < 0 || seconds >= STRIKE_SECONDS) return 0;
    if (seconds < RISE_SECONDS) return Math.sin((seconds / RISE_SECONDS) * (Math.PI / 2));
    if (seconds < HOLD_SECONDS) return 1;
    return Math.cos(((seconds - HOLD_SECONDS) / (STRIKE_SECONDS - HOLD_SECONDS)) * (Math.PI / 2));
}

/** The body of the black water over the struck floor. Drawn once; show it with an alpha of `strikeRise`. */
export function drawDarkWater(g: Graphics, cells: readonly ShelterCell[]): void {
    fillCells(g, cells, WATER_BLACK, 0.9);
}

/** What moves on the water: swells that come up out of each cell, with a pale lip so they read as liquid. */
export function drawDarkSwell(g: Graphics, cells: readonly ShelterCell[], seconds: number): void {
    const rise = strikeRise(seconds);
    if (rise <= 0) return;
    for (const { col, row } of cells) {
        const x = (col + 0.25 + 0.5 * scatter(col, row, 1)) * CELL_SIZE;
        const y = (row + 0.25 + 0.5 * scatter(col, row, 2)) * CELL_SIZE;
        const r = CELL_SIZE * (0.25 + 0.3 * scatter(col, row, 3)) * rise;
        const wobble = Math.sin(seconds * 11 + TAU * scatter(col, row, 4)) * 2;
        g.ellipse(x, y + wobble, r, r * 0.7).fill({ color: WATER_BLACK, alpha: 0.85 * rise });
        const from = Math.PI * 1.1;
        g.moveTo(x + Math.cos(from) * r, y + wobble + Math.sin(from) * r * 0.7);
        g.quadraticCurveTo(x, y + wobble - r * 0.95, x + Math.cos(-0.1) * r, y + wobble + Math.sin(-0.1) * r * 0.7);
        g.stroke({ width: 1.5, color: WATER_CREST, alpha: 0.75 * rise });
    }
}
