/**
 * How a gate looks (`game/directors/gate/gateDirector.ts`): iron bars, a portcullis or a planked door across a
 * doorway, with the dark stone of its threshold under it while its cells are blocked.
 *
 * Pure drawing on a caller's Graphics, in world px, seen from above. Nothing here clears the Graphics or reads game
 * state: it all comes from the gate's `area`, `look` and `openness`. Muted iron, wood and stone; red is for attacks.
 */

import type { Graphics } from 'pixi.js';
import { CELL_SIZE } from '../../../terrain/TerrainGrid';
import type { CellArea, GateLook } from '../../directors/gate/gateDirector';

/** Which way the line of the gate runs on the map. */
export type GateAxis = 'horizontal' | 'vertical';

export interface GateDrawing {
    area: CellArea;
    look: GateLook;
    /** 0 shut, 1 open. */
    openness: number;
    /** For a square area, which the shape alone cannot tell. Default: along the longer side, else horizontal. */
    axis?: GateAxis;
}

export function gateAxis({ cols, rows }: CellArea): GateAxis {
    return rows > cols ? 'vertical' : 'horizontal';
}

// --- Colours -------------------------------------------------------------------

const THRESHOLD = 0x2b2927;
const THRESHOLD_SLAB = 0x34312e;
const THRESHOLD_JOINT = 0x171614;
const GROOVE = 0x100f0e;

const IRON_EDGE = 0x15171c;
const IRON_BAR = 0x6b717b;
const IRON_LIGHT = 0xaab2bf;
const IRON_RAIL = 0x3f444b;
const IRON_POST = 0x343941;

const WOOD = 0x644630;
const WOOD_LIGHT = 0x76563c;
const WOOD_JOINT = 0x241912;

// --- Sizes (px) ------------------------------------------------------------------

/** The jamb post at each end of the doorway: what is left to see of a gate that is all the way open. */
const POST_ALONG = 7;
const POST_ACROSS = 24;
/** How much of each sliding leaf stays out of the wall past its post. */
const STUB_PX = 4;
const BAR_EVERY_PX = CELL_SIZE / 4;
const BAR_WIDTH_PX = 4.6;
/** The bars run from their sill (towards the camera, +across) up to the rail (-across). */
const BAR_FOOT = 9;
const BAR_TOP = -8;
const RAIL_PX = 6;
const DOOR_HALF = 13;
const PLANK_PX = 10;

/** A box given along the gate's line (from the area's start) and across it (from its middle). */
type Box = (along0: number, along1: number, across0: number, across1: number) => void;

interface Frame {
    length: number;
    /** Half the doorway's depth. */
    halfDepth: number;
    box: Box;
    /** A dot at a point given the same way. */
    dot: (along: number, across: number, radius: number) => void;
}

function frameOf(g: Graphics, area: CellArea, axis: GateAxis): Frame {
    const x = area.col * CELL_SIZE;
    const y = area.row * CELL_SIZE;
    const w = area.cols * CELL_SIZE;
    const h = area.rows * CELL_SIZE;
    const flat = axis === 'horizontal';
    const midX = x + w / 2;
    const midY = y + h / 2;
    return {
        length: flat ? w : h,
        halfDepth: (flat ? h : w) / 2,
        box: (a0, a1, c0, c1) => {
            if (a1 <= a0 || c1 <= c0) return;
            if (flat) g.rect(x + a0, midY + c0, a1 - a0, c1 - c0);
            else g.rect(midX + c0, y + a0, c1 - c0, a1 - a0);
        },
        dot: (along, across, radius) => {
            if (flat) g.circle(x + along, midY + across, radius);
            else g.circle(midX + across, y + along, radius);
        },
    };
}

/** Draw one gate as it stands. */
export function drawGate(g: Graphics, { area, look, openness, axis = gateAxis(area) }: GateDrawing): void {
    const open = Math.max(0, Math.min(1, openness));
    const frame = frameOf(g, area, axis);
    // Its cells are sealed until it is all the way open: the sealed floor's violet must not show.
    if (open < 1) drawThreshold(g, frame);
    else drawTrack(g, frame);
    if (look === 'portcullis') drawPortcullis(g, frame, open);
    else drawLeaves(g, frame, look, open);
    drawPosts(g, frame, look);
}

