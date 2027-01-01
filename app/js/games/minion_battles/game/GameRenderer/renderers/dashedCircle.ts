import type { Graphics } from 'pixi.js';

/** Trace a dashed circle; the caller strokes it. Dashes are fitted so that they close evenly. */
export function drawDashedCircle(g: Graphics, x: number, y: number, r: number, { dashPx, gapPx }: { dashPx: number; gapPx: number }): void {
    const count = Math.max(3, Math.round((Math.PI * 2 * r) / (dashPx + gapPx)));
    const turn = (Math.PI * 2) / count;
    const dash = turn * (dashPx / (dashPx + gapPx));
    for (let i = 0; i < count; i++) {
        const a = i * turn;
        g.moveTo(x + Math.cos(a) * r, y + Math.sin(a) * r);
        g.arc(x, y, r, a, a + dash);
    }
}
