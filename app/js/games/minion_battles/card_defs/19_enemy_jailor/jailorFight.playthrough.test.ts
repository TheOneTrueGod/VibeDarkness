/**
 * The soak: the whole Jailor fight on the real mission, played by bots. It guards what the parts do to each other
 * (script, chains, bars, rats, bell), not numbers: how long the fight takes and how much it hurts are free to change.
 *
 * Slow, and for tuning: run only when the user asks (the mission-playthroughs skill), with `npm run test:playthrough`.
 */

import { describe, expect, it } from 'vitest';
import type { HeroBotStyle } from '../../testing/harness/heroBots';
import { ROCKS_KIT, runJailorFight, SWORD_KIT, type FightReport, type JailorFightOptions } from './jailorFightHarness';

/** Heroes hit this much harder than they do, so a fight is short; it still goes through every phase. */
const FAST = 2.5;
/** Far longer than any of these fights takes: one that gets here is stuck. */
const STUCK_SECONDS = 300;
/** He may stalk or stand a moment between two attacks, never longer than this. */
const LONGEST_PAUSE_SECONDS = 4;

const PARTIES = [
    { heroes: 1, kits: [SWORD_KIT] },
    { heroes: 2, kits: [SWORD_KIT, ROCKS_KIT] },
    { heroes: 4, kits: [SWORD_KIT, ROCKS_KIT, SWORD_KIT, ROCKS_KIT] },
];
const STYLES: readonly HeroBotStyle[] = ['careful', 'greedy'];

function fight(options: Partial<JailorFightOptions>): FightReport {
    return runJailorFight({ kits: [SWORD_KIT], style: 'careful', seed: 7, damage: FAST, maxSeconds: STUCK_SECONDS, ...options });
}

function expectSoundFight(report: FightReport): void {
    expect(report.ended).toBe(true);
    // Every phase was played.
    expect(Math.min(...report.phaseSeconds)).toBeGreaterThan(0);
    // Nobody outside the bars or in a wall, at any tick.
    expect(report.problems).toEqual([]);
    expect(report.longestIdle).toBeLessThan(LONGEST_PAUSE_SECONDS);
    expect(report.longestWithoutCast).toBeLessThan(LONGEST_PAUSE_SECONDS);
}

describe('the Jailor fight, played by bots', () => {
    describe.each(PARTIES)('with $heroes hero(es)', ({ heroes, kits }) => {
        it.each(STYLES)('runs through all three phases to his death (%s)', (style) => {
            expectSoundFight(fight({ kits, style, seed: 100 + heroes, breakStakes: style === 'greedy' }));
        });
    });

    it('runs the same way in real time', () => {
        expectSoundFight(fight({ kits: [SWORD_KIT, ROCKS_KIT], realTime: true }));
    });

    it('is the same fight every time from the same seed, also when saved and restored on the way', () => {
        const kits = [SWORD_KIT, ROCKS_KIT];
        const first = fight({ kits });
        expect(fight({ kits }).fingerprint).toBe(first.fingerprint);
        // Once in each phase: the chains, the bars, the rats and the bell all have to survive it.
        const [one, two] = first.phaseSeconds as [number, number];
        for (const restoreAt of [one / 2, one + two / 2, (one + two + first.seconds) / 2]) {
            expect(fight({ kits, restoreAt }).fingerprint, `restored at ${restoreAt.toFixed(1)}s`).toBe(first.fingerprint);
        }
    });

    it('takes another course from another seed', () => {
        const kits = [ROCKS_KIT, ROCKS_KIT];
        expect(fight({ kits, seed: 8 }).fingerprint).not.toBe(fight({ kits, seed: 9 }).fingerprint);
    });
});