/** The dark stone of the doorway: worn slabs, jointed, with the slot the gate runs in. */
function drawThreshold(g: Graphics, { length, halfDepth, box }: Frame): void {
    box(0, length, -halfDepth, halfDepth);
    g.fill({ color: THRESHOLD });
    const slabs = Math.max(2, Math.round(length / (CELL_SIZE * 0.75)));
    const slab = length / slabs;
    for (let i = 0; i < slabs; i++) {
        // Alternate sides, so the slabs do not read as one stripe.
        const near = i % 2 === 0;
        box(i * slab + 1.5, (i + 1) * slab - 1.5, near ? -halfDepth + 1.5 : 3, near ? -3 : halfDepth - 1.5);
    }
    g.fill({ color: THRESHOLD_SLAB });
    for (let i = 1; i < slabs; i++) box(i * slab - 0.75, i * slab + 0.75, -halfDepth, halfDepth);
    box(0, length, -halfDepth, -halfDepth + 1.5);
    box(0, length, halfDepth - 1.5, halfDepth);
    g.fill({ color: THRESHOLD_JOINT });
    box(0, length, -2, 2);
    g.fill({ color: GROOVE });
}

/** Open: the floor is back, with only the worn slot the gate left in it. */
function drawTrack(g: Graphics, { length, box }: Frame): void {
    box(0, length, -1.5, 1.5);
    g.fill({ color: GROOVE, alpha: 0.45 });
}

/** Bars or planks in two leaves that draw back from the middle into the jambs. */
function drawLeaves(g: Graphics, frame: Frame, look: 'bars' | 'door', open: number): void {
    const half = frame.length / 2;
    const shown = POST_ALONG + STUB_PX + (half - POST_ALONG - STUB_PX) * (1 - open);
    // Each leaf is described from its own jamb; `at` puts it on the doorway.
    const leaves: ((a: number) => number)[] = [(a) => a, (a) => frame.length - a];
    for (const at of leaves) {
        const box: Box = (a0, a1, c0, c1) => {
            const from = Math.max(0, Math.min(a0, a1));
            const to = Math.min(shown, Math.max(a0, a1));
            if (to <= from) return;
            frame.box(Math.min(at(from), at(to)), Math.max(at(from), at(to)), c0, c1);
        };
        if (look === 'bars') drawBarLeaf(g, frame, box, at, shown);
        else drawDoorLeaf(g, frame, box, at, shown);
    }
}

/** Upright iron bars under a heavy rail, like the Jailor's cage, with the shadow they throw. */
function drawBarLeaf(g: Graphics, { dot }: Frame, box: Box, at: (a: number) => number, shown: number): void {
    box(0, shown, BAR_FOOT, BAR_FOOT + 6);
    g.fill({ color: 0x000000, alpha: 0.28 });

    // Fixed to the leaf, counted from its leading edge, so they slide with it.
    const bars: number[] = [];
    for (let a = shown - BAR_WIDTH_PX / 2 - 1; a > 0; a -= BAR_EVERY_PX) bars.push(a);
    const w = BAR_WIDTH_PX / 2;
    for (const a of bars) box(a - w - 1, a + w + 1, BAR_TOP, BAR_FOOT + 1);
    g.fill({ color: IRON_EDGE });
    for (const a of bars) box(a - w, a + w, BAR_TOP, BAR_FOOT);
    g.fill({ color: IRON_BAR });
    for (const a of bars) box(a - w + 0.6, a - w + 2, BAR_TOP, BAR_FOOT);
    g.fill({ color: IRON_LIGHT });

    // The sill at their feet and the rail along their tops.
    box(0, shown, BAR_FOOT - 1, BAR_FOOT + 1.5);
    box(0, shown, BAR_TOP - RAIL_PX - 1, BAR_TOP + 1);
    g.fill({ color: IRON_EDGE });
    box(0, shown, BAR_TOP - RAIL_PX, BAR_TOP);
    g.fill({ color: IRON_RAIL });
    box(0, shown, BAR_TOP - RAIL_PX, BAR_TOP - RAIL_PX + 1.4);
    g.fill({ color: IRON_BAR });
    for (const a of bars) dot(at(a), BAR_TOP - RAIL_PX / 2, 1.4);
    g.fill({ color: IRON_LIGHT, alpha: 0.8 });
}

