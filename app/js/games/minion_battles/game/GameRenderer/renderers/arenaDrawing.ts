/**
 * How an arena looks (`game/directors/closingArea`, `arenaFire`, `slowSection`): its cage of bars and lamps, the strip
 * of floor about to go, the shots its walls have announced, the slow slice of its floor and the tally plate.
 *
 * Pure drawing on a caller's Graphics, in world px. Nothing here clears the Graphics or reads game state: progress and
 * time come in as numbers, and scatter comes from fixed seeds. `ArenaRenderer` decides what is drawn when.
 */

import type { Graphics } from 'pixi.js';
import { clipToRect, rayThroughRect, strikeShapeOutline, type Point, type WorldRect } from '../../../abilities/strikeShapes';
import { CELL_SIZE } from '../../../terrain/TerrainGrid';
import { sliceMiddle, sliceShape, type AreaSections } from '../../arenas/areaSections';

// --- Colours -------------------------------------------------------------------

/** Lamps without a colour of their own, hot slits, and marks near a full tally. */
export const LAMP_AMBER = 0xffb44d;
/** Arrows, and floor that is about to go. */
const PALE_STEEL = 0xdbe4f0;
/** Darkness thrown over the bars. */
const LOB_VIOLET = 0xb18cff;
const LOB_BODY = 0x1b0f33;
const HOT_WHITE = 0xffecc4;
const SPARK = 0xffd9a0;
const DUST = 0xb5ada1;

const IRON_EDGE = 0x15171c;
const IRON_BAR = 0x6b717b;
const IRON_LIGHT = 0xaab2bf;
const IRON_RAIL = 0x3f444b;
const BEHIND_BARS = 0x08070b;
const CLOSED_SHADE = 0x0c0912;

const BOARD_EDGE = 0x1a100a;
const BOARD_WOOD = 0x4a3222;
const BOARD_GRAIN = 0x38251a;
const CHALK = 0xe6dfd0;

// --- Sizes (px) ------------------------------------------------------------------

/** How far the cage stands out from the floor's edge. */
const FRAME_PX = 22;
const BAR_EVERY_PX = CELL_SIZE / 3;
const BAR_WIDTH_PX = 4.6;
/** The bars run from their feet at the floor's edge up to the rail. */
const RAIL_FROM_PX = 15;
const POST_PX = 28;
/** Slits sit half a step either side of the middle of a side, then every step. */
const SLIT_EVERY_PX = CELL_SIZE * 2;
const SLIT_PLATE_PX = 20;
const LAMP_PX = 9;

const HATCH_EVERY_PX = 14;
/** An orb's height above its circle when it is announced. */
const ORB_FALL_PX = 270;

/** Tally marks stand in fives, the fifth struck through the four before it. */
const MARK_EVERY_PX = 15;
const MARK_GROUP = 5;
const MARK_GROUP_PX = MARK_EVERY_PX * 4 + 16;
const MARK_HALF_PX = 11;
const BOARD_PX = 40;
const BOARD_PAD_PX = 19;
const BOARD_LIFT_PX = 7;

// --- Small helpers -----------------------------------------------------------------

const TAU = Math.PI * 2;

function clamp01(v: number): number {
    return Math.max(0, Math.min(1, v));
}

function lerp(a: number, b: number, k: number): number {
    return a + (b - a) * k;
}

function mixColor(a: number, b: number, k: number): number {
    const channel = (shift: number): number => Math.round(lerp((a >> shift) & 0xff, (b >> shift) & 0xff, clamp01(k))) << shift;
    return channel(16) | channel(8) | channel(0);
}

/** A fixed "random" number in [0, 1) for a few small integers. */
function scatter(a: number, b = 0, c = 0): number {
    let h = (Math.imul(a + 1, 73856093) ^ Math.imul(b + 1, 19349663) ^ Math.imul(c + 1, 83492791)) >>> 0;
    h = Math.imul(h ^ (h >>> 13), 0x5bd1e995) >>> 0;
    return ((h ^ (h >>> 15)) >>> 0) / 0x100000000;
}

function trace(g: Graphics, points: readonly Point[]): boolean {
    if (points.length < 3) return false;
    g.poly(points as Point[], true);
    return true;
}

