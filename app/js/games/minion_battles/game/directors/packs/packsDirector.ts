/**
 * Packs director: creatures that keep coming out of the same holes, a pack at a time.
 *
 * - **Clock or cue:** a pack every `everySeconds`, or one each time a battle variable rises. Packs do not wait for each
 *   other: `maxAliveByPlayers` is what keeps them from piling up. A pack is cut to the room left under it, and one with
 *   no room is skipped.
 * - **Ambush:** or each hole lets one pack out, once, when a hero comes near it. Which holes have somebody lurking in
 *   them is drawn at the start, so the same place is not always the one to watch.
 * - **Seen coming:** `warnSeconds` before a pack comes out, its holes stir. Where they come out is settled then. No
 *   pack comes unwarned: a first delay or a cue delay shorter than `warnSeconds` is stretched to it. The same in turn
 *   based and real time: a pack is not a hazard of the map.
 * - **Where:** `from: 'all'` splits a pack evenly over the holes, `'inTurn'` takes one hole after another, `'farthest'`
 *   the hole farthest from the nearest hero. They come out on open tiles beside each other, never in a wall.
 * - Counts only the units it let out itself, by id, and scales their health to the party like every other enemy.
 * - Runs from the moment `startVariable` is 1 or more (at once without one) until `stopWhenVariable` is: then no more
 *   come, also not one that was already stirring. Who is out stays. All times are world seconds.
 *
 * Different from the respawner, which keeps up a number, and from cell release, which never has two groups at once.
 */

import type { EnemySpawnDef } from '../../../storylines/types';
import { getBattleVariable } from '../../battleVariables';
import { cellCentre } from '../../boardPieces/boardView';
import type { EngineContext } from '../../EngineContext';
import {
    countForParty,
    isStillInPlay,
    spawnScaledEnemy,
    type CountByPlayers,
} from '../../units/spawning/spawnScaledEnemy';
import { defineDirectorType, type DirectorContext } from '../directorTypes';

export const PACKS_DIRECTOR_TYPE = 'packs' as const;

/**
 * How far from its hole one of a pack may come out when the tiles nearer are taken: room for a large pack at one hole,
 * without reaching far past a wall.
 */
const SPREAD_RADIUS_TILES = 2;

export type PacksClock =
    /** `firstDelaySeconds`: from the start to the first pack coming out. Default `everySeconds`. */
    | { everySeconds: number; firstDelaySeconds?: number }
    /** A pack comes out `delaySeconds` (at least `warnSeconds`) after the battle variable rises. */
    | { cueVariable: string; delaySeconds?: number }
    /** `ambushes` of the holes have a pack in them. It comes out once a living hero is this near to its hole. */
    | { whenNearPx: number; ambushes: number };

export interface PacksDirectorConfig {
    type: typeof PACKS_DIRECTOR_TYPE;
    id: string;
    /** One of the pack. Its `position` and `unitId` are ignored. */
    template: EnemySpawnDef;
    /** Mission-global open cells. */
    holes: readonly { col: number; row: number }[];
    /** Default `'all'`. An ambush comes out of its own hole. */
    from?: 'all' | 'inTurn' | 'farthest';
    /** How many come in a pack: the entry with the highest `minPlayers` the party reaches. */
    size: CountByPlayers;
    maxAliveByPlayers?: CountByPlayers;
    clock: PacksClock;
    warnSeconds: number;
    startVariable?: string;
    stopWhenVariable?: string;
}

