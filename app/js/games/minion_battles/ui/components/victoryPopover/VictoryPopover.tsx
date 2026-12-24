/**
 * Victory popover: one consistently placed, centred card that plays the whole end-of-mission flow in order
 * (objectives crossed off, "Victory" title, Hunger to HP conversion, rewards, Continue). Timings live in
 * `victorySequence.ts`.
 */
import type { AccountKnowledgeMap } from '../../../../../accountKnowledge';
import React, { useEffect, useState, useSyncExternalStore } from 'react';
import { TestIds } from '../../../../../testing/testIds';
import { getFastVictorySequence, subscribeFastVictorySequence } from '../../../../../debugFlags';
import type { CampaignRewardsPayload } from '../../../storylines/questRun';
import type { VictoryHealthConversion } from '../../../storylines/victoryHealthConversion';
import { OPTIONAL_OBJECTIVES_HEADING, splitOptionalObjectives } from '../objectiveSections';
import WatchReplayButton from '../WatchReplayButton';
import HungerToHealthConversion from './HungerToHealthConversion';
import VictoryRewardSections, { type VictoryMissionRewards } from './VictoryRewardSections';
import { useVictorySequence } from './useVictorySequence';
import {
    VICTORY_OBJECTIVE_STAGGER_MS,
    VICTORY_SEQUENCE_FAST_SPEED_MULTIPLIER,
    hasReachedStage,
    victoryConversionAnimationMs,
    type VictoryTimedStage,
} from './victorySequence';

export interface VictoryObjectiveRow {
    id: string;
    label: string;
    /** Side objective: crossed off only when `completed`, otherwise shown as missed. */
    optional?: boolean;
    completed?: boolean;
}

interface VictoryPopoverProps {
    /** Viewer's account knowledge (as of when the popover opened); hides rewards they do not know about yet. */
    knowledge?: AccountKnowledgeMap;
    missionRewards: VictoryMissionRewards | null;
    /**
     * Quest-clear Campaign Rewards (completion + queued). Shown under Campaign Results.
     */
    campaignRewards?: CampaignRewardsPayload | null;
    /**
     * False while the async persist / quest-plan work is still running: the popover plays its objectives and
     * title, then holds before the conversion and rewards; Continue never shows before this is true.
     */
    resultsReady?: boolean;
    /** Objective rows still open at victory; crossed off at the start of the sequence. */
    objectives?: VictoryObjectiveRow[];
    /** Hunger to HP conversion; null/omitted when nothing converts (no Hunger loss, spectator). */
    conversion?: VictoryHealthConversion | null;
    onClose: () => void;
    /** Optional side missions branching off the completed mission. */
    sideMissions?: Array<{ missionId: string; name: string }>;
    /** Called when the player chooses to start a side mission instead of continuing. */
    onStartSideMission?: (missionId: string) => void;
    /** Whether the current player is the host. Controls which Continue UI is shown. */
    isHost?: boolean;
    /** Lobby ID the host created for the next mission (clients poll for this). */
    nextLobbyId?: string | null;
    /** Client-only: join the next lobby that the host created. */
    onJoinNextLobby?: (lobbyId: string) => Promise<void>;
    /**
     * When true, every player gets an active Continue (race-safe quest claim on the server).
     * Skips the host-only / waiting-for-host split used for normal mission continue.
     */
    questContinuation?: boolean;
    /** Quest chain banner (e.g. progress or quest-complete). */
    questBanner?: string | null;
    /** Host Continue button label override. */
    continueLabel?: string;
    /**
     * Replaces the side quests and Continue footer (e.g. `VictoryMapPicker` for a branching chapter);
     * the card widens to fit it.
     */
    nextMissionPicker?: React.ReactNode;
    /** Plays the won battle back over this popover; the button is hidden without it. */
    onWatchReplay?: () => void;
}

function prefersReducedMotion(): boolean {
    try {
        return typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    } catch {
        return false;
    }
}