/** Dashes along a closed outline, running on round its corners. */
function traceDashed(g: Graphics, points: readonly Point[], dash: number, gap: number): void {
    let isDash = true;
    let left = dash;
    points.forEach((a, i) => {
        const b = points[(i + 1) % points.length]!;
        const len = Math.hypot(b.x - a.x, b.y - a.y);
        let at = 0;
        while (len - at > 1e-6) {
            const to = Math.min(len, at + left);
            if (isDash) {
                g.moveTo(lerp(a.x, b.x, at / len), lerp(a.y, b.y, at / len));
                g.lineTo(lerp(a.x, b.x, to / len), lerp(a.y, b.y, to / len));
            }
            left -= to - at;
            at = to;
            if (left > 1e-6) continue;
            isDash = !isDash;
            left = isDash ? dash : gap;
        }
    });
}

function rectOutline({ x, y, w, h }: WorldRect): Point[] {
    return [{ x, y }, { x: x + w, y }, { x: x + w, y: y + h }, { x, y: y + h }];
}

/** Everything of `outer` that is not in `inner`, as four strips. `inner` must lie inside `outer`. */
function stripsBetween(outer: WorldRect, inner: WorldRect): WorldRect[] {
    const top = inner.y - outer.y;
    const left = inner.x - outer.x;
    const right = outer.x + outer.w - inner.x - inner.w;
    const bottom = outer.y + outer.h - inner.y - inner.h;
    return [
        { x: outer.x, y: outer.y, w: outer.w, h: top },
        { x: outer.x, y: inner.y + inner.h, w: outer.w, h: bottom },
        { x: outer.x, y: inner.y, w: left, h: inner.h },
        { x: inner.x + inner.w, y: inner.y, w: right, h: inner.h },
    ].filter((r) => r.w > 0 && r.h > 0);
}

// --- The sides of the cage -----------------------------------------------------------

/** The way out from each side: top, right, bottom, left. */
const SIDES: readonly { nx: number; ny: number }[] = [
    { nx: 0, ny: -1 },
    { nx: 1, ny: 0 },
    { nx: 0, ny: 1 },
    { nx: -1, ny: 0 },
];

function halfLength(rect: WorldRect, side: number): number {
    return (SIDES[side]!.nx === 0 ? rect.w : rect.h) / 2;
}

/** The point `along` a side from its middle and `out` from the floor's edge (negative = on the floor). */
function onSide(rect: WorldRect, side: number, along: number, out: number): Point {
    const { nx, ny } = SIDES[side]!;
    return {
        x: rect.x + rect.w / 2 + nx * (rect.w / 2 + out) + (nx === 0 ? along : 0),
        y: rect.y + rect.h / 2 + ny * (rect.h / 2 + out) + (ny === 0 ? along : 0),
    };
}

/** A box on a side, between two distances along it and two outwards. */
function sideBox(g: Graphics, rect: WorldRect, side: number, along0: number, along1: number, out0: number, out1: number): void {
    const a = onSide(rect, side, along0, out0);
    const b = onSide(rect, side, along1, out1);
    g.rect(Math.min(a.x, b.x), Math.min(a.y, b.y), Math.abs(b.x - a.x), Math.abs(b.y - a.y));
}

/** The side a point is nearest to, and how far along it. */
function nearestSide(rect: WorldRect, at: Point): { side: number; along: number } {
    const gaps = [at.y - rect.y, rect.x + rect.w - at.x, rect.y + rect.h - at.y, at.x - rect.x];
    const side = gaps.indexOf(Math.min(...gaps));
    const along = SIDES[side]!.nx === 0 ? at.x - rect.x - rect.w / 2 : at.y - rect.y - rect.h / 2;
    return { side, along };
}

/** `step`, `-step`, `step * 2`, ... out to `reach`, starting `from` the middle. */
function spreadAlong(from: number, step: number, reach: number): number[] {
    const out: number[] = from === 0 ? [0] : [];
    for (let t = from === 0 ? step : from; t <= reach; t += step) out.push(t, -t);
    return out;
}

// --- The cage ------------------------------------------------------------------------

/** The floor already lost to the bars, darkened. */
export function drawClosedFloor(g: Graphics, startRect: WorldRect, rect: WorldRect): void {
    const strips = stripsBetween(startRect, rect);
    if (strips.length === 0) return;
    for (const { x, y, w, h } of strips) g.rect(x, y, w, h);
    g.fill({ color: CLOSED_SHADE, alpha: 0.74 });
}

/**
 * The cage round `rect`: upright bars leaning away from the middle as seen from above, a heavy rail along their tops,
 * slits and corner posts, with the dark behind them. `moving` (seconds the bars have been on the move) makes each side
 * judder on its own; leave it out while they rest.
 */
