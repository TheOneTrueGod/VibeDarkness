/**
 * Floor Triggers director: tiles that do something to, or because of, whoever steps on them.
 *
 * - **Stepping on it** is the middle of a body being over `area` while the trigger is ready. Anybody counts, hero or
 *   creature (`who` narrows it down), except structures, bodies nothing can touch and units out of play. Somebody in the
 *   air or in the untouchable part of a dodge passes over it.
 * - **Effects:** `cue` raises a battle variable by one (a volley of wall traps, a trigger, a gate); `chain` puts a chain
 *   on whoever stepped on it, held by a stake that comes up beside the tile, on the enemies' side. Break the stake and
 *   the chain is off. Whoever is on a chain already, or proof against crowd control, walks over it.
 * - **Spent, then ready again** `resetSec` after it went off; a `chain` only starts that wait once its chain is off.
 *   Whoever is still standing on it when it is ready sets it off again.
 * - Works from the moment `startVariable` is 1 or more (at once without one) until `stopWhenVariable` is; a chain that is
 *   on then holds as long as it would have. World seconds, so a Time Stop holds it.
 * - Drawn by `GameRenderer/renderers/TrapRenderer.ts` from this state alone.
 */

import { getBattleVariable, setBattleVariable } from '../../battleVariables';
import { cellCentre } from '../../boardPieces/boardView';
import { chainUnit } from '../../chains/chainOps';
import { raiseChainStake, type ChainStake } from '../../chains/chainStake';
import type { EngineContext } from '../../EngineContext';
import { isUnitAirborne } from '../../terrainEffects/tileTransitions';
import { isUnitInRegion, unitMatchesTriggerFilter } from '../../triggers/TriggerManager';
import type { TriggerUnitFilter } from '../../triggers/triggerTypes';
import { chainOn } from '../../units/components/chainBind';
import { spawnUnit } from '../../units/spawning/spawnUnit';
import type { Unit } from '../../units/Unit';
import { hasUnitTag, isCcImmune, UnitTag } from '../../units/unitTag';
import type { CellArea } from '../gate/gateDirector';
import { defineDirectorType, type DirectorContext, type DirectorTickStatus } from '../directorTypes';

export const FLOOR_TRIGGERS_DIRECTOR_TYPE = 'floorTriggers' as const;

/** Slack for comparing world times built up from many small steps. */
const TIME_EPSILON = 1e-9;

/** A pale stone that sinks when it is stepped on, or an iron ring with a chain on it. */
export type FloorTriggerLook = 'plate' | 'ring';

export type FloorTriggerEffect =
    | { kind: 'cue'; variable: string }
    | {
          kind: 'chain';
          /** Whose picture and name the chain shows. */
          abilityId: string;
          lengthPx: number;
          holdSec: number;
          /** What it is tied to. */
          stake: ChainStake;
      };

export interface FloorTrigger {
    /** Unique within the director. */
    id: string;
    look: FloorTriggerLook;
    /** Mission-global cells. */
    area: CellArea;
    effect: FloorTriggerEffect;
    resetSec: number;
    who?: TriggerUnitFilter;
}

export interface FloorTriggersDirectorConfig {
    type: typeof FLOOR_TRIGGERS_DIRECTOR_TYPE;
    id: string;
    triggers: readonly FloorTrigger[];
    startVariable?: string;
    stopWhenVariable?: string;
}

type ChainEffect = Extract<FloorTriggerEffect, { kind: 'chain' }>;

export interface SpentTrigger {
    /** World time. */
    wentOffAt: number;
    /** World time; null while its chain holds `chainedUnitId`. */
    readyAt: number | null;
    chainedUnitId?: string;
    /** What that unit is tied to. */
    stakeUnitId?: string;
}

export interface FloorTriggersState {
    config: FloorTriggersDirectorConfig;
    /** False while `startVariable` holds it. */
    started: boolean;
    /** By trigger id, only the ones that are spent. */
    spent: Record<string, SpentTrigger>;
}

const isSet = (engine: EngineContext, variable: string | undefined): boolean =>
    variable !== undefined && getBattleVariable(engine, variable) >= 1;

const isInArea = (at: { x: number; y: number }, { col, row, cols, rows }: CellArea): boolean =>
    isUnitInRegion(at, { type: 'rect', col, row, width: cols, height: rows });

// --- Who steps on it ----------------------------------------------------------------

/** Has it got a foot on the floor that can set something off? */
function isTreading(unit: Unit, gameTime: number): boolean {
    return (
        unit.active &&
        unit.isAlive() &&
        !unit.isUntargetable() &&
        !hasUnitTag(unit, UnitTag.Structure) &&
        !unit.inFlightThisTick &&
        !isUnitAirborne(unit) &&
        !unit.hasIFrames(gameTime)
    );
}

// --- The ring's chain ---------------------------------------------------------------

/**
 * Where the stake comes up: the middle of the open cell beside the area that is nearest to whoever it is for, one that
 * nobody else stands on and that is no trigger itself if there is one. Without open floor beside it, on the area.
 */
