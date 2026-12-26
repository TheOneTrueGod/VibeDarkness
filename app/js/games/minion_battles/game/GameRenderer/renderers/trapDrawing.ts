/**
 * How a map's traps look (`game/directors/wallTraps`, `floorTriggers`, the stirring holes of `packs`): arrow slits and
 * their announced arrows, floor plates, iron rings and holes with something coming out of them.
 *
 * Pure drawing on a caller's Graphics, in world px. Nothing here clears the Graphics or reads game state: progress and
 * time come in as numbers, and scatter comes from fixed seeds. `TrapRenderer` decides what is drawn when.
 */

import type { Graphics } from 'pixi.js';
import type { Point, WorldRect } from '../../../abilities/strikeShapes';
import { CELL_SIZE } from '../../../terrain/TerrainGrid';
import type { SlitFacing } from '../../directors/wallTraps/wallTrapsDirector';
import { drawArrowLine, drawHotSlit, LAMP_AMBER } from './arenaDrawing';

const SLOT_DARK = 0x050407;
const SLOT_STONE = 0x8d8578;
const SLOT_STONE_EDGE = 0x2a2620;

const PLATE_TOP = 0xb9b3a2;
const PLATE_LIGHT = 0xd8d3c4;
const PLATE_SIDE = 0x6d675b;
const PLATE_SUNK = 0x494439;
const PLATE_SOCKET = 0x14110d;
const PLATE_SCRUB = 0x8f897a;

const IRON_DARK = 0x191b20;
const IRON = 0x767d89;
const IRON_LIGHT = 0xb9c1ce;
const SHADOW = 0x000000;

const HOLE_DARK = 0x0a0807;
const EYE = 0xff8a4d;
const DUST = 0xb5ada1;

/** Stirring holes: the most pairs of eyes, and dust puffs, one shows. */
const EYE_PAIRS = 4;
const DUST_PUFFS = 9;

const TAU = Math.PI * 2;

const clamp01 = (v: number): number => Math.max(0, Math.min(1, v));
const lerp = (a: number, b: number, k: number): number => a + (b - a) * k;

/** A fixed "random" number in [0, 1) for a few small integers. */
function scatter(a: number, b = 0, c = 0): number {
    let h = (Math.imul(a + 1, 73856093) ^ Math.imul(b + 1, 19349663) ^ Math.imul(c + 1, 83492791)) >>> 0;
    h = Math.imul(h ^ (h >>> 13), 0x5bd1e995) >>> 0;
    return ((h ^ (h >>> 15)) >>> 0) / 0x100000000;
}

// --- Arrow slits -----------------------------------------------------------------

/** The way out of the wall, and along its face. */
const OUT: Record<SlitFacing, { x: number; y: number }> = {
    north: { x: 0, y: -1 },
    east: { x: 1, y: 0 },
    south: { x: 0, y: 1 },
    west: { x: -1, y: 0 },
};

/** A dark slot cut into the face of wall cell (`col`, `row`) between two pale stones, on the side it shoots. */
export function drawSlit(g: Graphics, col: number, row: number, facing: SlitFacing): void {
    const out = OUT[facing];
    const mid = { x: (col + 0.5) * CELL_SIZE, y: (row + 0.5) * CELL_SIZE };
    /** `depth` px into the wall from its face, `along` px along it. */
    const at = (depth: number, along: number): [number, number] => [
        mid.x + out.x * (CELL_SIZE / 2 - depth) - out.y * along,
        mid.y + out.y * (CELL_SIZE / 2 - depth) + out.x * along,
    ];
    for (const side of [-1, 1]) {
        const stone = [...at(0, side * 4), ...at(0, side * 14), ...at(9, side * 13), ...at(12, side * 5)];
        g.poly(stone, true);
        g.fill({ color: SLOT_STONE });
        g.poly(stone, true);
        g.stroke({ color: SLOT_STONE_EDGE, width: 1 });
    }
    // Splayed: wide inside the wall, narrow where the arrow comes out.
    g.poly([...at(0, -3), ...at(0, 3), ...at(14, 6), ...at(14, -6)], true);
    g.fill({ color: SLOT_DARK });
}

