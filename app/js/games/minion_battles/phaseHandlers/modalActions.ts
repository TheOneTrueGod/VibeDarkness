/** Click handlers for the defeat modal and the victory popover. */
import {
    STORYLINES,
    getNextVictoryMissionId,
    getChapterIdAfterVictory,
    isLastMissionInChapter,
    type QuestLobbyFields,
} from '../storylines';
import { SPECTATOR_ID, isControlEnemy } from '../state';
import type { StoredQuestVictory } from '../storylines/missionVictoryRecord';
import type { VictoryFlowContext } from './types';

export interface ModalActionsContext
    extends Pick<
        VictoryFlowContext,
        | 'api'
        | 'playerId'
        | 'effectiveSelections'
        | 'setDefeatModalOpen'
        | 'setVictoryModalOpen'
        | 'setVictoryRecord'
        | 'setPendingVictoryObjectives'
        | 'selectedMissionId'
    > {
    /** Raw (non-overridden) character selections carried into the next lobby. */
    characterSelections: Record<string, string>;
    onLeave?: (characterId?: string) => void;
    onContinue?: (characterId: string | undefined, missionMapChapterId?: string | null) => void;
    onTryAgain?: (
        missionId: string,
        previousCharacterSelections: Record<string, string>,
        questLobby?: QuestLobbyFields | null,
    ) => Promise<boolean>;
    /** Claims (or joins) the party's shared retry lobby after a defeat; true once moved into it. */
    onRetryMission?: () => Promise<boolean>;
    handleAbandonQuest: () => Promise<void>;
}

/**
 * Retry the lost mission in the party's shared retry lobby (same characters, story skipped).
 * Returns false when no retry handler is wired or the claim failed; the modal stays open then.
 */
export async function retryAfterDefeat(ctx: ModalActionsContext): Promise<boolean> {
    if (!ctx.onRetryMission) return false;
    const entered = await ctx.onRetryMission();
    if (entered) ctx.setDefeatModalOpen(false);
    return entered;
}

export async function abandonQuestAndLeave(ctx: ModalActionsContext): Promise<void> {
    const { playerId, effectiveSelections, setDefeatModalOpen, onLeave, handleAbandonQuest } = ctx;
    setDefeatModalOpen(false);
    await handleAbandonQuest();
    const sel = (effectiveSelections as Record<string, string>)[playerId];
    const characterId =
        sel && sel !== SPECTATOR_ID && !isControlEnemy(sel) ? sel : undefined;
    onLeave?.(characterId);
}

export function leaveAfterDefeat(ctx: ModalActionsContext): void {
    const { playerId, effectiveSelections, setDefeatModalOpen, onLeave } = ctx;
    setDefeatModalOpen(false);
    const sel = (effectiveSelections as Record<string, string>)[playerId];
    const characterId = sel && sel !== SPECTATOR_ID && !isControlEnemy(sel) ? sel : undefined;
    onLeave?.(characterId);
}

export async function startSideMission(ctx: ModalActionsContext, sideMissionId: string): Promise<void> {
    const {
        playerId,
        effectiveSelections,
        characterSelections,
        setVictoryModalOpen,
        setVictoryRecord,
        setPendingVictoryObjectives,
        onLeave,
        onContinue,
        onTryAgain,
    } = ctx;
    setVictoryModalOpen(false);
    setVictoryRecord(null);
    setPendingVictoryObjectives([]);
    if (onTryAgain) {
        const created = await onTryAgain(sideMissionId, characterSelections);
        if (created) return;
    }
    const sel = (effectiveSelections as Record<string, string>)[playerId];
    const isSpectatorOrEnemy = !sel || sel === SPECTATOR_ID || isControlEnemy(sel);
    const characterId = isSpectatorOrEnemy ? undefined : sel;
    if (onContinue) {
        onContinue(characterId);
    } else {
        onLeave?.();
    }
}

/**
 * Continue from the victory popover. `options.nextMissionId` is a mission picked on the victory map
 * (chapters with `victoryNextPicker`); `null` there means back to the Mission Map. Omitted, the next
 * mission is the one on the first victory edge.
 */
export async function closeVictoryPopover(
    ctx: ModalActionsContext,
    victoryQuest: StoredQuestVictory | null,
    options: { nextMissionId?: string | null } = {},
): Promise<void> {
    const {
        playerId,
        effectiveSelections,
        characterSelections,
        selectedMissionId,
        setVictoryModalOpen,
        setVictoryRecord,
        setPendingVictoryObjectives,
        onLeave,
        onContinue,
        onTryAgain,
    } = ctx;
    const plan = victoryQuest;
    setVictoryModalOpen(false);
    setVictoryRecord(null);
    setPendingVictoryObjectives([]);
    const sel = (effectiveSelections as Record<string, string>)[playerId];
    const isSpectatorOrEnemy = !sel || sel === SPECTATOR_ID || isControlEnemy(sel);
    const characterId = isSpectatorOrEnemy ? undefined : sel;
    if (plan?.kind === 'continued' && onTryAgain) {
        const created = await onTryAgain(
            plan.nextMissionId,
            characterSelections,
            plan.lobbyFields,
        );
        if (created) return;
    }
    if (plan?.kind === 'finale') {
        if (onContinue) {
            onContinue(characterId);
        } else {
            onLeave?.();
        }
        return;
    }
    // The last mission of a chapter returns to the Mission Map (next chapter selected).
    const nextMissionId =
        options.nextMissionId !== undefined
            ? options.nextMissionId
            : selectedMissionId && !isLastMissionInChapter(selectedMissionId, STORYLINES)
              ? getNextVictoryMissionId(selectedMissionId, STORYLINES)
              : null;
    if (onTryAgain && nextMissionId) {
        const created = await onTryAgain(nextMissionId, characterSelections);
        if (created) return;
    }
    if (onContinue) {
        onContinue(
            characterId,
            selectedMissionId ? getChapterIdAfterVictory(selectedMissionId, STORYLINES) : null,
        );
    } else {
        onLeave?.();
    }
}