export function drawBars(g: Graphics, rect: WorldRect, moving?: number): void {
    const sides = SIDES.map((_, side) => {
        const beat = moving === undefined ? null : Math.floor(moving * 24);
        return { side, half: halfLength(rect, side), off: beat === null ? 0 : (scatter(side, beat) - 0.5) * 2.6 };
    });

    // The shadow the cage throws on the floor, then the dark behind the bars.
    for (const depth of [5, 10, 16]) {
        for (const { side, half } of sides) sideBox(g, rect, side, -half, half, -depth, 0);
        g.fill({ color: 0x000000, alpha: 0.13 });
    }
    for (const { side, half } of sides) sideBox(g, rect, side, -half, half, 0, FRAME_PX);
    g.fill({ color: BEHIND_BARS, alpha: 0.94 });

    const bars = sides.flatMap(({ side, half, off }) =>
        spreadAlong(0, BAR_EVERY_PX, half - POST_PX / 2).map((along) => ({ side, along, off })),
    );
    const w = BAR_WIDTH_PX / 2;
    for (const { side, along, off } of bars) sideBox(g, rect, side, along - w - 1, along + w + 1, off - 1, RAIL_FROM_PX + off);
    g.fill({ color: IRON_EDGE });
    for (const { side, along, off } of bars) sideBox(g, rect, side, along - w, along + w, off, RAIL_FROM_PX + off);
    g.fill({ color: IRON_BAR });
    for (const { side, along, off } of bars) sideBox(g, rect, side, along - w + 0.6, along - w + 2, off, RAIL_FROM_PX + off);
    g.fill({ color: IRON_LIGHT });

    // The sill at their feet and the rail along their tops, with a rivet on every other bar.
    for (const { side, half, off } of sides) {
        sideBox(g, rect, side, -half, half, off - 1, off + 1.5);
        sideBox(g, rect, side, -half, half, RAIL_FROM_PX + off - 1, FRAME_PX + off + 1);
    }
    g.fill({ color: IRON_EDGE });
    for (const { side, half, off } of sides) sideBox(g, rect, side, -half, half, RAIL_FROM_PX + off, FRAME_PX + off);
    g.fill({ color: IRON_RAIL });
    for (const { side, half, off } of sides) sideBox(g, rect, side, -half, half, RAIL_FROM_PX + off, RAIL_FROM_PX + off + 1.4);
    g.fill({ color: IRON_BAR });
    for (const { side, along, off } of bars) {
        if (Math.round(along / BAR_EVERY_PX) % 2 === 0) sideBox(g, rect, side, along - 1.4, along + 1.4, RAIL_FROM_PX + off + 2.6, RAIL_FROM_PX + off + 5.4);
    }
    g.fill({ color: IRON_LIGHT, alpha: 0.8 });

    drawSlitPlates(g, rect, sides);
    drawCornerPosts(g, rect);
}

function drawSlitPlates(g: Graphics, rect: WorldRect, sides: readonly { side: number; half: number; off: number }[]): void {
    const slits = sides.flatMap(({ side, half, off }) =>
        spreadAlong(SLIT_EVERY_PX / 2, SLIT_EVERY_PX, half - POST_PX).map((along) => ({ side, along, off })),
    );
    if (slits.length === 0) return;
    const w = SLIT_PLATE_PX / 2;
    for (const { side, along, off } of slits) sideBox(g, rect, side, along - w - 1, along + w + 1, off - 1, FRAME_PX + off + 1);
    g.fill({ color: IRON_EDGE });
    for (const { side, along, off } of slits) sideBox(g, rect, side, along - w, along + w, off, FRAME_PX + off);
    g.fill({ color: 0x545a63 });
    for (const { side, along, off } of slits) sideBox(g, rect, side, along - 2.2, along + 2.2, off + 1, FRAME_PX + off - 5);
    g.fill({ color: 0x050407 });
}

function drawCornerPosts(g: Graphics, rect: WorldRect): void {
    const mid = FRAME_PX / 2;
    const corners = rectOutline({ x: rect.x - mid, y: rect.y - mid, w: rect.w + mid * 2, h: rect.h + mid * 2 });
    const post = (size: number, color: number, shift = 0): void => {
        for (const { x, y } of corners) g.roundRect(x - size / 2 + shift, y - size / 2 + shift, size, size, 3);
        g.fill({ color });
    };
    post(POST_PX + 3, IRON_EDGE);
    post(POST_PX, 0x343941);
    post(POST_PX - 5, IRON_RAIL, -1);
}