export interface PacksState {
    config: PacksDirectorConfig;
    /** As the party size picked them. `maxAlive` null = no limit. */
    size: number;
    maxAlive: number | null;
    /** World time it started, or null while `startVariable` holds it. */
    startedAt: number | null;
    /** World time the next pack of a clock comes out, of those whose holes are not stirring yet. */
    nextAt: number;
    /** World times the cued packs come out whose holes are not stirring yet. */
    due: number[];
    /** The cue variable when last read, so only a rise counts. */
    cueSeen: number;
    /** Packs on their way: their holes stir until `at`. */
    stirring: { holes: { col: number; row: number }[]; since: number; at: number }[];
    /** Ids of the living units it let out. */
    alive: string[];
    /** The hole `'inTurn'` takes next. */
    turn: number;
    /** Holes with an ambush in them that nobody has come near yet. */
    lurking?: { col: number; row: number }[];
}

type Cell = { col: number; row: number };

const isSet = (engine: EngineContext, variable: string | undefined): boolean =>
    variable !== undefined && getBattleVariable(engine, variable) >= 1;

/** Alive, and still an enemy (not won over). */
function isStillOut(engine: EngineContext, unitId: string): boolean {
    const unit = engine.getUnit(unitId) ?? engine.getExiledUnit(unitId);
    return unit?.teamId === 'enemy' && isStillInPlay(engine, unitId);
}

/** The hole whose nearest living hero is farthest away. With no hero alive, any of them. */
function farthestHole(holes: readonly Cell[], engine: EngineContext): Cell {
    const heroes = engine.units.filter((u) => u.isPlayerControlled() && u.isAlive());
    if (heroes.length === 0) return holes[engine.generateRandomInteger(0, holes.length - 1)]!;
    const clearance = (hole: Cell): number => {
        const { x, y } = cellCentre(hole);
        return Math.min(...heroes.map((h) => Math.hypot(h.x - x, h.y - y)));
    };
    return holes.reduce((best, hole) => (clearance(hole) > clearance(best) ? hole : best));
}

/** The holes the next pack comes out of; its units take them in turn. */
function pickHoles(state: PacksState, engine: EngineContext): Cell[] {
    const { holes, from = 'all' } = state.config;
    if (from === 'farthest') return [{ ...farthestHole(holes, engine) }];
    if (from === 'inTurn') {
        const hole = holes[state.turn % holes.length]!;
        state.turn = (state.turn + 1) % holes.length;
        return [{ ...hole }];
    }
    // No more holes stir than somebody can come out of.
    return holes.slice(0, state.size).map((hole) => ({ ...hole }));
}

/** Draw with a wide span: the engine generator's low bits repeat, so a small range would cycle. */
const RNG_SPAN = 0x40000000;

/** `count` of the holes, picked at random. */
function pickLurking(holes: readonly Cell[], count: number, engine: EngineContext): Cell[] {
    const left = holes.map((hole) => ({ ...hole }));
    const picked: Cell[] = [];
    while (picked.length < count && left.length > 0) {
        const at = Math.floor((engine.generateRandomInteger(0, RNG_SPAN - 1) / RNG_SPAN) * left.length);
        picked.push(...left.splice(at, 1));
    }
    return picked;
}

/** The ambushes a hero has walked into: their holes start to stir. */
function springAmbushes(state: PacksState, { engine, gameTime }: DirectorContext): void {
    const { clock, warnSeconds } = state.config;
    if (!('whenNearPx' in clock) || !state.lurking?.length) return;
    const heroes = engine.units.filter((u) => u.isPlayerControlled() && u.isAlive());
    const isNear = (hole: Cell): boolean => {
        const { x, y } = cellCentre(hole);
        return heroes.some((h) => Math.hypot(h.x - x, h.y - y) <= clock.whenNearPx);
    };
    const sprung = state.lurking.filter(isNear);
    if (sprung.length === 0) return;
    state.lurking = state.lurking.filter((hole) => !sprung.includes(hole));
    for (const hole of sprung) state.stirring.push({ holes: [hole], since: gameTime, at: gameTime + warnSeconds });
}

