/**
 * Pieces shared by every tutorial overlay (battle `TutorialOverlay`, `ScreenTutorialOverlay`): the step
 * panel's contents and the pulsing ring + bouncing arrow pointer, which callers move each frame with
 * {@link placeTutorialPointer} (no React re-render).
 */
import React from 'react';
import { nextButtonLabel, tutorialTextSegments, type ActiveTutorial } from '../../../tutorials/tutorialLogic';

/** Page-space box around the pointer target; round for world targets, rounded-rect for DOM elements. */
export interface TutorialPointerBox {
    left: number;
    top: number;
    width: number;
    height: number;
    round: boolean;
}

export const TUTORIAL_RING_PADDING_PX = 6;
export const TUTORIAL_ARROW_SIZE_PX = 20;
/** Space the arrow takes above its target's box (arrow plus its gap). */
export const TUTORIAL_ARROW_CLEARANCE_PX = TUTORIAL_ARROW_SIZE_PX + 10;
export const TUTORIAL_PANEL_CLASS =
    'pointer-events-auto fixed rounded-lg border border-yellow-300/60 bg-surface px-4 py-3 text-white shadow-lg';

/** Box around a DOM rect (null when missing or not laid out). */
export function tutorialDomBox(rect: DOMRect | null): TutorialPointerBox | null {
    if (!rect || rect.width === 0) return null;
    return {
        left: rect.left - TUTORIAL_RING_PADDING_PX,
        top: rect.top - TUTORIAL_RING_PADDING_PX,
        width: rect.width + TUTORIAL_RING_PADDING_PX * 2,
        height: rect.height + TUTORIAL_RING_PADDING_PX * 2,
        round: false,
    };
}

/** Ring and arrow elements; hidden until {@link placeTutorialPointer} gives them a box. */
export function TutorialPointer({
    ringRef,
    arrowRef,
}: {
    ringRef: React.Ref<HTMLDivElement>;
    arrowRef: React.Ref<HTMLDivElement>;
}) {
    return (
        <>
            <div
                ref={ringRef}
                className="fixed animate-pulse border-[3px] border-yellow-300"
                style={{ display: 'none', boxShadow: '0 0 12px rgba(253, 224, 71, 0.8)' }}
            />
            <div ref={arrowRef} className="fixed animate-bounce" style={{ display: 'none' }}>
                <svg width={TUTORIAL_ARROW_SIZE_PX} height={TUTORIAL_ARROW_SIZE_PX} viewBox="0 0 20 20" aria-hidden>
                    <polygon points="2,4 18,4 10,17" fill="#fde047" stroke="#1f2937" strokeWidth="1.5" />
                </svg>
            </div>
        </>
    );
}

/** Put the ring around `box` and the arrow above it, or hide both when there is no box. */
export function placeTutorialPointer(
    ring: HTMLDivElement | null,
    arrow: HTMLDivElement | null,
    box: TutorialPointerBox | null,
): void {
    if (!ring || !arrow) return;
    if (!box) {
        ring.style.display = 'none';
        arrow.style.display = 'none';
        return;
    }
    ring.style.display = '';
    ring.style.left = `${box.left}px`;
    ring.style.top = `${box.top}px`;
    ring.style.width = `${box.width}px`;
    ring.style.height = `${box.height}px`;
    ring.style.borderRadius = box.round ? '9999px' : '10px';
    arrow.style.display = '';
    arrow.style.left = `${box.left + box.width / 2 - TUTORIAL_ARROW_SIZE_PX / 2}px`;
    arrow.style.top = `${box.top - TUTORIAL_ARROW_CLEARANCE_PX}px`;
}

/** Title row (with step count), step text and the Skip / Next buttons. */
export function TutorialPanelContent({
    tutorial,
    text,
    onNext,
    onSkip,
}: {
    tutorial: ActiveTutorial;
    /** The step's text with tokens already filled (`formatTutorialStepText`). */
    text: string;
    onNext: () => void;
    onSkip: () => void;
}) {
    const { def, step } = tutorial;
    const nextLabel = nextButtonLabel(def, step);
    return (
        <>
            <div className="mb-1 flex items-center justify-between text-[11px] font-semibold uppercase tracking-wide text-yellow-300">
                <span>{def.title}</span>
                {def.steps.length > 1 && (
                    <span className="text-muted">
                        {step + 1} / {def.steps.length}
                    </span>
                )}
            </div>
            <p className="whitespace-pre-line text-sm leading-snug">
                {tutorialTextSegments(text).map((seg, i) =>
                    seg.color ? (
                        <span key={i} className="font-semibold" style={{ color: seg.color }}>
                            {seg.text}
                        </span>
                    ) : (
                        <React.Fragment key={i}>{seg.text}</React.Fragment>
                    ),
                )}
            </p>
            <div className="mt-2 flex items-center justify-between">
                <button
                    type="button"
                    onClick={onSkip}
                    className="text-xs text-muted underline-offset-2 hover:text-white hover:underline"
                >
                    Skip tutorial
                </button>
                {nextLabel && (
                    <button
                        type="button"
                        onClick={onNext}
                        className="rounded bg-yellow-400 px-3 py-1 text-sm font-semibold text-gray-900 hover:bg-yellow-300"
                    >
                        {nextLabel}
                    </button>
                )}
            </div>
        </>
    );
}
