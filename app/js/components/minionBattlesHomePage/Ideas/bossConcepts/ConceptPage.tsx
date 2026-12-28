/** One boss wing concept, a section at a time: overview, demos, story, missions, map, mechanics, boss, enemies, build notes. */
import React, { useEffect, useState } from 'react';
import type { BeatKind, BossConcept, ConceptEnemy, ConceptMission, ConceptSectionId, FightTimeline, PartyRow } from './conceptTypes';
import { ConceptMap } from './ConceptMap';
import { ConceptMechanics, MechanicLadder, SizeChip, readPicks } from './ConceptMechanics';
import { ConceptStory } from './ConceptStory';
import { DemoStage } from './demo/DemoStage';
import type { DemoDef } from './demo/demoWorld';

export const CONCEPT_SECTIONS: readonly { value: ConceptSectionId; label: string }[] = [
    { value: 'overview', label: 'Overview' },
    { value: 'demos', label: 'Demos' },
    { value: 'story', label: 'Story' },
    { value: 'missions', label: 'Missions and big moments' },
    { value: 'map', label: 'Map' },
    { value: 'mechanics', label: 'Mechanics list' },
    { value: 'boss', label: 'Boss fight' },
    { value: 'enemies', label: 'Enemies' },
    { value: 'build', label: 'Build notes' },
];

/** A concept's tabs, in its own order. */
export function conceptSections(concept: BossConcept): readonly { value: ConceptSectionId; label: string }[] {
    return concept.sections ? concept.sections.map((id) => CONCEPT_SECTIONS.find((s) => s.value === id)!) : CONCEPT_SECTIONS;
}

export interface ConceptPageProps {
    concept: BossConcept;
    section: string;
    mapId: string;
    sceneId: string;
    picks: string;
    /** 0..1 holds every demo on that part of its loop. */
    freezeAt: number | null;
    speed: number;
    /** Heroes in every demo, for concepts with `parties`. */
    players: number | undefined;
    onSection: (id: ConceptSectionId) => void;
    onPlayers: (n: number) => void;
    onMap: (id: string) => void;
    onScene: (id: string) => void;
    onPicks: (value: string) => void;
}

const BEAT_LOOK: Record<BeatKind, { label: string; dot: string }> = {
    calm: { label: 'Quiet', dot: 'bg-sky-400' },
    teach: { label: 'New', dot: 'bg-green-400' },
    fight: { label: 'Fight', dot: 'bg-red-400' },
    big: { label: 'Big moment', dot: 'bg-amber-400' },
};

function Heading({ children }: { children: React.ReactNode }) {
    return <h4 className="mb-2 text-base font-semibold text-white">{children}</h4>;
}

/** How many heroes the demos show. */
function PartySize({ concept, players, onPlayers }: Pick<ConceptPageProps, 'concept' | 'players' | 'onPlayers'>) {
    if (!concept.parties) return null;
    return (
        <div className="flex flex-wrap items-center gap-2 text-sm text-gray-200" role="group" aria-label="Heroes in the demos">
            <span>Watch with</span>
            {concept.parties.map((n) => (
                <button
                    key={n}
                    type="button"
                    aria-pressed={n === players}
                    onClick={() => onPlayers(n)}
                    className={`rounded border px-3 py-1 text-xs font-semibold ${n === players ? 'border-primary bg-surface-light text-white' : 'border-border-custom text-gray-300 hover:text-white'}`}
                >
                    {n === 1 ? '1 hero' : `${n} heroes`}
                </button>
            ))}
        </div>
    );
}

function DemoCard({ def, freezeAt, speed, players }: { def: DemoDef; freezeAt: number | null; speed: number; players: number | undefined }) {
    return (
        <article id={`demo-${def.id}`} className="flex flex-wrap items-start gap-5">
            <DemoStage def={def} freezeAt={freezeAt} speed={speed} players={players} />
            <div className="min-w-[240px] flex-1">
                <Heading>{def.title}</Heading>
                <p className="text-sm text-gray-200">{def.caption}</p>
                {def.notes && (
                    <ul className="mt-3 list-disc space-y-1.5 pl-5 text-sm text-gray-300">
                        {def.notes.map((n) => (
                            <li key={n}>{n}</li>
                        ))}
                    </ul>
                )}
            </div>
        </article>
    );
}

