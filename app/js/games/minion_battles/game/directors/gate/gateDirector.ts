/**
 * Gate director: one set of bars across a doorway that shuts and opens while the battle runs.
 *
 * - **Shut** means its cells are `SealedFloor`: nothing walks, is pushed or blinks through, but sight, light and
 *   projectiles pass, as they do between bars. The floor that was there comes back once the gate is all the way open.
 * - **Told by a battle variable:** open while `openVariable` is 1 or more, shut while it is below. Whoever wants the
 *   gate moved (a trigger, a cell release director) writes that variable. Without one it stays as it starts.
 * - **Moves** over `moveSeconds` of world time. The cells are blocked from the moment it starts to shut until the
 *   moment it has finished opening. Told to turn round half way, it goes back from where it is.
 * - **Never on anybody:** it starts to shut only when no living unit and no fallen hero has any part of its body in
 *   the doorway or in `clearArea`, nor is near the doorway in the middle of a dash. Until then it stands open and keeps
 *   trying. Structures never walk away, so it does not wait for them.
 * - Drawn by `GameRenderer/renderers/GateRenderer.ts` from this state alone.
 */

import { CELL_SIZE } from '../../../terrain/TerrainGrid';
import { TerrainType } from '../../../terrain/TerrainType';
import { getBattleVariable } from '../../battleVariables';
import type { EngineContext } from '../../EngineContext';
import { isPlayerCorpse } from '../../units/corpses';
import type { Unit } from '../../units/Unit';
import { hasUnitTag, UnitTag } from '../../units/unitTag';
import { PLAYER_CHARACTER_ID } from '../../units/unit_defs/unitDef';
import { defineDirectorType } from '../directorTypes';

export const GATE_DIRECTOR_TYPE = 'gate' as const;

export const GATE_DEFAULT_MOVE_SECONDS = 0.6;

/** A block of mission-global cells. */
export interface CellArea {
    col: number;
    row: number;
    cols: number;
    rows: number;
}

/**
 * What it looks like: `bars` slide sideways into the wall, a `portcullis` goes up (seen from above: it fades and
 * shrinks towards its far edge), a `door` is solid planks that slide sideways.
 */
export type GateLook = 'bars' | 'portcullis' | 'door';

export interface GateDirectorConfig {
    type: typeof GATE_DIRECTOR_TYPE;
    id: string;
    /** The cells it closes off. The bars run along the longer side; on a square, across the walls either side of it. */
    area: CellArea;
    /** Default `bars`. */
    look?: GateLook;
    /** Default false: shut from the first moment, without moving. */
    startsOpen?: boolean;
    /** Battle variable that tells it what to be. Set it in `initialBattleVariables` when `startsOpen` is true. */
    openVariable?: string;
    /** World seconds from shut to open. Default {@link GATE_DEFAULT_MOVE_SECONDS}. */
    moveSeconds?: number;
    /** Cells that have to be empty before it shuts. Default its own `area`. */
    clearArea?: CellArea;
}

export interface GateDirectorState {
    area: CellArea;
    look: GateLook;
    openVariable?: string;
    moveSeconds: number;
    clearArea: CellArea;
    /** 0 shut, 1 open. Anything below 1 blocks. */
    openness: number;
    /** The floor under it, row by row, while its cells are sealed. Null while they are open floor. */
    floor: TerrainType[] | null;
}

/** Is a body of radius `reach` at (x, y) touching the area? `reach` 0 asks about the point itself. */
export function touchesCellArea(area: CellArea, { x, y }: { x: number; y: number }, reach = 0): boolean {
    const dx = Math.max(area.col * CELL_SIZE - x, 0, x - (area.col + area.cols) * CELL_SIZE);
    const dy = Math.max(area.row * CELL_SIZE - y, 0, y - (area.row + area.rows) * CELL_SIZE);
    return Math.hypot(dx, dy) <= reach;
}

