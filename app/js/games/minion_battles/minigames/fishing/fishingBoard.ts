/**
 * Fishing minigame rules (pure; the view is `FishingMinigame.tsx`).
 *
 * - `createFishingBoard` scatters the def's `fish` groups (sizes, each with its points) on distinct tiles,
 *   seeded by a string (mission id + salt), so every player gets the same board on every attempt.
 * - Score (`fishingScore`) is the points of every fish caught.
 * - `placeHook` spends a hook: every fish within the board's `reach` (the def's `hookReach`, offsets from
 *   the hook's tile) is caught, then every other fish swims one tile straight away from the hook (one step
 *   on each axis it differs on).
 *   A fish against the edge slides along it; a fish whose tile is taken stays put.
 */
import type { FishingFishSize, FishingMinigameDef, FishingReachOffset } from '../minigameTypes';
import { minigameRng, minigameSeedFromString } from '../minigameRandom';

export interface FishingCell {
    col: number;
    row: number;
}

export interface FishingFish extends FishingCell {
    /** Stable id (index at scatter time); views key on it to animate moves. */
    id: number;
    size: FishingFishSize;
    /** Points scored when caught. */
    points: number;
    /** Caught fish stay in the list (at the tile they were caught on) so views can animate them out. */
    caught: boolean;
    /** Index into `FishingBoardState.hooks` of the hook that caught it (set with `caught`). */
    caughtByHook?: number;
    /** Which way the fish last swam horizontally: 1 = east, -1 = west. */
    facing: 1 | -1;
}

export interface FishingBoardState {
    size: number;
    fish: FishingFish[];
    hooksLeft: number;
    /** Every hook placed, in order. */
    hooks: FishingCell[];
    /** Tiles a hook catches on, as offsets from its tile (from the def's `hookReach`). */
    reach: readonly FishingReachOffset[];
}

/** Fish the def scatters, every size together. */
export function fishingFishCount(def: FishingMinigameDef): number {
    return def.fish.reduce((n, g) => n + Math.max(0, Math.floor(g.count)), 0);
}

/** The most points the def's board can give: every fish caught. */
export function fishingMaxPoints(def: FishingMinigameDef): number {
    return def.fish.reduce((n, g) => n + Math.max(0, Math.floor(g.count)) * g.points, 0);
}

/** A fresh board for `def`, scattered by `seed`. */
export function createFishingBoard(def: FishingMinigameDef, seed: string): FishingBoardState {
    const size = Math.max(1, Math.floor(def.gridSize));
    const rng = minigameRng(minigameSeedFromString(seed));
    const cells: FishingCell[] = [];
    for (let row = 0; row < size; row++) {
        for (let col = 0; col < size; col++) cells.push({ col, row });
    }
    // Fisher-Yates, then the first cells, one per fish (the def's groups in order).
    for (let i = cells.length - 1; i > 0; i--) {
        const j = Math.floor(rng() * (i + 1));
        [cells[i], cells[j]] = [cells[j]!, cells[i]!];
    }
    const kinds = def.fish.flatMap((g) =>
        Array.from({ length: Math.max(0, Math.floor(g.count)) }, () => ({ size: g.size, points: g.points })),
    );
    const count = Math.min(cells.length, kinds.length);
    const fish = cells.slice(0, count).map((cell, id): FishingFish => ({
        ...cell,
        id,
        ...kinds[id]!,
        caught: false,
        facing: rng() < 0.5 ? 1 : -1,
    }));
    return { size, fish, hooksLeft: Math.max(0, Math.floor(def.hooks)), hooks: [], reach: def.hookReach };
}

/** Fish caught so far. */
export function fishingCaughtCount(state: FishingBoardState): number {
    return state.fish.reduce((n, f) => n + (f.caught ? 1 : 0), 0);
}

/** Points of every fish caught so far (the score Next reports). */
export function fishingScore(state: FishingBoardState): number {
    return state.fish.reduce((n, f) => n + (f.caught ? f.points : 0), 0);
}

/** Caught fish in the order they were caught (by hook, then id). */
export function fishingCaughtInOrder(state: FishingBoardState): FishingFish[] {
    return state.fish
        .filter((f) => f.caught)
        .sort((a, b) => (a.caughtByHook ?? 0) - (b.caughtByHook ?? 0) || a.id - b.id);
}

/** True once every hook is spent. */
export function isFishingDone(state: FishingBoardState): boolean {
    return state.hooksLeft <= 0;
}

/** True when a hook on `hook` would catch a fish on `cell`: `cell` is one of the `reach` offsets from it. */
export function isInHookReach(hook: FishingCell, cell: FishingCell, reach: readonly FishingReachOffset[]): boolean {
    const dc = cell.col - hook.col;
    const dr = cell.row - hook.row;
    return reach.some((o) => o.dc === dc && o.dr === dr);
}

function clamp(v: number, size: number): number {
    return Math.max(0, Math.min(size - 1, v));
}

/**
 * Places a hook at (`col`, `row`). Returns the same state unchanged when no hooks are left or the tile is
 * off the board.
 */
export function placeHook(state: FishingBoardState, col: number, row: number): FishingBoardState {
    const { size } = state;
    if (state.hooksLeft <= 0) return state;
    if (col < 0 || row < 0 || col >= size || row >= size) return state;
    const hook = { col, row };
    const hookIndex = state.hooks.length;

    // 1. Catch.
    const fish = state.fish.map((f): FishingFish =>
        !f.caught && isInHookReach(hook, f, state.reach) ? { ...f, caught: true, caughtByHook: hookIndex } : { ...f },
    );

    // 2. Swim away. Furthest first: a step away always ends further out, so the tile a fish swims into
    //    can only be held by a fish that has already moved (or could not).
    const swimmers = fish
        .filter((f) => !f.caught)
        .sort((a, b) => {
            const da = (a.col - col) ** 2 + (a.row - row) ** 2;
            const db = (b.col - col) ** 2 + (b.row - row) ** 2;
            return db - da || a.id - b.id;
        });
    const taken = new Set(swimmers.map((f) => `${f.col},${f.row}`));
    for (const f of swimmers) {
        const dc = Math.sign(f.col - col);
        const dr = Math.sign(f.row - row);
        const toCol = clamp(f.col + dc, size);
        const toRow = clamp(f.row + dr, size);
        if (toCol === f.col && toRow === f.row) continue;
        const key = `${toCol},${toRow}`;
        if (taken.has(key)) continue;
        taken.delete(`${f.col},${f.row}`);
        taken.add(key);
        if (toCol !== f.col) f.facing = toCol > f.col ? 1 : -1;
        f.col = toCol;
        f.row = toRow;
    }

    return { ...state, fish, hooksLeft: state.hooksLeft - 1, hooks: [...state.hooks, hook] };
}