function Overview({ concept, freezeAt, speed, picks, players, onPlayers }: Pick<ConceptPageProps, 'concept' | 'freezeAt' | 'speed' | 'picks' | 'players' | 'onPlayers'>) {
    const demo = concept.demos.find((d) => d.id === concept.heroDemo) ?? concept.demos[0];
    return (
        <div className="flex flex-col gap-8">
            <div className="flex flex-wrap items-start gap-5">
                <DemoStage def={demo} freezeAt={freezeAt} speed={speed} players={players} />
                <div className="min-w-[260px] flex-1">
                    <div className="mb-3 flex items-center gap-3">
                        <img src={concept.boss.sprite} alt="" width={64} height={64} className="rounded-full" style={{ boxShadow: `0 0 0 3px ${concept.accent}` }} />
                        <div>
                            <p className="text-lg font-bold text-white">{concept.boss.name}</p>
                            <p className="text-sm text-muted">{concept.boss.line}</p>
                        </div>
                    </div>
                    {concept.pitch.map((p) => (
                        <p key={p} className="mb-2 text-sm leading-relaxed text-gray-200">
                            {p}
                        </p>
                    ))}
                    {concept.parties && (
                        <div className="mt-4">
                            <PartySize concept={concept} players={players} onPlayers={onPlayers} />
                        </div>
                    )}
                </div>
            </div>
            <section>
                <Heading>Themes</Heading>
                <div className="grid gap-3 md:grid-cols-3">
                    {concept.themes.map((t) => (
                        <div key={t.title} className="rounded-lg border border-border-custom bg-surface p-3 text-sm">
                            <p className="mb-1 font-semibold text-white">{t.title}</p>
                            <p className="text-gray-300">{t.text}</p>
                            <p className="mt-2 text-muted">
                                <b>Seen in:</b> {t.seen}
                            </p>
                        </div>
                    ))}
                </div>
            </section>
            {concept.missions.length > 0 && (
                <section>
                    <Heading>How the boss is taught before you meet it</Heading>
                    <MechanicLadder concept={concept} picks={readPicks(concept.mechanics, picks)} />
                </section>
            )}
            <section>
                <Heading>Where it stands</Heading>
                <dl className="grid gap-x-6 gap-y-2 text-sm md:grid-cols-[180px_1fr]">
                    {concept.verdict.map((v) => (
                        <React.Fragment key={v.label}>
                            <dt className="font-semibold text-white">{v.label}</dt>
                            <dd className="mb-2 text-gray-300">{v.text}</dd>
                        </React.Fragment>
                    ))}
                </dl>
            </section>
            {concept.aside}
        </div>
    );
}

const MISSION_STATUS: Record<NonNullable<ConceptMission['status']>, { label: string; className: string }> = {
    built: { label: 'built', className: 'border-green-500/60 text-green-300' },
    placeholder: { label: 'placeholder in the game', className: 'border-amber-500/60 text-amber-300' },
};

