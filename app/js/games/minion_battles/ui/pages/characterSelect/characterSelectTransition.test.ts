import { describe, expect, it } from 'vitest';
import { isAwaitingAutoPick, shouldCoverAutoAdvance, type AutoPickInputs } from './characterSelectTransition';

const base: AutoPickInputs = {
    view: 'overview',
    onCharactersTab: true,
    editorOpen: false,
    creatorOpen: false,
    charactersLoading: false,
    hasSelection: false,
    myCharacterCount: 2,
};

describe('isAwaitingAutoPick', () => {
    it('holds the grid back while characters load', () => {
        expect(isAwaitingAutoPick({ ...base, charactersLoading: true, myCharacterCount: 0 })).toBe(true);
    });

    it('holds the grid back until the last-used character is picked', () => {
        expect(isAwaitingAutoPick(base)).toBe(true);
        expect(isAwaitingAutoPick({ ...base, hasSelection: true })).toBe(false);
    });

    it('shows the grid when the player has no characters to pick', () => {
        expect(isAwaitingAutoPick({ ...base, myCharacterCount: 0 })).toBe(false);
    });

    it('always shows the grid the player opened with Change Character', () => {
        expect(isAwaitingAutoPick({ ...base, view: 'grid', charactersLoading: true })).toBe(false);
    });

    it('does not hold back anything while another view is open', () => {
        expect(isAwaitingAutoPick({ ...base, creatorOpen: true })).toBe(false);
        expect(isAwaitingAutoPick({ ...base, editorOpen: true })).toBe(false);
        expect(isAwaitingAutoPick({ ...base, onCharactersTab: false })).toBe(false);
    });
});

describe('shouldCoverAutoAdvance', () => {
    const cover = {
        autoReadyWanted: true,
        soloParty: true,
        readyBlocked: false,
        loadoutIncomplete: false,
        abilityChoiceNeeded: false,
        unreadiedAfterAutoReady: false,
    };

    it('covers a solo lobby that readies itself', () => {
        expect(shouldCoverAutoAdvance(cover)).toBe(true);
    });

    it('never covers a party, which needs to see who is ready', () => {
        expect(shouldCoverAutoAdvance({ ...cover, soloParty: false })).toBe(false);
    });

    it('uncovers when the automatic Ready cannot or did not stick', () => {
        expect(shouldCoverAutoAdvance({ ...cover, readyBlocked: true })).toBe(false);
        expect(shouldCoverAutoAdvance({ ...cover, loadoutIncomplete: true })).toBe(false);
        expect(shouldCoverAutoAdvance({ ...cover, abilityChoiceNeeded: true })).toBe(false);
        expect(shouldCoverAutoAdvance({ ...cover, unreadiedAfterAutoReady: true })).toBe(false);
    });

    it('does nothing when no automatic Ready is wanted', () => {
        expect(shouldCoverAutoAdvance({ ...cover, autoReadyWanted: false })).toBe(false);
    });
});
