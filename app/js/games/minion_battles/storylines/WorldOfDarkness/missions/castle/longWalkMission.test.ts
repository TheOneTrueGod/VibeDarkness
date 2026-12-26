/**
 * The Long Walk as the live game sets it up, played by bots from the portcullis to the way out, and its winches, gates
 * and first plate on their own. It guards how the parts work together, not numbers: how long the mission takes, who
 * comes and how much it hurts are free to change.
 */

import { afterEach, describe, expect, it } from 'vitest';
import { WARDEN_CHARACTER_ID } from '../../../../card_defs/12_enemy_warden/wardenConstants';
import { CELL_RAT_CHARACTER_ID } from '../../../../card_defs/19_enemy_jailor/jailorConstants';
import { ROCKS_KIT, SWORD_KIT } from '../../../../card_defs/19_enemy_jailor/jailorFightHarness';
import { WALL_ARROW_ID } from '../../../../card_defs/20_castle_traps/trapConstants';
import { setBattleVariable } from '../../../../game/battleVariables';
import { DarknessLevel } from '../../../../game/darknessLevels';
import type { GameEngine } from '../../../../game/GameEngine';
import type { Unit } from '../../../../game/units/Unit';
import { WEST_WALL_WALK } from '../026_west_wall_walk';
import { CASTLE_EXIT_OBJECTIVE_ID } from './castleMission';
import { cellCentre } from './castleSpawnPresets';
import {
    LONG_WALK_DRAIN_OPEN,
    LONG_WALK_FIRST_RAT,
    LONG_WALK_LANE_CLEAR,
    LONG_WALK_LANE_OPEN,
    LONG_WALK_RAT_CUE_AREA,
    LONG_WALK_WARDEN_CELL,
    LONG_WALK_WINCH_TURNED,
    LONG_WALK_WINCHES,
} from './longWalkLayout';
import {
    defeat,
    dimTiles,
    gateOpenness,
    goTo,
    leaveBy,
    playMission,
    standAt,
    startMission,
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

const LANE_FOOT = 'long_walk_lane_foot';
const LANE_BARS = 'long_walk_lane_bars';
const EXIT = 'long_walk_exit';
const GATES = [LANE_FOOT, LANE_BARS, EXIT];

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

describe('The Long Walk without a fight', () => {
    const engines: GameEngine[] = [];
    afterEach(() => {
        for (const engine of engines.splice(0)) engine.destroy();
    });

    // In real time the battle runs on without orders.
    const start = (): { engine: GameEngine; hero: Unit; run: (seconds: number) => void } => {
        const engine = startMission(WEST_WALL_WALK, SOLO, 1, true);
        engines.push(engine);
        return {
            engine,
            hero: engine.units.find((u) => u.isPlayerControlled())!,
            run: (seconds) => engine.stepSimulationFixedTicks(Math.round(seconds * 60)),
        };
    };
    const put = (unit: Unit, at: { col: number; row: number }): void => {
        Object.assign(unit, cellCentre(at));
    };
    const openGates = (engine: GameEngine): string[] => GATES.filter((id) => gateOpenness(engine, id) === 1);
    /** Nobody but the hero, so that nothing drives them off a winch. */
    const clear = (engine: GameEngine): void => {
        for (const unit of engine.units) {
            if (!unit.isPlayerControlled() && unit.isAlive()) unit.takeDamage(unit.hp, null, engine.eventBus, { source: { kind: 'hazard' } });
        }
    };
    /** Stand at a winch until it has been turned and what it holds has moved. */
    const turn = (engine: GameEngine, hero: Unit, winch: (typeof LONG_WALK_WINCHES)['drain'], run: (seconds: number) => void): void => {
        for (let t = 0; t < winch.seconds * 2 && !variableIs(winch.turns)(engine); t++) {
            clear(engine);
            put(hero, winch.cell);
            run(1);
        }
        expect(variableIs(winch.turns)(engine)).toBe(true);
        run(4);
    };

    it('opens one set of bars after another, and lets nobody out before the last winch', () => {
        const { engine, hero, run } = start();
        const expectNoWayOut = (): void => {
            put(hero, WEST_WALL_WALK.exitCell!);
            run(1);
            expect(engine.isObjectiveCompleted(CASTLE_EXIT_OBJECTIVE_ID)).toBe(false);
            expect(engine.state.levelEventManager.isTerminal).toBe(false);
        };
        run(1);
        expect(openGates(engine)).toEqual([]);
        expectNoWayOut();
        turn(engine, hero, drain, run);
        expect(openGates(engine)).toEqual([LANE_FOOT]);
        turn(engine, hero, cell, run);
        expect(openGates(engine)).toEqual([LANE_FOOT, LANE_BARS]);
        expectNoWayOut();
        turn(engine, hero, top, run);
        expect(openGates(engine)).toEqual(GATES);
        put(hero, WEST_WALL_WALK.exitCell!);
        run(1);
        expect(engine.state.levelEventManager.getTerminalOutcome()?.kind).toBe('victory');
    });

    it('is lit wherever the party can walk, with every gate open', () => {
        const { engine, run } = start();
        for (const variable of [LONG_WALK_LANE_OPEN, LONG_WALK_LANE_CLEAR, LONG_WALK_WINCH_TURNED]) setBattleVariable(engine, variable, 1);
        run(5);
        expect(openGates(engine)).toEqual(GATES);
        expect(dimTiles(engine, WEST_WALL_WALK.entryCell, DarknessLevel.MEDIUM_LIGHT_MIN)).toEqual([]);
    });

    it('lets rats out of the drain from when somebody comes until the last winch is turned', () => {
        const { engine, run } = start();
        const seen = new Set<string>();
        /** How many rats come in this long. */
        const comeIn = (seconds: number): number => {
            const before = seen.size;
            for (let t = 0; t < seconds; t++) {
                run(1);
                for (const unit of engine.units) if (unit.characterId === CELL_RAT_CHARACTER_ID) seen.add(unit.id);
                clear(engine);
            }
            return seen.size - before;
        };
        const LONG_ENOUGH = 20;
        expect(comeIn(LONG_ENOUGH)).toBe(0);
        setBattleVariable(engine, LONG_WALK_DRAIN_OPEN, 1);
        expect(comeIn(LONG_ENOUGH)).toBeGreaterThan(0);
        setBattleVariable(engine, LONG_WALK_WINCH_TURNED, 1);
        // Whoever was already announced still comes.
        comeIn(3);
        expect(comeIn(LONG_ENOUGH)).toBe(0);
    });
});

describe('The first plate', () => {
    for (const { mode, realTime } of [{ mode: 'turn based', realTime: false }, { mode: 'real time', realTime: true }]) {
        it(`shows on a rat what it does (${mode})`, () => {
            const { col, row, rows } = LONG_WALK_RAT_CUE_AREA;
            let firstRat: string | null = null;
            let killedBy: string | null = null;
            playMission({
                mission: WEST_WALL_WALK,
                // Up to the corner, and no further.
                route: [standAt('corner', { col: col + 3, row: row + rows - 1 }, () => false)],
                kits: SOLO,
                style: 'careful',
                seed: 1,
                realTime,
                maxSeconds: 15,
                listen: (engine) => {
                    engine.eventBus.on('damage_taken', ({ unitId, source }) => {
                        const unit = engine.getUnit(unitId);
                        if (unitId === firstRat && unit?.isAlive() === false) killedBy ??= source?.abilityId ?? 'other';
                    });
                },
                eachTick: (engine) => {
                    const from = cellCentre(LONG_WALK_FIRST_RAT.from);
                    firstRat ??= engine.units.find((u) => u.characterId === CELL_RAT_CHARACTER_ID && u.x === from.x)?.id ?? null;
                },
            });
            expect(firstRat).not.toBeNull();
            expect(killedBy).toBe(WALL_ARROW_ID);
        });
    }
});
