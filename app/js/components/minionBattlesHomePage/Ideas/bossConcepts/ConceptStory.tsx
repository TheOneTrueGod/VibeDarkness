/** A concept's story pages, read one line at a time with the game's own Back / Next buttons. */
import React, { useState } from 'react';
import StoryFloatingActions from '../../../../games/minion_battles/ui/pages/preMissionStory/StoryFloatingActions';
import type { BossConcept } from './conceptTypes';

function StoryReel({ lines, accent }: { lines: BossConcept['story']['scenes'][number]['lines']; accent: string }) {
    const [at, setAt] = useState(0);
    const line = lines[at];
    return (
        <div className="overflow-hidden rounded-lg border border-border-custom bg-black" style={{ width: 640, maxWidth: '100%' }}>
            <div
                className="relative flex h-60 items-center justify-center gap-6"
                style={{ background: `radial-gradient(ellipse at 50% 40%, ${line.tint ?? `${accent}33`}, #07060c 72%)` }}
            >
                {line.cast?.map((c, i) => (
                    <img key={`${at}-${i}`} src={c.sprite} alt="" width={c.size ?? 104} height={c.size ?? 104} className="rounded-full" style={{ opacity: c.dim ? 0.3 : 1 }} />
                ))}
                <div className="absolute inset-x-0 bottom-3 flex justify-center">
                    <StoryFloatingActions
                        canGoBack={at > 0}
                        onBack={() => setAt((n) => Math.max(0, n - 1))}
                        showNext={at < lines.length - 1}
                        onNext={() => setAt((n) => Math.min(lines.length - 1, n + 1))}
                    />
                </div>
            </div>
            <div className="min-h-[92px] border-t-2 border-border-custom bg-surface-light p-4">
                {line.speaker && <p className="mb-1 text-sm font-semibold text-primary">{line.speaker}</p>}
                <p className="text-base leading-relaxed text-white">{line.text}</p>
            </div>
            <p className="bg-surface-light px-4 pb-2 text-right text-xs text-muted">
                {at + 1} of {lines.length}
            </p>
        </div>
    );
}

export function ConceptStory({ concept, sceneId, onScene }: { concept: BossConcept; sceneId: string; onScene: (id: string) => void }) {
    const { scenes, threads } = concept.story;
    const scene = scenes.find((s) => s.id === sceneId) ?? scenes[0];
    return (
        <div className="flex flex-col gap-6">
            <div className="flex flex-wrap items-start gap-5">
                <div className="flex w-56 shrink-0 flex-col gap-1.5">
                    {scenes.map((s) => (
                        <button
                            key={s.id}
                            type="button"
                            onClick={() => onScene(s.id)}
                            className={`rounded border px-3 py-2 text-left text-sm ${s.id === scene.id ? 'border-primary bg-surface-light text-white' : 'border-border-custom bg-surface text-gray-300 hover:border-primary'}`}
                        >
                            <span className="block text-xs text-muted">{s.when}</span>
                            <span className="font-semibold">{s.title}</span>
                        </button>
                    ))}
                </div>
                <StoryReel key={scene.id} lines={scene.lines} accent={concept.accent} />
            </div>
            <section>
                <h4 className="mb-2 text-base font-semibold text-white">Left open for you</h4>
                <p className="mb-3 max-w-3xl text-sm text-muted">None of the pages above decide these. Each has a few ways it could go.</p>
                <div className="grid gap-3 md:grid-cols-2">
                    {threads.map((t) => (
                        <div key={t.question} className="rounded border border-border-custom bg-surface p-3 text-sm">
                            <p className="mb-1.5 font-semibold text-white">{t.question}</p>
                            <ul className="list-disc space-y-1 pl-5 text-gray-300">
                                {t.options.map((o) => (
                                    <li key={o}>{o}</li>
                                ))}
                            </ul>
                        </div>
                    ))}
                </div>
            </section>
        </div>
    );
}
