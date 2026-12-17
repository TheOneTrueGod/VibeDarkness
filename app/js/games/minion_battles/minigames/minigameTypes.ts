/**
 * Singleplayer minigames: a small challenge a mission runs in place of its battle (`minigame` on the
 * mission def). Each player plays their own copy, scores points, and earns `rewardPerPoint` per point.
 * See `AGENTS.md` in this folder.
 */
import type { CampaignResourceKey } from '../../../types';

/** Fields every minigame def shares. */
interface MinigameDefBase {
    /** Campaign resources earned per point scored (e.g. Hunger per fish caught). */
    rewardPerPoint: Partial<Record<CampaignResourceKey, number>>;
    /**
     * Mixed into the mission id to seed the board (`minigameSeed`). Change it to deal the mission a new
     * layout; every player and attempt still shares it.
     */
    seedSalt?: string;
}

/** A tile offset from a hook's tile (`dc` east, `dr` south). */
export interface FishingReachOffset {
    dc: number;
    dr: number;
}

/** Fish sizes: each draws its own icon (large on the board as `Fish`, small as `FishSymbol`). */
export type FishingFishSize = 'large' | 'small';

/** A group of fish scattered at the start: `count` fish of one `size`, each worth `points` when caught. */
export interface FishingFishSpawn {
    size: FishingFishSize;
    count: number;
    points: number;
}

/**
 * Fishing: fish scattered on a square grid of water. Each hook catches every fish within its `hookReach`,
 * then every other fish swims one tile away from it. Each fish caught scores its spawn group's `points`.
 */
export interface FishingMinigameDef extends MinigameDefBase {
    kind: 'fishing';
    /** Tiles along each side of the board. */
    gridSize: number;
    /** Fish scattered at the start, by size; the board's most points is every fish's points summed. */
    fish: readonly FishingFishSpawn[];
    /**
     * Tiles a hook catches on, as offsets from the tile clicked (include `{ dc: 0, dr: 0 }` for the tile
     * itself). Presets: `FISHING_REACH` in `fishing/fishingReach.ts`.
     */
    hookReach: readonly FishingReachOffset[];
    /** Hooks the player can place. */
    hooks: number;
}

/** Every minigame def; add a kind here and to `minigameRegistry.tsx`. */
export type MinigameDef = FishingMinigameDef;

export type MinigameKind = MinigameDef['kind'];