function Missions({ concept, onMap, onWatch }: { concept: BossConcept; onMap: (id: string) => void; onWatch: (demoId: string) => void }) {
    const big = concept.missions.flatMap((m) => m.beats.filter((b) => b.kind === 'big').map((b) => ({ ...b, mission: m.name })));
    const link = 'rounded border border-border-custom bg-surface-light px-3 py-1 text-xs font-semibold text-white hover:border-primary';
    return (
        <div className="flex flex-col gap-8">
            <section>
                <Heading>Big moments</Heading>
                <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-3">
                    {big.map((b) => (
                        <div key={b.title} className="rounded-lg border border-amber-400/50 bg-surface-light p-3 text-sm">
                            <p className="text-xs text-muted">{b.mission}</p>
                            <p className="mb-1 font-semibold text-amber-200">{b.title}</p>
                            <p className="text-gray-200">{b.text}</p>
                        </div>
                    ))}
                </div>
            </section>
            {concept.missions.map((m, i) => (
                <section key={m.id}>
                    <h4 className="text-base font-semibold text-white">
                        {i + 1}. {m.name}
                        {m.status && <span className={`ml-2 rounded border px-1.5 py-0.5 align-middle text-[11px] font-semibold ${MISSION_STATUS[m.status].className}`}>{MISSION_STATUS[m.status].label}</span>}
                    </h4>
                    <p className="mb-3 text-xs text-muted">{m.replaces}</p>
                    {(m.map || m.demos) && (
                        <div className="mb-3 flex flex-wrap gap-1.5">
                            {m.map && (
                                <button type="button" className={link} onClick={() => onMap(m.map!)}>
                                    See the map
                                </button>
                            )}
                            {m.demos?.map((id) => (
                                <button key={id} type="button" className={link} onClick={() => onWatch(id)}>
                                    Watch: {concept.demos.find((d) => d.id === id)?.title ?? id}
                                </button>
                            ))}
                        </div>
                    )}
                    <div className="grid gap-5 lg:grid-cols-[1fr_300px]">
                        <ol className="flex flex-col">
                            {m.beats.map((b, k) => (
                                <li key={b.title} className="flex gap-3">
                                    <span className="flex w-3 flex-col items-center">
                                        <span className={`mt-1.5 h-3 w-3 shrink-0 rounded-full ${BEAT_LOOK[b.kind].dot}`} />
                                        {k < m.beats.length - 1 && <span className="w-px flex-1 bg-border-custom" />}
                                    </span>
                                    <div className="pb-4 text-sm">
                                        <p className="font-semibold text-white">
                                            {b.title} <span className="ml-1 text-xs font-normal text-muted">{BEAT_LOOK[b.kind].label}</span>
                                        </p>
                                        <p className="text-gray-300">{b.text}</p>
                                    </div>
                                </li>
                            ))}
                        </ol>
                        <dl className="self-start rounded-lg border border-border-custom bg-surface p-3 text-sm">
                            {[
                                ['The one new thing', m.newThing],
                                ['Objective', m.objective],
                                ['Spawns', m.spawns],
                                ...(m.tutorial ? [['Tutorial', m.tutorial]] : []),
                                ['You leave knowing', m.leavesKnowing],
                            ].map(([label, text]) => (
                                <React.Fragment key={label}>
                                    <dt className="text-xs font-semibold text-muted">{label}</dt>
                                    <dd className="mb-2.5 text-gray-200">{text}</dd>
                                </React.Fragment>
                            ))}
                        </dl>
                    </div>
                </section>
            ))}
        </div>
    );
}

function Timeline({ timeline, accent, corner = 'His health' }: { timeline: FightTimeline; accent: string; corner?: string }) {
    return (
        <div className="overflow-x-auto">
            <table className="w-full min-w-[820px] border-separate border-spacing-1 text-sm">
                <thead>
                    <tr>
                        <th className="w-40 px-2 py-1 text-left text-xs font-semibold text-muted">{timeline.corner ?? corner}</th>
                        {timeline.columns.map((c) => (
                            <th key={c} className="px-2 py-1 text-left text-xs font-semibold" style={{ color: accent }}>
                                {c}
                            </th>
                        ))}
                    </tr>
                </thead>
                <tbody>
                    {timeline.rows.map((r) => (
                        <tr key={r.label}>
                            <th className="px-2 py-1 text-left align-top font-semibold text-white">{r.label}</th>
                            {r.cells.map((cell, i) => (
                                <td key={i} className={`rounded px-2 py-1.5 align-top text-gray-200 ${cell ? 'bg-surface-light' : 'bg-surface/40'}`}>
                                    {cell}
                                </td>
                            ))}
                        </tr>
                    ))}
                </tbody>
            </table>
        </div>
    );
}

