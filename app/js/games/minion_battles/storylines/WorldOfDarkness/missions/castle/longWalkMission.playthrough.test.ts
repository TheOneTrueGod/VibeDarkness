/**
 * The Long Walk as the live game sets it up, played by bots from the portcullis to the way out. It guards how the
 * parts work together, not numbers: how long the mission takes, who comes and how much it hurts are free to change.
 *
 * Slow, and for tuning: run only when the user asks (the mission-playthroughs skill), with `npm run test:playthrough`.
 */

import { describe, expect, it } from 'vitest';
import { WARDEN_CHARACTER_ID } from '../../../../card_defs/12_enemy_warden/wardenConstants';
import { CELL_RAT_CHARACTER_ID } from '../../../../card_defs/19_enemy_jailor/jailorConstants';
import { ROCKS_KIT, SWORD_KIT } from '../../../../card_defs/19_enemy_jailor/jailorFightHarness';
import { WALL_ARROW_ID } from '../../../../card_defs/20_castle_traps/trapConstants';
import type { GameEngine } from '../../../../game/GameEngine';
import { WEST_WALL_WALK } from '../026_west_wall_walk';
import { LONG_WALK_LANE_CLEAR, LONG_WALK_WARDEN_CELL, LONG_WALK_WINCHES } from './longWalkLayout';
import {
    defeat,
    goTo,
    leaveBy,
    playMission,
    standAt,
    variableIs,
    wardensOf,
    type MissionReport,
    type PlayOptions,
} from './prisonMissionHarness';

/** Far longer than any of these runs takes: one that gets here is stuck. */
const STUCK_SECONDS = 500;
/** Longest stretch without an enemy attack once the drain is open. */
const LONGEST_QUIET_SECONDS = 12;
const SOLO = [ROCKS_KIT];
const PAIR = [SWORD_KIT, ROCKS_KIT];

/** The part of the route in which the drain opens. */
const DRAIN_WINCH = 'drain winch';
const { drain, cell, top } = LONG_WALK_WINCHES;
const ROUTE = [
    goTo('way in', { col: 14, row: 40 }),
    goTo('south lane', { col: 13, row: 29 }),
    standAt(DRAIN_WINCH, drain.cell, variableIs(drain.turns)),
    standAt('cell winch', cell.cell, variableIs(cell.turns)),
    goTo('long lane', { col: 18, row: 11 }),
    defeat('warden', WARDEN_CHARACTER_ID, LONG_WALK_WARDEN_CELL),
    standAt('last winch', top.cell, variableIs(top.turns)),
    leaveBy(WEST_WALL_WALK.exitCell!),
];

const play = (options: Partial<PlayOptions>): MissionReport =>
    playMission({ mission: WEST_WALL_WALK, route: ROUTE, kits: SOLO, style: 'careful', seed: 1, maxSeconds: STUCK_SECONDS, ...options });

function expectSoundRun(report: MissionReport): void {
    expect(report.won).toBe(true);
    expect(report.problems).toEqual([]);
    expect(report.darkTiles).toEqual({});
    const drainOpensAt = report.parts.find((part) => part.name === DRAIN_WINCH)!.from;
    const quiet = report.quiet.filter(({ from }) => from >= drainOpensAt).map(({ seconds }) => seconds);
    expect(Math.max(0, ...quiet)).toBeLessThan(LONGEST_QUIET_SECONDS);
    // Every big attack and every arrow could be walked out of.
    expect(report.marks.noWayOut).toEqual([]);
    expect(report.marks.inTheDark).toBe(0);
    expect(Object.values(report.arrows).flatMap((volley) => volley.noWayOut)).toEqual([]);
    // The castle's traps are worth something to the party.
    expect(report.kills[CELL_RAT_CHARACTER_ID]?.[WALL_ARROW_ID] ?? 0).toBeGreaterThan(0);
}

describe('The Long Walk, played by bots', () => {
    /** One hero, in turns: the run the others are held against. */
    let soloRun: MissionReport | null = null;
    const solo = (): MissionReport => (soloRun ??= play({}));

    for (const { mode, realTime } of [{ mode: 'turn based', realTime: false }, { mode: 'real time', realTime: true }]) {
        it(`can be won alone (${mode})`, () => expectSoundRun(realTime ? play({ realTime }) : solo()));
        it(`can be won by two (${mode})`, () => expectSoundRun(play({ kits: PAIR, realTime })));
    }

    it('plays on the same from a save in the middle of the long lane', () => {
        const isInTheLane = (engine: GameEngine): boolean =>
            variableIs(LONG_WALK_LANE_CLEAR)(engine) && wardensOf(engine).some((warden) => warden.hp < warden.maxHp);
        let saves = 0;
        const restoreWhen = (engine: GameEngine): boolean => {
            const isNow = isInTheLane(engine);
            if (isNow) saves++;
            return isNow;
        };
        expect(play({ restoreWhen }).fingerprint).toBe(solo().fingerprint);
        expect(saves).toBe(1);
    });
});
