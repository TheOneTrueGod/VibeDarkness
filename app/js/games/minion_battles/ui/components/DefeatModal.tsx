/** Defeat modal shown after a lost battle (Retry / Watch Replay / Abandon Quest / Leave). */
import React, { useState } from 'react';
import { TestIds } from '../../../../testing/testIds';
import type { QuestLobbyFields } from '../../storylines';
import {
    abandonQuestAndLeave,
    leaveAfterDefeat,
    retryAfterDefeat,
    type ModalActionsContext,
} from '../../phaseHandlers/modalActions';
import WatchReplayButton from './WatchReplayButton';

interface DefeatModalProps {
    questLobbyFields: QuestLobbyFields | null;
    modalCtx: ModalActionsContext;
    /** Plays the lost battle back over this modal; the button is hidden without it. */
    onWatchReplay?: () => void;
}

export default function DefeatModal({ questLobbyFields, modalCtx, onWatchReplay }: DefeatModalProps) {
    const [retrying, setRetrying] = useState(false);
    const canRetry = modalCtx.onRetryMission != null;
    const handleRetry = async () => {
        setRetrying(true);
        const entered = await retryAfterDefeat(modalCtx);
        if (!entered) setRetrying(false);
    };
    return (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60" data-testid={TestIds.defeatModal}>
            <div className="bg-surface-light border border-border-custom rounded-lg shadow-xl p-10 mx-4 text-center min-h-[35vh] w-[min(90%, 28rem)] flex flex-col justify-center">
                <h2 className="text-2xl font-bold text-danger mb-2">Defeat!</h2>
                <p className="text-muted mb-6">You have succumbed to the darkness</p>
                {questLobbyFields ? (
                    <p className="text-xs text-muted mb-4">
                        Quest run kept — retry this mission, or abandon the quest.
                    </p>
                ) : null}
                <div className="flex flex-wrap justify-center gap-3">
                    {canRetry && (
                        <button
                            type="button"
                            data-testid={TestIds.defeatModalRetry}
                            className="px-4 py-2 bg-primary hover:bg-primary-hover text-secondary font-medium rounded transition-colors disabled:opacity-60 disabled:cursor-wait"
                            disabled={retrying}
                            title="Start this battle again with the same party and characters, skipping the story"
                            onClick={() => void handleRetry()}
                        >
                            {retrying ? 'Retrying…' : 'Retry'}
                        </button>
                    )}
                    {onWatchReplay && <WatchReplayButton onClick={onWatchReplay} />}
                    {questLobbyFields && (
                        <button
                            type="button"
                            className="px-4 py-2 bg-violet-800 hover:bg-violet-700 text-violet-100 font-medium rounded transition-colors border border-violet-600"
                            onClick={() => abandonQuestAndLeave(modalCtx)}
                        >
                            Abandon Quest
                        </button>
                    )}
                    <button
                        type="button"
                        className="px-4 py-2 bg-dark-600 hover:bg-dark-500 text-white font-medium rounded transition-colors"
                        onClick={() => leaveAfterDefeat(modalCtx)}
                    >
                        Leave
                    </button>
                </div>
            </div>
        </div>
    );
}