/** Lit iron cages at `spots` (see `closingAreaLampSpots`), set back onto the bars. `time` keeps the flames alive. */
export function drawLamps(g: Graphics, rect: WorldRect, spots: readonly Point[], color: number, time: number): void {
    const cx = rect.x + rect.w / 2;
    const cy = rect.y + rect.h / 2;
    const back = (from: number, middle: number): number => (Math.abs(from - middle) < 1 ? 0 : Math.sign(from - middle) * (FRAME_PX / 2 + 1));
    spots.forEach((spot, i) => {
        const x = spot.x + back(spot.x, cx);
        const y = spot.y + back(spot.y, cy);
        const flame = 1 + 0.07 * Math.sin(time * 6.3 + i * 2.1) + 0.05 * Math.sin(time * 14.7 + i * 5.3);
        for (const [r, alpha] of [[46, 0.05], [30, 0.08], [19, 0.14]] as const) {
            g.circle(x, y, r * flame);
            g.fill({ color, alpha });
        }
        g.circle(x, y, LAMP_PX + 1.5);
        g.fill({ color: IRON_EDGE });
        g.circle(x, y, LAMP_PX - 0.5);
        g.fill({ color, alpha: 0.95 });
        g.circle(x, y, 4.2 * flame);
        g.fill({ color: HOT_WHITE });
        for (const a of [Math.PI / 4, (Math.PI * 3) / 4]) {
            const dx = Math.cos(a) * LAMP_PX;
            const dy = Math.sin(a) * LAMP_PX;
            g.moveTo(x - dx, y - dy);
            g.lineTo(x + dx, y + dy);
        }
        g.stroke({ color: IRON_EDGE, width: 1.6, alpha: 0.9 });
        g.circle(x, y, LAMP_PX);
        g.stroke({ color: IRON_BAR, width: 1.6 });
    });
}

// --- The bars on the move ----------------------------------------------------------------

/** The floor between the bars and where they will stop: hatched in pale iron, with a dashed line at the new edge. */
export function drawDoomedFloor(g: Graphics, rect: WorldRect, closingTo: WorldRect, fade: number): void {
    const strips = stripsBetween(rect, closingTo);
    if (strips.length === 0 || fade <= 0) return;
    for (const { x, y, w, h } of strips) g.rect(x, y, w, h);
    g.fill({ color: PALE_STEEL, alpha: 0.07 * fade });
    // Diagonals fixed to the ground (x + y is the same all along one), so they stand still as the bars eat them.
    for (const { x, y, w, h } of strips) {
        const last = x + y + w + h;
        for (let sum = Math.ceil((x + y) / HATCH_EVERY_PX) * HATCH_EVERY_PX; sum < last; sum += HATCH_EVERY_PX) {
            const x0 = Math.max(x, sum - y - h);
            const x1 = Math.min(x + w, sum - y);
            if (x1 <= x0) continue;
            g.moveTo(x0, sum - x0);
            g.lineTo(x1, sum - x1);
        }
    }
    g.stroke({ color: PALE_STEEL, width: 2, alpha: 0.3 * fade });
    traceDashed(g, rectOutline(closingTo), 12, 8);
    g.stroke({ color: PALE_STEEL, width: 2, alpha: 0.75 * fade });
}

const PUFF_SECONDS = 0.85;
const PUFF_EVERY_PX = 44;
const SPARK_SECONDS = 0.32;

function dustPuff(g: Graphics, rect: WorldRect, side: number, along: number, age: number, strength: number): void {
    const { x, y } = onSide(rect, side, along, -(2 + 17 * age));
    g.circle(x, y, 4 + 9 * age);
    g.fill({ color: DUST, alpha: 0.4 * (1 - age) * Math.min(1, age * 7) * strength });
}

/** Dust and sparks along the foot of moving bars. `moving` is how long they have been on the move, in seconds. */
export function drawGrindingDust(g: Graphics, rect: WorldRect, moving: number, strength = 1): void {
    if (strength <= 0) return;
    SIDES.forEach((_, side) => {
        const half = halfLength(rect, side);
        const puffs = Math.ceil((half * 2) / PUFF_EVERY_PX);
        for (let i = 0; i < puffs; i++) {
            const turns = moving / PUFF_SECONDS + scatter(side, i);
            const along = ((i + scatter(side, i, Math.floor(turns))) / puffs) * 2 - 1;
            dustPuff(g, rect, side, along * half, turns % 1, strength);
        }
        for (let i = 0; i < 4; i++) {
            const turns = moving / SPARK_SECONDS + scatter(side, i, 7);
            const burst = Math.floor(turns);
            const age = turns % 1;
            const along = (scatter(side, i, burst + 100) * 2 - 1) * half;
            const drift = (scatter(side, i, burst + 200) * 2 - 1) * 20;
            for (let s = 0; s < 3; s++) {
                const fan = drift + (s - 1) * 9;
                const from = onSide(rect, side, along + fan * age, -(1 + 15 * age));
                const to = onSide(rect, side, along + fan * (age + 0.25), -(1 + 15 * (age + 0.25)));
                g.moveTo(from.x, from.y);
                g.lineTo(to.x, to.y);
            }
            g.stroke({ color: SPARK, width: 1.4, alpha: (1 - age) * strength });
        }
    });
}

