/**
 * How a story's phrases map onto on-screen boxes.
 *
 * The story UI shows one phrase per box: a `dialogue` phrase is one dialogue box (`RowSlotDialogue`
 * never splits or paginates its text, it scrolls), a `choice` / `groupVote` is one panel, and the
 * grant phrases below run silently with no box at all. So when one speaker's line is longer than a
 * box, authors split it into consecutive `dialogue` phrases by the same speaker; this module finds
 * those runs so tools can mark them.
 */
import type { DialoguePhrase, PostMissionPhrase, PreMissionPhrase } from './storyTypes';

export type AnyStoryPhrase = PreMissionPhrase | PostMissionPhrase;

/** Phrase types the story runs without showing anything (applied, then skipped over). */
export const STORY_PHRASE_TYPES_WITHOUT_BOX: ReadonlySet<AnyStoryPhrase['type']> = new Set([
    'grant_equipment_random',
    'grant_research_auto',
    'recover_hunger_auto',
]);

/** Whether the story shows this phrase in a box (dialogue, choice or vote panel). */
export function storyPhraseHasBox(phrase: { type: string }): boolean {
    return !STORY_PHRASE_TYPES_WITHOUT_BOX.has(phrase.type as AnyStoryPhrase['type']);
}

function isPlainDialogue(phrase: { type: string } | undefined): phrase is DialoguePhrase {
    return phrase?.type === 'dialogue' && !(phrase as DialoguePhrase).textEffect;
}

/**
 * For each phrase, whether its dialogue box carries on the line of the box shown just before it:
 * both are plain dialogue (no text effect) by the same speaker, with only silent phrases between.
 * `false` for every phrase that is not dialogue.
 */
export function dialogueBoxContinuations(phrases: readonly { type: string }[]): boolean[] {
    let previousBox: { type: string } | undefined;
    return phrases.map((phrase) => {
        if (!storyPhraseHasBox(phrase)) return false;
        const continues =
            isPlainDialogue(phrase) && isPlainDialogue(previousBox) && previousBox.speakerId === phrase.speakerId;
        previousBox = phrase;
        return continues;
    });
}
