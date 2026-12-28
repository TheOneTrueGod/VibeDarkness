/**
 * TurnIndicator - Full-width line with a diamond plaque showing whose turn it is.
 *
 * States:
 * - Your turn: "Your Turn", green embossed border
 * - Ally's turn: "<AllyName>'s Turn", yellow embossed border
 * - Playing (no one's turn): gray border, no text
 * - Awaiting server after submit: round pill, a centred spinner, and an empty slot where Pass sits
 * - Teammate chips ("Planning Swing Bat…", "Locked in ✓", "Thinking · 12 s") sit on the left line, against
 *   the plaque, while teammates owe orders at a pause.
 * - Round pill (left) and Options gear (right) show in every state when side controls are given;
 *   Pass shows beside the gear only on Your Turn. The gear opens the BattleOptionsCard, which flies
 *   up out of the plaque.
 *
 * The plaque keeps one width in every state, so the round pill and gear never move. On state
 * change the text fades out, the border fades to the new colour, then the new text fades in.
 *
 * `variant="strip"` draws the same controls as a 32px header row for a panel: no plaque or side lines,
 * a line under it in the state's colour, and one column above it for chips, sync and notices.
 */

import type { BattleNoticeActions } from './battleNotices';
import React, { createContext, useState, useEffect, useLayoutEffect, useRef, useCallback } from 'react';
import { Clock } from 'lucide-react';
import SyncStatusCard from './SyncStatusCard';
import TeammateStatusChips from './TeammateStatusChips';
import type { TeammateStatusChip } from '../pages/battlePhase/turnIndicatorState';
import { BattleOptionsButton, BattleOptionsCard } from './BattleOptionsCard';
import { AnchoredPortalTooltip } from './AnchoredPortalTooltip';
import { ROUND_DURATION } from '../../game/gameConstants';
import { TestIds } from '../../../../testing/testIds';
import { pickTurnIndicatorPropsAfterUnfreeze } from './turnIndicatorPresentation';
import {
    PLAQUE_BORDER_THICKNESS_PX,
    PLAQUE_INNER_MIN_HEIGHT_PX,
    PLAQUE_INNER_PADDING_Y_PX,
    PLAQUE_MIN_HEIGHT_PX,
} from './battleUiSlots/battleBottomBarLayout';
import { useNearPlaqueHandoff } from './turnPrompt/turnPromptStyles';

export type TurnIndicatorState = 'your_turn' | 'ally_turn' | 'playing';

export type TurnIndicatorVariant = 'plaque' | 'strip';

/** True for controls drawn inside the strip, which has no room for button text (see `ITSTimelineControls`). */
export const TurnStripContext = createContext(false);

/** Plaque "Pass" button — same action as the Wait / Continue / End Turn button and Space. */
export interface TurnIndicatorPassAction {
    onPass: () => void;
    disabled: boolean;
    title: string;
    /** Button text. Default "Pass" ("Move" at the ITS final-move pause). */
    label?: string;
}

/** Plaque "Rd #" pill — current round with a progress-bar fill for time elapsed in it. */
export interface TurnIndicatorRoundInfo {
    roundNumber: number;
    /** 0–1 share of the round elapsed. */
    progress: number;
    isPaused: boolean;
}

/** The Combo meter's "End Combo" button: Pass at the combo window, so the paused cast finishes and the chain ends. */
export interface TurnIndicatorEndComboAction {
    onEndCombo: () => void;
    /** True while the game is playing; enabled only at a combo pause plane. */
    disabled: boolean;
    title: string;
}

/**
 * Names the decision the game is paused on (e.g. "Combo" at a combo pause plane). Replaces the
 * plaque's "Your Turn" text, or the ITS frame stepper while a preview is up.
 */
export interface TurnIndicatorPauseLabel {
    text: string;
    title: string;
}

/** Controls flanking the plaque text while it reads Your Turn. */
export interface TurnIndicatorSideControls {
    passAction: TurnIndicatorPassAction;
    roundInfo: TurnIndicatorRoundInfo;
    endComboAction: TurnIndicatorEndComboAction;
    /** Handlers for the notice buttons above the plaque (e.g. Continue on Interrupted). */
    noticeActions?: BattleNoticeActions;
    /** Set while the local player is at a named pause (see {@link TurnIndicatorPauseLabel}). */
    pauseLabel?: TurnIndicatorPauseLabel | null;
}

