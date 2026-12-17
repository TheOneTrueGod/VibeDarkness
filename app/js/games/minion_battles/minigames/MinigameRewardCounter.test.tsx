import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import type { FishingMinigameDef } from './minigameTypes';
import { FISHING_REACH } from './fishing/fishingReach';
import MinigameRewardCounter from './MinigameRewardCounter';

const DEF: FishingMinigameDef = {
    kind: 'fishing',
    gridSize: 8,
    fish: [{ size: 'large', count: 6, points: 1 }],
    hooks: 3,
    hookReach: FISHING_REACH.plus,
    rewardPerPoint: { hunger: 5 },
};

describe('MinigameRewardCounter', () => {
    it('shows what Next would pay for the score so far', () => {
        expect(renderToStaticMarkup(<MinigameRewardCounter def={DEF} score={3} />)).toContain('+15');
    });

    it('caps the shown reward at the max score', () => {
        expect(renderToStaticMarkup(<MinigameRewardCounter def={DEF} score={99} />)).toContain('+30');
    });

    it('shows no gain (and no pop) before anything is scored', () => {
        const html = renderToStaticMarkup(<MinigameRewardCounter def={DEF} score={0} />);
        // The visible pill reads 0 (the only "+" is the hidden max-reward pill reserving space).
        expect(html).toMatch(/<\/svg>0<\/span>/);
        expect(html.match(/\+\d+/g)).toEqual(['+30']);
        expect(html).not.toContain('minigame-reward-pop"');
    });
});

describe('MinigameRewardCounter space', () => {
    it('always draws a hidden pill at the max reward, so its width is reserved before anything is caught', () => {
        const html = renderToStaticMarkup(<MinigameRewardCounter def={DEF} score={0} />);
        expect(html).toMatch(/class="invisible"[^>]*aria-hidden="true"[^]*?\+30/);
    });
});
