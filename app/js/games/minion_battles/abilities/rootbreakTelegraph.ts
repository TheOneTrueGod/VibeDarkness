/**
 * The Rootbreak tile telegraph: "something is about to burst out of the ground on THIS tile". One tile's tell over its
 * lead time (`progress` 0 -> 1), in four beats:
 *
 * - Mark  (0 - 0.25):   four corner brackets appear well outside the tile, faint. They slide in to the tile's corners
 *                       over the whole lead, so the gap between bracket and tile is the countdown.
 * - Crack (0.25 - 0.55): dark cracks zigzag out from the tile centre.
 * - Heave (0.55 - 0.85): a dirt mound swells and trembles at the centre, dirt flecks hop out of the cracks and fall.
 * - Burst (0.85 - 1):   the brackets lock onto the tile edge at full strength, the tile washes with the accent colour,
 *                       thorn tips push up out of the mound and a ring flashes. The real ground effect lands at 1.
 *
 * Several tiles with staggered start times draw at once (a runner vine's trail), each at its own beat, so the trail
 * reads as a wave moving toward the target.
 *
 * Pure drawing through `IAbilityPreviewGraphics`, using only circles and stroked paths (the lit-clipping preview
 * wrapper fills circles only). Deterministic: every random-looking choice comes from `seed` (use the tile coords) and
 * `timeSec`, so it is stable frame to frame and freezes when the caster's local clock does. Display only.
 */

import type { IAbilityPreviewGraphics } from './Ability';

/** Colours of a Rootbreak telegraph. Pick per caster theme; `ROOTBREAK_GARDEN_STYLE` is the Garden Heart's. */
export interface RootbreakStyle {
    /** Brackets, the burst wash and the flash ring (the "this is the tile" colour). */
    accent: number;
    /** The cracks. */
    crack: number;
    /** The heaved mound. */
    dirt: number;
    /** The top of the mound and the hopping flecks (a lighter dirt). */
    dirtLight: number;
    /** Thorn tips pushing through. Omit for a plain eruption (no thorns). */
    thorn?: number;
}

/** The Garden Heart's colours: Nightbloom lilac accent, garden dirt, dark-thorn purple. */
export const ROOTBREAK_GARDEN_STYLE: RootbreakStyle = {
    accent: 0xe9d5ff,
    crack: 0x1a0f08,
    dirt: 0x5a4120,
    dirtLight: 0x7a5a30,
    thorn: 0x2a1438,
};

/** Default lead time of a Rootbreak tell, in seconds. */
export const ROOTBREAK_LEAD_SEC = 0.75;

/** Beat boundaries (fractions of the lead). Exported so tests and the Storybook can show each beat. */
export const ROOTBREAK_BEATS = { crack: 0.25, heave: 0.55, burst: 0.85 } as const;

const CRACK_COUNT = 4;
const FLECK_COUNT = 5;
/** Seconds one dirt fleck takes to hop up and land. */
const FLECK_HOP_SEC = 0.32;
/** How far outside the tile the brackets start, in tile sizes. */
const BRACKET_START_OUT = 0.3;
/** Bracket arm length, in tile sizes. */
const BRACKET_ARM = 0.18;

const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);
/** 0 before `a`, 1 after `b`, linear between. */
const span = (p: number, a: number, b: number) => clamp01((p - a) / (b - a));
const easeOut = (t: number) => 1 - (1 - t) * (1 - t);

/** Cheap deterministic hash -> [0, 1). */
function rand(seed: number, i: number): number {
    const s = Math.sin(seed * 12.9898 + i * 78.233) * 43758.5453;
    return s - Math.floor(s);
}

/** A seed for tile (col, row): pass it as `seed` so each tile's cracks and flecks differ. */
export function rootbreakSeed(col: number, row: number): number {
    return col * 73.13 + row * 19.71 + 1;
}

/**
 * Draw one tile's Rootbreak tell. (`cx`, `cy`) is the tile centre, `tileSize` its side in world px, `progress` 0..1
 * through its lead (nothing is drawn outside [0, 1]), `timeSec` any running clock for the tremble and the flecks.
 */
export function drawRootbreakTile(
    gr: IAbilityPreviewGraphics,
    cx: number,
    cy: number,
    tileSize: number,
    progress: number,
    timeSec: number,
    seed: number,
    style: RootbreakStyle = ROOTBREAK_GARDEN_STYLE,
): void {
    if (!(progress >= 0 && progress <= 1)) return;
    const half = tileSize / 2;
    const burst = span(progress, ROOTBREAK_BEATS.burst, 1);

    // Burst wash under everything else: a soft fill of the tile (as nested circles, since only circles fill).
    if (burst > 0) {
        gr.circle(cx, cy, half * 1.05);
        gr.fill({ color: style.accent, alpha: 0.18 * burst });
    }

    drawBrackets(gr, cx, cy, tileSize, progress, style);
    drawCracks(gr, cx, cy, tileSize, progress, seed, style);

    const heave = span(progress, ROOTBREAK_BEATS.heave - 0.1, 1);
    if (heave > 0) {
        // Tremble grows with the heave; seeded phase so neighbouring tiles do not shake in step.
        const shake = tileSize * 0.025 * heave;
        const jx = Math.sin(timeSec * 47 + seed) * shake;
        const jy = Math.cos(timeSec * 39 + seed * 1.7) * shake * 0.6;
        const r = tileSize * (0.1 + 0.16 * easeOut(heave));
        gr.circle(cx + jx, cy + jy + r * 0.15, r);
        gr.fill({ color: style.dirt, alpha: 0.95 });
        gr.circle(cx + jx - r * 0.12, cy + jy - r * 0.1, r * 0.6);
        gr.fill({ color: style.dirtLight, alpha: 0.85 });
        drawFlecks(gr, cx, cy, tileSize, progress, timeSec, seed, style);
        if (style.thorn !== undefined) drawThornTips(gr, cx + jx, cy + jy, tileSize, progress, seed, style.thorn);
    }

    // Flash ring in the last moments, expanding past the tile as the effect lands.
    const flash = span(progress, 0.92, 1);
    if (flash > 0) {
        gr.circle(cx, cy, half * (0.6 + 0.5 * flash));
        gr.stroke({ color: style.accent, width: 2, alpha: 0.8 * (1 - flash * 0.6) });
    }
}