export const SETTLE_DUST_SECONDS = 0.6;

/** The bars drop home: one roll of dust all the way round, `age` seconds ago. */
export function drawSettleDust(g: Graphics, rect: WorldRect, age: number): void {
    const k = age / SETTLE_DUST_SECONDS;
    if (k < 0 || k >= 1) return;
    SIDES.forEach((_, side) => {
        const half = halfLength(rect, side);
        const puffs = Math.ceil((half * 2) / (PUFF_EVERY_PX / 2));
        for (let i = 0; i < puffs; i++) {
            dustPuff(g, rect, side, (((i + scatter(side, i, 3)) / puffs) * 2 - 1) * half, k, 0.9);
        }
    });
}

// --- Announced shots ------------------------------------------------------------------------

/** The way an arrow will fly: a broad pale haze that draws together into one sharp line by the time it fires. */
export function drawArrowLine(g: Graphics, from: Point, angle: number, length: number, progress: number): void {
    const k = clamp01(progress);
    const to = { x: from.x + Math.cos(angle) * length, y: from.y + Math.sin(angle) * length };
    const line = (width: number, alpha: number): void => {
        g.moveTo(from.x, from.y);
        g.lineTo(to.x, to.y);
        g.stroke({ color: PALE_STEEL, width, alpha });
    };
    line(lerp(13, 3.5, k), lerp(0.06, 0.2, k));
    line(1.5, 0.16 + 0.74 * k * k);
}

/** The bars an announced arrow comes through, glowing, with its head pushed out between them. */
export function drawHotSlit(g: Graphics, rect: WorldRect, from: Point, angle: number, progress: number): void {
    const k = clamp01(progress);
    const { side, along } = nearestSide(rect, from);
    const mouth = onSide(rect, side, along, FRAME_PX * 0.3);
    g.circle(mouth.x, mouth.y, 9 + 9 * k);
    g.fill({ color: LAMP_AMBER, alpha: 0.12 + 0.2 * k });
    sideBox(g, rect, side, along - 4.2, along + 4.2, 0, RAIL_FROM_PX);
    g.fill({ color: mixColor(LAMP_AMBER, HOT_WHITE, k), alpha: 0.4 + 0.6 * k });

    const dx = Math.cos(angle);
    const dy = Math.sin(angle);
    const tip = { x: from.x + dx * lerp(-4, 9, k), y: from.y + dy * lerp(-4, 9, k) };
    const head = [
        tip,
        { x: tip.x - dx * 10 - dy * 4.5, y: tip.y - dy * 10 + dx * 4.5 },
        { x: tip.x - dx * 7, y: tip.y - dy * 7 },
        { x: tip.x - dx * 10 + dy * 4.5, y: tip.y - dy * 10 - dx * 4.5 },
    ];
    trace(g, head);
    g.fill({ color: PALE_STEEL, alpha: 0.5 + 0.5 * k });
    trace(g, head);
    g.stroke({ color: IRON_EDGE, width: 1, alpha: 0.5 + 0.5 * k });
}

function circleOutline({ x, y }: Point, r: number, clip?: WorldRect): Point[] {
    const points = Array.from({ length: 48 }, (_, i) => ({ x: x + Math.cos((i * TAU) / 48) * r, y: y + Math.sin((i * TAU) / 48) * r }));
    return clip ? clipToRect(points, clip) : points;
}

/** A lob's circle filling to its edge, and the shadow of the orb coming down on it. */
export function drawLobCircle(g: Graphics, spot: Point & { r: number }, progress: number, clip?: WorldRect): void {
    const k = clamp01(progress);
    const edge = circleOutline(spot, spot.r, clip);
    if (trace(g, edge)) g.fill({ color: LOB_VIOLET, alpha: 0.14 });
    if (k > 0 && trace(g, circleOutline(spot, spot.r * k, clip))) g.fill({ color: LOB_VIOLET, alpha: 0.18 + 0.14 * k });
    if (trace(g, edge)) g.stroke({ color: LOB_VIOLET, width: 2, alpha: 0.5 + 0.45 * k });
    g.ellipse(spot.x, spot.y, lerp(5, 16, k), lerp(3.5, 11, k));
    g.fill({ color: 0x000000, alpha: 0.12 + 0.45 * k });
}