/** Opacity + slight rise transition used by every section as its stage starts. */
function revealStyle(visible: boolean, durationMs: number): React.CSSProperties {
    return {
        opacity: visible ? 1 : 0,
        transform: visible ? 'translateY(0)' : 'translateY(4px)',
        transition: durationMs > 0 ? `opacity ${durationMs}ms ease-out, transform ${durationMs}ms ease-out` : 'none',
    };
}

/** Mounts hidden, then fades in (a no-op transition when `durationMs` is 0, e.g. reduced motion). */
function Reveal({
    durationMs,
    className,
    children,
}: {
    durationMs: number;
    className?: string;
    children: React.ReactNode;
}) {
    const [visible, setVisible] = useState(durationMs <= 0);
    useEffect(() => {
        if (visible) return undefined;
        const id = requestAnimationFrame(() => setVisible(true));
        return () => cancelAnimationFrame(id);
    }, [visible]);
    return (
        <div className={className} style={revealStyle(visible, durationMs)}>
            {children}
        </div>
    );
}

function ObjectiveCrossOffRow({
    row,
    index,
    staggerMs,
    instant,
}: {
    row: VictoryObjectiveRow;
    index: number;
    staggerMs: number;
    instant: boolean;
}) {
    const [armedRaw, setArmed] = useState(instant);
    useEffect(() => {
        if (armedRaw) return undefined;
        const id = requestAnimationFrame(() => requestAnimationFrame(() => setArmed(true)));
        return () => cancelAnimationFrame(id);
    }, [armedRaw]);
    // A missed optional objective is never crossed off.
    const missed = row.optional === true && row.completed !== true;
    const armed = armedRaw && !missed;
    const delay = armed && !instant ? index * staggerMs : 0;
    return (
        <li
            className={`flex items-start gap-2 rounded-md px-1.5 py-0.5 text-left text-sm leading-snug ${
                armed ? 'text-gray-500' : 'text-gray-200'
            }`}
            style={{ transition: `color 150ms ease-out ${delay}ms` }}
        >
            <span
                className={`mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded border text-[10px] font-bold ${
                    armed
                        ? 'border-emerald-600/80 bg-green-900/40 text-green-400'
                        : 'border-border-custom bg-dark-900 text-gray-500'
                }`}
                style={{ transition: `background-color 150ms ease-out ${delay}ms, border-color 150ms ease-out ${delay}ms` }}
                aria-hidden
            >
                {armed ? '✓' : ''}
            </span>
            <span className={armed ? 'line-through' : missed ? 'text-gray-400' : ''}>
                {row.label}
                {missed ? <span className="ml-1.5 text-xs italic text-gray-500">(not completed)</span> : null}
            </span>
        </li>
    );
}

/** The victory popover's objective rows: required ones cross off in turn; a missed optional one stays open. */
export function VictoryObjectiveList({
    objectives,
    staggerMs,
    instant,
}: {
    objectives: readonly VictoryObjectiveRow[];
    staggerMs: number;
    instant: boolean;
}) {
    const { required, optional } = splitOptionalObjectives(objectives);
    return (
        <div className="flex flex-col gap-1">
            {required.length > 0 ? (
                <ul className="flex flex-col gap-1" aria-label="Objectives">
                    {required.map((row, i) => (
                        <ObjectiveCrossOffRow key={row.id} row={row} index={i} staggerMs={staggerMs} instant={instant} />
                    ))}
                </ul>
            ) : null}
            {optional.length > 0 ? (
                <>
                    <div
                        className={`px-1.5 text-left text-[10px] font-semibold uppercase tracking-wide text-gray-500 ${required.length > 0 ? 'mt-2' : ''}`}
                    >
                        {OPTIONAL_OBJECTIVES_HEADING}
                    </div>
                    <ul className="flex flex-col gap-1" aria-label="Optional objectives">
                        {optional.map((row, i) => (
                            <ObjectiveCrossOffRow
                                key={row.id}
                                row={row}
                                index={required.length + i}
                                staggerMs={staggerMs}
                                instant={instant}
                            />
                        ))}
                    </ul>
                </>
            ) : null}
        </div>
    );
}

