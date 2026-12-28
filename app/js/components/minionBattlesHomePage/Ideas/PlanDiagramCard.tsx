import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { ChevronRight, Maximize2, Workflow, X } from 'lucide-react';
import { getPlanDiagram } from './planDiagrams';
import type { PlanDiagramDef } from './planDiagrams';
import { DG } from './planDiagrams/diagramKit';

/** Diagrams wider than the plan column are shrunk to fit it, so they get a Full size button. */
const PLAN_COLUMN_PX = 900;

/** The diagram at its own size over the page, scrolling if the window is smaller. Escape or the X closes it. */
function FullSizeDiagram({ diagram, onClose }: { diagram: PlanDiagramDef; onClose: () => void }) {
    const [w, h] = diagram.size;
    useEffect(() => {
        const onKey = (e: KeyboardEvent) => {
            if (e.key === 'Escape') onClose();
        };
        window.addEventListener('keydown', onKey);
        return () => window.removeEventListener('keydown', onKey);
    }, [onClose]);
    return createPortal(
        <div role="dialog" aria-modal="true" aria-label={diagram.title} className="fixed inset-0 z-[150] flex flex-col bg-black/90 text-gray-200">
            <div className="flex shrink-0 items-center justify-between px-3 py-2 text-sm font-semibold">
                {diagram.title}
                <button type="button" onClick={onClose} aria-label="Close" className="rounded p-1 text-gray-300 hover:text-white">
                    <X className="h-5 w-5" aria-hidden />
                </button>
            </div>
            <div className="min-h-0 flex-1 overflow-auto">
                <svg viewBox={`0 0 ${w} ${h}`} width={w} height={h} className="mx-auto block" role="img" aria-label={diagram.title} style={{ background: DG.bg }}>
                    <diagram.Render />
                </svg>
            </div>
        </div>,
        document.body,
    );
}

/**
 * A plan's `[!DIAGRAM]` block: the registered diagram scaled to the column width, its title above and the
 * caption (`children`) below. An unknown id renders a red notice instead, so a typo shows on the page.
 */
export function PlanDiagramCard({ id, children }: { id: string; children?: React.ReactNode }) {
    const [fullSize, setFullSize] = useState(false);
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
                {w > PLAN_COLUMN_PX && (
                    <button
                        type="button"
                        onClick={() => setFullSize(true)}
                        className="ml-auto flex items-center gap-1 rounded border border-border-custom px-1.5 py-0.5 font-normal text-gray-300 hover:text-white"
                    >
                        <Maximize2 className="h-3 w-3" aria-hidden />
                        Full size
                    </button>
                )}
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
            {fullSize && <FullSizeDiagram diagram={diagram} onClose={() => setFullSize(false)} />}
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