function PartyTable({ rows }: { rows: readonly PartyRow[] }) {
    return (
        <div className="overflow-x-auto">
            <table className="w-full min-w-[820px] border-separate border-spacing-1 text-sm">
                <thead>
                    <tr className="text-left text-xs font-semibold">
                        <th className="w-40 px-2 py-1 text-muted">Part</th>
                        <th className="px-2 py-1 text-green-300">Alone</th>
                        <th className="px-2 py-1 text-green-300">Two heroes</th>
                        <th className="px-2 py-1 text-muted">Three or more</th>
                    </tr>
                </thead>
                <tbody>
                    {rows.map((r) => (
                        <tr key={r.what}>
                            <th className="px-2 py-1.5 text-left align-top font-semibold text-white">{r.what}</th>
                            <td className="rounded bg-surface-light px-2 py-1.5 align-top text-gray-200">{r.solo}</td>
                            <td className="rounded bg-surface-light px-2 py-1.5 align-top text-gray-200">{r.duo}</td>
                            <td className="rounded bg-surface px-2 py-1.5 align-top text-gray-300">{r.more}</td>
                        </tr>
                    ))}
                </tbody>
            </table>
        </div>
    );
}

function BossFight({ concept }: { concept: BossConcept }) {
    const { boss } = concept;
    const fade = Math.min(0.22, 0.66 / boss.phases.length);
    return (
        <div className="flex flex-col gap-6">
            <div className="flex items-center gap-4">
                <img src={boss.sprite} alt="" width={112} height={112} className="rounded-full" style={{ boxShadow: `0 0 0 4px ${concept.accent}` }} />
                <div>
                    <p className="text-xl font-bold text-white">{boss.name}</p>
                    <p className="mb-2 text-sm text-gray-200">{boss.line}</p>
                    <dl className="flex flex-wrap gap-x-6 gap-y-1 text-sm">
                        {[
                            ['Size', boss.size],
                            ['Health', boss.health],
                            ['Speed', boss.speed],
                            ['Arena', boss.arena],
                        ].map(([k, v]) => (
                            <div key={k} className="flex gap-1.5">
                                <dt className="text-muted">{k}</dt>
                                <dd className="font-semibold text-white">{v}</dd>
                            </div>
                        ))}
                    </dl>
                </div>
            </div>
            <div>
                <div className="flex h-7 overflow-hidden rounded border border-border-custom">
                    {boss.phases.map((p, i) => (
                        <div
                            key={p.name}
                            className="flex items-center justify-center border-r border-black text-xs font-bold text-black last:border-r-0"
                            style={{ width: `${p.from - p.to}%`, background: concept.accent, opacity: 1 - i * fade }}
                        >
                            <span className="truncate px-1">{p.name}</span>
                        </div>
                    ))}
                </div>
                <div className="mt-1 flex justify-between text-xs text-muted">
                    <span>{boss.clock?.start ?? '100% health'}</span>
                    <span>{boss.clock?.end ?? '0%'}</span>
                </div>
            </div>
            <div className="grid gap-3 md:grid-cols-3">
                {boss.phases.map((p, i) => (
                    <article key={p.name} className="rounded-lg border border-border-custom bg-surface p-3 text-sm">
                        <p className="text-xs text-muted">
                            Phase {i + 1}, {p.when ?? `${p.from}% to ${p.to}%`}
                        </p>
                        <h5 className="mb-1 font-semibold text-white">{p.name}</h5>
                        <p className="text-gray-200">{p.text}</p>
                        <ul className="my-2 list-disc space-y-1 pl-5 text-gray-300">
                            {p.uses.map((u) => (
                                <li key={u}>{u}</li>
                            ))}
                        </ul>
                        <p className="text-gray-300">
                            <b className="text-green-300">Answer:</b> {p.answer}
                        </p>
                    </article>
                ))}
            </div>
            {boss.rules && (
                <section>
                    <Heading>Rules for every attack</Heading>
                    <dl className="grid gap-x-6 gap-y-2 text-sm md:grid-cols-[200px_1fr]">
                        {boss.rules.map((r) => (
                            <React.Fragment key={r.title}>
                                <dt className="font-semibold text-white">{r.title}</dt>
                                <dd className="mb-2 max-w-3xl text-gray-300">{r.text}</dd>
                            </React.Fragment>
                        ))}
                    </dl>
                </section>
            )}
            {boss.timeline && (
                <section>
                    <Heading>How it builds up</Heading>
                    <Timeline timeline={boss.timeline} accent={concept.accent} />
                </section>
            )}
            {boss.party && (
                <section>
                    <Heading>Alone and together</Heading>
                    <PartyTable rows={boss.party} />
                </section>
            )}
            {boss.notes && (
                <ul className="max-w-3xl list-disc space-y-1.5 pl-5 text-sm text-gray-300">
                    {boss.notes.map((n) => (
                        <li key={n}>{n}</li>
                    ))}
                </ul>
            )}
        </div>
    );
}

