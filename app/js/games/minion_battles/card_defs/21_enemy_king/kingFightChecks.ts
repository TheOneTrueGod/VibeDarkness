/** What `kingFight.test.ts` and `kingFightAgain.test.ts` share: a fight with the usual party, and what has to be true of any. */
import { expect } from 'vitest';
import { SWORD_KIT } from '../19_enemy_jailor/jailorFightHarness';
import { KING_ESCAPE } from './kingConstants';
import { runKingFight, type KingFightOptions, type KingFightReport } from './kingFightHarness';

/** Far longer than either mission takes: one that gets here is stuck. */
const STUCK_SECONDS = 400;
/** He waits longest when the board begins, to let it speak for itself. Longer than this he has lost his way. */
const LONGEST_PAUSE_SECONDS = 25;
/** The board's gate goes up before its last crystals are out. */
export const COURT_MAY_BURN = KING_ESCAPE.crystalsLeft;
export const KING_FIGHT_TIMEOUT_MS = 90_000;

export function playKing(options: Partial<KingFightOptions> & Pick<KingFightOptions, 'mission'>): KingFightReport {
    return runKingFight({ kits: [SWORD_KIT], seed: 7, maxSeconds: STUCK_SECONDS, ...options });
}

/** `mayBurn`: lights that may be left at the end. */
export function expectSoundFight(report: KingFightReport, rooms: Record<string, number>, mayBurn = 0): void {
    // Nobody in a wall, no shadow miscounted, and the battle never stood still.
    expect(report.problems).toEqual([]);
    expect(report.won).toBe(true);
    for (const room of Object.values(rooms)) expect(report.roomSeconds[room], `room ${room}`).toBeGreaterThan(0);
    expect(report.stillBurning).toBeLessThanOrEqual(mayBurn);
    expect(report.longestWithoutCast).toBeLessThan(LONGEST_PAUSE_SECONDS);
    // Shadows were cut, and none was still loose in the end.
    expect(report.shadows.cut).toBeGreaterThan(0);
    expect(report.shadows.loose).toBe(0);
}
