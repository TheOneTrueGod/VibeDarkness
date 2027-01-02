/**
 * Nightfall director: the lights of a map die in order, and the dark moves up behind them.
 *
 * - **Stages** run one after the other. A stage starts when the one before it is over (or, with a `startVariable`, when
 *   that is 1 or more; what still burned of the one before is left behind). It holds still for `pauseRounds` and then
 *   puts out its `lights` in the order they are listed.
 * - **The dark edge** (`engine.setDarkEdge`) follows: it stops `holdBackPx` short of the nearest light that still burns,
 *   those of the next stage included, so it comes through a corridor by itself. By itself it only moves forward.
 * - **Lights nobody has lit yet** (dormant ones heroes can wake) may be listed in a `'rush'` stage. The dark stops short
 *   of them as of any other, a rush takes them as it takes the rest, and after that nobody can light them. So lighting
 *   them changes how much light there is to stand in, and not how fast the stage goes.
 * - **An edge rush** (`nightfallOps.ts`, `edgeRush.ts`) rolls it out at once, puts out what it passes and carries units.
 * - Others read it through `game/arenas/nightfallView.ts`, and through the battle variables it raises.
 *
 * World seconds throughout, on a clock of its own: it stands still while the edge rushes and during a story pause. One
 * nightfall director per battle.
 */

import type { GridCell } from '../../../terrain/playerMovePath';
import { getLightPaths } from '../../arenas/lightPathView';
import {
    alongAxis,
    cellAlongAxis,
    isBurningLight,
    isDeadLight,
    isNightfallPauseOver,
    isStageWaiting,
    lightTileAt,
    NIGHTFALL_CLOCK_SLACK_SEC,
    visitHoldingLights,
} from '../../arenas/nightfallView';
import { getBattleVariable, setBattleVariable } from '../../battleVariables';
import type { EngineContext } from '../../EngineContext';
import { ROUND_DURATION } from '../../gameConstants';
import { canStillBeLit, isSpecialTileShining } from '../../specialTiles/SpecialTile';
import { extinguishTile } from '../../specialTiles/wakeSpecialTile';
import { defineDirectorType } from '../directorTypes';
import { carryWithEdge, isInRushReach } from './edgeRush';

export const NIGHTFALL_DIRECTOR_TYPE = 'nightfall' as const;

export interface NightfallStage {
    id: string;
    /** Special tiles that give light, in the order they die. One that is missing or out already is passed over. */
    lights: readonly GridCell[];
    /** Waits for this battle variable to be 1 or more. Without it the stage starts when the one before is over. */
    startVariable?: string;
    /** Nothing dies for this long after the stage starts. */
    pauseRounds: number;
    /**
     * The edge moves this fast up to `px` (on the axis) while the stage runs, before its usual speed: for the way from
     * the room before, when the party has gone ahead.
     */
    hurriesTo?: { px: number; perSec: number };
    /** From one light starting to go out to the next, and how long one takes. */
    everySec: number;
    drainSec: number;
    /** `'rush'`: only an edge rush puts its lights out. */
    by: 'clock' | 'rush';
    /**
     * This many of its lights die by the clock even with `by: 'rush'`: the first one starts to go out this long after
     * the stage starts (the pause does not hold it), the others `everySec` apart.
     */
    opening?: { lights: number; afterSec: number };
    /**
     * While the stage runs, the edge keeps the light of this `lightPath` director `holdBackPx` ahead of it. The stage is
     * not over before that light has arrived.
     */
    behindLightPath?: string;
    /**
     * While the stage runs, the edge goes no further than this by itself (world px on the axis), whatever it would stop
     * for: say, to keep off the floor under a light that swings. An edge rush does not mind it.
     */
    notPastPx?: number;
    /** How fast the edge follows while the stage runs. Default the director's `speedPxPerSec`. */
    edgePxPerSec?: number;
    /** With no light left to stop for, the edge creeps on up to here (world px on the axis). */
    pressesTo?: { px: number; perSec: number };
    /** Set to 1 once the stage is over: its last light is out. */
    doneVariable?: string;
    /** Sets a battle variable to 1 as soon as no more than `count` of the stage's lights are left. */
    fewLeft?: { count: number; variable: string };
}

export interface NightfallDirectorConfig {
    type: typeof NIGHTFALL_DIRECTOR_TYPE;
    id: string;
    /** The dark comes from the west (`x`) or from the north (`y`). */
    axis: 'x' | 'y';
    startAtPx: number;
    /** The edge stops this far short of the nearest burning light. */
    holdBackPx: number;
    speedPxPerSec: number;
    stages: readonly NightfallStage[];
    /** Number of the running stage: 1 for the first. */
    stageVariable: string;
    /** Rises by one with every light it takes, lit or not. Not for those it only creeps past, nor for what was lost already. */
    deadLightsVariable: string;
}

/** An edge rush on its way. */
export interface EdgeRushState {
    fromPx: number;
    toPx: number;
    pxPerSec: number;
    carryAheadPx: number;
    rideAheadPx: number;
    sourceUnitId: string;
    abilityId: string;
    blockedDamage: number;
    /** Units something solid stopped: the dark has gone over them. */
    leftBehind: string[];
}

