/**
 * Lights Out as the live game sets it up, played by bots from the door to the yard gate. It guards how the parts work
 * together (the bell, the Wardens, the winch, the gate), not numbers: how long the mission takes and how much it hurts
 * are free to change.
 *
 * Slow, and for tuning: run only when the user asks (the mission-playthroughs skill), with `npm run test:playthrough`.
 */

import { describe, expect, it } from 'vitest';
import { HEAD_WARDEN_CHARACTER_ID, WARDEN_CHARACTER_ID } from '../../../../card_defs/12_enemy_warden/wardenConstants';
import { ROCKS_KIT, SWORD_KIT } from '../../../../card_defs/19_enemy_jailor/jailorFightHarness';
import { SHELTER_STRIKE_DIRECTOR } from '../../../../game/directors/shelterStrike/shelterStrikeDirector';
import type { GameEngine } from '../../../../game/GameEngine';
import { ROYAL_CHAMBERS } from '../027_royal_chambers';
import { LIGHTS_OUT_WARDEN_CELL, LIGHTS_OUT_WINCH_CELL, LIGHTS_OUT_WINCH_TURNED, LISTENING_CHAIR_CELL } from './lightsOutLayout';
import { defeat, goTo, leaveBy, playMission, standAt, variableIs, type MissionReport } from './prisonMissionHarness';

/** Far longer than any of these runs takes: one that gets here is stuck. */
const STUCK_SECONDS = 600;
const SOLO = [ROCKS_KIT];
const PAIR = [SWORD_KIT, ROCKS_KIT];

const YARD_GATE_ID = 'lights_out_yard_gate';
const BELL_ID = 'lights_out_bell';
const EXIT_CELL = ROYAL_CHAMBERS.exitCell!;

const ROUTE = [
    goTo('west corridor', { col: 8, row: 13 }),
    defeat('south corridor', WARDEN_CHARACTER_ID, LIGHTS_OUT_WARDEN_CELL),
    goTo('listening room', LISTENING_CHAIR_CELL),
    standAt('winch', LIGHTS_OUT_WINCH_CELL, variableIs(LIGHTS_OUT_WINCH_TURNED)),
    defeat('head warden', HEAD_WARDEN_CHARACTER_ID, { col: 36, row: 8 }),
    leaveBy(EXIT_CELL),
];

function expectSoundRun({ won, problems, marks, bells, wardens, gates }: MissionReport): void {
    expect(won).toBe(true);
    expect(problems).toEqual([]);
    // Every big attack could be walked out of.
    expect(marks.noWayOut).toEqual([]);
    // One bell at a time.
    expect(bells.length).toBeGreaterThan(1);
    bells.slice(1).forEach((bell, i) => {
        const before = bells[i]!;
        // The winch may have called the one before off, and then it never struck.
        expect(bell.at).toBeGreaterThan(Number.isNaN(before.landedAt) ? before.at : before.landedAt);
    });
    expect(wardens.map((w) => w.characterId)).toEqual([WARDEN_CHARACTER_ID, HEAD_WARDEN_CHARACTER_ID]);
    const yardGate = gates.filter((g) => g.id === YARD_GATE_ID);
    expect(yardGate.map((g) => g.isOpen)).toEqual([true]);
    expect(yardGate[0]!.at).toBeGreaterThan(wardens[1]!.diedAt);
}

describe('Lights Out, played by bots', () => {
    for (const { mode, realTime } of [{ mode: 'turn based', realTime: false }, { mode: 'real time', realTime: true }]) {
        for (const { who, kits } of [{ who: 'alone', kits: SOLO }, { who: 'by two', kits: PAIR }]) {
            it(`can be won ${who} (${mode})`, () => {
                expectSoundRun(
                    playMission({ mission: ROYAL_CHAMBERS, route: ROUTE, kits, style: 'careful', seed: 7, realTime, maxSeconds: STUCK_SECONDS }),
                );
            });
        }

        it(`plays on the same from saves while the bell warns and while the bars are shut (${mode})`, () => {
            // The second bell too: by then a husk is about.
            const play = (restoreAt: number[], listen?: (engine: GameEngine) => void): MissionReport =>
                playMission({ mission: ROYAL_CHAMBERS, route: ROUTE, kits: SOLO, style: 'careful', seed: 7, realTime, maxSeconds: 50, restoreAt, listen });
            const straight = play([]);
            const saves = straight.bells.slice(0, 2).flatMap(({ at, landedAt }) => [(at + landedAt) / 2, landedAt + 0.5]);
            // Heard at the start as well, before any save.
            const phases: string[] = [];
            const report = play(saves, (engine) => phases.push(engine.directorManager.getState(BELL_ID, SHELTER_STRIKE_DIRECTOR)!.phase));
            expect(phases.slice(1)).toEqual(['warning', 'locked', 'warning', 'locked']);
            expect(report.fingerprint).toBe(straight.fingerprint);
        });
    }
});