/** The mouth of an announced slit, and where its arrow is going. */
export interface SlitShotLook {
    x: number;
    y: number;
    /** Radians, the way it flies. */
    angle: number;
    length: number;
    /** 0 announced, 1 about to fire. */
    progress: number;
}

/**
 * The line of an announced arrow: as the yard's, with a bright clock running down it that reaches the far end as the
 * arrow leaves. Only `moveTo`, `lineTo` and `stroke` are used, so it can be drawn clipped to the light.
 */
export function drawSlitLine(g: Graphics, { x, y, angle, length, progress }: SlitShotLook): void {
    const k = clamp01(progress);
    drawArrowLine(g, { x, y }, angle, length, k);
    const dx = Math.cos(angle);
    const dy = Math.sin(angle);
    const front = { x: x + dx * length * k, y: y + dy * length * k };
    g.moveTo(x, y);
    g.lineTo(front.x, front.y);
    g.stroke({ color: LAMP_AMBER, width: 3, alpha: 0.25 + 0.45 * k });
    for (const [px, py] of [
        [front.x, front.y],
        [x + dx * length, y + dy * length],
    ] as const) {
        g.moveTo(px - dy * 6, py + dx * 6);
        g.lineTo(px + dy * 6, py - dx * 6);
        g.stroke({ color: LAMP_AMBER, width: 2, alpha: 0.5 + 0.4 * k });
    }
}

/** The announced slit itself, glowing with its arrow's head coming out. */
export function drawSlitGlow(g: Graphics, { x, y, angle, progress }: SlitShotLook): void {
    // The floor cell in front of it: its side nearest the mouth is the slit's wall.
    const cx = x + (Math.cos(angle) * CELL_SIZE) / 2;
    const cy = y + (Math.sin(angle) * CELL_SIZE) / 2;
    const front = { x: cx - CELL_SIZE / 2, y: cy - CELL_SIZE / 2, w: CELL_SIZE, h: CELL_SIZE };
    drawHotSlit(g, front, { x, y }, angle, progress);
}

// --- Floor plates ------------------------------------------------------------------

/** A scrubbed stone standing a little proud of the floor over `rect`. `sunk` 1: pressed down into its socket. */
export function drawPlate(g: Graphics, { x, y, w, h }: WorldRect, sunk: number): void {
    const k = clamp01(sunk);
    const inset = 4;
    g.roundRect(x + inset - 1, y + inset - 1, w - inset * 2 + 2, h - inset * 2 + 2, 4);
    g.fill({ color: PLATE_SOCKET, alpha: lerp(0.35, 1, k) });

    const shrink = 2.5 * k;
    const lift = lerp(3, 0, k);
    const left = x + inset + shrink;
    const top = y + inset + shrink - lift;
    const width = w - (inset + shrink) * 2;
    const height = h - (inset + shrink) * 2;
    if (lift > 0) {
        g.roundRect(left, top + lift, width, height, 3);
        g.fill({ color: PLATE_SIDE });
    }
    g.roundRect(left, top, width, height, 3);
    g.fill({ color: k > 0.5 ? PLATE_SUNK : PLATE_TOP });
    // Lit edge along the top and left, only while it stands proud.
    g.moveTo(left + 2, top + height - 3);
    g.lineTo(left + 2, top + 2);
    g.lineTo(left + width - 3, top + 2);
    g.stroke({ color: PLATE_LIGHT, width: 1.5, alpha: 1 - k });
    // Scrubbed: a few short strokes.
    for (let i = 0; i < 6; i++) {
        const sx = left + 5 + scatter(i, 1) * Math.max(0, width - 16);
        const sy = top + 6 + scatter(i, 2) * Math.max(0, height - 11);
        g.moveTo(sx, sy);
        g.lineTo(sx + 6, sy - 2);
    }
    g.stroke({ color: PLATE_SCRUB, width: 1, alpha: 0.55 * (1 - k * 0.6) });
}

// --- Iron rings ----------------------------------------------------------------------

/** A link of the ring's short chain, from above. */
function link(g: Graphics, x: number, y: number, flat: boolean): void {
    g.ellipse(x, y, flat ? 4.2 : 2.2, flat ? 2.6 : 4.2);
    g.stroke({ color: IRON_DARK, width: 3 });
    g.ellipse(x, y, flat ? 4.2 : 2.2, flat ? 2.6 : 4.2);
    g.stroke({ color: IRON, width: 1.4 });
}

