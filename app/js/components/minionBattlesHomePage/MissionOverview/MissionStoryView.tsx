import React, { useEffect, useMemo, useRef } from 'react';
import { ArrowRight, CornerDownRight, X } from 'lucide-react';
import { MISSION_MAP, STORYLINES } from '../../../games/minion_battles/storylines';
import type { IBaseMissionDef } from '../../../games/minion_battles/storylines/BaseMissionDef';
import {
    buildMissionStoryOverview,
    type MidBattleStoryEntry,
    type StoryOptionView,
    type StoryStepView,
} from '../../../games/minion_battles/storylines/missionOverview/missionStoryOverview';
import { TestIds } from '../../../testing/testIds';
import { overviewMission } from './overviewMission';

const STORY_EDGES = STORYLINES.flatMap((s) => s.edges ?? []);
const missionName = (id: string) => MISSION_MAP[id]?.name ?? id;

function OptionList({ options }: { options: readonly StoryOptionView[] }) {
    if (options.length === 0) return <p className="text-xs italic text-muted">No static options.</p>;
    return (
        <ol className="flex flex-col gap-1">
            {options.map((o) => (
                <li key={o.id} className="rounded border border-border-custom bg-dark-900 px-2 py-1.5 text-xs">
                    <div className="flex items-baseline gap-2">
                        <span className="font-semibold text-gray-100">{o.title}</span>
                        <span className="font-mono text-[10px] text-muted">{o.id}</span>
                    </div>
                    {o.description && <p className="mt-0.5 text-gray-400">{o.description}</p>}
                    {o.leadsTo && (
                        <p className="mt-0.5 flex items-center gap-1 text-amber-300">
                            <ArrowRight size={12} className="shrink-0" />
                            {o.leadsTo}
                        </p>
                    )}
                </li>
            ))}
        </ol>
    );
}

function StepNumber({ n }: { n: number }) {
    return <span className="w-6 shrink-0 pt-0.5 text-right font-mono text-[10px] text-muted">{n + 1}</span>;
}

/** One story step: a dialogue box, a choice / vote panel, or a silent grant. */
function StoryStep({ step }: { step: StoryStepView }) {
    switch (step.kind) {
        case 'dialogue':
            return (
                <li className="flex gap-2" data-testid={step.continuesPrevious ? TestIds.missionStoryContinuation : undefined}>
                    <StepNumber n={step.index} />
                    <div
                        className={`min-w-0 flex-1 rounded border border-border-custom bg-surface-light px-3 py-2 ${
                            step.continuesPrevious || step.continuesNext ? 'border-l-4 border-l-amber-400' : ''
                        }`}
                    >
                        <div className="flex items-baseline gap-2">
                            <span className="text-sm font-bold" style={{ color: step.speakerColor ?? '#ffffff' }}>
                                {step.speakerName}
                            </span>
                            {step.textEffect && <span className="text-[10px] uppercase tracking-wide text-purple-300">{step.textEffect}</span>}
                            {step.continuesPrevious && (
                                <span
                                    title="Same speaker as the box before: one line split across two dialogue boxes"
                                    className="ml-auto inline-flex items-center gap-1 rounded bg-amber-500/15 px-1.5 text-[10px] font-medium text-amber-300"
                                >
                                    <CornerDownRight size={11} />
                                    continues from the box above
                                </span>
                            )}
                        </div>
                        <p className="mt-1 whitespace-pre-line text-sm leading-relaxed text-gray-200">{step.text}</p>
                    </div>
                </li>
            );
        case 'choice':
            return (
                <li className="flex gap-2">
                    <StepNumber n={step.index} />
                    <div className="min-w-0 flex-1 rounded border border-primary/60 px-3 py-2">
                        <p className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-primary">
                            Choice <span className="font-mono normal-case text-muted">{step.choiceId}</span>
                        </p>
                        <OptionList options={step.options} />
                        {step.notes.map((n) => (
                            <p key={n} className="mt-1 text-[11px] italic text-muted">{n}</p>
                        ))}
                    </div>
                </li>
            );
        case 'groupVote':
            return (
                <li className="flex gap-2">
                    <StepNumber n={step.index} />
                    <div className="min-w-0 flex-1 rounded border border-primary/60 px-3 py-2">
                        <p className="mb-1 text-xs font-semibold uppercase tracking-wide text-primary">
                            Group vote <span className="font-mono normal-case text-muted">{step.voteId}</span>
                        </p>
                        <p className="mb-1.5 text-sm text-gray-200">{step.text}</p>
                        <OptionList options={step.options} />
                        {step.notes.map((n) => (
                            <p key={n} className="mt-1 text-[11px] italic text-muted">{n}</p>
                        ))}
                    </div>
                </li>
            );
        case 'silent':
            return (
                <li className="flex gap-2">
                    <StepNumber n={step.index} />
                    <p className="flex-1 rounded border border-dashed border-border-custom px-3 py-1 text-xs italic text-gray-400">
                        No box: {step.summary}
                    </p>
                </li>
            );
    }
}

function StorySteps({ steps, empty }: { steps: readonly StoryStepView[]; empty: string }) {
    if (steps.length === 0) return <p className="text-sm italic text-muted">{empty}</p>;
    return (
        <ol className="flex flex-col gap-1.5">
            {steps.map((s) => (
                <StoryStep key={s.index} step={s} />
            ))}
        </ol>
    );
}

