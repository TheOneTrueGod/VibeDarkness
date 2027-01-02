/**
 * Shadow that runs along the floor: ribbons of black silk with a violet rim. Thin when it reaches for something, wide
 * when it fills a lane. They run out from whoever sends them; once they are done they let go of the sender, one after
 * the other, and flow on into the far end.
 *
 * Pure drawing on a caller's Graphics, which is never cleared here. The look depends on the numbers given alone (no
 * Math.random), so a ribbon that is drawn again for the same moment looks the same.
 */

import type { Graphics } from 'pixi.js';
import type { ActiveAbility } from '../types';
import { getLaneSurges, type LaneSurgeLive } from '../../abilities/CastBehaviours/laneSurgeLive';
import { LANE_FAN_PX, LANE_STRIPS } from '../../abilities/laneCover';

interface Point {
    x: number;
    y: number;
}

export interface RibbonRun {
    from: Point;
    to: Point;
    /** How far the front has come, 0 to 1. */
    head: number;
    /** How far the end that has let go of the sender has come, 0 to 1. Zero (default) while they still hold on. */
    tail?: number;
    /** Across, at its widest (px). */
    width: number;
    /** Wide ones only: how far each of them comes before something stops it (px along the way, `laneCover.ts`). */
    reaches?: readonly number[];
    /** Seconds; the silk moves with it. */
    time: number;
}

/** Across, when shadow only reaches for something. */
export const THIN_RIBBON_PX = 24;
/** Once they have let go, thin ribbons are gone after this many seconds. */
export const RIBBON_FLOW_SECONDS = 0.7;

const RIM = 0xa578ff;
const SILK = 0x10081e;
const SHADE = 0x0d0719;
const GLINT = 0xe2d4ff;
const DEEP_VIOLET = 0x8b5cf6;
const PALE_VIOLET = 0xc9b3ff;

/** Length of one piece of a ribbon (px). */
const STEP_PX = 9;
/**
 * ... and of one in the long middle of a wide ribbon. It is as thick everywhere, so it is drawn as two lines there and not
 * as an outline to be filled: a lane can cross the whole map, and filling those takes longer than a frame.
 */
const MIDDLE_STEP_PX = 18;
/** A ribbon gets thinner over this much of its front, and of its end once it has let go. */
const FRONT_TIP_PX = 34;
const LOOSE_TIP_PX = 60;
/** The middle reaches this far into the tips, so no seam shows. */
const TIP_OVERLAP_PX = 2;
/** Wider than this they fill a lane: more of them, each in its own part of it. */
const WIDE_PX = 60;
const WIDE_COUNT = LANE_STRIPS;
const THIN_COUNT = 4;
/** They do not let go all at once: the last one leaves this much later, as a share of the way. */
const STAGGER = 0.22;
/** The tail starts slowly and then flows faster. */
const FLOW_EASE = 1.3;
/** Runs shorter than this are not drawn. */
const MIN_RUN_PX = 6;
const MIN_RIBBON_PX = 8;
/** Shorter than this, the shade under wide ones fades. */
const SHADE_FADE_PX = 110;

const clamp = (v: number, lo: number, hi: number): number => Math.max(lo, Math.min(hi, v));

/** The same 0 to 1 for the same two numbers every time. */
function grain(a: number, b: number): number {
    const v = Math.sin(a * 91.7 + b * 217.3) * 43758.5453;
    return v - Math.floor(v);
}

/** `tail` of ribbons that let go `seconds` ago. 1 or more: they are gone. */
export function ribbonFlowTail(seconds: number): number {
    return Math.max(0, seconds / RIBBON_FLOW_SECONDS) ** FLOW_EASE;
}