/** The orb of darkness on its way down to `spot`: it swells as it nears the ground. Drawn above units. */
export function drawFallingOrb(g: Graphics, spot: Point, progress: number): void {
    const k = clamp01(progress);
    const lean = (scatter(Math.round(spot.x), Math.round(spot.y)) - 0.5) * 0.8;
    const at = (p: number): Point & { r: number } => {
        const high = (1 - Math.pow(clamp01(p), 1.7)) * ORB_FALL_PX;
        return { x: spot.x + lean * high, y: spot.y - high, r: lerp(5, 13, clamp01(p)) };
    };
    const seen = Math.min(1, k * 6);
    for (const [behind, alpha] of [[0.14, 0.12], [0.09, 0.2], [0.045, 0.32]] as const) {
        if (k <= behind) continue;
        const t = at(k - behind);
        g.circle(t.x, t.y, t.r * 0.8);
        g.fill({ color: LOB_VIOLET, alpha: alpha * seen });
    }
    const orb = at(k);
    g.circle(orb.x, orb.y, orb.r + 5);
    g.fill({ color: LOB_VIOLET, alpha: 0.22 * seen });
    g.circle(orb.x, orb.y, orb.r);
    g.fill({ color: LOB_BODY, alpha: seen });
    g.circle(orb.x, orb.y, orb.r);
    g.stroke({ color: LOB_VIOLET, width: 2.5, alpha: seen });
    g.circle(orb.x - orb.r * 0.35, orb.y - orb.r * 0.35, orb.r * 0.22);
    g.fill({ color: 0xe6d8ff, alpha: 0.8 * seen });
}

// --- The slow slice -----------------------------------------------------------------------------

/** Far enough from the middle to pass the corners; the drawing is trimmed to the floor. */
function reachOf(rect: WorldRect): number {
    return Math.hypot(rect.w, rect.h);
}

/** Where time crawls: a faint wedge of the floor. */
export function drawSlowSlice(
    g: Graphics,
    sections: AreaSections,
    centre: Point,
    slice: number,
    rect: WorldRect,
    color: number,
): void {
    const outline = clipToRect(strikeShapeOutline(sliceShape(sections, centre, slice, 0, reachOf(rect))), rect);
    if (!trace(g, outline)) return;
    g.fill({ color, alpha: 0.17 });
    trace(g, outline);
    g.stroke({ color, width: 2, alpha: 0.4, alignment: 1 });
}

/** The slice that will be slow next: a dashed edge, and a sweep that has covered it by the time it changes. */
export function drawSlowWarning(
    g: Graphics,
    sections: AreaSections,
    centre: Point,
    slice: number,
    rect: WorldRect,
    color: number,
    progress: number,
): void {
    const k = clamp01(progress);
    const whole = sliceShape(sections, centre, slice, 0, reachOf(rect));
    const swept = { ...whole, to: lerp(whole.from, whole.to, k) };
    if (k > 0 && trace(g, clipToRect(strikeShapeOutline(swept), rect))) g.fill({ color, alpha: 0.17 });
    traceDashed(g, clipToRect(strikeShapeOutline(whole), rect), 14, 10);
    g.stroke({ color, width: 3, alpha: 0.55 + 0.4 * k });
    const dx = Math.cos(swept.to);
    const dy = Math.sin(swept.to);
    const edge = rayThroughRect(rect, centre, dx, dy);
    if (!edge) return;
    g.moveTo(centre.x, centre.y);
    g.lineTo(centre.x + dx * edge.exit, centre.y + dy * edge.exit);
    g.stroke({ color, width: 3, alpha: 0.9 });
}

const MOTE_COUNT = 26;
const MOTE_SECONDS = 4;
const MOTE_RISE_PX = 26;

