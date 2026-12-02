/** ITS preview phase mirrored from the battle UI poll. */
export type ItsHandPreviewPhase = 'inactive' | 'playing' | 'paused' | 'done';

export interface AbilityHandCardFlagsInput {
    handIndex: number;
    selectedCardIndex: number | null;
    specialActionAbilityId: string | null;
    /** Ability currently shown on the card (mode-resolved). */
    cardAbilityId: string;
    /** Slot ability id before a mode swap. */
    slotAbilityId: string;
    /** First hand index whose shown ability is executing, or -1. */
    activeHandIndex: number;
    isMyTurn: boolean;
    itsPreviewPhase: ItsHandPreviewPhase;
    /** Local ITS cast ability while a preview run is active. */
    itsAbilityId: string | null;
    /**
     * Engine is sitting on a parallel-order pause (`waitingForOrders`) while the preview poll
     * still says `playing` (non-host freeze). Treated as a pause plane.
     */
    atParallelPause?: boolean;
    /**
     * The ability the local player is in the middle of using: the ITS preview cast, or a cast parked
     * at a Combo / conditional-cancel pause ({@link getCurrentCastAbilityId}). Its card keeps the
     * yellow selection whenever it is not playing ahead, until another card is selected.
     */
    currentCastAbilityId?: string | null;
}

/** True when the card shows `abilityId`, or its slot is that ability before a mode swap. */
export function isCardForAbility(
    input: Pick<AbilityHandCardFlagsInput, 'cardAbilityId' | 'slotAbilityId'>,
    abilityId: string | null | undefined,
): boolean {
    return abilityId != null && (input.cardAbilityId === abilityId || input.slotAbilityId === abilityId);
}

/**
 * The ability the local player is in the middle of using, for the hand's chrome and tooltips:
 * the cast parked at a Combo / conditional-cancel pause, else the active ITS preview's ability.
 * Null while nothing is being used, or while a committed cast just plays out.
 */
export function getCurrentCastAbilityId(input: {
    pausedCastAbilityId: string | null | undefined;
    itsAbilityId: string | null | undefined;
}): string | null {
    return input.pausedCastAbilityId ?? input.itsAbilityId ?? null;
}

/**
 * Card chrome for the ability hand.
 * During ITS playahead (`playing`, and not frozen on a parallel-order pause) the cast's card is
 * the green in-use highlight, ahead of the yellow selection border. At a pause plane (`paused`,
 * `done`, a parallel-order freeze, or a Combo pause) the current cast's card is yellow-selected
 * until another card is selected.
 */
export function abilityHandCardFlags(
    input: AbilityHandCardFlagsInput,
): { isSelected: boolean; isActive: boolean } {
    const isItsAbility = isCardForAbility(input, input.itsAbilityId);
    const isCurrentCast = isCardForAbility(input, input.currentCastAbilityId);
    const frozenOnParallelPause = input.atParallelPause === true;
    const playaheadGreen = isItsAbility && input.itsPreviewPhase === 'playing' && !frozenOnParallelPause;
    const atPausePlane =
        isItsAbility
        && (
            input.itsPreviewPhase === 'paused'
            || input.itsPreviewPhase === 'done'
            || (input.itsPreviewPhase === 'playing' && frozenOnParallelPause)
        );
    const isSelected =
        !playaheadGreen
        && (
            input.selectedCardIndex === input.handIndex
            || (input.specialActionAbilityId != null && input.cardAbilityId === input.specialActionAbilityId)
            || (input.selectedCardIndex == null && isCurrentCast)
        );
    const executing =
        input.activeHandIndex >= 0 && input.handIndex === input.activeHandIndex && !input.isMyTurn;
    const isActive = playaheadGreen || (executing && !atPausePlane);
    return { isSelected, isActive };
}

/**
 * Whether a card's mode strip (e.g. Blood / Ice) can be toggled: whenever clicking the card would act on it.
 * That is the player's turn, or a card that a click would switch to during an ITS preview (`canSwapToAbility`),
 * which covers the follow-up preview Combo auto-continue starts on its pause. Callers pass `isSwapTarget`
 * true too when one of the strip's other modes shows a swappable ability (Basic / Charged Rock): clicking
 * that segment swaps the preview. A previewed card with no swappable mode keeps its mode fixed while it plays.
 */
export function isModeStripInteractive(input: { isMyTurn: boolean; isSwapTarget: boolean }): boolean {
    return input.isMyTurn || input.isSwapTarget;
}
