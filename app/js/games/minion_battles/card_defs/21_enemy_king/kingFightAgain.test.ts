/** The soak of `kingFight.test.ts` once more: from the same seed with saves on the way, and in real time. */
import { describe, expect, it } from 'vitest';
import { KING_ROOMS_ONE, KING_ROOMS_TWO } from './kingConstants';
import { COURT_MAY_BURN, expectSoundFight, KING_FIGHT_TIMEOUT_MS, playKing } from './kingFightChecks';

describe.each([
    { mission: 'court', rooms: KING_ROOMS_ONE, mayBurn: COURT_MAY_BURN },
    { mission: 'lastLight', rooms: KING_ROOMS_TWO, mayBurn: 0 },
] as const)('the Fallen King, $mission', ({ mission, rooms, mayBurn }) => {
    it('is the same fight again from the same seed, saved and restored in the middle of every room', () => {
        const first = playKing({ mission });
        const restoreAt: number[] = [];
        let begun = 0;
        for (const seconds of Object.values(first.roomSeconds)) {
            restoreAt.push(begun + seconds / 2);
            begun += seconds;
        }
        const again = playKing({ mission, restoreAt });
        expect(again.seconds).toBe(first.seconds);
        expect(again.fingerprint).toBe(first.fingerprint);
    }, KING_FIGHT_TIMEOUT_MS);

    it('ends as well in real time', () => {
        expectSoundFight(playKing({ mission, realTime: true }), rooms, mayBurn);
    }, KING_FIGHT_TIMEOUT_MS);
});
