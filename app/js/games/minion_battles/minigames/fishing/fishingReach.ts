/** Hook reach presets for the Fishing minigame (`FishingMinigameDef.hookReach`). */
import type { FishingReachOffset } from '../minigameTypes';

export const FISHING_REACH = {
    /** The tile clicked and its four cardinal neighbours. */
    plus: [
        { dc: 0, dr: 0 },
        { dc: 0, dr: -1 },
        { dc: 0, dr: 1 },
        { dc: -1, dr: 0 },
        { dc: 1, dr: 0 },
    ],
    /** A 1x3 vertical line centred on the tile clicked: it and the tiles directly above and below. */
    verticalLine3: [
        { dc: 0, dr: -1 },
        { dc: 0, dr: 0 },
        { dc: 0, dr: 1 },
    ],
} as const satisfies Record<string, readonly FishingReachOffset[]>;