export interface NightfallState {
    config: NightfallDirectorConfig;
    edgePx: number;
    /** World seconds the nightfall has run. Every other time in here is on this clock. */
    clock: number;
    /** Index of the running stage; -1 before the first. */
    stage: number;
    stageSince: number;
    /** The running stage is over; the next one may still wait for its variable. */
    stageDone: boolean;
    /** Lights of the running stage the clock has gone for. */
    takenByClock: number;
    /** The next light starts to go out then, if the clock may take one. */
    nextLightAt: number;
    /** The light going out right now. */
    feeding: { col: number; row: number; startedAt: number; endsAt: number } | null;
    /** Lights that are done for, in the order they went. */
    dead: GridCell[];
    rush: EdgeRushState | null;
    /** The edge is being thrown back. */
    push: { toPx: number; pxPerSec: number } | null;
}

// --- Stages ----------------------------------------------------------------------------

function startStage(state: NightfallState, engine: EngineContext, index: number): void {
    const { pauseRounds, opening } = state.config.stages[index]!;
    state.stage = index;
    state.stageSince = state.clock;
    state.stageDone = false;
    state.takenByClock = 0;
    state.nextLightAt = state.clock + (opening && opening.lights > 0 ? opening.afterSec : pauseRounds * ROUND_DURATION);
    setBattleVariable(engine, state.config.stageVariable, index + 1);
}

/**
 * How many of its lights are not out yet. One that is out without having died may still be lit during the pause, so it
 * counts until then; in a stage only a rush moves on, for as long as somebody could light it.
 */
function countLightsLeft(state: NightfallState, engine: EngineContext, stage: NightfallStage): number {
    const pauseOver = isNightfallPauseOver(state);
    const isOut = (cell: GridCell): boolean => {
        if (isDeadLight(state, cell)) return true;
        const tile = lightTileAt(engine, cell);
        if (!tile) return true;
        return pauseOver && !isSpecialTileShining(tile) && !(stage.by === 'rush' && canStillBeLit(tile));
    };
    return stage.lights.filter((cell) => !isOut(cell)).length;
}

function isStageOver({ behindLightPath }: NightfallStage, left: number, engine: EngineContext): boolean {
    if (left > 0) return false;
    if (behindLightPath === undefined) return true;
    const phase = lightPathOf(engine, behindLightPath)?.phase;
    return phase === 'arrived' || phase === 'shattered';
}

function finishStage(state: NightfallState, engine: EngineContext): void {
    const stage = state.config.stages[state.stage];
    if (!stage || state.stageDone) return;
    const left = countLightsLeft(state, engine, stage);
    const { fewLeft } = stage;
    if (fewLeft && left <= fewLeft.count && getBattleVariable(engine, fewLeft.variable) < 1) {
        setBattleVariable(engine, fewLeft.variable, 1);
    }
    if (!isStageOver(stage, left, engine)) return;
    state.stageDone = true;
    if (stage.doneVariable !== undefined) setBattleVariable(engine, stage.doneVariable, 1);
}

function startNextStage(state: NightfallState, engine: EngineContext): void {
    const next = state.config.stages[state.stage + 1];
    if (!next) return;
    const mayStart = next.startVariable !== undefined ? !isStageWaiting(next, engine) : state.stage < 0 || state.stageDone;
    if (mayStart) startStage(state, engine, state.stage + 1);
}

// --- Lights ----------------------------------------------------------------------------

/** The dark has this light for good. Returns false when there was nothing left to take: somebody else had put it out. */
function takeLight(state: NightfallState, engine: EngineContext, cell: GridCell): boolean {
    const { feeding } = state;
    if (feeding && feeding.col === cell.col && feeding.row === cell.row) state.feeding = null;
    if (isDeadLight(state, cell)) return false;
    state.dead.push({ col: cell.col, row: cell.row });
    const tile = lightTileAt(engine, cell);
    if (!tile || !(isSpecialTileShining(tile) || canStillBeLit(tile))) return false;
    extinguishTile(tile, true);
    return true;
}

function killLight(state: NightfallState, engine: EngineContext, cell: GridCell): void {
    const { config } = state;
    if (!takeLight(state, engine, cell)) return;
    setBattleVariable(engine, config.deadLightsVariable, getBattleVariable(engine, config.deadLightsVariable) + 1);
}

/** The light going out goes out, and when its time has come the next one starts to. */
function stepLights(state: NightfallState, engine: EngineContext): void {
    const now = state.clock + NIGHTFALL_CLOCK_SLACK_SEC;
    if (state.feeding) {
        if (now < state.feeding.endsAt) return;
        killLight(state, engine, state.feeding);
    }
    const stage = state.config.stages[state.stage];
    if (!stage || now < state.nextLightAt) return;
    const opensWith = stage.opening?.lights ?? 0;
    if (stage.by === 'rush' && state.takenByClock >= opensWith) return;
    const next = stage.lights.find((cell) => isBurningLight(state, engine, cell));
    if (!next) return;
    state.feeding = { col: next.col, row: next.row, startedAt: state.clock, endsAt: state.clock + stage.drainSec };
    state.takenByClock++;
    state.nextLightAt = state.clock + stage.everySec;
    // After the opening the pause counts again.
    if (state.takenByClock >= opensWith) {
        state.nextLightAt = Math.max(state.nextLightAt, state.stageSince + stage.pauseRounds * ROUND_DURATION);
    }
}