function MidBattleEntry({ entry }: { entry: MidBattleStoryEntry }) {
    return (
        <li className="rounded border border-border-custom p-2">
            <p className="mb-1.5 flex flex-wrap items-baseline gap-x-2 text-xs">
                <span className="font-semibold text-amber-300">When {entry.trigger}</span>
                <span className="text-muted">
                    {entry.source} · {entry.channel === 'chat' ? 'battle chat' : 'story'}
                </span>
            </p>
            <StorySteps steps={entry.steps} empty="No lines." />
        </li>
    );
}

function Section({ title, subtitle, testId, children }: { title: string; subtitle: string; testId: string; children: React.ReactNode }) {
    return (
        <section data-testid={testId} className="border-b border-border-custom px-4 py-3">
            <h3 className="text-sm font-semibold uppercase tracking-wide text-gray-100">{title}</h3>
            <p className="mb-2 text-[11px] text-muted">{subtitle}</p>
            {children}
        </section>
    );
}

/**
 * The selected mission's story, read-only: pre-mission story, what is said mid-battle and what
 * triggers it, post-mission story, every choice with what it grants, and where results lead.
 * Consecutive boxes by the same speaker are marked as one line split across boxes.
 */
export default function MissionStoryView({
    mission,
    onClose,
    onSelectMission,
}: {
    mission: IBaseMissionDef;
    onClose: () => void;
    /** Select a "Leads to" mission in the overview; the story view stays open on it. */
    onSelectMission: (missionId: string) => void;
}) {
    const story = useMemo(() => buildMissionStoryOverview(mission, { edges: STORY_EDGES, missionName }), [mission]);
    const scrollRef = useRef<HTMLDivElement>(null);
    // Following a "Leads to" link keeps this view open; start the new mission's story at the top.
    useEffect(() => {
        scrollRef.current?.scrollTo({ top: 0 });
    }, [mission]);

    return (
        <div
            data-classname="MissionStoryView"
            data-testid={TestIds.missionStoryView}
            role="dialog"
            aria-label={`${mission.name} story`}
            className="absolute inset-0 z-20 flex flex-col bg-surface"
        >
            <div className="flex shrink-0 items-center gap-2 border-b border-border-custom px-4 py-2">
                <h2 className="text-sm font-semibold text-white">{mission.name}: story &amp; choices</h2>
                <span className="text-[11px] text-muted">
                    One box per step · <span className="text-amber-300">amber left edge</span> = one speaker's line split across consecutive boxes
                </span>
                <button
                    type="button"
                    onClick={onClose}
                    aria-label="Close story view"
                    className="ml-auto rounded border border-border-custom p-1 text-gray-300 hover:bg-surface-light hover:text-white"
                >
                    <X size={14} />
                </button>
            </div>
            <div ref={scrollRef} className="min-h-0 flex-1 overflow-y-auto">
                <Section title="Start of story" subtitle="Pre-mission story, before the battle loads" testId={TestIds.missionStoryPre}>
                    <StorySteps steps={story.pre} empty="No pre-mission story." />
                </Section>
                <Section
                    title="Middle of story"
                    subtitle="Said during the battle, with the trigger that says it"
                    testId={TestIds.missionStoryMid}
                >
                    {story.mid.length === 0 ? (
                        <p className="text-sm italic text-muted">Nothing is said during this battle.</p>
                    ) : (
                        <ul className="flex flex-col gap-2">
                            {story.mid.map((e) => (
                                <MidBattleEntry key={e.key} entry={e} />
                            ))}
                        </ul>
                    )}
                </Section>
                <Section title="End of story" subtitle="Post-mission story, after victory" testId={TestIds.missionStoryPost}>
                    <StorySteps steps={story.post} empty="No post-mission story." />
                </Section>
                <Section title="Leads to" subtitle="Storyline edges from this mission's results" testId={TestIds.missionStoryOutcomes}>
                    {story.outcomes.length === 0 ? (
                        <p className="text-sm italic text-muted">No storyline edge starts at this mission.</p>
                    ) : (
                        <ul className="flex flex-col gap-1 text-xs">
                            {story.outcomes.map((o) => (
                                <li key={`${o.result}-${o.toMissionId}`} className="flex flex-wrap items-center gap-2">
                                    <span className="rounded bg-dark-900 px-1.5 py-0.5 font-mono text-gray-300">{o.result}</span>
                                    <ArrowRight size={12} className="text-muted" />
                                    {overviewMission(o.toMissionId) ? (
                                        <button
                                            type="button"
                                            data-testid={`${TestIds.missionStoryOutcomePrefix}${o.toMissionId}`}
                                            onClick={() => onSelectMission(o.toMissionId)}
                                            title="Show this mission in the overview"
                                            className="font-medium text-primary underline decoration-dotted underline-offset-2 hover:text-white"
                                        >
                                            {o.toMissionName}
                                        </button>
                                    ) : (
                                        <span className="font-medium text-gray-100" title="No battle, so not in the overview">
                                            {o.toMissionName}
                                        </span>
                                    )}
                                    <span className="font-mono text-[10px] text-muted">{o.toMissionId}</span>
                                    {o.isSideMission && <span className="text-purple-300">side mission</span>}
                                    {o.requiresQuestBankId && <span className="text-muted">needs quest bank {o.requiresQuestBankId}</span>}
                                </li>
                            ))}
                        </ul>
                    )}
                </Section>
            </div>
        </div>
    );
}