/** The clock lying in the slow slice and the motes hanging over it. `time` is already slowed to the slice's pace. */
export function drawSlowClock(
    g: Graphics,
    sections: AreaSections,
    centre: Point,
    slice: number,
    rect: WorldRect,
    color: number,
    time: number,
): void {
    const half = Math.min(rect.w, rect.h) / 2;
    const middle = sliceMiddle(sections, slice);
    const x = centre.x + Math.cos(middle) * half * 0.62;
    const y = centre.y + Math.sin(middle) * half * 0.62;
    const size = Math.min(54, half * 0.2);

    g.circle(x, y, size);
    g.fill({ color, alpha: 0.12 });
    g.circle(x, y, size);
    g.stroke({ color, width: 2.5, alpha: 0.6 });
    for (let hour = 0; hour < 12; hour++) {
        const a = (hour * TAU) / 12;
        const inner = size * (hour % 3 === 0 ? 0.74 : 0.84);
        g.moveTo(x + Math.cos(a) * inner, y + Math.sin(a) * inner);
        g.lineTo(x + Math.cos(a) * size * 0.93, y + Math.sin(a) * size * 0.93);
    }
    g.stroke({ color, width: 2, alpha: 0.65 });
    const hand = (angle: number, length: number, width: number): void => {
        g.moveTo(x - Math.cos(angle) * size * 0.12, y - Math.sin(angle) * size * 0.12);
        g.lineTo(x + Math.cos(angle) * size * length, y + Math.sin(angle) * size * length);
        g.stroke({ color: mixColor(color, 0xffffff, 0.35), width, alpha: 0.85, cap: 'round' });
    };
    const turn = time * 1.2 - Math.PI / 2;
    hand(turn, 0.72, 2.5);
    hand(turn / 12, 0.46, 4);
    g.circle(x, y, 3);
    g.fill({ color: 0xffffff, alpha: 0.8 });

    const width = TAU / sections.slices;
    const from = sections.turn + slice * width;
    for (let i = 0; i < MOTE_COUNT; i++) {
        const turns = time / MOTE_SECONDS + scatter(i, 11);
        const life = Math.floor(turns);
        const age = turns % 1;
        const a = from + (0.06 + 0.88 * scatter(i, life, 1)) * width;
        const r = half * 1.3 * Math.sqrt(0.04 + 0.96 * scatter(i, life, 2));
        const mx = centre.x + Math.cos(a) * r + Math.sin(age * TAU + i) * 4;
        const my = centre.y + Math.sin(a) * r - MOTE_RISE_PX * age;
        if (mx < rect.x + 8 || my < rect.y + 8 || mx > rect.x + rect.w - 8 || my > rect.y + rect.h - 8) continue;
        g.circle(mx, my, 1.4 + 1.2 * scatter(i, 5));
        g.fill({ color: mixColor(color, 0xffffff, 0.45), alpha: 0.6 * Math.sin(age * Math.PI) });
    }
}

// --- The tally plate --------------------------------------------------------------------------------

export interface TallyPlateLook {
    /** Marks that fill it. */
    full: number;
    marks: number;
    /** Seconds since the newest mark was made: it is scratched in, not just there. */
    newestAge: number;
    /** Seconds since it was full and got wiped, while it is still being paid for; else null. */
    paidFor: number | null;
    /** Keeps a nearly full plate glowing. */
    time: number;
}

const SCRATCH_SECONDS = 0.35;
const WIPE_SECONDS = 1.1;

/** Does the plate move by itself right now, or can the last drawing stay? */
export function isTallyPlateAlive(look: TallyPlateLook): boolean {
    return look.paidFor !== null || (look.marks > 0 && (look.newestAge < SCRATCH_SECONDS * 2 || look.marks >= look.full - 1));
}

/** The middle of the plate: hung on the wall over the right half of the top bars, clear of the lamp in the middle. */
export function tallyPlateSpot(rect: WorldRect): Point {
    return { x: rect.x + rect.w * 0.75, y: rect.y - FRAME_PX - BOARD_LIFT_PX - BOARD_PX / 2 };
}

/** The two ends of mark `i` round the plate's middle. Every fifth strikes through the four before it. */
function tallyMark(i: number, left: number): [Point, Point] {
    const x = left + Math.floor(i / MARK_GROUP) * MARK_GROUP_PX;
    const within = i % MARK_GROUP;
    if (within === MARK_GROUP - 1) {
        return [{ x: x - 7, y: MARK_HALF_PX * 0.75 }, { x: x + MARK_EVERY_PX * 3 + 7, y: -MARK_HALF_PX * 0.75 }];
    }
    const lean = (scatter(i, 21) - 0.5) * 3;
    return [{ x: x + within * MARK_EVERY_PX - lean, y: -MARK_HALF_PX }, { x: x + within * MARK_EVERY_PX + lean, y: MARK_HALF_PX }];
}

