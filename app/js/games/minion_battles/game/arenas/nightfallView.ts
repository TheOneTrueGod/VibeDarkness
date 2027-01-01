/**
 * The battle's nightfall (`directors/nightfall`) for everything that has to know where the dark is, and which lights
 * still hold it back. Read-only. The director builds on these questions too, so this file knows it only by its types.
 */

import { CELL_SIZE } from '../../terrain/TerrainGrid';
import type { GridCell } from '../../terrain/playerMovePath';
import { getBattleVariable } from '../battleVariables';
import type { DirectorManager } from '../directors/DirectorManager';
import type {
    NightfallDirectorConfig,
    NightfallStage,
    NightfallState,
} from '../directors/nightfall/nightfallDirector';
import type { EngineContext } from '../EngineContext';
import { ROUND_DURATION } from '../gameConstants';
import { isSpecialTileShining, type SpecialTile } from '../specialTiles/SpecialTile';

export interface NightfallView {
    axis: 'x' | 'y';
    /** Where the dark ends right now (world px on the axis). */
    edgePx: number;
    /** The running stage, or null before the first. */
    stageId: string | null;
    stageIndex: number;
    /** The light going out right now; `progress` 0 to 1. */
    feeding: { col: number; row: number; progress: number } | null;
    /** The dark is rolling out. */
    rush: { fromPx: number; toPx: number; progress: number } | null;
    /** The light that dies next, after the one going out right now, whether or not its time has come. */
    nextLight: GridCell | null;
}

const NIGHTFALL_TYPE: NightfallDirectorConfig['type'] = 'nightfall';
/** Absorbs the drift of a clock that adds up ticks. */
export const NIGHTFALL_CLOCK_SLACK_SEC = 1e-6;

type TileHost = Pick<EngineContext, 'specialTiles'>;

/** How far along the dark's way something is. */
export function alongAxis(axis: 'x' | 'y', at: { x: number; y: number }): number {
    return axis === 'x' ? at.x : at.y;
}

/** The same for the middle of a cell. */
export function cellAlongAxis(axis: 'x' | 'y', cell: GridCell): number {
    return ((axis === 'x' ? cell.col : cell.row) + 0.5) * CELL_SIZE;
}

/** The live state of the battle's nightfall director. Only the director and its ops write to it. */
export function findNightfallState(host: unknown): NightfallState | null {
    const directors = (host as { directorManager?: DirectorManager } | null | undefined)?.directorManager;
    const inst = directors?.list().find((d) => d.type === NIGHTFALL_TYPE);
    return inst ? (inst.state as NightfallState) : null;
}

/** The special tile that gives (or could give) light on this cell. */
export function lightTileAt(engine: TileHost, { col, row }: GridCell): SpecialTile | undefined {
    return engine.specialTiles.find((t) => t.col === col && t.row === row && t.emitsLight !== undefined);
}

/** Has the dark put out the light on this cell? One that somebody lights again afterwards is none of its business. */
export function isDeadLight({ dead }: NightfallState, { col, row }: GridCell): boolean {
    return dead.some((d) => d.col === col && d.row === row);
}

export function isBurningLight(state: NightfallState, engine: TileHost, cell: GridCell): boolean {
    if (isDeadLight(state, cell)) return false;
    const tile = lightTileAt(engine, cell);
    return tile !== undefined && isSpecialTileShining(tile);
}

/** Is the running stage past its pause? */
export function isNightfallPauseOver(state: NightfallState): boolean {
    const stage = state.config.stages[state.stage];
    return !stage || state.clock + NIGHTFALL_CLOCK_SLACK_SEC >= state.stageSince + stage.pauseRounds * ROUND_DURATION;
}

/** The stage's battle variable has not come yet. */
export function isStageWaiting({ startVariable }: NightfallStage, host: unknown): boolean {
    return startVariable !== undefined && getBattleVariable(host, startVariable) < 1;
}

/**
 * Does this light of stage `index` keep the dark back? It does while it burns. During the pause of the running stage
 * one that is out counts too: it may only be lit now (crystals that catch fire as the stage starts).
 */
function holdsDarkBack(state: NightfallState, engine: TileHost, index: number, cell: GridCell): boolean {
    if (isBurningLight(state, engine, cell)) return true;
    return (
        index === state.stage
        && !isNightfallPauseOver(state)
        && !isDeadLight(state, cell)
        && lightTileAt(engine, cell) !== undefined
    );
}

/**
 * Calls `visit` for every light the dark still has to stop for, in the order they die: those of the running stage, and
 * of the stages after it up to one that waits for its variable. Ends early when `visit` returns true.
 */
export function visitHoldingLights(state: NightfallState, engine: TileHost, visit: (cell: GridCell) => boolean | void): void {
    const { stages } = state.config;
    for (let i = Math.max(0, state.stage); i < stages.length; i++) {
        const stage = stages[i]!;
        if (i > state.stage && isStageWaiting(stage, engine)) return;
        for (const cell of stage.lights) {
            if (holdsDarkBack(state, engine, i, cell) && visit(cell) === true) return;
        }
    }
}

/** Every light of the nightfall that still burns, all stages together, in the order they die. */
export function listBurningLights(host: TileHost): GridCell[] {
    const state = findNightfallState(host);
    if (!state) return [];
    return state.config.stages.flatMap((stage) => stage.lights.filter((cell) => isBurningLight(state, host, cell)));
}

function share(from: number, to: number, at: number): number {
    return to > from ? Math.min(1, Math.max(0, (at - from) / (to - from))) : 1;
}

/** Null when the mission has no nightfall. `host` is the engine or any engine context; a bare test stub has none. */
export function getNightfall(host: unknown): NightfallView | null {
    const state = findNightfallState(host);
    if (!state) return null;
    const { config, edgePx, stage, clock, feeding, rush } = state;
    let nextLight: GridCell | null = null;
    visitHoldingLights(state, host as TileHost, (cell) => {
        if (feeding && feeding.col === cell.col && feeding.row === cell.row) return false;
        nextLight = cell;
        return true;
    });
    return {
        axis: config.axis,
        edgePx,
        stageId: config.stages[stage]?.id ?? null,
        stageIndex: stage,
        feeding: feeding && {
            col: feeding.col,
            row: feeding.row,
            progress: share(feeding.startedAt, feeding.endsAt, clock),
        },
        rush: rush && { fromPx: rush.fromPx, toPx: rush.toPx, progress: share(rush.fromPx, rush.toPx, edgePx) },
        nextLight,
    };
}