/** Shared width so the round pill and Pass balance either side of the plaque text. */
const SIDE_CONTROL_WIDTH_CLASS = 'w-16';

export interface HostCatchupPopoverProps {
    hostTick: number;
    targetTick: number | null;
    stuckHeartbeats: number;
    onForceResync: () => void;
}

interface TurnIndicatorProps {
    /** Default 'plaque'. */
    variant?: TurnIndicatorVariant;
    /** Current turn state. */
    state: TurnIndicatorState;
    /** Ally player name when state is 'ally_turn'. */
    allyName?: string;
    /** Increment to play a one-shot “Teamwork” burst above the plaque (coop cooldown sync). */
    /** Non-host: compact warning over the marker when host is behind on accepting orders. */
    hostCatchupPopover?: HostCatchupPopoverProps | null;
    /** Local multiplayer: orders queued on device until POST is allowed (see timeline for in-flight count). */
    orderPipeline?: { queued: number; sending: number } | null;
    /**
     * When set (ITS playahead active), replaces the plaque text with these controls.
     * Must be a single fixed-height line so the plaque does not grow.
     */
    itsControls?: React.ReactNode;
    /**
     * True once the local turn is submitted and the client is waiting on the server. Replaces the
     * ITS controls (or the plaque text) with a spinner, keeping the round pill and Pass's width
     * so the plaque does not change size.
     */
    awaitingServerAfterSubmit?: boolean;
    /**
     * When true, ignore `state` / `allyName` changes (no shrink/grow blink).
     * Used to hold the plaque steady through an ITS rewind crossfade.
     * When this flips back to false, the current live props are applied (not a mid-freeze stash).
     */
    freezePresentation?: boolean;
    /**
     * Round pill (left) and Options gear (right), shown in every state, plus Pass beside the gear
     * while the plaque reads Your Turn (incl. ITS controls); null hides them all.
     */
    sideControls?: TurnIndicatorSideControls | null;
    /**
     * Reusable notice container (BattleNoticeSlot) rendered just above the plaque, stacked with
     * the host catch-up popover in one absolute column. Pass null/undefined for nothing.
     */
    noticeSlot?: React.ReactNode;
    /** Options card open on mount (Storybook). */
    defaultOptionsOpen?: boolean;
    /** One chip per teammate owing orders at this pause (see `computeTeammateStatusChips`). */
    teammateChips?: readonly TeammateStatusChip[];
}

const BLINK_DURATION_MS = 220;

const EMPTY_TEAMMATE_CHIPS: readonly TeammateStatusChip[] = [];
/** Widest the teammate chip stack gets; wider sets wrap upward. */
const TEAMMATE_CHIPS_MAX_WIDTH_PX = 240;
/** Gap kept between the chips and the left edge they may run to. */
const TEAMMATE_CHIPS_VIEWPORT_MARGIN_PX = 4;

/** Left edge of the nearest ancestor that clips overflow (the viewport's 0 if none). */
function clipLeftEdge(el: HTMLElement): number {
    for (let p = el.parentElement; p; p = p.parentElement) {
        if (getComputedStyle(p).overflowX !== 'visible') return p.getBoundingClientRect().left;
    }
    return 0;
}

const PLAQUE_MAX_WIDTH_PX = 760;

/** Left endcap with a pointed outer edge and flat inner edge. */
const LEFT_PLAQUE_CLIP = 'polygon(0% 50%, 18% 0%, 100% 0%, 100% 100%, 18% 100%)';
/** Right endcap with a pointed outer edge and flat inner edge. */
const RIGHT_PLAQUE_CLIP = 'polygon(0% 0%, 82% 0%, 100% 50%, 82% 100%, 0% 100%)';