const STATUS_CLASSES: Record<ConceptEnemy['status'], string> = {
    'in game': 'border-green-500/60 text-green-300',
    'new look': 'border-sky-500/60 text-sky-300',
    new: 'border-fuchsia-500/60 text-fuchsia-300',
};

function Enemies({ concept }: { concept: BossConcept }) {
    return (
        <div className="grid gap-3 lg:grid-cols-2">
            {concept.enemies.map((e) => (
                <article key={e.name} className={`flex gap-4 rounded-lg border border-border-custom bg-surface p-3 text-sm ${e.compare ? 'lg:col-span-2' : ''}`}>
                    <img src={e.sprite} alt="" width={76} height={76} className="h-[76px] w-[76px] shrink-0 rounded-full" />
                    <div className="min-w-0 flex-1">
                        <div className="mb-1 flex flex-wrap items-center gap-2">
                            <h5 className="font-semibold text-white">{e.name}</h5>
                            <span className={`rounded border px-1.5 py-0.5 text-[11px] font-semibold leading-none ${STATUS_CLASSES[e.status]}`}>{e.status}</span>
                            {e.status !== 'in game' && <SizeChip size={e.size} />}
                        </div>
                        <p className="text-muted">{e.stats}</p>
                        <p className="mt-1 text-gray-200">{e.does}</p>
                        <p className="mt-1 text-gray-300">
                            <b>Where:</b> {e.where}
                        </p>
                        {e.compare && (
                            <div className="mt-3">
                                <Timeline timeline={e.compare} accent={concept.accent} corner="" />
                            </div>
                        )}
                    </div>
                </article>
            ))}
        </div>
    );
}

function Build({ concept }: { concept: BossConcept }) {
    const { reuse, fresh, questions, decisions, steps } = concept.build;
    return (
        <div className="flex flex-col gap-8">
            {decisions && (
                <section>
                    <Heading>Decided</Heading>
                    <ol className="max-w-3xl list-decimal space-y-2 pl-5 text-sm text-gray-200">
                        {decisions.map((d) => (
                            <li key={d}>{d}</li>
                        ))}
                    </ol>
                </section>
            )}
            {questions.length > 0 && (
                <section>
                    <Heading>Questions I need you to answer</Heading>
                    <ol className="max-w-3xl list-decimal space-y-2 pl-5 text-sm text-gray-200">
                        {questions.map((q) => (
                            <li key={q}>{q}</li>
                        ))}
                    </ol>
                </section>
            )}
            {steps && (
                <section>
                    <Heading>Build order</Heading>
                    <ol className="max-w-3xl list-decimal space-y-2 pl-5 text-sm text-gray-300">
                        {steps.map((s) => (
                            <li key={s.what}>
                                <b className="text-white">{s.what}.</b> {s.text}
                            </li>
                        ))}
                    </ol>
                </section>
            )}
            <section>
                <Heading>New pieces, built so other missions can use them</Heading>
                <ul className="flex flex-col gap-2">
                    {fresh.map((f) => (
                        <li key={f.what} className="flex items-start gap-3 rounded border border-border-custom bg-surface p-3 text-sm">
                            <SizeChip size={f.size} />
                            <span className="text-gray-300">
                                <b className="text-white">{f.what}.</b> {f.note}
                            </span>
                        </li>
                    ))}
                </ul>
            </section>
            <section>
                <Heading>Already in the game</Heading>
                <ul className="grid gap-2 text-sm md:grid-cols-2">
                    {reuse.map((r) => (
                        <li key={r.what} className="rounded border border-border-custom bg-surface p-3 text-gray-300">
                            <b className="text-white">{r.what}.</b> {r.where}
                        </li>
                    ))}
                </ul>
            </section>
        </div>
    );
}

