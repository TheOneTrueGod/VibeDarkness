/**
 * Cell Release director: lets prisoners out of their cells a group at a time, for as long as it runs.
 *
 * - **Groups** are opened in order, round and round. A group's prisoners appear behind their bars and stand there for
 *   `warnSeconds`, seen but harmless (they neither walk nor cast), then all its gates open together. They can be hit
 *   through the bars; one that dies there is one less to come out.
 * - **Never two groups at once:** the wait for the next one (`delaySeconds`) starts when the last prisoner of the
 *   group before is dead. With `afterPrisonersOf` that goes for the prisoners of other cell release directors too.
 * - **Gates** are gate directors: this one only writes their `openVariable`. A cell's gate shuts again once its
 *   prisoner has left the cell (or died in it) and nobody else is in there, so no hero is ever locked in. A cell
 *   without a gate is just a doorway they step out of.
 * - **Hurry:** when `hurryVariable` rises, a running wait drops to `hurrySeconds`. A rise while prisoners are in play is
 *   kept for the next wait. One from before the start does not count.
 * - Runs from the moment `startVariable` is 1 or more (at once without one) until `stopWhenVariable` is. Then no more
 *   come: prisoners who are out stay, ones still behind their bars are taken away. It goes on minding its gates.
 * - All times are world seconds, so a Time Stop holds them.
 */

import { SummoningSicknessBuff, SUMMONING_SICKNESS_BUFF_TYPE } from '../../../buffs/SummoningSicknessBuff';
import type { EnemySpawnDef } from '../../../storylines/types';
import { getBattleVariable, setBattleVariable } from '../../battleVariables';
import { cellCentre } from '../../boardPieces/boardView';
import type { EngineContext } from '../../EngineContext';
import {
    countForParty,
    isStillInPlay,
    spawnScaledEnemy,
    type CountByPlayers,
} from '../../units/spawning/spawnScaledEnemy';
import { SUMMONING_SICKNESS_DURATION } from '../../units/summoningSickness';
import type { Unit } from '../../units/Unit';
import type { AITreeId } from '../../units/unitAI/contextTypes';
import type { DirectorManager } from '../DirectorManager';
import { bodiesInTheWay, touchesCellArea, type CellArea } from '../gate/gateDirector';
import { defineDirectorType, type DirectorContext } from '../directorTypes';

export const CELL_RELEASE_DIRECTOR_TYPE = 'cellRelease' as const;

export const CELL_RELEASE_DEFAULT_HURRY_SECONDS = 2;
/** Wait before trying again when there was no room in any cell of a group. */
const BLOCKED_RETRY_SECONDS = 1;
/** A prisoner whose tile is taken appears right beside it: any farther could be past a wall. */
const APPEAR_RADIUS_TILES = 1;
/** Behind the bars this tree runs instead of its own: it ends every turn where it stands, whatever happens to it. */
const WAITING_AI_TREE: AITreeId = 'boundFixture';

export interface CellReleaseCell {
    /** Mission-global cell the prisoner appears on. */
    at: { col: number; row: number };
    /** The cell and its doorway: its gate shuts once the prisoner, and anybody else, is out of here. */
    area: CellArea;
    /** `openVariable` of its gate director. None: a doorway without a gate. */
    gateVariable?: string;
}

export interface CellReleaseDirectorConfig {
    type: typeof CELL_RELEASE_DIRECTOR_TYPE;
    id: string;
    /** The prisoner. Its `position` and `unitId` are ignored. */
    template: EnemySpawnDef;
    groups: readonly (readonly CellReleaseCell[])[];
    /** World seconds a prisoner stands behind the bars before they open. */
    warnSeconds: number;
    /** World seconds from the last prisoner of a group dying to the next group appearing. */
    delaySeconds: number;
    /** The same for the first group, counted from the start. Default `delaySeconds`. */
    firstDelaySeconds?: number;
    /** How many cells of a group open, first ones first: the entry with the highest `minPlayers` the party reaches. Default all. */
    cellsByPlayers?: CountByPlayers;
    /**
     * Ids of other cell release directors that share the "never two groups at once" rule: while a prisoner of theirs is
     * alive no group of this one appears, and the wait counts from its death. Also after they have stopped.
     */
    afterPrisonersOf?: readonly string[];
    startVariable?: string;
    stopWhenVariable?: string;
    hurryVariable?: string;
    /** Default {@link CELL_RELEASE_DEFAULT_HURRY_SECONDS}. */
    hurrySeconds?: number;
}