/** Let a pack out, as much of it as there is room for. */
function letOut(state: PacksState, holes: readonly Cell[], { engine }: DirectorContext): void {
    const room = state.maxAlive === null ? state.size : state.maxAlive - state.alive.length;
    for (let i = 0; i < Math.min(state.size, room); i++) {
        const unit = spawnScaledEnemy(engine, state.config.template, cellCentre(holes[i % holes.length]!), {
            maxRadiusTiles: SPREAD_RADIUS_TILES,
        });
        if (unit) state.alive.push(unit.id);
    }
}

/** Note the packs a rise of the cue brings. */
function readCue(state: PacksState, { engine, gameTime }: DirectorContext): void {
    const { clock, warnSeconds } = state.config;
    if (!('cueVariable' in clock)) return;
    const value = getBattleVariable(engine, clock.cueVariable);
    // A rise from before the start does not count.
    if (value > state.cueSeen && state.startedAt !== null) {
        state.due.push(gameTime + Math.max(clock.delaySeconds ?? warnSeconds, warnSeconds));
    }
    state.cueSeen = value;
}

/** Start the holes stirring for every pack that is `warnSeconds` away. */
function stirDuePacks(state: PacksState, { engine, gameTime }: DirectorContext): void {
    const { clock, warnSeconds } = state.config;
    const stir = (at: number): void => {
        state.stirring.push({ holes: pickHoles(state, engine), since: gameTime, at });
    };
    if ('everySeconds' in clock) {
        // Counted from when the last one was due, not from now, so the beat never drifts.
        while (gameTime >= state.nextAt - warnSeconds) {
            stir(state.nextAt);
            state.nextAt += clock.everySeconds;
        }
    }
    while (state.due.length > 0 && gameTime >= state.due[0]! - warnSeconds) stir(state.due.shift()!);
}

export const PACKS_DIRECTOR = defineDirectorType<PacksDirectorConfig, PacksState>({
    id: PACKS_DIRECTOR_TYPE,
    create(config, { engine }) {
        const { clock, holes } = config;
        const players = engine.enemyScalingPlayerCount;
        const size = countForParty(config.size, players) ?? 0;
        if (holes.length === 0) throw new Error(`packs ${config.id}: needs a hole`);
        if ('everySeconds' in clock && !(clock.everySeconds > 0)) {
            throw new Error(`packs ${config.id}: \`everySeconds\` must be more than 0`);
        }
        return {
            config: structuredClone(config),
            size,
            maxAlive: countForParty(config.maxAliveByPlayers, players) ?? null,
            startedAt: null,
            nextAt: 0,
            due: [],
            cueSeen: 'cueVariable' in clock ? getBattleVariable(engine, clock.cueVariable) : 0,
            stirring: [],
            alive: [],
            turn: 0,
        };
    },
    tick(state, ctx) {
        const { config } = state;
        const { engine, gameTime } = ctx;
        state.alive = state.alive.filter((id) => isStillOut(engine, id));
        if (isSet(engine, config.stopWhenVariable)) {
            state.stirring = [];
            state.due = [];
            return 'finished';
        }
        if (state.startedAt === null && (config.startVariable === undefined || isSet(engine, config.startVariable))) {
            state.startedAt = gameTime;
            const { clock, warnSeconds } = config;
            if ('everySeconds' in clock) {
                state.nextAt = gameTime + Math.max(clock.firstDelaySeconds ?? clock.everySeconds, warnSeconds);
            }
            if ('whenNearPx' in clock) state.lurking = pickLurking(config.holes, clock.ambushes, engine);
        }
        // Read while it waits to start as well, so that only later rises count.
        readCue(state, ctx);
        if (state.startedAt === null) return;
        stirDuePacks(state, ctx);
        springAmbushes(state, ctx);
        for (const pack of state.stirring.filter((p) => gameTime >= p.at)) letOut(state, pack.holes, ctx);
        state.stirring = state.stirring.filter((p) => gameTime < p.at);
    },
    toJSON: (state) => structuredClone(state) as unknown as Record<string, unknown>,
    fromJSON: (data) => structuredClone(data) as unknown as PacksState,
});
