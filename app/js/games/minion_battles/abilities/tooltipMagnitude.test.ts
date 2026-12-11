import { describe, expect, it } from 'vitest';
import {
    TOOLTIP_MAGNITUDE_WORDS,
    describeTooltipMagnitude,
    verbalizeTooltipNumbers,
    verbalizeTooltipSegments,
    type TooltipMagnitudeWord,
} from './tooltipMagnitude';

describe('describeTooltipMagnitude', () => {
    it('names each anchor as itself', () => {
        (Object.entries(TOOLTIP_MAGNITUDE_WORDS) as [TooltipMagnitudeWord, number][]).forEach(([word, value]) => {
            expect(describeTooltipMagnitude(value)).toBe(word);
        });
    });

    it('uses the nearer word, and the greater word on an exact tie', () => {
        const { Tiny, Small, Medium, Large } = TOOLTIP_MAGNITUDE_WORDS;
        expect(describeTooltipMagnitude((Tiny + Small) / 2)).toBe('Small');
        expect(describeTooltipMagnitude((Small + Medium) / 2)).toBe('Medium');
        const closerToMedium = Medium + (Large - Medium) / 4;
        expect(describeTooltipMagnitude(closerToMedium)).toBe('Medium');
        const closerToLarge = Large - (Large - Medium) / 4;
        expect(describeTooltipMagnitude(closerToLarge)).toBe('Large');
    });

    it('keeps amounts past the top of the table on the greatest word', () => {
        expect(describeTooltipMagnitude(TOOLTIP_MAGNITUDE_WORDS.Colossal * 2)).toBe('Colossal');
    });

    it('ignores sign', () => {
        expect(describeTooltipMagnitude(-TOOLTIP_MAGNITUDE_WORDS.Small)).toBe('Small');
    });
});

describe('verbalizeTooltipNumbers', () => {
    it('says a word for damage and leaves counts, durations, and resources', () => {
        const { Medium, Small } = TOOLTIP_MAGNITUDE_WORDS;
        expect(verbalizeTooltipNumbers(`Deal {${Medium}} damage to {${Small}} enemies for {4}s`))
            .toBe('Deal {Medium} damage to {4} enemies for {4}s');
    });

    it('says a word when damage comes after a short phrase, and leaves the resource', () => {
        const { Medium } = TOOLTIP_MAGNITUDE_WORDS;
        expect(verbalizeTooltipNumbers(`take {${Medium}} more damage and gain {3} Static`))
            .toBe('take {Medium} more damage and gain {3} Static');
    });

    it('says a word for a marked strength and leaves a keyword tier', () => {
        expect(verbalizeTooltipNumbers(`a {*${TOOLTIP_MAGNITUDE_WORDS.Tiny}} shield, {Pierce 1}`))
            .toBe('a {Tiny} shield, {Pierce 1}');
    });

    it('rewrites a damage segment and leaves the count beside it', () => {
        const lines = verbalizeTooltipSegments([[
            { text: 'for ', dynamic: false },
            { text: String(TOOLTIP_MAGNITUDE_WORDS.Medium), dynamic: true },
            { text: ' damage to ', dynamic: false },
            { text: String(TOOLTIP_MAGNITUDE_WORDS.Small), dynamic: true },
            { text: ' enemies', dynamic: false },
        ]]);
        expect(lines).toEqual([[
            { text: 'for ', dynamic: false },
            { text: 'Medium', dynamic: true, magnitude: false },
            { text: ' damage to ', dynamic: false },
            { text: String(TOOLTIP_MAGNITUDE_WORDS.Small), dynamic: true },
            { text: ' enemies', dynamic: false },
        ]]);
    });
});