function stakeSpot(state: FloorTriggersState, { area }: FloorTrigger, unit: Unit, engine: EngineContext): { x: number; y: number } {
    let best: { x: number; y: number; taken: boolean; away: number } | null = null;
    for (let row = area.row - 1; row <= area.row + area.rows; row++) {
        for (let col = area.col - 1; col <= area.col + area.cols; col++) {
            const { x, y } = cellCentre({ col, row });
            if (isInArea({ x, y }, area) || engine.terrainManager?.isPassable(x, y) === false) continue;
            const cell: CellArea = { col, row, cols: 1, rows: 1 };
            const taken =
                state.config.triggers.some((other) => isInArea({ x, y }, other.area)) ||
                engine.units.some((other) => other !== unit && other.isAlive() && isInArea(other, cell));
            const away = Math.hypot(unit.x - x, unit.y - y);
            if (best && (taken === best.taken ? away >= best.away : taken)) continue;
            best = { x, y, taken, away };
        }
    }
    return best ?? cellCentre({ col: area.col + (area.cols - 1) / 2, row: area.row + (area.rows - 1) / 2 });
}

function chainToFloor(
    state: FloorTriggersState,
    trigger: FloorTrigger,
    effect: ChainEffect,
    unit: Unit,
    { engine, gameTime }: DirectorContext,
): void {
    const at = { ...stakeSpot(state, trigger, unit, engine), teamId: 'enemy' as const, playerCount: engine.enemyScalingPlayerCount };
    const stake = raiseChainStake(effect.stake, at, (definition) => spawnUnit(engine, definition, 'abilitySpawn')[0]);
    if (!stake) return;
    chainUnit(engine, unit, {
        anchorUnitId: stake.id,
        // Nobody put it on. A chain ends with the one who did, so that is the stake as well.
        sourceUnitId: stake.id,
        abilityId: effect.abilityId,
        lengthPx: effect.lengthPx,
        startedAt: gameTime,
        expiresAt: gameTime + effect.holdSec,
        dropsAnchor: true,
    });
    state.spent[trigger.id] = { wentOffAt: gameTime, readyAt: null, chainedUnitId: unit.id, stakeUnitId: stake.id };
}

/** Is the chain of a spent ring still on? Also on somebody who is out of play for a moment. */
function isChainOn({ chainedUnitId, stakeUnitId }: SpentTrigger, engine: EngineContext): boolean {
    if (chainedUnitId === undefined) return false;
    const unit = engine.getUnit(chainedUnitId) ?? engine.getExiledUnit(chainedUnitId);
    // It may be on another chain by now.
    return unit !== undefined && chainOn(unit)?.anchorUnitId === stakeUnitId;
}

// --- Going off, and getting ready again ---------------------------------------------

function goOff(state: FloorTriggersState, trigger: FloorTrigger, ctx: DirectorContext): void {
    const { engine, gameTime } = ctx;
    const { area, effect, who, id, resetSec } = trigger;
    const onIt = engine.units.filter(
        (unit) => isInArea(unit, area) && isTreading(unit, gameTime) && unitMatchesTriggerFilter(unit, who),
    );
    if (effect.kind === 'chain') {
        const free = onIt.find((unit) => chainOn(unit) === null && !isCcImmune(unit));
        if (free) chainToFloor(state, trigger, effect, free, ctx);
        return;
    }
    if (onIt.length === 0) return;
    setBattleVariable(engine, effect.variable, getBattleVariable(engine, effect.variable) + 1);
    state.spent[id] = { wentOffAt: gameTime, readyAt: gameTime + resetSec };
}

function getReady(state: FloorTriggersState, { id, resetSec }: FloorTrigger, { engine, gameTime }: DirectorContext): void {
    const spent = state.spent[id];
    if (!spent) return;
    if (spent.readyAt === null) {
        if (isChainOn(spent, engine)) return;
        state.spent[id] = { wentOffAt: spent.wentOffAt, readyAt: gameTime + resetSec };
    } else if (gameTime + TIME_EPSILON >= spent.readyAt) {
        delete state.spent[id];
    }
}

function tick(state: FloorTriggersState, ctx: DirectorContext): DirectorTickStatus {
    // World time stands still, and so does the floor.
    if (ctx.dt <= 0) return;
    const { triggers, startVariable, stopWhenVariable } = state.config;
    for (const trigger of triggers) getReady(state, trigger, ctx);
    if (isSet(ctx.engine, stopWhenVariable)) return Object.keys(state.spent).length === 0 ? 'finished' : undefined;
    state.started ||= isSet(ctx.engine, startVariable);
    if (!state.started) return;
    for (const trigger of triggers) {
        if (!state.spent[trigger.id]) goOff(state, trigger, ctx);
    }
}

export const FLOOR_TRIGGERS_DIRECTOR = defineDirectorType<FloorTriggersDirectorConfig, FloorTriggersState>({
    id: FLOOR_TRIGGERS_DIRECTOR_TYPE,
    create: (config) => ({ config: structuredClone(config), started: config.startVariable === undefined, spent: {} }),
    tick,
    toJSON: (state) => structuredClone(state) as unknown as Record<string, unknown>,
    fromJSON: (data) => structuredClone(data) as unknown as FloorTriggersState,
});
