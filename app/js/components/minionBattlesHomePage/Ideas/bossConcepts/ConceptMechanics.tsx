/**
 * Every mechanic idea for a concept, with the picks starred. Stars can be changed: the choice is kept in the page's
 * URL (`?picks=`) and copied as text. The ladder below follows the current picks.
 */
import React, { useState } from 'react';
import type { BossConcept, ConceptMechanic, ConceptSize, LadderStep } from './conceptTypes';

export const SIZE_CLASSES: Record<ConceptSize, string> = {
    Low: 'border-green-500/60 bg-green-900/40 text-green-300',
    Medium: 'border-amber-500/60 bg-amber-900/40 text-amber-300',
    Large: 'border-red-500/60 bg-red-900/40 text-red-300',
};

const STEP_LOOK: Record<LadderStep, { label: string; className: string }> = {
    hint: { label: 'Seen', className: 'border-sky-500/50 bg-sky-950/60 text-sky-200' },
    teach: { label: 'Taught', className: 'border-green-500/50 bg-green-950/60 text-green-200' },
    test: { label: 'Mixed in', className: 'border-amber-500/50 bg-amber-950/60 text-amber-200' },
    boss: { label: 'Boss', className: 'border-red-500/60 bg-red-950/60 text-red-200' },
};

/** Picks as kept in the URL; blank means the concept's own. `none` is an explicit empty list. */
export function readPicks(mechanics: readonly ConceptMechanic[], saved: string): ReadonlySet<string> {
    if (!saved) return new Set(mechanics.filter((m) => m.pick).map((m) => m.id));
    const ids = new Set(saved.split(','));
    return new Set(mechanics.filter((m) => ids.has(m.id)).map((m) => m.id));
}

export function writePicks(mechanics: readonly ConceptMechanic[], picks: ReadonlySet<string>): string {
    const same = mechanics.every((m) => m.pick === picks.has(m.id));
    if (same) return '';
    return mechanics.filter((m) => picks.has(m.id)).map((m) => m.id).join(',') || 'none';
}

export function SizeChip({ size }: { size: ConceptSize }) {
    return <span className={`shrink-0 rounded border px-1.5 py-0.5 text-[11px] font-semibold leading-none ${SIZE_CLASSES[size]}`}>{size}</span>;
}

/** Which mission shows, teaches and tests each mechanic, so no mission carries too many new things. */
export function MechanicLadder({ concept, picks }: { concept: BossConcept; picks: ReadonlySet<string> }) {
    const columns = [...concept.missions.map((m) => ({ id: m.id, name: m.name })), { id: 'boss', name: concept.boss.name }];
    const rows = concept.mechanics.filter((m) => picks.has(m.id));
    return (
        <div className="overflow-x-auto">
            <table className="w-full min-w-[820px] border-separate border-spacing-1 text-sm">
                <thead>
                    <tr>
                        <th className="w-36 px-2 py-1 text-left text-xs font-semibold text-muted">Mechanic</th>
                        {columns.map((c) => (
                            <th key={c.id} className="px-2 py-1 text-left text-xs font-semibold text-white">
                                {c.name}
                            </th>
                        ))}
                    </tr>
                </thead>
                <tbody>
                    {rows.map((m) => (
                        <tr key={m.id}>
                            <th className="px-2 py-1 text-left align-top font-semibold text-white">{m.name}</th>
                            {m.ladder ? (
                                columns.map((c) => {
                                    const rung = m.ladder?.[c.id];
                                    if (!rung) return <td key={c.id} className="rounded bg-surface/40" />;
                                    const look = STEP_LOOK[rung.step];
                                    return (
                                        <td key={c.id} className={`rounded border px-2 py-1.5 align-top text-xs leading-snug ${look.className}`}>
                                            <b className="block">{look.label}</b>
                                            {rung.how}
                                        </td>
                                    );
                                })
                            ) : (
                                <td colSpan={columns.length} className="rounded border border-dashed border-border-custom px-2 py-1.5 text-xs text-muted">
                                    Not placed in the missions yet. If you keep it, I will find its teaching spot.
                                </td>
                            )}
                        </tr>
                    ))}
                </tbody>
            </table>
        </div>
    );
}

