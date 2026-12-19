import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it } from 'vitest';
import PlanDetail from '../PlanDetail';
import { getPlanDiagram, PLAN_DIAGRAMS } from './index';
import { PLANS, type PlanBlock } from '../plansData';

/** Every `[!DIAGRAM]` id in a plan's blocks, nested ones included. */
function diagramIds(blocks: PlanBlock[]): string[] {
    return blocks.flatMap((b) => [
        ...(b.type === 'diagram' ? [b.id] : []),
        ...('blocks' in b ? diagramIds(b.blocks) : []),
    ]);
}

describe('plan diagram registry', () => {
    it('has unique ids', () => {
        const ids = PLAN_DIAGRAMS.map((d) => d.id);
        expect(new Set(ids).size).toBe(ids.length);
    });

    it('knows every diagram a plan names', () => {
        const missing = PLANS.flatMap((plan) => diagramIds(plan.blocks).filter((id) => !getPlanDiagram(id)).map((id) => `${plan.id}: ${id}`));
        expect(missing).toEqual([]);
    });

    it('renders every diagram', () => {
        for (const d of PLAN_DIAGRAMS) {
            const html = renderToStaticMarkup(
                <svg viewBox={`0 0 ${d.size[0]} ${d.size[1]}`}>
                    <d.Render />
                </svg>,
            );
            expect(html.length, d.id).toBeGreaterThan(200);
        }
    });

    it('is used by the multiplayer plan', () => {
        const plan = PLANS.find((p) => p.id === '0016');
        expect(diagramIds(plan?.blocks ?? [])).toContain('mp-shadow-flow');
    });

    it('draws the multiplayer plan page with its diagrams and closed details rows', () => {
        const plan = PLANS.find((p) => p.id === '0016')!;
        const html = renderToStaticMarkup(
            <MemoryRouter>
                <PlanDetail plan={plan} />
            </MemoryRouter>,
        );
        expect(html).not.toContain('Unknown diagram');
        for (const id of diagramIds(plan.blocks)) expect(html).toContain(getPlanDiagram(id)!.title.replace(/'/g, '&#x27;'));
        expect(html).toContain('Technical details: messages and checks');
        // Details rows start closed: their bodies are not drawn.
        expect(html).not.toContain('battle_order_rejected');
    });
});
