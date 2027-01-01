/**
 * The soak: both missions of the Fallen King from start to end, played by bots. It guards what the parts do to each other
 * (the dark, his script, shadows, the chandelier, the altar), not numbers: how long a room takes and how much it hurts
 * are free to change.
 */
import { describe, expect, it } from 'vitest';
import { ROCKS_KIT, SWORD_KIT } from '../19_enemy_jailor/jailorFightHarness';
import { ALTAR_PULSES_TO_WIN, KING_ROOMS_ONE, KING_ROOMS_TWO } from './kingConstants';
import { expectSoundFight, KING_FIGHT_TIMEOUT_MS, playKing } from './kingFightChecks';

const PARTIES = [
    { heroes: 1, kits: [SWORD_KIT] },
    { heroes: 2, kits: [SWORD_KIT, ROCKS_KIT] },
    { heroes: 4, kits: [SWORD_KIT, ROCKS_KIT, SWORD_KIT, ROCKS_KIT] },
];

describe.each(PARTIES)('the Fallen King, played by $heroes hero(es)', ({ kits }) => {
    it('The King’s Court ends at the gate, with every light out', () => {
        expectSoundFight(playKing({ mission: 'court', kits }), KING_ROOMS_ONE);
    }, KING_FIGHT_TIMEOUT_MS);

    it('The Last Light ends with the third pulse', () => {
        const report = playKing({ mission: 'lastLight', kits });
        expectSoundFight(report, KING_ROOMS_TWO);
        expect(report.pulses).toBe(ALTAR_PULSES_TO_WIN);
    }, KING_FIGHT_TIMEOUT_MS);
});