/** A wooden board with a slot for every mark, round (0, 0). Marks glow hotter towards full; a full one burns off. */
export function drawTallyPlate(g: Graphics, look: TallyPlateLook): void {
    const { full, marks, newestAge, paidFor, time } = look;
    const slots = Array.from({ length: full }, (_, i) => i);
    const groups = Math.ceil(full / MARK_GROUP);
    const inLast = Math.min(MARK_GROUP - 1, full - (groups - 1) * MARK_GROUP);
    const span = (groups - 1) * MARK_GROUP_PX + (inLast - 1) * MARK_EVERY_PX;
    const left = -span / 2;
    const w = span + BOARD_PAD_PX * 2;
    const h = BOARD_PX;
    const wiped = paidFor === null ? 0 : clamp01(1 - paidFor / WIPE_SECONDS);
    const owed = paidFor === null ? 0 : 0.5 + 0.5 * Math.cos(paidFor * 11);
    const heat = Math.pow(clamp01((marks - 1) / Math.max(1, full - 1)), 1.6);
    const pulse = marks >= full - 1 ? 0.75 + 0.25 * Math.sin(time * 5) : 1;

    if (paidFor !== null) {
        for (const grow of [10, 5]) {
            g.roundRect(-w / 2 - grow, -h / 2 - grow, w + grow * 2, h + grow * 2, 4 + grow);
            g.fill({ color: LAMP_AMBER, alpha: 0.1 + 0.22 * wiped + 0.1 * owed });
        }
    }
    // Hooks down to the rail, then the board: three planks and a nail in each corner.
    for (const side of [-1, 1]) g.rect(side * (w / 2 - 12) - 1.5, h / 2 - 2, 3, BOARD_LIFT_PX + 5);
    g.fill({ color: IRON_BAR });
    g.roundRect(-w / 2 - 2, -h / 2 - 2, w + 4, h + 4, 4);
    g.fill({ color: BOARD_EDGE });
    g.roundRect(-w / 2, -h / 2, w, h, 3);
    g.fill({ color: BOARD_WOOD });
    for (const y of [-h / 6, h / 6]) g.rect(-w / 2, y - 0.75, w, 1.5);
    for (let i = 0; i < 5; i++) {
        g.rect(-w / 2 + 5 + scatter(i, 31) * (w - 40), -h / 2 + 4 + (i * (h - 8)) / 4, 14 + 16 * scatter(i, 32), 1);
    }
    g.fill({ color: BOARD_GRAIN });
    for (const sx of [-1, 1]) for (const sy of [-1, 1]) g.circle(sx * (w / 2 - 4.5), sy * (h / 2 - 4.5), 1.6);
    g.fill({ color: IRON_LIGHT });
    if (paidFor !== null) {
        g.roundRect(-w / 2, -h / 2, w, h, 3);
        g.fill({ color: HOT_WHITE, alpha: 0.75 * wiped * wiped });
        g.roundRect(-w / 2 - 1, -h / 2 - 1, w + 2, h + 2, 4);
        g.stroke({ color: LAMP_AMBER, width: 2.5, alpha: 0.45 + 0.55 * Math.max(wiped, owed) });
    }

    const scratch = (i: number, part: number, width: number, color: number, alpha: number): void => {
        const [a, b] = tallyMark(i, left);
        g.moveTo(a.x, a.y);
        g.lineTo(lerp(a.x, b.x, part), lerp(a.y, b.y, part));
        g.stroke({ color, width, alpha, cap: 'round' });
    };
    for (const i of slots) scratch(i, 1, 2.5, BOARD_EDGE, 0.75);
    if (wiped > 0) {
        for (const i of slots) scratch(i, 1, 9, LAMP_AMBER, 0.35 * wiped);
        for (const i of slots) scratch(i, 1, 4, HOT_WHITE, wiped);
    }
    const color = heat < 0.5 ? mixColor(CHALK, LAMP_AMBER, heat * 2) : mixColor(LAMP_AMBER, HOT_WHITE, heat * 1.4 - 0.7);
    const shown = Math.min(marks, full);
    for (let i = 0; i < shown; i++) {
        const isNewest = i === shown - 1;
        const part = isNewest ? clamp01(newestAge / SCRATCH_SECONDS) : 1;
        if (part <= 0) continue;
        if (heat > 0) scratch(i, part, 8, LAMP_AMBER, 0.38 * heat * pulse);
        scratch(i, part, 3.2, color, 1);
        const glint = isNewest ? 1 - clamp01(newestAge / (SCRATCH_SECONDS * 2)) : 0;
        if (glint <= 0) continue;
        const [a, b] = tallyMark(i, left);
        g.circle(lerp(a.x, b.x, part), lerp(a.y, b.y, part), 2 + 5 * glint);
        g.fill({ color: HOT_WHITE, alpha: 0.7 * glint });
    }
}