// --- The edge --------------------------------------------------------------------------

/** Every light of every stage that the dark has not had yet. */
function lightsLeft(state: NightfallState): GridCell[] {
    return state.config.stages.flatMap((stage) => stage.lights.filter((cell) => !isDeadLight(state, cell)));
}

function moveEdge(state: NightfallState, engine: EngineContext, toPx: number): void {
    const beforePx = state.edgePx;
    if (toPx === beforePx) return;
    state.edgePx = toPx;
    engine.setDarkEdge({ axis: state.config.axis, atPx: toPx });
    if (toPx < beforePx) return;
    // What it passes is lost, and so is what a stage that is over left burning anywhere behind it.
    state.config.stages.forEach(({ lights }, i) => {
        for (const cell of lights) {
            const along = cellAlongAxis(state.config.axis, cell);
            if (along <= toPx && (along > beforePx || i < state.stage)) takeLight(state, engine, cell);
        }
    });
}

function lightPathOf(engine: EngineContext, id: string): ReturnType<typeof getLightPaths>[number] | undefined {
    return getLightPaths(engine).find((path) => path.id === id);
}

/** Where the edge is headed and how fast, or null when nothing draws it on. */
function edgeGoal(state: NightfallState, engine: EngineContext): { px: number; perSec: number } | null {
    const { axis, holdBackPx, speedPxPerSec, stages } = state.config;
    const stage = stages[state.stage];
    let nearest = Infinity;
    visitHoldingLights(state, engine, (cell) => {
        nearest = Math.min(nearest, cellAlongAxis(axis, cell));
    });
    const path = stage?.behindLightPath !== undefined ? lightPathOf(engine, stage.behindLightPath) : undefined;
    if (path) nearest = Math.min(nearest, alongAxis(axis, path));
    const hurry = stage?.hurriesTo && state.edgePx < stage.hurriesTo.px ? stage.hurriesTo.perSec : undefined;
    const goal = nearest < Infinity
        ? { px: nearest - holdBackPx, perSec: hurry ?? stage?.edgePxPerSec ?? speedPxPerSec }
        : stage?.pressesTo;
    return goal ? { ...goal, px: Math.min(goal.px, stage?.notPastPx ?? Infinity) } : null;
}

function stepEdge(state: NightfallState, engine: EngineContext, dt: number): void {
    const { push, edgePx } = state;
    if (push) {
        moveEdge(state, engine, Math.max(push.toPx, edgePx - push.pxPerSec * dt));
        if (state.edgePx <= push.toPx) state.push = null;
        return;
    }
    const goal = edgeGoal(state, engine);
    if (goal && goal.px > edgePx) moveEdge(state, engine, Math.min(goal.px, edgePx + goal.perSec * dt));
}

function stepRush(state: NightfallState, rush: EdgeRushState, engine: EngineContext, dt: number): void {
    const { axis } = state.config;
    const beforePx = state.edgePx;
    const nowPx = Math.min(rush.toPx, beforePx + rush.pxPerSec * dt);
    // Before the edge passes them, so that they are counted.
    for (const cell of lightsLeft(state)) if (isInRushReach(axis, cell, nowPx)) killLight(state, engine, cell);
    moveEdge(state, engine, nowPx);
    carryWithEdge(engine, axis, rush, beforePx, state.edgePx);
    if (state.edgePx >= rush.toPx) state.rush = null;
}

export const NIGHTFALL_DIRECTOR = defineDirectorType<NightfallDirectorConfig, NightfallState>({
    id: NIGHTFALL_DIRECTOR_TYPE,
    create(config, { engine }) {
        // The dark lies there from the start, before the first tick.
        engine.setDarkEdge({ axis: config.axis, atPx: config.startAtPx });
        return {
            config: structuredClone(config),
            edgePx: config.startAtPx,
            clock: 0,
            stage: -1,
            stageSince: 0,
            stageDone: false,
            takenByClock: 0,
            nextLightAt: 0,
            feeding: null,
            dead: [],
            rush: null,
            push: null,
        };
    },
    tick(state, { engine, dt }) {
        if (state.rush) {
            stepRush(state, state.rush, engine, dt);
        } else {
            state.clock += dt;
            stepLights(state, engine);
            stepEdge(state, engine, dt);
        }
        finishStage(state, engine);
        if (!state.rush) startNextStage(state, engine);
    },
    toJSON: (state) => structuredClone(state) as unknown as Record<string, unknown>,
    fromJSON: (data) => structuredClone(data) as unknown as NightfallState,
});
