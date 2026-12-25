import { describe, expect, it } from 'vitest';
import type { IAbilityPreviewGraphics } from '../../../abilities/Ability';
import { LitClippingPreviewGraphics } from './LitClippingPreviewGraphics';

/** Records the area of every filled polygon. */
function recorder() {
    const fills: { x: number; y: number }[][] = [];
    let path: { x: number; y: number }[] = [];
    const gr: IAbilityPreviewGraphics = {
        clear: () => undefined,
        moveTo: (x, y) => { path = [{ x, y }]; },
        lineTo: (x, y) => { path.push({ x, y }); },
        circle: () => { path = []; },
        fill: () => { if (path.length > 2) fills.push(path); path = []; },
        stroke: () => { path = []; },
    };
    const area = () => fills.reduce((sum, p) => {
        let twice = 0;
        for (let i = 0; i < p.length; i++) {
            const a = p[i]!;
            const b = p[(i + 1) % p.length]!;
            twice += a.x * b.y - b.x * a.y;
        }
        return sum + Math.abs(twice) / 2;
    }, 0);
    return { gr, fills, area };
}

function fillSquare(gr: IAbilityPreviewGraphics): void {
    gr.moveTo(0, 0);
    gr.lineTo(200, 0);
    gr.lineTo(200, 200);
    gr.lineTo(0, 200);
    gr.fill({ color: 0xff0000, alpha: 0.2 });
}

describe('LitClippingPreviewGraphics fills', () => {
    it('fills a fully lit area in one piece', () => {
        const { gr, fills, area } = recorder();
        fillSquare(new LitClippingPreviewGraphics(gr, () => true));
        expect(fills).toHaveLength(1);
        expect(area()).toBeCloseTo(200 * 200);
    });

    it('fills only the lit part of an area', () => {
        const { gr, fills, area } = recorder();
        fillSquare(new LitClippingPreviewGraphics(gr, (x) => x < 100));
        expect(area()).toBeCloseTo(100 * 200);
        expect(Math.max(...fills.flat().map((p) => p.x))).toBeLessThanOrEqual(100);
    });

    it('fills nothing in the dark', () => {
        const { gr, fills } = recorder();
        fillSquare(new LitClippingPreviewGraphics(gr, () => false));
        expect(fills).toHaveLength(0);
    });
});
