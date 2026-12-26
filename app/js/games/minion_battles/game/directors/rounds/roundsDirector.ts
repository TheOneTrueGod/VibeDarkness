/**
 * Rounds director: somebody who walks a round, and leaves it now and then to do something. For figures who are part of
 * the map rather than of the fight (the Jailor behind his bars, who goes to ring his bell).
 *
 * - **Round:** the first living unit of `characterId` walks `path` over and over, from cell to cell. The director sends
 *   it (`Unit.setWalkGoal`, so pathfinding and the movement tick walk it like anybody: straight where the way is open,
 *   at its own speed, facing the way it goes); its own AI does nothing (`boundFixture`).
 * - **Errands:** the first one in the list that is due is run as soon as the errand before is done: it walks to `at`,
 *   stands there for `prepareSec`, raises `raise` by one, stays `staySec` more and, with `stayWhileVariable`, as long as
 *   that is 1 or more. Then it goes back to its round where it left it.
 * - **Due:** a `clock` errand `everySeconds` after the last time it was done (from the moment it is back on its way),
 *   a `variable` errand each time its variable rises. A rise during an errand is kept; one from before `startVariable`
 *   is not.
 * - **Stop:** an errand whose `stopWhenVariable` is set before it has raised `raise` is dropped. One already raised is
 *   seen through.
 * - Without the unit it does nothing. All times are world seconds, so a Time Stop holds it where it stands.
 */

import { CELL_SIZE } from '../../../terrain/TerrainGrid';
import { getBattleVariable, setBattleVariable } from '../../battleVariables';
import { cellCentre } from '../../boardPieces/boardView';
import type { EngineContext } from '../../EngineContext';
import type { Unit } from '../../units/Unit';
import { defineDirectorType, type DirectorContext } from '../directorTypes';

export const ROUNDS_DIRECTOR_TYPE = 'rounds' as const;

/** How near its spot it counts as there. The movement tick stops within a pixel of it. */
const ARRIVAL_PX = 2;

type Cell = { col: number; row: number };

export interface RoundsErrand {
    /** Unique within the director. */
    id: string;
    due:
        /** `firstDelaySeconds`: from its start to the first time. Default `everySeconds`. */
        | { kind: 'clock'; everySeconds: number; firstDelaySeconds?: number }
        | { kind: 'variable'; variable: string };
    /** Mission-global. Whole numbers are the middle of a cell, 21.5 is the line between columns 21 and 22. */
    at: Cell;
    /** World seconds it stands there before it raises `raise`. Default 0. */
    prepareSec?: number;
    raise: string;
    /** Default 0. */
    staySec?: number;
    stayWhileVariable?: string;
    /** Not due before this is 1 or more. */
    startVariable?: string;
    /** Never due again once this is. */
    stopWhenVariable?: string;
}

export interface RoundsDirectorConfig {
    type: typeof ROUNDS_DIRECTOR_TYPE;
    id: string;
    characterId: string;
    /** Mission-global cells, a closed round. */
    path: readonly Cell[];
    errands: readonly RoundsErrand[];
}

export type RoundsPhase = 'round' | 'going' | 'preparing' | 'staying';

export interface RoundsState {
    config: RoundsDirectorConfig;
    phase: RoundsPhase;
    /** Index into `path` of the cell it walks to. */
    leg: number;
    /** The errand it is on, or null on its round. */
    errandId: string | null;
    /** World time `preparing` or the fixed part of `staying` ends. */
    until: number;
    /** By errand id. */
    errands: Record<string, RoundsErrandState>;
}

export interface RoundsErrandState {
    /** World time a clock errand is due (null before its start). */
    dueAt: number | null;
    /** Its variable when last read, so only a rise counts. */
    seen: number;
    /** A rise that has not been run yet. */
    pending: boolean;
    /** Its `stopWhenVariable` has been set: never due again. */
    stopped: boolean;
}

const isSet = (engine: EngineContext, variable: string | undefined): boolean =>
    variable !== undefined && getBattleVariable(engine, variable) >= 1;

/** Note which errands have become due, or have stopped for good. */
function readErrands(state: RoundsState, { engine, gameTime }: DirectorContext): void {
    for (const errand of state.config.errands) {
        const own = state.errands[errand.id]!;
        const { due } = errand;
        const started = errand.startVariable === undefined || isSet(engine, errand.startVariable);
        if (due.kind === 'variable') {
            const value = getBattleVariable(engine, due.variable);
            if (value > own.seen && started) own.pending = true;
            own.seen = value;
        } else if (own.dueAt === null && started) {
            own.dueAt = gameTime + (due.firstDelaySeconds ?? due.everySeconds);
        }
        if (isSet(engine, errand.stopWhenVariable)) own.stopped = true;
        if (own.stopped) own.pending = false;
    }
}