export default function VictoryPopover({
    missionRewards,
    campaignRewards = null,
    resultsReady = true,
    objectives = [],
    conversion = null,
    onClose,
    sideMissions,
    onStartSideMission,
    isHost,
    nextLobbyId,
    onJoinNextLobby,
    questContinuation = false,
    questBanner,
    continueLabel = 'Continue',
    knowledge,
    nextMissionPicker,
    onWatchReplay,
}: VictoryPopoverProps) {
    const fast = useSyncExternalStore(subscribeFastVictorySequence, getFastVictorySequence, getFastVictorySequence);
    const [reducedMotion] = useState(prefersReducedMotion);
    const speedMultiplier = fast ? VICTORY_SEQUENCE_FAST_SPEED_MULTIPLIER : 1;
    const hasObjectives = objectives.length > 0;
    const hasConversion = resultsReady && conversion != null;

    /** A click on the popover jumps everything, including the longer conversion animation, to its end. */
    const [animationSkipped, setAnimationSkipped] = useState(false);
    const { stage, stageDurationMs, skip } = useVictorySequence(
        { hasObjectives, hasConversion, speedMultiplier, reducedMotion },
        resultsReady,
    );

    const reached = (s: VictoryTimedStage) => hasReachedStage(stage, s);
    // Everything after the title waits for the results; before them only objectives + title can show.
    const reachedReady = (s: VictoryTimedStage) => resultsReady && reached(s);
    const showTitle = reached('title');
    const showConversion = hasConversion && reachedReady('conversion');
    const showRewards = reachedReady('rewards');
    const showContinue = reachedReady('continue');

    const continueButtonClass =
        'px-6 py-2 bg-primary hover:bg-primary-hover text-secondary font-medium rounded transition-colors';
    const watchReplayButton = onWatchReplay ? <WatchReplayButton onClick={onWatchReplay} /> : null;

    return (
        <div
            className="fixed inset-0 z-50 bg-black/60 animate-fade-in"
            data-testid={TestIds.victoryPopover}
            data-stage={stage}
            onClick={() => {
                skip();
                setAnimationSkipped(true);
            }}
        >
            {/* Anchored near the top and fixed in width: content grows downward without moving the card or title. */}
            <div
                className={`fixed left-1/2 top-[12vh] flex max-h-[80vh] ${nextMissionPicker ? 'w-[min(980px,94vw)]' : 'w-[min(560px,92vw)]'} -translate-x-1/2 flex-col overflow-hidden rounded-lg border border-border-custom bg-surface-light text-center shadow-xl`}
            >
                {/* Scrolling body; the Continue footer below stays put. */}
                <div className="min-h-0 flex-1 overflow-y-auto px-5 pt-4 pb-2">
                    {/* Title band: reserved from the first frame. */}
                    <div className="mb-1 flex h-9 items-center justify-center">
                        <h2
                            className="text-2xl font-bold text-success"
                            style={revealStyle(showTitle, stageDurationMs('title'))}
                        >
                            Victory!
                        </h2>
                    </div>
                    {questBanner ? <p className="mb-3 text-sm text-primary">{questBanner}</p> : null}
                    {/* One column sized to its widest card; the objectives card and the reward cards share its width. */}
                    <div className="mx-auto flex w-fit max-w-full flex-col">
                        {/* Inner card: objectives being crossed off, then the Hunger to HP conversion. */}
                        {hasObjectives || hasConversion ? (
                            <div className="mb-4 flex flex-col gap-3 rounded-lg border border-border-custom bg-surface px-4 py-3">
                                {hasObjectives ? (
                                    <VictoryObjectiveList
                                        objectives={objectives}
                                        staggerMs={VICTORY_OBJECTIVE_STAGGER_MS / speedMultiplier}
                                        instant={reducedMotion}
                                    />
                                ) : null}
                                {conversion && showConversion ? (
                                    <Reveal durationMs={stageDurationMs('conversion') * 0.3}>
                                        {hasObjectives ? <hr className="mb-3 border-border-custom" /> : null}
                                        <HungerToHealthConversion
                                            conversion={conversion}
                                            active
                                            durationMs={
                                                animationSkipped ? 0 : victoryConversionAnimationMs(speedMultiplier, reducedMotion)
                                            }
                                        />
                                    </Reveal>
                                ) : null}
                            </div>
                        ) : null}
                        {showRewards ? (
                            <Reveal durationMs={stageDurationMs('rewards')}>
                                <VictoryRewardSections
                                    missionRewards={missionRewards}
                                    campaignRewards={campaignRewards}
                                    hideHunger={hasConversion}
                                    knowledge={knowledge}
                                />
                            </Reveal>
                        ) : null}
                    </div>
                </div>
                {/* Sticky footer: Continue (and side quests) stay visible however long the rewards run. */}
                {showContinue ? (
                    <div className="shrink-0 border-t border-border-custom px-5 py-3">
                        <Reveal durationMs={stageDurationMs('continue')}>
                            {nextMissionPicker ? (
                            <>
                            {nextMissionPicker}
                            {watchReplayButton ? <div className="mt-3 flex justify-center">{watchReplayButton}</div> : null}
                            </>
                            ) : (
                            <>
                            {sideMissions && sideMissions.length > 0 && (
                                <div className="mb-4">
                                    <p className="mb-2 text-xs text-muted">Optional side quests available:</p>
                                    <div className="flex flex-wrap justify-center gap-2">
                                        {sideMissions.map((sm) => (
                                            <button
                                                key={sm.missionId}
                                                type="button"
                                                className="px-4 py-2 bg-violet-800 hover:bg-violet-700 text-violet-100 font-medium rounded transition-colors border border-violet-600"
                                                onClick={() => onStartSideMission?.(sm.missionId)}
                                            >
                                                {sm.name}
                                            </button>
                                        ))}
                                    </div>
                                </div>
                            )}
                            <div className="flex flex-wrap justify-center gap-3">
                                {watchReplayButton}
                                {/* Quest continuation: any party member claims the same next lobby. */}
                                {questContinuation ? (
                                    <button
                                        type="button"
                                        data-testid={TestIds.victoryPopoverContinue}
                                        className={continueButtonClass}
                                        onClick={onClose}
                                    >
                                        {continueLabel}
                                    </button>
                                ) : (
                                    <>
                                        {/* Host (or solo play): existing continue flow */}
                                        {(isHost === true || isHost === undefined) && (
                                            <button
                                                type="button"
                                                data-testid={TestIds.victoryPopoverContinue}
                                                className={continueButtonClass}
                                                onClick={onClose}
                                            >
                                                {continueLabel}
                                            </button>
                                        )}
                                        {/* Client, waiting for host to choose next mission */}
                                        {isHost === false && !nextLobbyId && (
                                            <button
                                                type="button"
                                                className="px-6 py-2 bg-gray-600 text-gray-400 font-medium rounded cursor-not-allowed"
                                                disabled
                                            >
                                                Waiting for host…
                                            </button>
                                        )}
                                        {/* Client, host has created next lobby */}
                                        {isHost === false && nextLobbyId && (
                                            <button
                                                type="button"
                                                data-testid={TestIds.victoryPopoverContinue}
                                                className={continueButtonClass}
                                                onClick={() => onJoinNextLobby?.(nextLobbyId)}
                                            >
                                                {continueLabel}
                                            </button>
                                        )}
                                    </>
                                )}
                            </div>
                            </>
                            )}
                        </Reveal>
                    </div>
                ) : null}
            </div>
        </div>
    );
}
