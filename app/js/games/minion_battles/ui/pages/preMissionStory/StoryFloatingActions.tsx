import React from 'react';
import { TestIds } from '../../../../../testing/testIds';

interface StoryFloatingActionsProps {
    /** Show "Back"; false once a choice/vote has been committed (or at the first phrase). */
    canGoBack: boolean;
    onBack: () => void;
    /** Show "Next": on dialogue steps, and on post-mission choices once an option is selected (Next confirms it). */
    showNext: boolean;
    onNext: () => void;
    nextTestId?: string;
}

/**
 * Floating Back / Next buttons shown over a story phrase; null when neither applies.
 * A button that does not apply is hidden but keeps its space, so the other one never shifts.
 */
export default function StoryFloatingActions({
    canGoBack,
    onBack,
    showNext,
    onNext,
    nextTestId,
}: StoryFloatingActionsProps) {
    if (!canGoBack && !showNext) return null;
    return (
        <div className="flex items-center gap-3">
            <button
                type="button"
                data-testid={TestIds.storyBack}
                onClick={onBack}
                className={`px-5 py-2 bg-black/60 text-white font-semibold rounded-lg shadow-lg border border-white/30 hover:bg-black/80 ${canGoBack ? '' : 'invisible'}`}
            >
                Back
            </button>
            <button
                type="button"
                data-testid={showNext ? nextTestId : undefined}
                onClick={onNext}
                className={`px-6 py-2 bg-primary text-white font-semibold rounded-lg shadow-lg hover:opacity-90 ${showNext ? '' : 'invisible'}`}
            >
                Next
            </button>
        </div>
    );
}