/**
 * - `idle`: not started.
 * - `waiting`: nobody is in; the next group appears at `until`.
 * - `warning`: a group stands behind its bars, which open at `until`.
 * - `out`: the bars have opened; it lasts until the last of them is dead.
 * - `over`: stopped for good.
 */
export type CellReleasePhase = 'idle' | 'waiting' | 'warning' | 'out' | 'over';

export interface CellReleaseDirectorState {
    /** As configured, with only the cells that open for this party. */
    config: CellReleaseDirectorConfig;
    phase: CellReleasePhase;
    /** World time a `waiting` or `warning` phase ends; 0 in the others. */
    until: number;
    /** Index of the group that appears next. */
    nextGroup: number;
    /** The living prisoners of the group that is in, each with its own AI tree. Once `over`: whoever is left of it. */
    prisoners: { unitId: string; aiTreeId: string }[];
    /** `hurryVariable` when last read, so only a rise counts. */
    hurrySeen: number;
    /** It rose, and no wait has been cut short for it yet. */
    hurried: boolean;
}

function isSet(engine: EngineContext, variable: string | undefined): boolean {
    return variable !== undefined && getBattleVariable(engine, variable) >= 1;
}

function readHurry(config: CellReleaseDirectorConfig, engine: EngineContext): number {
    return config.hurryVariable !== undefined ? getBattleVariable(engine, config.hurryVariable) : 0;
}

/** Put a prisoner in its cell, held until the bars open. Undefined when there is no room. */
function lockUp({ at }: CellReleaseCell, { template, warnSeconds }: CellReleaseDirectorConfig, ctx: DirectorContext): Unit | undefined {
    const unit = spawnScaledEnemy(ctx.engine, template, cellCentre(at), {
        maxRadiusTiles: APPEAR_RADIUS_TILES,
        // Grows out of the dark in a moment, and is seen and can be hit from the first.
        spawnSource: 'nestSpawn',
    });
    if (!unit) return undefined;
    // Its AI is swapped for one that does nothing; the sickness of every new enemy, stretched to the whole warning,
    // also holds the casts that do not come from the AI.
    unit.buffs = unit.buffs.filter((b) => b._type !== SUMMONING_SICKNESS_BUFF_TYPE);
    unit.addBuff(
        new SummoningSicknessBuff(Math.max(warnSeconds, SUMMONING_SICKNESS_DURATION)),
        ctx.gameTime,
        ctx.engine.roundNumber,
    );
    return unit;
}

/** The next group appears behind its bars, or tries again a moment later when none of them has room. */
function lockUpNextGroup(state: CellReleaseDirectorState, ctx: DirectorContext): void {
    const { config } = state;
    for (const cell of config.groups[state.nextGroup]!) {
        const unit = lockUp(cell, config, ctx);
        if (!unit) continue;
        state.prisoners.push({ unitId: unit.id, aiTreeId: unit.unitAITreeId });
        unit.unitAITreeId = WAITING_AI_TREE;
    }
    if (state.prisoners.length === 0) {
        state.until = ctx.gameTime + BLOCKED_RETRY_SECONDS;
        return;
    }
    state.nextGroup = (state.nextGroup + 1) % config.groups.length;
    state.phase = 'warning';
    state.until = ctx.gameTime + config.warnSeconds;
}

function unitOf(engine: EngineContext, unitId: string): Unit | undefined {
    return engine.getUnit(unitId) ?? engine.getExiledUnit(unitId);
}

/** Every prisoner gets its own AI back. The gates follow from `mindGates`. */
function release(state: CellReleaseDirectorState, engine: EngineContext): void {
    for (const { unitId, aiTreeId } of state.prisoners) {
        const unit = unitOf(engine, unitId);
        if (unit) unit.unitAITreeId = aiTreeId;
    }
    state.phase = 'out';
    state.until = 0;
}

const isBehindBars = (unit: Unit | undefined): boolean => unit?.unitAITreeId === WAITING_AI_TREE;

function stop(state: CellReleaseDirectorState, { engine, gameTime }: DirectorContext): void {
    for (const { unitId } of state.prisoners) {
        const unit = unitOf(engine, unitId);
        // Fades on its next tick, as summons do whose time is up.
        if (unit && isBehindBars(unit)) unit.ephemeralDespawnAtGameTime = gameTime;
    }
    state.phase = 'over';
    state.until = 0;
}

