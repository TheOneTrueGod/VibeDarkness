/**
 * How the king's shadow goes out along the floor: ribbons of black silk. Thin when it reaches for a crystal or a hero,
 * wide when it is an attack down a lane. They run out from him, and once they are done they let go of him and flow on
 * to the far end.
 */
import type { Painter } from '../demo/painter';
import { clamp, type Vec } from '../demo/shapes';

export interface Reach {
    from: Vec;
    to: Vec;
    /** How far the front has come, 0..1. */
    head: number;
    /** How far the end that has let go of him has come, 0..1. Zero while he still holds on. */
    tail?: number;
    /** Across, at its widest. Thin is about 22, an attack about 110. */
    width: number;
    time: number;
}

const RIM = '#a578ff';
const SILK = '#10081e';
const STEP = 9;
/** Wider than this it is an attack: more ribbons, each in its own part of the lane. */
const WIDE = 60;
/** The ribbons do not let go all at once: the last one leaves this much later, as a share of the way. */
const STAGGER = 0.22;

/** The same 0..1 for the same two numbers every time. */
function grain(a: number, b: number): number {
    const v = Math.sin(a * 91.7 + b * 217.3) * 43758.5453;
    return v - Math.floor(v);
}

export function paintRibbons(p: Painter, { from, to, head, tail = 0, width, time }: Reach): void {
    const { ctx } = p;
    const full = Math.hypot(to.x - from.x, to.y - from.y);
    const loose = clamp(tail, 0, 1);
    const front = full * clamp(head, 0, 1);
    const back = full * loose;
    if (front - back < 6) return;
    const wide = width > WIDE;
    const count = wide ? 9 : 4;
    ctx.save();
    ctx.translate(from.x, from.y);
    ctx.rotate(Math.atan2(to.y - from.y, to.x - from.x));
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    // Under the wide ones a shade, because everything between the ribbons hits as well.
    if (wide) p.rect(back, -width / 2, front - back, width, 'rgba(13,7,25,0.42)', 'rgba(165,120,255,0.4)', Math.min(22, (front - back) / 2), 1.5);
    // The silk itself moves along with its ends, so it runs through the lane and does not just wave in it.
    const run = time * 5 + (front + back) * 0.019;
    for (let i = 0; i < count; i++) {
        const start = full * clamp(loose * (1 + STAGGER) - STAGGER * grain(i, 11), 0, 1);
        const end = front * (1 - grain(i, 3) * (wide ? 0.08 : 0.03) * (1 - loose));
        const length = end - start;
        if (length < 8) continue;
        const lane = wide ? (i / (count - 1) - 0.5) * width * 0.8 : 0;
        const y = (x: number) => {
            const weave = Math.sin(x * 0.026 + i * 1.9 - run);
            // Wide, they fan out from him and keep to their part of the lane. Thin, they meet at both ends.
            if (wide) return (lane + weave * width * 0.12) * Math.min(1, x / 110);
            return weave * width * 0.62 * Math.sin(clamp((x - start) / length, 0, 1) * Math.PI) ** 0.7 * Math.min(1, length / 120);
        };
        const thick = wide ? 4.6 - (i % 3) * 0.6 : 3 - (i % 3) * 0.5;
        const half = (x: number) => thick * clamp(Math.min((end - x) / 34, loose > 0 ? (x - start) / 60 : 1), 0.1, 1);
        const steps = Math.max(4, Math.ceil(length / STEP));
        const [upper, lower]: [Vec[], Vec[]] = [[], []];
        for (let n = 0; n <= steps; n++) {
            const x = start + (length * n) / steps;
            const slope = (y(x + 1) - y(x - 1)) / 2;
            const h = half(x) / Math.hypot(1, slope);
            upper.push({ x: x + slope * h, y: y(x) - h });
            lower.push({ x: x - slope * h, y: y(x) + h });
        }
        p.poly([...upper, ...lower.reverse()], SILK, RIM, 2);
        // A glint that runs along it, away from him.
        const at = (time * 1.5 + grain(i, 7)) % 1;
        ctx.beginPath();
        for (let n = 0; n <= 4; n++) {
            const x = Math.min(end, start + length * at + n * 7);
            ctx.lineTo(x, y(x));
        }
        ctx.lineWidth = wide ? 2.2 : 1.6;
        ctx.strokeStyle = `rgba(226,212,255,${0.85 * Math.sin(at * Math.PI)})`;
        ctx.stroke();
    }
    ctx.restore();
}
