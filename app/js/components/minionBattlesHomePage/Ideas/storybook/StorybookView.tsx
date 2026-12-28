import React, { useCallback, useEffect, useMemo, useRef } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { ideasPath } from '../../../ability-tests/campaignTabPaths';
import { PLANS } from '../plansData';
import IdeasSidebarButton from '../IdeasSidebarButton';
import StorybookControlPanel from './StorybookControlPanel';
import {
    defaultStorybookValues,
    storybookSearchParams,
    storybookValuesFromSearchParams,
    type StorybookControlValue,
    type StorybookControlValues,
    type StorybookEntry,
    type StorybookSection,
} from './storybookTypes';

/** Storybook left pane: each section's heading, then one row per entry in it. */
export function StorybookEntryList({
    sections,
    selectedId,
    onSelect,
}: {
    sections: readonly StorybookSection[];
    selectedId: string | null;
    onSelect: (id: string) => void;
}) {
    return (
        <div className="p-3 flex flex-col gap-4">
            {sections.map((section) => (
                <section key={section.id} aria-labelledby={`storybook-section-${section.id}`} className="flex flex-col gap-1">
                    <h3 id={`storybook-section-${section.id}`} className="px-3 text-xs font-semibold uppercase tracking-wide text-muted">
                        {section.label}
                    </h3>
                    {/* Entries sit indented under their heading (the shared sidebar button stays unindented elsewhere). */}
                    <div className="flex flex-col gap-1 pl-3">
                        {section.entries.map((entry) => (
                            <IdeasSidebarButton
                                key={entry.id}
                                selected={entry.id === selectedId}
                                onClick={() => onSelect(entry.id)}
                                label={entry.deprecated ? <span className="text-gray-400/80">{entry.name}</span> : entry.name}
                                detail={
                                    entry.deprecated ? (
                                        <span className="rounded border border-gray-600 bg-black/30 px-1.5 py-0.5 text-[10px] font-semibold leading-none text-gray-400">deprecated</span>
                                    ) : undefined
                                }
                            />
                        ))}
                    </div>
                </section>
            ))}
        </div>
    );
}

/** "From plan 0019: …" under an entry's description. */
function PlanBackLink({ planId }: { planId: string }) {
    const plan = PLANS.find((p) => p.id === planId);
    return (
        <p className="text-sm text-muted">
            From plan {planId}
            {plan && ': '}
            {plan && <Link to={ideasPath('plans', planId)} className="text-primary underline underline-offset-2 hover:text-white">{plan.title}</Link>}
        </p>
    );
}

/**
 * Storybook right side: the selected entry's examples (scrolling) above a fixed-height control panel.
 * Control values live in the URL query (`?node=mighty&pin=1`, see `storybookValuesFromSearchParams`), so a link
 * opens the page already set up. Each entry's last query is remembered, so switching entries and back keeps it.
 */
export default function StorybookView({ entry }: { entry: StorybookEntry | null }) {
    const [searchParams, setSearchParams] = useSearchParams();
    const lastQueryByEntry = useRef<Record<string, string>>({});
    const query = searchParams.toString();
    const entryId = entry?.id;

    // Back on an entry with a bare URL: restore the settings it had when we left it.
    useEffect(() => {
        if (!entryId || query) return;
        const saved = lastQueryByEntry.current[entryId];
        if (saved) setSearchParams(new URLSearchParams(saved), { replace: true });
        // Only on entry change: clearing the query (Reset) must not bring the old settings back.
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [entryId]);

    const values = useMemo(
        () => (entry ? storybookValuesFromSearchParams(entry.controls, new URLSearchParams(query)) : {}),
        [entry, query],
    );

    const writeValues = useCallback(
        (next: StorybookControlValues) => {
            if (!entry) return;
            const params = storybookSearchParams(entry.controls, next);
            lastQueryByEntry.current[entry.id] = params.toString();
            setSearchParams(params, { replace: true });
        },
        [entry, setSearchParams],
    );
    const setValues = useCallback((patch: StorybookControlValues) => writeValues({ ...values, ...patch }), [values, writeValues]);
    const setValue = useCallback(
        (id: string, value: StorybookControlValue) => writeValues({ ...values, [id]: value }),
        [values, writeValues],
    );
    const reset = useCallback(() => {
        if (entry) writeValues(defaultStorybookValues(entry.controls));
    }, [entry, writeValues]);

    if (!entry) {
        return <p className="p-4 text-sm text-muted">No storybook entries.</p>;
    }

    return (
        <div className="flex h-full min-h-0 flex-col">
            <div className="flex-1 min-h-0 overflow-auto p-4">
                <div className="mb-4">
                    <h3 className="text-lg font-semibold text-white">{entry.name}</h3>
                    {entry.description && <p className="text-sm text-muted">{entry.description}</p>}
                    {entry.planId && <PlanBackLink planId={entry.planId} />}
                </div>
                {entry.render(values, setValue, setValues)}
            </div>
            <StorybookControlPanel controls={entry.controls} values={values} onChange={setValue} onReset={reset} />
        </div>
    );
}