/**
 * A gate stands open for as long as anybody who may leave is in its cell: the prisoner let out, or a hero who went in.
 * The gate itself waits until its doorway is clear, so a cell may be told to shut a step early.
 */
function mindGates({ config, prisoners }: CellReleaseDirectorState, engine: EngineContext): void {
    const held = new Set(prisoners.map((p) => p.unitId).filter((id) => isBehindBars(unitOf(engine, id))));
    const free = bodiesInTheWay(engine).filter((unit) => !held.has(unit.id));
    for (const { area, gateVariable } of config.groups.flat()) {
        if (gateVariable === undefined) continue;
        const open = free.some((unit) => touchesCellArea(area, unit)) ? 1 : 0;
        if (getBattleVariable(engine, gateVariable) !== open) setBattleVariable(engine, gateVariable, open);
    }
}

/** Is a prisoner of one of the directors this one takes turns with (`afterPrisonersOf`) alive? */
function othersAreIn({ afterPrisonersOf = [] }: CellReleaseDirectorConfig, engine: EngineContext): boolean {
    // Not on `EngineContext`: a bare test stub has no directors.
    const directors = (engine as { directorManager?: DirectorManager }).directorManager;
    return afterPrisonersOf.some((id) =>
        directors?.getState(id, CELL_RELEASE_DIRECTOR)?.prisoners.some((p) => isStillInPlay(engine, p.unitId)),
    );
}

/** Move on to whatever is due: from a dead group to the wait, to the next group, to its release. */
function advance(state: CellReleaseDirectorState, ctx: DirectorContext): void {
    const { config } = state;
    const { engine, gameTime } = ctx;
    state.prisoners = state.prisoners.filter((p) => isStillInPlay(engine, p.unitId));
    if ((state.phase === 'warning' || state.phase === 'out') && state.prisoners.length === 0) {
        state.phase = 'waiting';
        state.until = gameTime + config.delaySeconds;
    }
    if (state.phase === 'waiting' && othersAreIn(config, engine)) {
        state.until = Math.max(state.until, gameTime + config.delaySeconds);
    } else if (state.phase === 'waiting') {
        if (state.hurried) {
            state.until = Math.min(state.until, gameTime + (config.hurrySeconds ?? CELL_RELEASE_DEFAULT_HURRY_SECONDS));
            state.hurried = false;
        }
        if (gameTime >= state.until) lockUpNextGroup(state, ctx);
    }
    if (state.phase === 'warning' && gameTime >= state.until) release(state, engine);
}

export const CELL_RELEASE_DIRECTOR = defineDirectorType<CellReleaseDirectorConfig, CellReleaseDirectorState>({
    id: CELL_RELEASE_DIRECTOR_TYPE,
    create(config, { engine }) {
        const cells = countForParty(config.cellsByPlayers, engine.enemyScalingPlayerCount);
        const groups = config.groups.map((group) => group.slice(0, cells));
        if (groups.length === 0 || groups.some((group) => group.length === 0)) {
            throw new Error(`cellRelease ${config.id}: every group needs a cell that opens`);
        }
        return {
            config: structuredClone({ ...config, groups }),
            phase: 'idle',
            until: 0,
            nextGroup: 0,
            prisoners: [],
            hurrySeen: readHurry(config, engine),
            hurried: false,
        };
    },
    tick(state, ctx) {
        const { config } = state;
        const { engine } = ctx;
        const hurry = readHurry(config, engine);
        const rose = hurry > state.hurrySeen;
        state.hurrySeen = hurry;

        if (state.phase !== 'over' && isSet(engine, config.stopWhenVariable)) stop(state, ctx);
        if (state.phase === 'idle') {
            if (config.startVariable !== undefined && !isSet(engine, config.startVariable)) return;
            state.phase = 'waiting';
            state.until = ctx.gameTime + (config.firstDelaySeconds ?? config.delaySeconds);
        } else if (rose) {
            state.hurried = true;
        }
        advance(state, ctx);
        mindGates(state, engine);
    },
    toJSON: (state) => structuredClone({ ...state }) as Record<string, unknown>,
    fromJSON: (data) => structuredClone(data) as unknown as CellReleaseDirectorState,
});
