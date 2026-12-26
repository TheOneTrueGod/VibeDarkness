/**
 * The Intake as the live game sets it up, played by bots from the entry to the portcullis. It guards how the parts
 * work together (Wardens, cells, gates, light, objectives), not numbers: how long the mission takes and how much it
 * hurts are free to change.
 *
 * Slow, and for tuning: run only when the user asks (the mission-playthroughs skill), with `npm run test:playthrough`.
 */

import { describe, expect, it } from 'vitest';
import { ROCKS_KIT, SWORD_KIT } from '../../../../card_defs/19_enemy_jailor/jailorFightHarness';
import { playIntake, type IntakeOptions, type IntakeReport } from './intakeMissionHarness';

/** Far longer than any of these runs takes: one that gets here is stuck. */
const STUCK_SECONDS = 500;
/** Longest stretch without an enemy attack once the first Warden is awake, the walk between the rooms included. */
const LONGEST_QUIET_SECONDS = 15;
/** Short enough to catch every enemy in the middle of things, and out of step with rounds. */
const SAVE_EVERY_SECONDS = 1.7;
const SOLO = [ROCKS_KIT];
const PAIR = [SWORD_KIT, ROCKS_KIT];

const ENTRY = 'intake_entry';
const HALL_GATE = 'intake_hall_gate';
const PORTCULLIS = 'intake_portcullis';
const isPen = (id: string): boolean => id.startsWith('intake_pen_');

/** Moments to save at, spread over the whole fight. */
function savesDuring({ wokeAt, diedAt }: IntakeReport['wardens'][0]): number[] {
    const saves: number[] = [];
    for (let at = wokeAt + SAVE_EVERY_SECONDS; at < diedAt; at += SAVE_EVERY_SECONDS) saves.push(at);
    expect(saves.length).toBeGreaterThan(0);
    return saves;
}

const play = (options: Partial<IntakeOptions>): IntakeReport =>
    playIntake({ kits: SOLO, style: 'careful', seed: 7, maxSeconds: STUCK_SECONDS, ...options });

function expectSoundRun(report: IntakeReport): void {
    expect(report.won).toBe(true);
    expect(report.problems).toEqual([]);
    expect(report.mostCalledHusks).toBeLessThanOrEqual(2);
    expect(report.longestQuiet.seconds).toBeLessThan(LONGEST_QUIET_SECONDS);
    // Every big attack could be seen and walked out of.
    expect(report.marks.noWayOut).toEqual([]);
    expect(report.marks.inTheDark).toBe(0);
}

/** Hall gate after the first Warden, cells after the hall gate, portcullis after the second; none of the big ones moves twice. */
function expectGatesInOrder({ gates, wardens }: IntakeReport): void {
    const [first, second] = wardens as [IntakeReport['wardens'][0], IntakeReport['wardens'][0]];
    const moves = (id: string) => gates.filter((g) => g.id === id);
    expect(moves(HALL_GATE).map((g) => g.isOpen)).toEqual([true]);
    expect(moves(PORTCULLIS).map((g) => g.isOpen)).toEqual([true]);
    const hallOpensAt = moves(HALL_GATE)[0]!.at;
    expect(hallOpensAt).toBeGreaterThan(first.diedAt);
    expect(second.wokeAt).toBeGreaterThan(first.diedAt);
    expect(Math.min(...gates.filter((g) => isPen(g.id)).map((g) => g.at))).toBeGreaterThan(hallOpensAt);
    expect(moves(PORTCULLIS)[0]!.at).toBeGreaterThan(second.diedAt);
}

describe('The Intake, played by bots', () => {
    for (const { mode, realTime } of [{ mode: 'turn based', realTime: false }, { mode: 'real time', realTime: true }]) {
        it(`can be won alone (${mode})`, () => {
            const report = play({ realTime });
            expectSoundRun(report);
            expectGatesInOrder(report);
            // The door shuts behind the party before anything else moves, and the patrols can be slipped past.
            expect(report.gates[0]).toMatchObject({ id: ENTRY, isOpen: false });
            expect(report.gates.filter((g) => g.id === ENTRY)).toHaveLength(1);
            expect(Math.min(...report.sleepersWokeAt, Infinity)).toBeGreaterThan(report.wardens[0]!.wokeAt);
        });

        it(`can be won by two (${mode})`, () => {
            const report = play({ kits: PAIR, realTime });
            expectSoundRun(report);
            expectGatesInOrder(report);
        });
    }

    it('plays on the same from saves all through each fight', () => {
        const report = play({});
        expect(play({ restoreAt: report.wardens.flatMap(savesDuring) }).fingerprint).toBe(report.fingerprint);
    });
});