export function drawRibbons(g: Graphics, { from, to, head, tail = 0, width, reaches, time }: RibbonRun): void {
    const full = Math.hypot(to.x - from.x, to.y - from.y);
    const loose = clamp(tail, 0, 1);
    const front = full * clamp(head, 0, 1);
    const back = full * loose;
    if (front - back < MIN_RUN_PX) return;
    const [cos, sin] = [(to.x - from.x) / full, (to.y - from.y) / full];
    /** From along and across the way to the world, onto a flat point list. */
    const put = (into: number[], x: number, y: number): void => {
        into.push(from.x + x * cos - y * sin, from.y + x * sin + y * cos);
    };
    const wide = width > WIDE_PX;
    const count = wide ? WIDE_COUNT : THIN_COUNT;
    // Under the wide ones a shade, because everything between the ribbons hits as well.
    if (wide) drawShade(g, put, back, front, width / 2, reaches);

    // The silk itself moves along with its ends, so it runs through the lane and does not just wave in it.
    const run = time * 5 + (front + back) * 0.019;
    for (let i = 0; i < count; i++) {
        const start = full * clamp(loose * (1 + STAGGER) - STAGGER * grain(i, 11), 0, 1);
        const end = Math.min(front * (1 - grain(i, 3) * (wide ? 0.08 : 0.03) * (1 - loose)), (wide ? reaches?.[i] : undefined) ?? Infinity);
        const length = end - start;
        if (length < MIN_RIBBON_PX) continue;
        const lane = wide ? (i / (count - 1) - 0.5) * width * 0.8 : 0;
        const y = (x: number): number => {
            const weave = Math.sin(x * 0.026 + i * 1.9 - run);
            // Wide, they fan out from the sender and keep to their part of the lane. Thin, they meet at both ends.
            if (wide) return (lane + weave * width * 0.12) * Math.min(1, x / LANE_FAN_PX);
            return weave * width * 0.62 * Math.sin(clamp((x - start) / length, 0, 1) * Math.PI) ** 0.7 * Math.min(1, length / 120);
        };
        const thick = wide ? 4.6 - (i % 3) * 0.6 : 3 - (i % 3) * 0.5;
        const half = (x: number): number => thick * clamp(Math.min((end - x) / FRONT_TIP_PX, loose > 0 ? (x - start) / LOOSE_TIP_PX : 1), 0.1, 1);
        const middle = { from: loose > 0 ? start + LOOSE_TIP_PX : start, to: end - FRONT_TIP_PX };
        if (wide && middle.to - middle.from > MIDDLE_STEP_PX) {
            if (loose > 0) drawOutlined(start, middle.from);
            drawOutlined(middle.to, end);
            drawMiddle(loose > 0 ? middle.from - TIP_OVERLAP_PX : start, middle.to + TIP_OVERLAP_PX);
        } else drawOutlined(start, end);

        // A glint that runs along it, away from the sender.
        const at = (time * 1.5 + grain(i, 7)) % 1;
        const glint: number[] = [];
        for (let n = 0; n <= 4; n++) {
            const x = Math.min(end, start + length * at + n * 7);
            put(glint, x, y(x));
        }
        g.poly(glint, false);
        g.stroke({ color: GLINT, width: wide ? 2.2 : 1.6, alpha: 0.85 * Math.sin(at * Math.PI), cap: 'round', join: 'round' });

        /** A stretch of it with its rim all round. */
        function drawOutlined(from: number, to: number): void {
            const steps = Math.max(4, Math.ceil((to - from) / STEP_PX));
            const outline: number[] = [];
            for (let n = 0; n <= steps; n++) putEdge(outline, -1, from + ((to - from) * n) / steps);
            for (let n = steps; n >= 0; n--) putEdge(outline, 1, from + ((to - from) * n) / steps);
            g.poly(outline, true);
            g.fill({ color: SILK });
            g.stroke({ color: RIM, width: 2, join: 'round' });
        }

        /** The same for a stretch that is as thick everywhere: the rim as a thick line, the silk as a thinner one on it. */
        function drawMiddle(from: number, to: number): void {
            const steps = Math.ceil((to - from) / MIDDLE_STEP_PX);
            const line: number[] = [];
            for (let n = 0; n <= steps; n++) {
                const x = from + ((to - from) * n) / steps;
                put(line, x, y(x));
            }
            g.poly(line, false);
            g.stroke({ color: RIM, width: 2 * thick + 2, join: 'miter' });
            g.poly(line, false);
            g.stroke({ color: SILK, width: 2 * thick - 2, join: 'miter' });
        }

        /** One point of the upper (-1) or lower (1) edge. */
        function putEdge(into: number[], side: -1 | 1, x: number): void {
            const slope = (y(x + 1) - y(x - 1)) / 2;
            const h = (side * half(x)) / Math.hypot(1, slope);
            put(into, x - slope * h, y(x) + h);
        }
    }
}

