/** Points-to-rewards for singleplayer minigames. */
import type { CampaignResourceDelta } from '../../../campaignResources';
import type { MinigameDef } from './minigameTypes';
import { fishingMaxPoints } from './fishing/fishingBoard';

/** Most points a minigame can give: the cap on what a result may claim. */
export function minigameMaxScore(def: MinigameDef): number {
    switch (def.kind) {
        case 'fishing':
            return fishingMaxPoints(def);
    }
}

/** `score` as a whole number in [0, max score]; anything else (NaN, negative, too many) is clamped. */
export function clampMinigameScore(def: MinigameDef, score: number): number {
    if (!Number.isFinite(score)) return 0;
    return Math.max(0, Math.min(minigameMaxScore(def), Math.floor(score)));
}

/**
 * Campaign resources earned for `score` points: `rewardPerPoint` times the score, clamped to the
 * minigame's max score so a result can never pay out more than the board holds. Undefined for 0 points.
 */
export function minigameRewardDelta(def: MinigameDef, score: number): CampaignResourceDelta | undefined {
    const points = clampMinigameScore(def, score);
    if (points === 0) return undefined;
    const out: CampaignResourceDelta = {};
    let any = false;
    for (const [key, perPoint] of Object.entries(def.rewardPerPoint)) {
        if (!perPoint) continue;
        out[key as keyof CampaignResourceDelta] = perPoint * points;
        any = true;
    }
    return any ? out : undefined;
}