export function ConceptPage(props: ConceptPageProps) {
    const { concept, section, mapId, sceneId, picks, freezeAt, speed, players, onSection, onPlayers, onMap, onScene, onPicks } = props;
    const [jump, setJump] = useState<string | null>(null);

    useEffect(() => {
        if (section !== 'demos' || !jump) return;
        document.getElementById(`demo-${jump}`)?.scrollIntoView({ block: 'start' });
        setJump(null);
    }, [section, jump]);

    const view = concept.maps.find((m) => m.id === mapId) ?? concept.maps[0];
    const watch = (demoId: string) => {
        setJump(demoId);
        onSection('demos');
    };
    return (
        <div className="flex flex-col gap-5">
            <header>
                <p className="max-w-3xl text-base" style={{ color: concept.accent }}>
                    {concept.tagline}
                </p>
            </header>
            <nav className="flex flex-wrap gap-1.5" aria-label="Sections">
                {conceptSections(concept).map((s) => (
                    <button
                        key={s.value}
                        type="button"
                        aria-current={s.value === section}
                        onClick={() => onSection(s.value)}
                        className={`rounded px-3 py-1.5 text-sm font-semibold ${s.value === section ? 'bg-primary text-black' : 'bg-surface-light text-gray-200 hover:text-white'}`}
                    >
                        {s.label}
                    </button>
                ))}
            </nav>
            {section === 'overview' && <Overview concept={concept} freezeAt={freezeAt} speed={speed} picks={picks} players={players} onPlayers={onPlayers} />}
            {section === 'demos' && (
                <div className="flex flex-col gap-10">
                    {concept.parties && (
                        <div className="-mb-5 flex flex-col gap-2">
                            <PartySize concept={concept} players={players} onPlayers={onPlayers} />
                            <p className="max-w-3xl text-sm text-muted">
                                Click a demo to play it: hold the mouse to lead the first hero, Space to dodge towards the mouse, F to raise the shield towards it.
                            </p>
                        </div>
                    )}
                    {concept.demos.map((d) => (
                        <DemoCard key={d.id} def={d} freezeAt={freezeAt} speed={speed} players={players} />
                    ))}
                </div>
            )}
            {section === 'story' && <ConceptStory concept={concept} sceneId={sceneId} onScene={onScene} />}
            {section === 'missions' && (
                <Missions
                    concept={concept}
                    onMap={(id) => {
                        onMap(id);
                        onSection('map');
                    }}
                    onWatch={watch}
                />
            )}
            {section === 'map' && (
                <div className="flex flex-col gap-4">
                    {concept.maps.length > 1 && (
                        <div className="flex flex-wrap gap-1.5">
                            {concept.maps.map((m) => (
                                <button
                                    key={m.id}
                                    type="button"
                                    onClick={() => onMap(m.id)}
                                    className={`rounded border px-3 py-1 text-xs font-semibold ${m.id === view.id ? 'border-primary text-white' : 'border-border-custom text-gray-300 hover:text-white'}`}
                                >
                                    {m.label}
                                </button>
                            ))}
                        </div>
                    )}
                    <ConceptMap key={view.id} view={view} />
                </div>
            )}
            {section === 'mechanics' && (
                <ConceptMechanics
                    concept={concept}
                    saved={picks}
                    onSave={onPicks}
                    onWatch={watch}
                />
            )}
            {section === 'boss' && <BossFight concept={concept} />}
            {section === 'enemies' && <Enemies concept={concept} />}
            {section === 'build' && <Build concept={concept} />}
        </div>
    );
}
