import React from 'react';
import type { StorybookEntry } from '../storybookTypes';
import { controlString } from '../storybookTypes';
import { PLAN_DIAGRAMS } from '../../planDiagrams';
import { PlanDetailsBlock, PlanDiagramCard } from '../../PlanDiagramCard';

/** Every registered plan diagram (`[!DIAGRAM]` blocks), as the Plans page draws it; `diagram` picks one. */
export const PLAN_DIAGRAMS_STORY: StorybookEntry = {
    id: 'plan-diagrams',
    name: 'Plan Diagrams',
    description: 'Diagrams that browser plans show with [!DIAGRAM] blocks, plus a [!DETAILS] block.',
    controls: [
        {
            kind: 'select',
            id: 'diagram',
            label: 'Diagram',
            options: [{ value: 'all', label: 'All' }, ...PLAN_DIAGRAMS.map((d) => ({ value: d.id, label: d.id }))],
            defaultValue: 'all',
        },
    ],
    render: (values) => {
        const pick = controlString(values, 'diagram');
        const shown = pick === 'all' ? PLAN_DIAGRAMS : PLAN_DIAGRAMS.filter((d) => d.id === pick);
        return (
            <div className="max-w-4xl flex flex-col gap-4">
                {shown.map((d) => (
                    <PlanDiagramCard key={d.id} id={d.id}>
                        <p className="text-xs text-muted">
                            <code>{`> [!DIAGRAM] ${d.id}`}</code>
                        </p>
                    </PlanDiagramCard>
                ))}
                <PlanDetailsBlock summary="Technical details (a [!DETAILS] block, closed until clicked)">
                    <p className="text-sm text-gray-200">The body of a details block: files, symbols, risks.</p>
                </PlanDetailsBlock>
            </div>
        );
    },
};
