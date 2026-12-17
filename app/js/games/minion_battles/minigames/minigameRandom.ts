/**
 * Seeded randomness for minigame boards: the same seed string (e.g. the mission id) lays out the same
 * board for every player on every attempt.
 */

/**
 * Seed string for a mission's minigame board: the mission id, salted with the def's `seedSalt` when set.
 * The same mission and salt always give the same board.
 */
export function minigameSeed(missionId: string, def: { seedSalt?: string }): string {
    return def.seedSalt ? `${missionId}#${def.seedSalt}` : missionId;
}

/** FNV-1a hash of a string, as a 32-bit unsigned seed. */
export function minigameSeedFromString(seed: string): number {
    let h = 2166136261;
    for (let i = 0; i < seed.length; i++) {
        h ^= seed.charCodeAt(i);
        h = Math.imul(h, 16777619);
    }
    return h >>> 0;
}

/** mulberry32: returns a generator of floats in [0, 1). */
export function minigameRng(seed: number): () => number {
    let s = seed >>> 0;
    return () => {
        s = (s + 0x6d2b79f5) >>> 0;
        let t = s;
        t = Math.imul(t ^ (t >>> 15), t | 1);
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}
