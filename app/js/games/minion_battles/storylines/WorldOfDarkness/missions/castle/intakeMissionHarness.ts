/**
 * Plays The Intake (`025_barracks_wing`) from the entry to the portcullis with the shared harness of the prison wing
 * (`prisonMissionHarness.ts`, which explains the bots and most of the report), and adds what only this mission has: how
 * much of the fights a hero spends on a chain, with husks about, or both.
 */

import { WARDEN_CHARACTER_ID } from '../../../../card_defs/12_enemy_warden/wardenConstants';
import { heroesOf, type HeroKit } from '../../../../card_defs/19_enemy_jailor/jailorFightHarness';
import { liveChainOn } from '../../../../game/chains/chainGeometry';
import type { GameEngine } from '../../../../game/GameEngine';
import type { Unit } from '../../../../game/units/Unit';
import { BARRACKS_WING } from '../025_barracks_wing';
import { FIRST_WARDEN_CELL, SECOND_WARDEN_CELL } from './intakeLayout';
import {
    defeat,
    goTo,
    huntersOf,
    isAwake,
    leaveBy,
    playMission,
    startMission,
    wardensOf,
    type MissionBotStyle,
    type MissionReport,
    type PlayOptions,
    type RouteStep,
} from './prisonMissionHarness';

const FIXED_DT = 1 / 60;
/** A husk this near counts as being about. */
const HUSK_ABOUT_PX = 420;
/** A careful party slips past the husks on patrol: along the bunkhouse to its west doorway. */
const WAY_ROUND = [{ col: 28, row: 16 }, { col: 26, row: 12 }];

const routeOf = (style: MissionBotStyle): RouteStep[] => [
    ...(style === 'greedy' ? [] : WAY_ROUND.map((cell) => goTo('bunkhouse', cell))),
    defeat('square', WARDEN_CHARACTER_ID, FIRST_WARDEN_CELL, 1),
    defeat('hall', WARDEN_CHARACTER_ID, SECOND_WARDEN_CELL),
    leaveBy(BARRACKS_WING.exitCell!),
];

export type IntakeOptions = Omit<PlayOptions, 'mission' | 'route'>;

/** What a hero is up against at a moment, once a Warden is awake. */
export type Pressure = 'neither' | 'chained' | 'husks' | 'both';

export interface IntakeReport extends Omit<MissionReport, 'longestQuiet'> {
    /** Hero seconds spent under each pressure, and the damage taken there. */
    pressure: Record<Pressure, { seconds: number; damage: number }>;
    /** Groups of called husks, and the most called husks alive at once. */
    huskPairs: number;
    mostCalledHusks: number;
    /** From the first Warden waking to the last one dying: longest world seconds in which no enemy attacked. */
    longestQuiet: { seconds: number; until: number };
}

export const startIntake = (kits: readonly HeroKit[], seed: number, realTime = false): GameEngine =>
    startMission(BARRACKS_WING, kits, seed, realTime);

/** Living husks that came out of a cell or a doorway, the ones still held behind their bars included. */
function calledHusksOf(engine: GameEngine): Unit[] {
    return engine.units.filter((u) => u.characterId === 'husk' && u.isAlive() && u.unitAITreeId !== 'sentryPatrol');
}

function pressureOn(engine: GameEngine, hero: Unit): Pressure {
    const isChained = liveChainOn(engine, hero) !== null;
    const free = calledHusksOf(engine).filter((h) => huntersOf(engine).includes(h));
    const huskIsAbout = free.some((h) => Math.hypot(h.x - hero.x, h.y - hero.y) < HUSK_ABOUT_PX);
    return isChained ? (huskIsAbout ? 'both' : 'chained') : huskIsAbout ? 'husks' : 'neither';
}

export function playIntake(options: IntakeOptions): IntakeReport {
    const none = () => ({ seconds: 0, damage: 0 });
    const pressure: IntakeReport['pressure'] = { neither: none(), chained: none(), husks: none(), both: none() };
    const longestQuiet = { seconds: 0, until: 0 };
    const husksSeen = new Set<string>();
    let huskPairs = 0;
    let mostCalledHusks = 0;
    let quiet = 0;
    let hasBegun = false;

    const listen = (engine: GameEngine): void => {
        engine.eventBus.on('damage_taken', ({ unitId, amount, hpDamage = amount }) => {
            const unit = engine.getUnit(unitId);
            if (unit?.isPlayerControlled()) pressure[pressureOn(engine, unit)].damage += hpDamage;
        });
        options.listen?.(engine);
    };
    const eachTick = (engine: GameEngine): void => {
        options.eachTick?.(engine);
        const called = calledHusksOf(engine);
        if (called.some((h) => !husksSeen.has(h.id))) huskPairs++;
        for (const husk of called) husksSeen.add(husk.id);
        mostCalledHusks = Math.max(mostCalledHusks, called.length);

        hasBegun ||= wardensOf(engine).some(isAwake);
        const isFight = hasBegun && wardensOf(engine).length > 0;
        const enemies = engine.units.filter((u) => u.isAlive() && u.teamId === 'enemy');
        quiet = isFight && enemies.every((u) => u.activeAbilities.length === 0) ? quiet + FIXED_DT : 0;
        if (quiet > longestQuiet.seconds) Object.assign(longestQuiet, { seconds: quiet, until: engine.gameTime });
        if (isFight) for (const hero of heroesOf(engine)) pressure[pressureOn(engine, hero)].seconds += FIXED_DT;
    };
    const report = playMission({ ...options, mission: BARRACKS_WING, route: routeOf(options.style), listen, eachTick });
    return { ...report, pressure, huskPairs, mostCalledHusks, longestQuiet };
}