export function ConceptMechanics({
    concept,
    saved,
    onSave,
    onWatch,
}: {
    concept: BossConcept;
    saved: string;
    onSave: (value: string) => void;
    onWatch: (demoId: string) => void;
}) {
    const picks = readPicks(concept.mechanics, saved);
    const [copied, setCopied] = useState(false);
    const [only, setOnly] = useState(false);
    const list = concept.mechanics.filter((m) => !only || picks.has(m.id));
    const toggle = (id: string) => {
        const next = new Set(picks);
        if (!next.delete(id)) next.add(id);
        setCopied(false);
        onSave(writePicks(concept.mechanics, next));
    };
    const copy = () => {
        const text = `${concept.name}, mechanics to keep:\n${concept.mechanics.filter((m) => picks.has(m.id)).map((m) => `- ${m.name}`).join('\n')}`;
        void navigator.clipboard?.writeText(text).then(() => setCopied(true));
    };
    const button = 'rounded border border-border-custom bg-surface-light px-3 py-1.5 text-xs font-semibold text-white hover:border-primary';
    return (
        <div className="flex flex-col gap-8">
            <section>
                <div className="mb-3 flex flex-wrap items-center gap-2">
                    <p className="mr-auto max-w-2xl text-sm text-gray-200">
                        {concept.mechanics.length} ideas, {picks.size} starred. The stars start on my favourites. Click a star to change your mind: the page address remembers it.
                    </p>
                    <button type="button" className={button} onClick={() => setOnly((o) => !o)}>
                        {only ? 'Show all' : 'Show starred only'}
                    </button>
                    <button type="button" className={button} onClick={copy}>
                        {copied ? 'Copied' : 'Copy starred list'}
                    </button>
                    {saved && (
                        <button type="button" className={button} onClick={() => onSave('')}>
                            Back to my picks
                        </button>
                    )}
                </div>
                <div className="grid gap-3 lg:grid-cols-2">
                    {list.map((m) => {
                        const on = picks.has(m.id);
                        return (
                            <article key={m.id} data-picked={on} className={`flex gap-3 rounded-lg border p-3 ${on ? 'border-amber-400/60 bg-surface-light' : 'border-border-custom bg-surface'}`}>
                                <button
                                    type="button"
                                    aria-pressed={on}
                                    aria-label={`${on ? 'Unstar' : 'Star'} ${m.name}`}
                                    onClick={() => toggle(m.id)}
                                    className={`h-8 w-8 shrink-0 text-2xl leading-none ${on ? 'text-amber-400' : 'text-gray-600 hover:text-amber-200'}`}
                                >
                                    {on ? '★' : '☆'}
                                </button>
                                <div className="min-w-0 flex-1 text-sm">
                                    <div className="mb-1 flex items-center gap-2">
                                        <h5 className="font-semibold text-white">{m.name}</h5>
                                        <SizeChip size={m.size} />
                                        {m.demo && (
                                            <button type="button" className="ml-auto text-xs font-semibold text-primary hover:underline" onClick={() => onWatch(m.demo!)}>
                                                Watch demo
                                            </button>
                                        )}
                                    </div>
                                    <p className="text-gray-200">{m.what}</p>
                                    <p className="mt-1 text-gray-300">
                                        <b className="text-green-300">Answer:</b> {m.answer}
                                    </p>
                                    <p className="mt-1 text-muted">
                                        <b>{m.pick ? 'Why I like it:' : 'What held it back:'}</b> {m.why}
                                    </p>
                                </div>
                            </article>
                        );
                    })}
                </div>
            </section>
            <section>
                <h4 className="mb-1 text-base font-semibold text-white">How the starred mechanics build up</h4>
                <p className="mb-3 max-w-3xl text-sm text-muted">
                    Read across: a mechanic is seen while harmless, met alone, mixed with others, and only then used by the boss.
                </p>
                <MechanicLadder concept={concept} picks={picks} />
            </section>
        </div>
    );
}