/** The lane between the ribbons, from `back` to `front`, with round corners, or in steps where something is in its way. */
function drawShade(
    g: Graphics,
    put: (into: number[], x: number, y: number) => void,
    back: number,
    front: number,
    half: number,
    reaches?: readonly number[],
): void {
    const r = Math.min(22, (front - back) / 2, half);
    const outline: number[] = [];
    if (reaches?.some((reach) => reach < front)) {
        put(outline, back, -half);
        reaches.forEach((reach, i) => {
            const end = Math.max(back, Math.min(front, reach));
            put(outline, end, ((2 * i) / reaches.length - 1) * half);
            put(outline, end, ((2 * (i + 1)) / reaches.length - 1) * half);
        });
        put(outline, back, half);
        fillShade(g, outline, front - back);
        return;
    }
    const corners = [
        [front - r, -half + r, -Math.PI / 2],
        [front - r, half - r, 0],
        [back + r, half - r, Math.PI / 2],
        [back + r, -half + r, Math.PI],
    ] as const;
    for (const [x, y, from] of corners) {
        for (let i = 0; i <= 4; i++) {
            const a = from + (i / 4) * (Math.PI / 2);
            put(outline, x + Math.cos(a) * r, y + Math.sin(a) * r);
        }
    }
    fillShade(g, outline, front - back);
}

function fillShade(g: Graphics, outline: number[], length: number): void {
    // It thins out with the last of the ribbons.
    const fade = Math.min(1, length / SHADE_FADE_PX);
    g.poly(outline, true);
    g.fill({ color: SHADE, alpha: 0.42 * fade });
    g.stroke({ color: RIM, width: 1.5, alpha: 0.4 * fade });
}

/** Tendrils that stand out from one spot like the fingers of a hand. */
export interface TendrilFan {
    at: Point;
    /** Between these angles (radians). */
    from: number;
    to: number;
    /** To their tips. Some are a little shorter. */
    reachPx: number;
    count: number;
    seed: number;
}

/** Across, a tendril at its widest (px). */
const TENDRIL_PX = 30;

/** `pose` tells how far tendril `i` has come, and the end it has let go with (both 0 to 1). */
export function drawTendrils(
    g: Graphics,
    { at, from, to, reachPx, count, seed }: TendrilFan,
    time: number,
    pose: (i: number) => { head: number; tail?: number },
): void {
    for (let i = 0; i < count; i++) {
        const angle = from + ((i + 0.3 + 0.4 * grain(i, seed)) / count) * (to - from);
        const length = reachPx * (0.84 + 0.16 * grain(i, seed + 3));
        // Each at its own time, or they would all wave the same way.
        drawRibbons(g, {
            from: at,
            to: { x: at.x + Math.cos(angle) * length, y: at.y + Math.sin(angle) * length },
            ...pose(i),
            width: TENDRIL_PX,
            time: time + 7 * grain(i, seed + 9),
        });
    }
}

/** The run of a `LaneSurge`, every lane of it. Its warning is the ability's own business. */
export function drawLaneSurge(g: Graphics, { lanes, widthPx }: LaneSurgeLive, time: number): void {
    for (const { x0, y0, x1, y1, front, tail, reaches } of lanes) {
        drawRibbons(g, { from: { x: x0, y: y0 }, to: { x: x1, y: y1 }, head: front, tail, width: widthPx, reaches, time });
    }
}

/** Every `LaneSurge` that runs on a cast right now, whoever sends it. Those that linger: `LaneSurgeField.listLive`. */
export function listLaneSurges(units: readonly { activeAbilities: readonly ActiveAbility[] }[]): LaneSurgeLive[] {
    const running: LaneSurgeLive[] = [];
    for (const { activeAbilities } of units) {
        for (const active of activeAbilities) if (active.castBehaviourPayloads) running.push(...getLaneSurges(active));
    }
    return running;
}

/** Shadow bursting apart: a ring that runs out to `radius` and flecks that go with it. `progress` 0 to 1. */
export function drawShadowBurst(g: Graphics, { x, y }: Point, radius: number, progress: number, seed = 0): void {
    if (progress <= 0 || progress >= 1) return;
    const out = 1 - (1 - progress) ** 2;
    const fade = 1 - progress;
    g.circle(x, y, radius * (0.4 + 0.6 * out));
    g.stroke({ color: PALE_VIOLET, width: 3 * fade + 0.5, alpha: 0.9 * fade });
    const flecks = 14;
    for (let i = 0; i < flecks; i++) {
        const a = ((i + grain(i, seed)) / flecks) * Math.PI * 2;
        const reach = radius * (0.35 + 0.65 * grain(i, seed + 5)) * out;
        g.circle(x + Math.cos(a) * reach, y + Math.sin(a) * reach, 4 * (1 - progress * 0.6));
        g.fill({ color: i % 3 ? DEEP_VIOLET : SILK, alpha: fade });
    }
}