function isDue(state: RoundsState, errand: RoundsErrand, gameTime: number): boolean {
    const own = state.errands[errand.id]!;
    if (own.stopped) return false;
    if (errand.due.kind === 'variable') return own.pending;
    return own.dueAt !== null && gameTime >= own.dueAt;
}

/** Send the unit to a spot; true once it stands there. Asking again for the same spot costs nothing. */
function walkTo(unit: Unit, cell: Cell): boolean {
    const { x, y } = cellCentre(cell);
    if (Math.hypot(unit.x - x, unit.y - y) <= ARRIVAL_PX) {
        unit.clearMovement();
        return true;
    }
    unit.setWalkGoal({
        kind: 'cell',
        col: Math.floor(x / CELL_SIZE),
        row: Math.floor(y / CELL_SIZE),
        targetPixel: { x, y },
    });
    return false;
}

/** The errand is over, done or dropped: back to the round, where it left it. */
function endErrand(state: RoundsState, errand: RoundsErrand, gameTime: number): void {
    if (errand.due.kind === 'clock') state.errands[errand.id]!.dueAt = gameTime + errand.due.everySeconds;
    state.phase = 'round';
    state.errandId = null;
}

/** Go on with the errand it is on. */
function runErrand(state: RoundsState, unit: Unit, errand: RoundsErrand, { engine, gameTime }: DirectorContext): void {
    if (state.phase === 'going') {
        if (!walkTo(unit, errand.at)) return;
        state.phase = 'preparing';
        state.until = gameTime + (errand.prepareSec ?? 0);
    }
    if (state.phase === 'preparing') {
        if (gameTime < state.until) return;
        setBattleVariable(engine, errand.raise, getBattleVariable(engine, errand.raise) + 1);
        state.phase = 'staying';
        state.until = gameTime + (errand.staySec ?? 0);
        // Whoever answers the raise gets to set `stayWhileVariable` before it is read.
        return;
    }
    if (gameTime >= state.until && !isSet(engine, errand.stayWhileVariable)) endErrand(state, errand, gameTime);
}

/** Walk on round. */
function walkRound(state: RoundsState, unit: Unit): void {
    const { path } = state.config;
    if (path.length === 0 || !walkTo(unit, path[state.leg]!)) return;
    state.leg = (state.leg + 1) % path.length;
    walkTo(unit, path[state.leg]!);
}

export const ROUNDS_DIRECTOR = defineDirectorType<RoundsDirectorConfig, RoundsState>({
    id: ROUNDS_DIRECTOR_TYPE,
    create(config, { engine }) {
        const errands: RoundsState['errands'] = {};
        for (const { id, due } of config.errands) {
            if (errands[id]) throw new Error(`rounds ${config.id}: two errands called ${id}`);
            const seen = due.kind === 'variable' ? getBattleVariable(engine, due.variable) : 0;
            errands[id] = { dueAt: null, seen, pending: false, stopped: false };
        }
        return { config: structuredClone(config), phase: 'round', leg: 0, errandId: null, until: 0, errands };
    },
    tick(state, ctx) {
        const { engine, gameTime } = ctx;
        const unit = engine.units.find((u) => u.characterId === state.config.characterId && u.isAlive() && u.active);
        if (!unit) return;
        readErrands(state, ctx);

        let errand = state.config.errands.find((e) => e.id === state.errandId);
        // Stopped before it got to raise anything: turn back.
        if (errand && state.phase !== 'staying' && state.errands[errand.id]!.stopped) {
            endErrand(state, errand, gameTime);
            errand = undefined;
        }
        if (!errand) {
            errand = state.config.errands.find((e) => isDue(state, e, gameTime));
            if (errand) {
                state.errands[errand.id]!.pending = false;
                state.errandId = errand.id;
                state.phase = 'going';
            }
        }
        if (errand) runErrand(state, unit, errand, ctx);
        // Also the tick an errand ends, so that it does not stand about.
        if (state.phase === 'round') walkRound(state, unit);
    },
    toJSON: (state) => structuredClone(state) as unknown as Record<string, unknown>,
    fromJSON: (data) => structuredClone(data) as unknown as RoundsState,
});