/** A slab of boards held by two riveted iron bands. */
function drawDoorLeaf(g: Graphics, { dot }: Frame, box: Box, at: (a: number) => number, shown: number): void {
    box(0, shown, DOOR_HALF, DOOR_HALF + 7);
    g.fill({ color: 0x000000, alpha: 0.3 });
    box(0, shown + 1, -DOOR_HALF - 1.5, DOOR_HALF + 1.5);
    g.fill({ color: IRON_EDGE });
    box(0, shown, -DOOR_HALF, DOOR_HALF);
    g.fill({ color: WOOD });
    const joints: number[] = [];
    for (let a = shown - PLANK_PX; a > 0; a -= PLANK_PX) joints.push(a);
    for (const a of joints) box(a + 1, a + 3, -DOOR_HALF, DOOR_HALF);
    g.fill({ color: WOOD_LIGHT });
    for (const a of joints) box(a - 0.75, a + 0.75, -DOOR_HALF, DOOR_HALF);
    g.fill({ color: WOOD_JOINT });
    const bands = [-DOOR_HALF + 4, DOOR_HALF - 4];
    for (const c of bands) box(0, shown, c - 1.8, c + 1.8);
    g.fill({ color: IRON_RAIL });
    for (const c of bands) box(0, shown, c - 1.8, c - 0.8);
    g.fill({ color: IRON_BAR });
    for (const c of bands) for (const a of joints) dot(at(a + PLANK_PX / 2), c, 1.3);
    g.fill({ color: IRON_LIGHT, alpha: 0.85 });
    // The iron edge they meet on.
    box(shown - 2.5, shown, -DOOR_HALF, DOOR_HALF);
    g.fill({ color: IRON_POST });
}

/**
 * A heavy grille that goes up, not aside: seen from above it shrinks towards its far edge (-across) and fades, until
 * only the points of its teeth show under the lintel.
 */
function drawPortcullis(g: Graphics, { length, box, dot }: Frame, open: number): void {
    const top = -13;
    const deep = 26;
    const stub = 0.2;
    const scale = 1 - (1 - stub) * open;
    const alpha = 1 - 0.35 * open;
    const foot = top + deep * scale;
    const teeth = 5 * scale;

    box(POST_ALONG, length - POST_ALONG, foot, foot + teeth + 5 * (1 - open));
    g.fill({ color: 0x000000, alpha: 0.3 * (1 - open) });

    const every = BAR_EVERY_PX;
    const count = Math.max(1, Math.floor((length - POST_ALONG * 2) / every));
    const first = (length - (count - 1) * every) / 2;
    const bars = Array.from({ length: count }, (_, i) => first + i * every);
    for (const a of bars) box(a - 4.2, a + 4.2, top, foot + 1);
    g.fill({ color: IRON_EDGE, alpha });
    for (const a of bars) box(a - 3, a + 3, top, foot);
    g.fill({ color: IRON_BAR, alpha });
    for (const a of bars) box(a - 2.2, a - 0.6, top, foot);
    g.fill({ color: IRON_LIGHT, alpha });
    // Pointed feet, stepped.
    for (const a of bars) {
        box(a - 2.2, a + 2.2, foot, foot + teeth / 2);
        box(a - 0.9, a + 0.9, foot + teeth / 2, foot + teeth);
    }
    g.fill({ color: IRON_BAR, alpha });

    // Two cross rails make the lattice.
    const rails = [top + deep * 0.22 * scale, top + deep * 0.7 * scale];
    for (const c of rails) box(POST_ALONG, length - POST_ALONG, c - 3.2 * scale - 0.8, c + 3.2 * scale + 0.8);
    g.fill({ color: IRON_EDGE, alpha });
    for (const c of rails) box(POST_ALONG, length - POST_ALONG, c - 3.2 * scale, c + 3.2 * scale);
    g.fill({ color: IRON_RAIL, alpha });
    for (const c of rails) for (const a of bars) dot(a, c, 1.6 * scale);
    g.fill({ color: IRON_LIGHT, alpha: alpha * 0.85 });
}

/** The iron jambs the gate stands between and draws back into. */
function drawPosts(g: Graphics, { length, box, dot }: Frame, look: GateLook): void {
    const across = (look === 'bars' ? POST_ACROSS : POST_ACROSS + 8) / 2;
    const ends = [0, length - POST_ALONG];
    for (const a of ends) box(a - 1, a + POST_ALONG + 1, -across - 1, across + 1);
    g.fill({ color: IRON_EDGE });
    for (const a of ends) box(a, a + POST_ALONG, -across, across);
    g.fill({ color: IRON_POST });
    for (const a of ends) box(a, a + POST_ALONG, -across, -across + 2);
    g.fill({ color: IRON_BAR });
    for (const a of ends) for (const c of [-across + 5, across - 5]) dot(a + POST_ALONG / 2, c, 1.5);
    g.fill({ color: IRON_LIGHT, alpha: 0.75 });
}