function ring(g: Graphics, x: number, y: number, rx: number, ry: number): void {
    g.ellipse(x, y, rx, ry);
    g.stroke({ color: IRON_DARK, width: 5 });
    g.ellipse(x, y, rx, ry);
    g.stroke({ color: IRON, width: 2.8 });
    g.ellipse(x - 0.6, y - 0.8, rx, ry);
    g.stroke({ color: IRON_LIGHT, width: 0.9, alpha: 0.8 });
}

/** The iron ring in the middle of `rect`: lying flat with its links, or (spent) standing up. */
export function drawRing(g: Graphics, { x, y, w, h }: WorldRect, standing: boolean): void {
    const cx = x + w / 2;
    const cy = y + h / 2;
    // The staple it is held by.
    const staple = { x: cx - 7, y: standing ? cy + 4 : cy };
    if (standing) {
        g.ellipse(cx + 4, cy + 7, 12, 3.5);
        g.fill({ color: SHADOW, alpha: 0.45 });
        for (let i = 0; i < 3; i++) link(g, cx + 6 + i * 5, cy + 6 + (i % 2), i % 2 === 0);
        ring(g, cx, cy - 4, 5.5, 11.5);
    } else {
        ring(g, cx - 1, cy, 11, 11);
        for (let i = 0; i < 3; i++) link(g, cx + 12 + i * 5.5, cy + 3 + i * 2.5, i % 2 === 0);
    }
    g.rect(staple.x - 6, staple.y - 3.5, 7, 7);
    g.fill({ color: IRON_DARK });
    g.circle(staple.x - 2.5, staple.y, 1.6);
    g.fill({ color: IRON_LIGHT });
}

// --- Stirring holes ------------------------------------------------------------------

/**
 * Something on its way out of the cell round `at`: a patch of dark that grows, more and more pairs of small eyes
 * blinking in it, and dust shaken up round it. `progress` 1 is when they come out; `time` (seconds) drives the blinks.
 */
export function drawStirringHole(g: Graphics, at: Point, progress: number, time: number): void {
    const k = clamp01(progress);
    const radius = lerp(11, 19, k);
    g.ellipse(at.x, at.y, radius * 1.15, radius);
    g.fill({ color: HOLE_DARK, alpha: 0.35 + 0.3 * k });
    g.ellipse(at.x, at.y, radius * 0.8, radius * 0.68);
    g.fill({ color: HOLE_DARK, alpha: 0.5 + 0.35 * k });

    for (let i = 0; i < DUST_PUFFS; i++) {
        const age = (time * (1.1 + scatter(i, 5)) + scatter(i, 6)) % 1;
        const angle = (i / DUST_PUFFS) * TAU + scatter(i, 7);
        const out = radius * (0.9 + 0.55 * age);
        const jitter = Math.sin(time * 37 + i * 3) * 1.4 * k;
        g.circle(at.x + Math.cos(angle) * out + jitter, at.y + Math.sin(angle) * out * 0.85, 1.5 + 3.5 * age * k);
        g.fill({ color: DUST, alpha: (0.2 + 0.3 * k) * (1 - age) });
    }

    const pairs = Math.min(EYE_PAIRS, 1 + Math.floor(k * EYE_PAIRS));
    const spots = [
        { x: -5, y: -3 },
        { x: 7, y: 3 },
        { x: -8, y: 7 },
        { x: 6, y: -9 },
    ];
    for (let i = 0; i < pairs; i++) {
        // Each pair is shut for a moment on its own beat.
        if ((time * (0.7 + 0.5 * scatter(i, 9)) + scatter(i, 10)) % 1 > 0.85) continue;
        const spot = spots[i]!;
        const x = at.x + spot.x * (0.7 + 0.4 * k);
        const y = at.y + spot.y * (0.7 + 0.4 * k);
        for (const dx of [-2.6, 2.6]) {
            g.circle(x + dx, y, 3);
            g.fill({ color: EYE, alpha: 0.22 });
            g.circle(x + dx, y, 1.3 + 0.4 * k);
            g.fill({ color: EYE });
        }
    }
}
