/**
 * The Intake as the live game sets it up, played by bots from the entry to the portcullis, and the gates and the exit
 * on their own. It guards how the parts work together (Wardens, cells, gates, light, objectives), not numbers: how
 * long the mission takes and how much it hurts are free to change.
 */

import { describe, expect, it } from 'vitest';
import { ROCKS_KIT, SWORD_KIT } from '../../../../card_defs/19_enemy_jailor/jailorFightHarness';
import { ROUND_DURATION } from '../../../../game/gameConstants';
import type { GameEngine } from '../../../../game/GameEngine';
import type { Unit } from '../../../../game/units/Unit';
import { CELL_SIZE } from '../../../../terrain/TerrainGrid';
import { BARRACKS_WING, INTAKE_WARDEN_OBJECTIVE_ID } from '../025_barracks_wing';
import { CASTLE_EXIT_OBJECTIVE_ID } from './castleMission';
import { cellCentre } from './castleSpawnPresets';
import { SECOND_WARDEN_CELL } from './intakeLayout';
import { gateOpenness, isAwake, playIntake, startIntake, wardensOf, type IntakeOptions, type IntakeReport } from './intakeMissionHarness';

/** Far longer than any of these runs takes: one that gets here is stuck. */
const STUCK_SECONDS = 500;
/** Longest stretch without an enemy attack once the first Warden is awake, the walk between the rooms included. */
const LONGEST_QUIET_SECONDS = 15;
const SOLO = [ROCKS_KIT];
const PAIR = [SWORD_KIT, ROCKS_KIT];

const ENTRY = 'intake_entry';
const HALL_GATE = 'intake_hall_gate';
const PORTCULLIS = 'intake_portcullis';
const isPen = (id: string): boolean => id.startsWith('intake_pen_');

/**
 * When to save during a fight: at the start of its first full round, with the Warden awake. Not later in a round: how
 * often an enemy has used an ability this round (`AbilityUseTracker`, e.g. a husk's Disease) is not part of a save, so
 * husks that have cast already would get their casts back and the fight would take another course (see the todo below).
 */
function firstRoundStart({ wokeAt, diedAt }: IntakeReport['wardens'][0]): number {
    const at = Math.ceil(wokeAt / ROUND_DURATION) * ROUND_DURATION;
    expect(at).toBeLessThan(diedAt);
    return at;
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
            // The door shuts behind the party before anything else moves, and nobody by the beds has to wake up.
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

    it('plays on the same from a save during each fight', () => {
        const report = play({});
        expect(play({ restoreAt: report.wardens.map(firstRoundStart) }).fingerprint).toBe(report.fingerprint);
    });

    it.todo('plays on the same from a save at any moment of a fight, once the uses of this round are saved');
});

describe('The Intake without a fight', () => {
    // In real time the battle runs on without orders.
    const start = (): { engine: GameEngine; hero: Unit; run: (seconds: number) => void } => {
        const engine = startIntake(SOLO, 1, true);
        return {
            engine,
            hero: engine.units.find((u) => u.isPlayerControlled())!,
            run: (seconds) => engine.stepSimulationFixedTicks(Math.round(seconds * 60)),
        };
    };
    const put = (unit: Unit, col: number, row: number): void => {
        Object.assign(unit, cellCentre({ col, row }));
    };
    const kill = (engine: GameEngine, warden: Unit): void => {
        warden.takeDamage(warden.hp, null, engine.eventBus, { source: { kind: 'hazard' } });
    };
    /** First the one in the square, then the one at the winch. */
    const wardensInOrder = (engine: GameEngine): Unit[] => wardensOf(engine).sort((a, b) => b.x - a.x);

    it('lets nobody out before both Wardens are dead', () => {
        const { engine, hero, run } = start();
        const [first, second] = wardensInOrder(engine) as [Unit, Unit];
        const exit = BARRACKS_WING.exitCell!;
        const expectNoWayOut = (): void => {
            put(hero, exit.col, exit.row);
            run(1);
            expect(engine.isObjectiveCompleted(INTAKE_WARDEN_OBJECTIVE_ID)).toBe(false);
            expect(engine.isObjectiveCompleted(CASTLE_EXIT_OBJECTIVE_ID)).toBe(false);
            expect(engine.state.levelEventManager.isTerminal).toBe(false);
        };
        expectNoWayOut();
        kill(engine, first);
        expectNoWayOut();
        kill(engine, second);
        run(3);
        expect(engine.isObjectiveCompleted(INTAKE_WARDEN_OBJECTIVE_ID)).toBe(true);
        expect(engine.state.levelEventManager.getTerminalOutcome()?.kind).toBe('victory');
    });

    it('opens the hall after whichever Warden falls first, and the portcullis only after both', () => {
        for (const order of [[0, 1], [1, 0]] as const) {
            const { engine, run } = start();
            const wardens = wardensInOrder(engine);
            const openness = () => [HALL_GATE, PORTCULLIS].map((id) => gateOpenness(engine, id));
            run(1);
            expect(openness()).toEqual([0, 0]);
            kill(engine, wardens[order[0]]!);
            run(3);
            expect(openness()).toEqual([1, 0]);
            kill(engine, wardens[order[1]]!);
            run(3);
            expect(openness()).toEqual([1, 1]);
        }
    });

    it('leaves the second Warden on guard while his bars are shut', () => {
        const { engine, hero, run } = start();
        const [first, second] = wardensInOrder(engine) as [Unit, Unit];
        // As near to him as the square gets.
        put(hero, 22, SECOND_WARDEN_CELL.row);
        run(3);
        expect(isAwake(second)).toBe(false);
        kill(engine, first);
        run(3);
        put(hero, SECOND_WARDEN_CELL.col + 6, SECOND_WARDEN_CELL.row);
        run(1);
        expect(isAwake(second)).toBe(true);
    });

    it('has light on every tile of both fights, and none in the hall before its bars open', () => {
        const { engine, run } = start();
        const lightOn = (cols: [number, number], rows: [number, number]): number[] => {
            const out: number[] = [];
            for (let col = cols[0]; col <= cols[1]; col++) {
                for (let row = rows[0]; row <= rows[1]; row++) {
                    if (engine.terrainManager!.isPassable((col + 0.5) * CELL_SIZE, (row + 0.5) * CELL_SIZE)) out.push(engine.getLightAt(col, row) ?? 0);
                }
            }
            return out;
        };
        const hall = () => lightOn([1, 20], [4, 17]);
        run(1);
        expect(Math.min(...lightOn([23, 42], [1, 11]))).toBeGreaterThan(0);
        expect(Math.max(...lightOn([5, 16], [4, 17]))).toBe(0);
        kill(engine, wardensInOrder(engine)[0]!);
        // About as long as it takes to walk in from the bars.
        run(3);
        expect(Math.min(...hall())).toBeGreaterThan(0);
    });
});