/**
 * Whoever a gate must not shut on: the living, and the bodies of fallen heroes, who can still be revived. Not
 * structures (a Lanternite nest): one would hold it open for good.
 */
export function bodiesInTheWay(engine: EngineContext): Unit[] {
    return [
        // A hero who fell this very tick is no corpse yet.
        ...engine.units.filter(
            (u) => (u.isAlive() || u.characterId === PLAYER_CHARACTER_ID) && !hasUnitTag(u, UnitTag.Structure),
        ),
        ...engine.getCorpses().filter(isPlayerCorpse).map((c) => c.unit),
    ];
}

/** Where a dash ends is settled when it begins, so a gate waits a moment for one this near instead of shutting on it. */
const DASH_REACH_PX = 2.5 * CELL_SIZE;

function isDoorwayClear({ area, clearArea }: GateDirectorState, engine: EngineContext): boolean {
    return !bodiesInTheWay(engine).some((unit) => {
        const reach = unit.radius + (unit.abilityOwnsMovementThisTick ? DASH_REACH_PX : 0);
        return touchesCellArea(area, unit, reach) || touchesCellArea(clearArea, unit, unit.radius);
    });
}

/** Its cells, row by row (the order of `GateDirectorState.floor`). */
function cellsOf({ col, row, cols, rows }: CellArea): { col: number; row: number }[] {
    return Array.from({ length: cols * rows }, (_, i) => ({ col: col + (i % cols), row: row + Math.floor(i / cols) }));
}

/** Block its cells, remembering the floor under them. */
function seal(state: GateDirectorState, { terrainManager }: EngineContext): void {
    state.floor = cellsOf(state.area).map(({ col, row }) => {
        const floor = terrainManager?.getEffectiveTerrainType(col, row) ?? TerrainType.SealedFloor;
        terrainManager?.replaceFloorTile(col, row, TerrainType.SealedFloor);
        return floor;
    });
}

/** Give its cells their floor back. */
function unseal(state: GateDirectorState, { terrainManager }: EngineContext): void {
    cellsOf(state.area).forEach(({ col, row }, i) => {
        terrainManager?.replaceFloorTile(col, row, state.floor?.[i] ?? TerrainType.SealedFloor);
    });
    state.floor = null;
}

export const GATE_DIRECTOR = defineDirectorType<GateDirectorConfig, GateDirectorState>({
    id: GATE_DIRECTOR_TYPE,
    changesFloor: true,
    create(config, { engine }) {
        const state: GateDirectorState = {
            area: { ...config.area },
            look: config.look ?? 'bars',
            ...(config.openVariable !== undefined ? { openVariable: config.openVariable } : {}),
            moveSeconds: config.moveSeconds ?? GATE_DEFAULT_MOVE_SECONDS,
            clearArea: { ...(config.clearArea ?? config.area) },
            openness: config.startsOpen ? 1 : 0,
            floor: null,
        };
        if (!config.startsOpen) seal(state, engine);
        return state;
    },
    tick(state, { engine, dt }) {
        if (state.openVariable === undefined) return 'finished';
        // World time stands still, and so does the gate.
        if (dt <= 0) return;
        const toOpen = getBattleVariable(engine, state.openVariable) >= 1;
        if (state.floor === null) {
            if (toOpen || !isDoorwayClear(state, engine)) return;
            seal(state, engine);
        }
        // Once it is off its open rest its cells stay blocked, so it may turn round without looking who is there.
        const moved = state.moveSeconds > 0 ? dt / state.moveSeconds : 1;
        state.openness = toOpen ? Math.min(1, state.openness + moved) : Math.max(0, state.openness - moved);
        if (state.openness === 1) unseal(state, engine);
    },
    toJSON: (state) => structuredClone({ ...state }) as Record<string, unknown>,
    fromJSON: (data) => structuredClone(data) as unknown as GateDirectorState,
});
