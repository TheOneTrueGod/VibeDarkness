import type { StoryBackgroundFit } from '../../../storylines/storyTypes';

/** A phrase's resolved backdrop: the image and how it fills the story centre. */
export interface ResolvedStoryBackground {
    url: string;
    fit: StoryBackgroundFit;
}

interface PhraseWithBackground {
    type: string;
    backgroundImage?: string;
    backgroundImageChoices?: readonly string[];
    backgroundFit?: StoryBackgroundFit;
}

/** FNV-1a: a stable index from a string, the same on every client. */
function hashString(seed: string): number {
    let h = 2166136261;
    for (let i = 0; i < seed.length; i++) {
        h ^= seed.charCodeAt(i);
        h = Math.imul(h, 16777619);
    }
    return h >>> 0;
}

/** Picks one of `choices` from `seed`: the same seed always picks the same image. */
export function pickStoryBackground(choices: readonly string[], seed: string): string | undefined {
    if (choices.length === 0) return undefined;
    return choices[hashString(seed) % choices.length];
}

/**
 * The backdrop of a dialogue or choice phrase. `backgroundImageChoices` wins over `backgroundImage`
 * and is picked from `seed` (the lobby and mission), so every player in a lobby sees the same image.
 */
export function storyPhraseBackground(
    phrase: PhraseWithBackground | undefined,
    seed = '',
): ResolvedStoryBackground | undefined {
    if (!phrase || (phrase.type !== 'dialogue' && phrase.type !== 'choice')) return undefined;
    const url = phrase.backgroundImageChoices?.length
        ? pickStoryBackground(phrase.backgroundImageChoices, seed)
        : phrase.backgroundImage;
    if (!url) return undefined;
    return { url, fit: phrase.backgroundFit ?? 'cover' };
}

/** Dialogue and choice phrases may carry a full-screen backdrop URL. */
export function storyPhraseBackgroundUrl(phrase: PhraseWithBackground | undefined, seed = ''): string | undefined {
    return storyPhraseBackground(phrase, seed)?.url;
}

/** Seed for a story's backdrop picks: one lobby and mission always pick the same images. */
export function storyBackgroundSeed(lobbyId: string | undefined, missionId: string): string {
    return `${lobbyId ?? ''}:${missionId}`;
}