/** Corner brackets: start `BRACKET_START_OUT` tiles out, faint; end on the tile's corners, solid. */
function drawBrackets(
    gr: IAbilityPreviewGraphics,
    cx: number,
    cy: number,
    tileSize: number,
    progress: number,
    style: RootbreakStyle,
): void {
    const close = easeOut(progress);
    const out = tileSize * BRACKET_START_OUT * (1 - close);
    const h = tileSize / 2 + out;
    const arm = tileSize * BRACKET_ARM;
    const alpha = 0.3 + 0.65 * progress;
    const width = 1.5 + 2 * progress;
    for (const [sx, sy] of [
        [-1, -1],
        [1, -1],
        [1, 1],
        [-1, 1],
    ] as const) {
        const x = cx + sx * h;
        const y = cy + sy * h;
        gr.moveTo(x, y - sy * arm);
        gr.lineTo(x, y);
        gr.lineTo(x - sx * arm, y);
        gr.stroke({ color: style.accent, width, alpha });
    }
}

/** Zigzag cracks from the centre, each three segments long, grown over the crack beat (and a little after). */
function drawCracks(
    gr: IAbilityPreviewGraphics,
    cx: number,
    cy: number,
    tileSize: number,
    progress: number,
    seed: number,
    style: RootbreakStyle,
): void {
    // A hairline start in the mark beat, full length by the end of the heave.
    const grow = 0.15 + 0.85 * span(progress, ROOTBREAK_BEATS.crack * 0.6, ROOTBREAK_BEATS.heave + 0.15);
    const reach = tileSize * 0.44 * grow;
    const width = 1.2 + 1.8 * span(progress, ROOTBREAK_BEATS.crack, ROOTBREAK_BEATS.burst);
    for (let i = 0; i < CRACK_COUNT; i++) {
        const base = (i / CRACK_COUNT) * Math.PI * 2 + rand(seed, i) * 1.1;
        gr.moveTo(cx, cy);
        let x = cx;
        let y = cy;
        for (let k = 1; k <= 3; k++) {
            const a = base + (rand(seed, i * 7 + k) - 0.5) * 0.9;
            const d = reach / 3;
            x += Math.cos(a) * d;
            y += Math.sin(a) * d;
            gr.lineTo(x, y);
        }
        gr.stroke({ color: style.crack, width, alpha: 0.85 });
    }
}

/** Dirt flecks hopping out of the cracks on parabolas, staggered; more join as the heave builds. */
function drawFlecks(
    gr: IAbilityPreviewGraphics,
    cx: number,
    cy: number,
    tileSize: number,
    progress: number,
    timeSec: number,
    seed: number,
    style: RootbreakStyle,
): void {
    const active = span(progress, ROOTBREAK_BEATS.crack + 0.1, ROOTBREAK_BEATS.burst);
    const shown = Math.ceil(FLECK_COUNT * active);
    for (let i = 0; i < shown; i++) {
        const t = (((timeSec / FLECK_HOP_SEC + rand(seed, 40 + i)) % 1) + 1) % 1;
        const a = rand(seed, 50 + i) * Math.PI * 2;
        const dist = tileSize * (0.12 + 0.3 * t);
        const lift = tileSize * 0.35 * 4 * t * (1 - t); // parabola peaking mid-hop
        const x = cx + Math.cos(a) * dist;
        const y = cy + Math.sin(a) * dist * 0.6 - lift;
        gr.circle(x, y, tileSize * (0.03 + 0.02 * rand(seed, 60 + i)));
        gr.fill({ color: style.dirtLight, alpha: 0.9 * (1 - t * 0.5) });
    }
}

/** Three thorn tips pushing up out of the mound: thick dark strokes with a thinner tip, growing over the burst. */
function drawThornTips(
    gr: IAbilityPreviewGraphics,
    cx: number,
    cy: number,
    tileSize: number,
    progress: number,
    seed: number,
    color: number,
): void {
    const rise = easeOut(span(progress, ROOTBREAK_BEATS.burst - 0.12, 1));
    if (rise <= 0) return;
    for (let i = 0; i < 3; i++) {
        const ox = (i - 1) * tileSize * 0.13 + (rand(seed, 80 + i) - 0.5) * tileSize * 0.05;
        const h = tileSize * (0.28 + 0.14 * rand(seed, 90 + i) + (i === 1 ? 0.08 : 0)) * rise;
        const lean = (i - 1) * tileSize * 0.04 * rise;
        const bx = cx + ox;
        const by = cy;
        gr.moveTo(bx, by);
        gr.lineTo(bx + lean * 0.5, by - h * 0.55);
        gr.stroke({ color, width: tileSize * 0.07, alpha: 0.95 });
        gr.moveTo(bx + lean * 0.5, by - h * 0.55);
        gr.lineTo(bx + lean, by - h);
        gr.stroke({ color, width: tileSize * 0.035, alpha: 0.95 });
    }
}
