/**
 * Rules for what Character Select shows while it is about to move on by itself, so the player does not
 * see a screen for a frame or two that is replaced before they could act on it.
 */

export interface AutoPickInputs {
    view: 'overview' | 'grid';
    /** The Characters tab is showing (not the admin Players / Replay tabs). */
    onCharactersTab: boolean;
    editorOpen: boolean;
    creatorOpen: boolean;
    charactersLoading: boolean;
    hasSelection: boolean;
    myCharacterCount: number;
}

/**
 * True while the character grid would only flash before the Prepare view: the character list is still
 * loading, or it has loaded and the last-used character is about to be picked automatically. The player
 * opens the grid on purpose with Change Character (`view === 'grid'`), which always shows it.
 */
export function isAwaitingAutoPick(i: AutoPickInputs): boolean {
    if (i.view !== 'overview' || !i.onCharactersTab || i.editorOpen || i.creatorOpen) return false;
    if (i.charactersLoading) return true;
    return !i.hasSelection && i.myCharacterCount > 0;
}

export interface AutoAdvanceCoverInputs {
    /** The lobby was entered by a solo Continue, or the mission skips the Prepare screen. */
    autoReadyWanted: boolean;
    soloParty: boolean;
    /** Darkness modifiers or similar block Ready; the auto-Ready will never go out. */
    readyBlocked: boolean;
    /** The ability picker reported an incomplete loadout. */
    loadoutIncomplete: boolean;
    /** More abilities are available than fit in the slots, so the player picks on Prepare. */
    abilityChoiceNeeded: boolean;
    /** Ready was sent automatically and the player has since un-readied. */
    unreadiedAfterAutoReady: boolean;
}

/**
 * True while a solo Character Select will ready itself and advance with no input, so Prepare is covered
 * instead of shown for a moment. Anything that stops the automatic Ready uncovers it.
 */
export function shouldCoverAutoAdvance(i: AutoAdvanceCoverInputs): boolean {
    if (!i.autoReadyWanted || !i.soloParty) return false;
    return !i.readyBlocked && !i.loadoutIncomplete && !i.abilityChoiceNeeded && !i.unreadiedAfterAutoReady;
}
