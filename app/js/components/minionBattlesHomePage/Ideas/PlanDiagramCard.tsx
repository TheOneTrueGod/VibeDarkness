import React, { useState } from 'react';
import { ChevronRight, Workflow } from 'lucide-react';
import { getPlanDiagram } from './planDiagrams';
import { DG } from './planDiagrams/diagramKit';

/**
 * A plan's `[!DIAGRAM]` block: the registered diagram scaled to the column width, its title above and the
 * caption (`children`) below. An unknown id renders a red notice instead, so a typo shows on the page.
 */
export function PlanDiagramCard({ id, children }: { id: string; children?: React.ReactNode }) {
    const diagram = getPlanDiagram(id);
    if (!diagram) {
        return (
            <div className="rounded-md border border-red-500/60 bg-red-900/30 px-3 py-2 text-sm text-red-200">
                Unknown diagram <code>{id}</code>. Register it in <code>Ideas/planDiagrams/index.ts</code>.
            </div>
        );
    }
    const [w, h] = diagram.size;
    return (
        <figure className="rounded-md border border-border-custom bg-[#0f1729] overflow-hidden">
            <figcaption className="flex items-center gap-2 px-3 py-1.5 border-b border-border-custom text-xs font-semibold text-gray-300">
                <Workflow className="w-3.5 h-3.5 text-primary" aria-hidden />
                {diagram.title}
            </figcaption>
            <svg
                viewBox={`0 0 ${w} ${h}`}
                className="block w-full h-auto"
                role="img"
                aria-label={diagram.title}
                style={{ background: DG.bg }}
            >
                <diagram.Render />
            </svg>
            {children != null && <div className="px-3 py-2 border-t border-border-custom flex flex-col gap-2">{children}</div>}
        </figure>
    );
}

/** A plan's `[!DETAILS]` block: a one-line summary that opens to show technical detail. Starts closed. */
export function PlanDetailsBlock({ summary, children }: { summary: React.ReactNode; children: React.ReactNode }) {
    const [open, setOpen] = useState(false);
    return (
        <div className="rounded-md border border-border-custom bg-surface-light/40">
            <button
                type="button"
                onClick={() => setOpen((v) => !v)}
                aria-expanded={open}
                className="flex w-full items-center gap-2 px-3 py-1.5 text-left text-xs font-semibold text-gray-300 hover:text-white"
            >
                <ChevronRight className={`w-3.5 h-3.5 shrink-0 transition-transform ${open ? 'rotate-90' : ''}`} aria-hidden />
                {summary}
            </button>
            {open && <div className="px-4 pb-3 pt-1 flex flex-col gap-2">{children}</div>}
        </div>
    );
}
