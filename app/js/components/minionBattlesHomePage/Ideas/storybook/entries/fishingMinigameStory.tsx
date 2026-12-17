import React, { useState } from 'react';
import FishingMinigame from '../../../../../games/minion_battles/minigames/fishing/FishingMinigame';
import { minigameRewardDelta } from '../../../../../games/minion_battles/minigames/minigameRewards';
import type { FishingMinigameDef } from '../../../../../games/minion_battles/minigames/minigameTypes';
import { minigameSeed } from '../../../../../games/minion_battles/minigames/minigameRandom';
import { FISHING_REACH } from '../../../../../games/minion_battles/minigames/fishing/fishingReach';
import { GO_FISHING_MINIGAME, GO_FISHING_MISSION_ID } from '../../../../../games/minion_battles/storylines/WorldOfDarkness/missions/011b_go_fishing';
import { controlNumber, controlString, type StorybookEntry } from '../storybookTypes';

/** Shows the reward the board would pay once Next is pressed, and lets you play again. */
function FishingPreview({ def, seed }: { def: FishingMinigameDef; seed: string }) {
    const [result, setResult] = useState<{ score: number; attempt: number } | null>(null);
    const [attempt, setAttempt] = useState(0);
    const reward = result ? minigameRewardDelta(def, result.score) : undefined;
    return (
        <div className="flex flex-col items-center gap-4">
            <div
                className="rounded-lg p-6"
                style={{ background: 'radial-gradient(ellipse at center, #0c2a3a 0%, #050b12 70%, #000 100%)' }}
            >
                <FishingMinigame key={attempt} def={def} seed={seed} onComplete={(score) => setResult({ score, attempt })} />
            </div>
            {result && (
                <div className="text-sm text-white/80 flex items-center gap-3">
                    <span>
                        Next pressed: {result.score} fish, reward {reward ? `+${reward.hunger ?? 0} Hunger` : 'nothing'}
                    </span>
                    <button
                        type="button"
                        className="px-2 py-1 rounded border border-white/30 hover:bg-white/10"
                        onClick={() => {
                            setResult(null);
                            setAttempt((a) => a + 1);
                        }}
                    >
                        Play again
                    </button>
                </div>
            )}
        </div>
    );
}

/** The Fishing minigame (Go Fishing, chapter 3) as the minigame screen shows it. */
export const FISHING_MINIGAME_STORY: StorybookEntry = {
    id: 'fishing-minigame',
    name: 'Fishing Minigame',
    description:
        'The Go Fishing minigame: click a tile to drop a hook, catching every fish in its reach (Go Fishing: the tile and the tiles directly above and below); the rest swim one tile away. Hooks left below, fish caught on the left. The board is seeded by the mission id plus the salt (the mission\'s own salt by default; 0 = unsalted). Large fish are worth 4 Hunger, small ones 2. E.g. ?salt=7&hooks=5&small=0.',
    controls: [
        {
            kind: 'select',
            id: 'reach',
            label: 'Hook reach',
            options: [
                { value: 'verticalLine3', label: 'Vertical 1x3 line (Go Fishing)' },
                { value: 'plus', label: 'Plus (cardinal neighbours)' },
            ],
            defaultValue: 'verticalLine3',
        },
        { kind: 'range', id: 'salt', label: 'Seed salt', min: 0, max: 32, defaultValue: Number(GO_FISHING_MINIGAME.seedSalt ?? 0) },
        { kind: 'range', id: 'hooks', label: 'Hooks', min: 1, max: 8, defaultValue: GO_FISHING_MINIGAME.hooks },
        { kind: 'range', id: 'large', label: 'Large fish', min: 0, max: 8, defaultValue: GO_FISHING_MINIGAME.fish.find((g) => g.size === 'large')?.count ?? 0 },
        { kind: 'range', id: 'small', label: 'Small fish', min: 0, max: 8, defaultValue: GO_FISHING_MINIGAME.fish.find((g) => g.size === 'small')?.count ?? 0 },
        { kind: 'range', id: 'size', label: 'Grid size', min: 4, max: 10, defaultValue: GO_FISHING_MINIGAME.gridSize },
    ],
    render: (values) => {
        const salt = controlNumber(values, 'salt');
        const def: FishingMinigameDef = {
            ...GO_FISHING_MINIGAME,
            seedSalt: salt === 0 ? undefined : String(salt),
            hookReach: FISHING_REACH[controlString(values, 'reach') as keyof typeof FISHING_REACH] ?? GO_FISHING_MINIGAME.hookReach,
            hooks: controlNumber(values, 'hooks'),
            fish: GO_FISHING_MINIGAME.fish.map((g) => ({ ...g, count: controlNumber(values, g.size) })),
            gridSize: controlNumber(values, 'size'),
        };
        const seed = minigameSeed(GO_FISHING_MISSION_ID, def);
        return <FishingPreview key={`${controlString(values, 'reach')}|${seed}|${def.hooks}|${controlNumber(values, 'large')}|${controlNumber(values, 'small')}|${def.gridSize}`} def={def} seed={seed} />;
    },
};
