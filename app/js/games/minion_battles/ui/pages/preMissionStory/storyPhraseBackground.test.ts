import { describe, expect, it } from 'vitest';
import { FOUND_BERRIES } from '../../../storylines/WorldOfDarkness/questMissions/found_berries';
import { STORY_BACKGROUNDS } from '../../../assets/story';
import { storyBackgroundSeed, storyPhraseBackground, storyPhraseBackgroundUrl } from './storyPhraseBackground';

describe('storyPhraseBackgroundUrl', () => {
    it('reads dialogue and choice phrase backgrounds', () => {
        const phrases = FOUND_BERRIES.postMissionStory!.phrases;
        expect(storyPhraseBackgroundUrl(phrases[0])).toBe(STORY_BACKGROUNDS.campfire);
        expect(storyPhraseBackgroundUrl(phrases[1])).toBe(STORY_BACKGROUNDS.foundBerries);
    });
});

describe('storyPhraseBackground', () => {
    const phrase = {
        type: 'dialogue',
        backgroundImageChoices: ['a.jpg', 'b.jpg', 'c.jpg', 'd.jpg'],
        backgroundFit: 'letterbox' as const,
    };

    it('picks the same choice for the same seed (every player in a lobby)', () => {
        const first = storyPhraseBackground(phrase, storyBackgroundSeed('lobby-1', 'campsite'));
        const again = storyPhraseBackground(phrase, storyBackgroundSeed('lobby-1', 'campsite'));
        expect(first).toEqual(again);
        expect(phrase.backgroundImageChoices).toContain(first!.url);
        expect(first!.fit).toBe('letterbox');
    });

    it('spreads picks across lobbies', () => {
        const urls = new Set(
            Array.from({ length: 40 }, (_, i) => storyPhraseBackground(phrase, storyBackgroundSeed(`lobby-${i}`, 'campsite'))!.url),
        );
        expect(urls.size).toBeGreaterThan(1);
    });

    it('defaults to cover and ignores phrases without a backdrop', () => {
        expect(storyPhraseBackground({ type: 'choice', backgroundImage: 'x.jpg' })).toEqual({ url: 'x.jpg', fit: 'cover' });
        expect(storyPhraseBackground({ type: 'recover_hunger_auto' })).toBeUndefined();
    });
});