export default function TurnIndicator({
    variant = 'plaque',
    state,
    allyName = 'Player',
    hostCatchupPopover = null,
    orderPipeline = null,
    itsControls = null,
    awaitingServerAfterSubmit = false,
    freezePresentation = false,
    sideControls = null,
    noticeSlot = null,
    defaultOptionsOpen = false,
    teammateChips = EMPTY_TEAMMATE_CHIPS,
}: TurnIndicatorProps) {
    const [phase, setPhase] = useState<'open' | 'closing' | 'closed' | 'opening'>(() =>
        state === 'playing' ? 'closed' : 'open',
    );
    const phaseRef = useRef(phase);
    phaseRef.current = phase;
    const [displayState, setDisplayState] = useState<TurnIndicatorState>(state);
    /** Border colour target: changes at once, while the text waits for its fade-out. */
    const [colorState, setColorState] = useState<TurnIndicatorState>(state);
    const [displayAllyName, setDisplayAllyName] = useState(allyName);
    const prevStateRef = useRef(state);
    const roundPillRef = useRef<HTMLDivElement | null>(null);
    const optionsButtonRef = useRef<HTMLButtonElement | null>(null);
    const [optionsOpen, setOptionsOpen] = useState(defaultOptionsOpen);
    const closeOptions = useCallback(() => setOptionsOpen(false), []);
    const [showRoundTooltip, setShowRoundTooltip] = useState(false);
    const timeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
    const clearTimer = () => {
        if (timeoutRef.current) {
            clearTimeout(timeoutRef.current);
            timeoutRef.current = null;
        }
    };

    const applyStateChange = (next: TurnIndicatorState, nextAllyName: string) => {
        const prev = prevStateRef.current;
        prevStateRef.current = next;
        setDisplayAllyName(nextAllyName);

        if (next === prev) return;
        setColorState(next);

        const currentPhase = phaseRef.current;

        if (currentPhase === 'open') {
            setPhase('closing');
            timeoutRef.current = setTimeout(() => {
                timeoutRef.current = null;
                setDisplayState(next);
                if (next === 'playing') {
                    setPhase('closed');
                } else {
                    setPhase('opening');
                    timeoutRef.current = setTimeout(() => {
                        timeoutRef.current = null;
                        setPhase('open');
                    }, BLINK_DURATION_MS);
                }
            }, BLINK_DURATION_MS);
        } else if (currentPhase === 'closed' && next !== 'playing') {
            setDisplayState(next);
            setPhase('opening');
            timeoutRef.current = setTimeout(() => {
                timeoutRef.current = null;
                setPhase('open');
            }, BLINK_DURATION_MS);
        } else if (currentPhase === 'closing' || currentPhase === 'opening') {
            clearTimer();
            setDisplayState(next);
            if (next === 'playing') {
                setPhase('closed');
            } else {
                setPhase('open');
            }
        }
    };

    useEffect(() => {
        // Hold the plaque steady during ITS rewind. When freeze ends (or live props change
        // while unfrozen), apply live props only — see pickTurnIndicatorPropsAfterUnfreeze.
        if (freezePresentation) return;
        const next = pickTurnIndicatorPropsAfterUnfreeze({ liveState: state, liveAllyName: allyName });
        applyStateChange(next.state, next.allyName);
        // applyStateChange closes over phase timers; intentional to run on state/freeze edges only.
        // eslint-disable-next-line react-hooks/exhaustive-deps -- blink orchestration
    }, [state, allyName, freezePresentation]);

    useEffect(() => clearTimer, []);

    // The waiting spinner sits in the ITS controls' slot, so it shares their layout and sizing.
    const showItsSlot = itsControls != null || awaitingServerAfterSubmit;
    const forceOpenForIts = showItsSlot;
    const isExpanded = forceOpenForIts || phase === 'open' || phase === 'opening';
    const isCollapsed = !forceOpenForIts && (phase === 'closing' || phase === 'closed');

    const effectiveDisplayState: TurnIndicatorState = forceOpenForIts
        ? 'your_turn'
        : displayState;
    const effectiveColorState: TurnIndicatorState = forceOpenForIts ? 'your_turn' : colorState;

    const borderColorClass =
        effectiveColorState === 'your_turn'
            ? 'bg-emerald-500/90'
            : effectiveColorState === 'ally_turn'
              ? 'bg-amber-400/90'
              : 'bg-border-custom';
    const borderAccentClass =
        effectiveColorState === 'your_turn'
            ? 'border-emerald-500/90'
            : effectiveColorState === 'ally_turn'
              ? 'border-amber-400/90'
              : 'border-border-custom';

    const lineGradientLeft =
        effectiveColorState === 'your_turn'
            ? 'bg-gradient-to-r from-transparent via-emerald-500/90 to-emerald-500/90'
            : effectiveColorState === 'ally_turn'
              ? 'bg-gradient-to-r from-transparent via-amber-400/90 to-amber-400/90'
              : 'bg-gradient-to-r from-transparent via-border-custom to-border-custom';
    const lineGradientRight =
        effectiveColorState === 'your_turn'
            ? 'bg-gradient-to-r from-emerald-500/90 via-emerald-500/90 to-transparent'
            : effectiveColorState === 'ally_turn'
              ? 'bg-gradient-to-r from-amber-400/90 via-amber-400/90 to-transparent'
              : 'bg-gradient-to-r from-border-custom via-border-custom to-transparent';

    const pauseLabel = sideControls?.pauseLabel ?? null;
    const text =
        displayState === 'your_turn'
            ? pauseLabel?.text ?? 'Your Turn'
            : displayState === 'ally_turn'
              ? `${displayAllyName}'s Turn`
              : '';
    // Round pill and gear stay in every state; Pass only on Your Turn.
    const sides = sideControls;
    const canPass = sides != null && effectiveDisplayState === 'your_turn' && !isCollapsed;
    const plaqueStyle = {
        maxWidth: 'calc(100vw - 8rem)',
    } as const;
    const centerTextStyle = {
        width: showItsSlot
            ? `min(${sides ? 40 : 28}rem, calc(100vw - 10rem))`
            : // One width in every state, so the round pill and gear never move.
              'min(21rem, calc(100vw - 10rem))',
        maxWidth: `min(${PLAQUE_MAX_WIDTH_PX}px, calc(100vw - 10rem))`,
    } as const;
    const roundProgress = sides ? Math.min(1, Math.max(0, sides.roundInfo.progress)) : 0;
    const roundSecondsLeft = (1 - roundProgress) * ROUND_DURATION;
    const roundPill = sides ? (
        <div
            ref={roundPillRef}
            className={`pointer-events-auto relative flex h-6 flex-none cursor-default items-center justify-center overflow-hidden rounded-full border border-emerald-500/60 bg-dark-800 ${SIDE_CONTROL_WIDTH_CLASS}`}
            onMouseEnter={() => setShowRoundTooltip(true)}
            onMouseLeave={() => setShowRoundTooltip(false)}
            role="progressbar"
            aria-label={`Round ${sides.roundInfo.roundNumber}, ${roundSecondsLeft.toFixed(1)}s left`}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={Math.round(roundProgress * 100)}
        >
            <div
                className={`absolute inset-y-0 left-0 transition-[width] duration-200 ease-linear ${
                    sides.roundInfo.isPaused ? 'bg-yellow-600/40' : 'bg-emerald-600/40'
                }`}
                style={{ width: `${roundProgress * 100}%` }}
                aria-hidden="true"
            />
            <span className="relative flex items-center gap-1 text-xs font-bold tracking-wide text-emerald-100">
                {sides.roundInfo.roundNumber}
                <Clock className="h-3 w-3" strokeWidth={2.5} aria-hidden="true" />
            </span>
        </div>
    ) : null;
    const roundTooltip = sides ? (
        <AnchoredPortalTooltip
            anchorRef={roundPillRef}
            open={showRoundTooltip}
            className="rounded-lg border border-dark-600 bg-black/95 px-3 py-2 text-xs text-gray-200 shadow-lg"
        >
            <div className="font-semibold">Round: {sides.roundInfo.roundNumber}</div>
            <div className="text-gray-400">
                {roundSecondsLeft.toFixed(1)}s to next round {sides.roundInfo.roundNumber + 1}
            </div>
        </AnchoredPortalTooltip>
    ) : null;
    // The pill unmounts without a mouseleave when the plaque leaves Your Turn.
    const hasSides = sides != null;

    // Teammate chips may run left past a short line, up to the nearest clipping edge (measured, since the
    // plaque is not always centred in the viewport).
    const leftLineRef = useRef<HTMLDivElement | null>(null);
    const [teammateChipsMaxWidthPx, setTeammateChipsMaxWidthPx] = useState(TEAMMATE_CHIPS_MAX_WIDTH_PX);
    const hasTeammateChips = teammateChips.length > 0;
    useLayoutEffect(() => {
        const line = leftLineRef.current;
        if (!hasTeammateChips || !line) return;
        const measure = () => {
            const room = line.getBoundingClientRect().right - clipLeftEdge(line) - TEAMMATE_CHIPS_VIEWPORT_MARGIN_PX;
            setTeammateChipsMaxWidthPx(Math.max(0, Math.min(TEAMMATE_CHIPS_MAX_WIDTH_PX, Math.floor(room))));
        };
        measure();
        const observer = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(measure) : null;
        observer?.observe(line);
        window.addEventListener('resize', measure);
        return () => {
            observer?.disconnect();
            window.removeEventListener('resize', measure);
        };
    }, [hasTeammateChips]);
    useEffect(() => {
        if (!hasSides) setShowRoundTooltip(false);
    }, [hasSides]);
    const passButton = sides && canPass ? (
        <button
            type="button"
            data-testid={TestIds.battlePass}
            onClick={sides.passAction.onPass}
            disabled={sides.passAction.disabled}
            title={sides.passAction.title}
            aria-keyshortcuts="Space"
            className={`flex h-6 flex-none items-center justify-center rounded-full border text-xs font-bold uppercase tracking-wide transition-colors ${SIDE_CONTROL_WIDTH_CLASS} ${
                sides.passAction.disabled
                    ? 'cursor-not-allowed border-dark-600 bg-dark-800 text-gray-500'
                    : 'cursor-pointer border-emerald-500/80 bg-emerald-900/60 text-emerald-200 hover:bg-emerald-800/80'
            }`}
        >
            {sides.passAction.label ?? 'Pass'}
        </button>
    ) : null;
    const optionsButton = sides ? (
        <BattleOptionsButton
            open={optionsOpen}
            onToggle={() => setOptionsOpen((o) => !o)}
            buttonRef={optionsButtonRef}
        />
    ) : null;
    // The gear unmounts with the side controls; close the card with it.
    useEffect(() => {
        if (!hasSides) setOptionsOpen(false);
    }, [hasSides]);
    // Holds Pass's width (and height) while waiting, so nothing shifts when Pass returns.
    const passPlaceholder = sides ? (
        <div className={`h-6 flex-none ${SIDE_CONTROL_WIDTH_CLASS}`} aria-hidden="true" />
    ) : null;
    const awaitingServerSpinner = (
        <div
            className="flex min-w-0 flex-1 items-center justify-center"
            role="status"
            aria-label="Turn submitted, waiting for the server"
        >
            <div
                className="h-4 w-4 animate-spin rounded-full border-2 border-emerald-400/90 border-t-transparent"
                aria-hidden="true"
            />
        </div>
    );

    const textToneClass =
        displayState === 'your_turn'
            ? 'text-emerald-300'
            : displayState === 'ally_turn'
              ? 'text-amber-200'
              : 'text-gray-400';
    const textStyle = {
        opacity: isExpanded && text ? 1 : 0,
        transition: `opacity ${BLINK_DURATION_MS}ms ease-out`,
    } as const;
    const hostCatchupCard = hostCatchupPopover ? (
        <div
            className="pointer-events-auto w-[min(17rem,calc(100vw-1.5rem))] backdrop-blur-[2px]"
            role="status"
        >
            <div className="flex items-start gap-2">
                <div
                    className="mt-0.5 h-3.5 w-3.5 shrink-0 animate-spin rounded-full border-2 border-amber-400/90 border-t-transparent"
                    aria-hidden
                />
                <SyncStatusCard
                    className="min-w-0 flex-1"
                    title="Waiting for host"
                    tone="warning"
                    summary={`Server tick ${hostCatchupPopover.hostTick} (last completed)${
                        hostCatchupPopover.targetTick != null
                            ? ` · deferred order batch ${hostCatchupPopover.targetTick}`
                            : ''
                    }${hostCatchupPopover.stuckHeartbeats > 0 ? ` · ${hostCatchupPopover.stuckHeartbeats} hb` : ''}`}
                    actions={
                        <button
                            type="button"
                            onClick={hostCatchupPopover.onForceResync}
                            className="w-full rounded border border-amber-600/70 bg-amber-900/80 px-2 py-1 text-[10px] font-medium text-amber-100 hover:bg-amber-800/90"
                        >
                            Force Resync
                        </button>
                    }
                />
            </div>
        </div>
    ) : null;
    const queuedBadge =
        orderPipeline != null && orderPipeline.queued > 0 ? (
            <span
                className="rounded border border-slate-500/50 bg-slate-900/90 px-1.5 py-0.5 text-[10px] font-medium uppercase tracking-wide text-slate-300"
                title="Queued on device until the host timeline allows POST"
            >
                Queued {orderPipeline.queued}
            </span>
        ) : null;
    const nearPrompt = useNearPlaqueHandoff(variant === 'strip');

    if (variant === 'strip') {
        const lineClass =
            effectiveColorState === 'your_turn'
                ? 'border-emerald-500/80'
                : effectiveColorState === 'ally_turn'
                  ? 'border-amber-400/80'
                  : 'border-border-custom';
        const itsSlot = awaitingServerAfterSubmit ? (
            awaitingServerSpinner
        ) : itsControls ? (
            <div className="min-w-0 flex-1" style={{ opacity: isExpanded ? 1 : 0 }}>
                <TurnStripContext.Provider value={true}>{itsControls}</TurnStripContext.Provider>
            </div>
        ) : null;
        return (
            <div data-classname="TurnStrip" className="relative w-full shrink-0">
                {roundTooltip}
                <BattleOptionsCard open={optionsOpen} onClose={closeOptions} anchorRef={optionsButtonRef} />
                {/* Clear of the panel's top edge. One column, so nothing in it can overlap. */}
                <div className="pointer-events-none absolute inset-x-0 bottom-[calc(100%+14px)] z-[70] flex flex-col items-center gap-1">
                    {noticeSlot}
                    {hostCatchupCard}
                    {queuedBadge}
                    {teammateChips.length > 0 && (
                        <div className="pointer-events-auto max-w-full">
                            <TeammateStatusChips chips={teammateChips} />
                        </div>
                    )}
                    {nearPrompt && <div className="relative h-8 w-full">{nearPrompt}</div>}
                </div>
                <div
                    className={`relative flex h-8 w-full items-center justify-between gap-2 border-b-2 pb-1 transition-colors duration-[220ms] ease-out ${lineClass}`}
                >
                    {roundPill ?? <span />}
                    {itsSlot ?? (
                        // Inset past Pass and the gear on both sides, so the text stays centred.
                        <span
                            className={`absolute inset-x-[100px] truncate text-center text-sm font-bold uppercase leading-5 tracking-wide ${textToneClass}`}
                            style={textStyle}
                            title={displayState === 'your_turn' ? pauseLabel?.title : text}
                        >
                            {text}
                        </span>
                    )}
                    {sides ? (
                        <span className="flex flex-none items-center gap-2">
                            {canPass ? passButton : passPlaceholder}
                            {optionsButton}
                        </span>
                    ) : (
                        <span />
                    )}
                </div>
            </div>
        );
    }

    return (
        <div className="relative w-full shrink-0">
            {roundTooltip}
            <BattleOptionsCard open={optionsOpen} onClose={closeOptions} anchorRef={optionsButtonRef} />
            {(hostCatchupCard || noticeSlot) && (
                // One absolute column (not an in-flow row, which would change the plaque's height) so
                // the notice slot and the host catch-up popover stack instead of overlapping.
                <div className="pointer-events-none absolute left-1/2 bottom-full z-[70] mb-1 flex -translate-x-1/2 flex-col items-center gap-1">
                    {noticeSlot}
                    {hostCatchupCard}
                </div>
            )}
            {queuedBadge && (
                <div
                    // Absolutely positioned, so it never changes the plaque's height.
                    className="pointer-events-none absolute bottom-full right-0 flex justify-end gap-1.5 px-2 pb-0.5"
                    aria-label="Order sync status"
                >
                    {queuedBadge}
                </div>
            )}
            <div className="flex w-full items-center justify-center gap-0">
            {/* Left line, with the teammate chips sitting on it against the plaque */}
            <div
                ref={leftLineRef}
                className="relative flex min-w-[8px] flex-1 items-center self-stretch"
                style={{ maxWidth: '40%' }}
            >
                <div className={`h-1 w-full ${lineGradientLeft}`} />
                {teammateChips.length > 0 && (
                    // Anchored to the plaque's edge and sized to the chips, so a chip may run past a short line to
                    // its left (up to the nearest clipping edge); the first row sits centred on the line, more wrap upward.
                    <div
                        className="pointer-events-auto absolute right-0 bottom-[calc(50%-0.75rem)] w-max"
                        style={{ maxWidth: teammateChipsMaxWidthPx }}
                    >
                        <TeammateStatusChips chips={teammateChips} />
                    </div>
                )}
            </div>
            {/* 6-sided plaque: outer border layer + inner content layer so border is always visible */}
            <div
                className="flex items-center justify-center mx-2"
            >
            <div className="inline-flex max-w-full items-stretch justify-center" style={plaqueStyle}>
                    {/* Left endcap */}
                    <div
                        className="relative flex-none self-stretch"
                        style={{ width: '2.5rem', minHeight: `${PLAQUE_MIN_HEIGHT_PX}px` }}
                    >
                        <div
                            className={`absolute inset-0 transition-colors duration-[220ms] ease-out ${borderColorClass}`}
                            style={{ clipPath: LEFT_PLAQUE_CLIP }}
                        />
                        <div
                            className="absolute transition-[box-shadow] duration-[220ms] ease-out bg-surface-light shadow-[inset_0_1px_0_rgba(255,255,255,0.08),inset_0_-1px_0_rgba(0,0,0,0.3)]"
                            style={{
                                inset: `${PLAQUE_BORDER_THICKNESS_PX}px`,
                                clipPath: LEFT_PLAQUE_CLIP,
                            }}
                        />
                        <div
                            className="absolute right-0 top-[2px] bottom-[2px] w-[2px] bg-surface-light"
                            aria-hidden="true"
                        />
                    </div>

                    {/* Center text block with top/bottom borders */}
                    <div
                        className={`relative flex-none self-stretch min-w-0 border-y-[2px] border-solid bg-surface-light transition-[box-shadow,border-color] duration-[220ms] ease-out shadow-[inset_0_1px_0_rgba(255,255,255,0.08),inset_0_-1px_0_rgba(0,0,0,0.3)] ${borderAccentClass}`}
                        style={centerTextStyle}
                    >
                        <div
                            className="relative flex items-center justify-center gap-2 px-5 text-center transition-opacity duration-150"
                            style={{
                                minHeight: `${PLAQUE_INNER_MIN_HEIGHT_PX}px`,
                                paddingTop: `${PLAQUE_INNER_PADDING_Y_PX}px`,
                                paddingBottom: `${PLAQUE_INNER_PADDING_Y_PX}px`,
                                paddingLeft: showItsSlot ? '12px' : undefined,
                                paddingRight: showItsSlot ? '12px' : undefined,
                            }}
                        >
                            {awaitingServerAfterSubmit ? (
                                <>
                                    {roundPill}
                                    {awaitingServerSpinner}
                                    {passPlaceholder}
                                    {optionsButton}
                                </>
                            ) : itsControls ? (
                                <>
                                    {roundPill}
                                    <div
                                        className="min-w-0 flex-1"
                                        style={{ opacity: isExpanded ? 1 : 0 }}
                                    >
                                        {itsControls}
                                    </div>
                                    {passButton}
                                    {optionsButton}
                                </>
                            ) : (
                                <>
                                {sides && (
                                    // Absolute so "Your Turn" stays centred on the plaque.
                                    <div className="pointer-events-none absolute inset-y-0 left-2 right-2 flex items-center justify-between">
                                        {roundPill}
                                        <div className="pointer-events-auto flex items-center gap-2">
                                            {canPass ? passButton : passPlaceholder}
                                            {optionsButton}
                                        </div>
                                    </div>
                                )}
                                <span
                                    className={`block max-w-full text-sm font-bold tracking-wide uppercase leading-5 whitespace-pre-wrap break-words ${textToneClass}`}
                                    style={textStyle}
                                    title={displayState === 'your_turn' ? pauseLabel?.title : undefined}
                                >
                                    {text}
                                </span>
                                </>
                            )}
                        </div>
                    </div>

                    {/* Right endcap */}
                    <div
                        className="relative flex-none self-stretch"
                        style={{ width: '2.5rem', minHeight: `${PLAQUE_MIN_HEIGHT_PX}px` }}
                    >
                        <div
                            className={`absolute inset-0 transition-colors duration-[220ms] ease-out ${borderColorClass}`}
                            style={{ clipPath: RIGHT_PLAQUE_CLIP }}
                        />
                        <div
                            className="absolute transition-[box-shadow] duration-[220ms] ease-out bg-surface-light shadow-[inset_0_1px_0_rgba(255,255,255,0.08),inset_0_-1px_0_rgba(0,0,0,0.3)]"
                            style={{
                                inset: `${PLAQUE_BORDER_THICKNESS_PX}px`,
                                clipPath: RIGHT_PLAQUE_CLIP,
                            }}
                        />
                        <div
                            className="absolute left-0 top-[2px] bottom-[2px] w-[2px] bg-surface-light"
                            aria-hidden="true"
                        />
                    </div>
                </div>
            </div>
            {/* Right line */}
            <div
                className={`flex-1 h-1 min-w-[8px] ${lineGradientRight}`}
                style={{ maxWidth: '40%' }}
            />
            </div>
        </div>
    );
}
