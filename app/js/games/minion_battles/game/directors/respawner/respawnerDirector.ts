/**
 * Respawner director: keeps up to a set number of one enemy alive, raising the next at a fixed place a while after a
 * slot comes free.
 *
 * - **Slots:** `maxAliveByPlayers`, resolved once from the mission's frozen player count. It counts only the units it
 *   spawned itself, by id. A unit out of play for a moment (exiled) still holds its slot.
 * - **Timer:** one, on world time (a Time Stop holds it). It starts when a slot is free and the previous spawn is
 *   done, so two free slots fill one after the other, `delayRounds` apart.
 * - **Round starts:** with `timing: 'roundStart'` the wait ends as a round starts instead (`delayRounds: 1` = the next
 *   round after the slot came free), and every free slot fills together.
 * - **Hurry:** when `hurryVariable` rises, a running wait drops to `hurrySeconds` (never gets longer). With every slot
 *   taken there is no wait to shorten, and the rise is not saved up.
 * - **Place:** the open tile nearest `at` (`nearestOpenTo`). With none open it tries again a second later.
 * - **Out of the dark:** with `aheadOfDark` it rises instead on an open tile of `area`, on the nearest line of tiles at
 *   least `tiles` ahead of the dark edge. None open, or no edge: it tries again a second later.
 * - **In turn:** with `templatesInTurn` each spawn is the next of the list.
 * - **Start:** with `startVariable` nothing happens until it is 1 or more; `firstDelayRounds` counts from then.
 * - **Summoner:** with `summonerCharacterId` it rises beside that unit instead, wherever it stands. While no such unit is
 *   alive nothing comes; a spawn that fell due meanwhile comes as soon as one is.
 * - **Quickens:** once `quickens.whenVariable` is 1 or more, its delay and its slots replace the usual ones for good. A
 *   running wait is cut to the new delay.
 * - **Finished** once `stopWhenVariable` is 1 or more. Units already alive stay.
 */

import { getBattleVariable } from '../../battleVariables';
import { cellCentre, unitCell } from '../../boardPieces/boardView';
import { Effect } from '../../effects/Effect';
import { ROUND_DURATION } from '../../gameConstants';
import { CELL_SIZE } from '../../../terrain/TerrainGrid';
import {
    countForParty,
    isStillInPlay,
    spawnScaledEnemy,
    type CountByPlayers,
} from '../../units/spawning/spawnScaledEnemy';
import type { Unit } from '../../units/Unit';
import type { EnemySpawnDef } from '../../../storylines/types';
import { defineDirectorType, type DirectorContext } from '../directorTypes';
import type { CellArea } from '../gate/gateDirector';

export const RESPAWNER_DIRECTOR_TYPE = 'respawner' as const;

export const RESPAWNER_DEFAULT_HURRY_SECONDS = 2;
/** Wait before trying again when no tile near `at` was open. */
const BLOCKED_RETRY_SECONDS = 1;

export type RespawnerTiming = 'delay' | 'roundStart';

export interface RespawnerDirectorConfig {
    type: typeof RESPAWNER_DIRECTOR_TYPE;
    id: string;
    /** The enemy to spawn. Its `position` and `unitId` are ignored: it rises at `at`, each time with a new id. */
    template: EnemySpawnDef;
    /** Mission-global cell it rises at, or the open tile nearest it. Needed unless `summonerCharacterId` or `aheadOfDark` is set. */
    at?: { col: number; row: number };
    /** The unit that summons it: it rises beside the first living one, and none come without one. Wins over `at`. */
    summonerCharacterId?: string;
    /** Rounds from a slot coming free to the next spawn. */
    delayRounds: number;
    /**
     * How `delayRounds` is counted: `'delay'` (default) in full rounds of time, `'roundStart'` in round starts, so 1
     * is the start of the next round however late in this one the slot came free.
     */
    timing?: RespawnerTiming;
    /** Rounds before the first spawn, counted as `timing` says (0 = right away). Default `delayRounds`. */
    firstDelayRounds?: number;
    /** How many may be alive: the entry with the highest `minPlayers` the party reaches. Default 1. */
    maxAliveByPlayers?: CountByPlayers;
    /** Battle variable: when it rises, a running wait drops to `hurrySeconds`. */
    hurryVariable?: string;
    /** Default {@link RESPAWNER_DEFAULT_HURRY_SECONDS}. */
    hurrySeconds?: number;
    /** Battle variable: no more spawns once it is 1 or more. */
    stopWhenVariable?: string;
    /** Battle variable: nothing happens, and no wait runs, before it is 1 or more. */
    startVariable?: string;
    /** Spawn these in turn instead of `template`, from the top again after the last. */
    templatesInTurn?: readonly EnemySpawnDef[];
    /**
     * It comes out of the dark instead of at `at`: on an open cell of `area` this many tiles ahead of the dark edge
     * (`engine.getDarkEdge`), or the nearest further line of them. None open, or no edge: it waits. A summoner wins
     * over it.
     */
    aheadOfDark?: { area: CellArea; tiles: number };
    /** From the moment this battle variable is 1 or more: a shorter delay, more slots, or both. */
    quickens?: { whenVariable: string; delayRounds?: number; maxAliveByPlayers?: CountByPlayers };
}

export interface RespawnerDirectorState {
    template: EnemySpawnDef;
    at?: { col: number; row: number };
    summonerCharacterId?: string;
    delayRounds: number;
    timing: RespawnerTiming;
    maxAlive: number;
    hurryVariable?: string;
    hurrySeconds: number;
    /** `hurryVariable` when last read, so only a rise counts. */
    hurrySeen: number;
    stopWhenVariable?: string;
    /** Set until the director has started. */
    startVariable?: string;
    /** Rounds before the first spawn; kept only while `startVariable` is. */
    firstDelayRounds?: number;
    templatesInTurn?: readonly EnemySpawnDef[];
    /** Spawns made from `templatesInTurn` so far. */
    turn?: number;
    aheadOfDark?: { area: CellArea; tiles: number };
    /** Kept until it has happened. `maxAlive` is for this party. */
    quickens?: RespawnerQuickening;
    /** Ids of its units still in play. */
    unitIds: string[];
    /** World time of the next spawn; null while no wait is running. */
    nextSpawnAt: number | null;
}

interface RespawnerQuickening {
    whenVariable: string;
    delayRounds: number;
    maxAlive: number;
}

const SPAWN_PULSE_COLORS = [0xc4b5fd, 0x7c3aed, 0x2e1065] as const;
const SPAWN_PULSE_SEC = 0.8;
const SPAWN_PULSE_ALPHA = 0.5;
/** Outer radius of the pulse, in radii of the unit that rose. */
const SPAWN_PULSE_RADII = 3;

/** World time `rounds` from `now`: a full delay, or the start of that many rounds after the current one. */
function spawnTimeAfter(now: number, rounds: number, timing: RespawnerTiming): number {
    if (timing === 'delay' || rounds <= 0) return now + rounds * ROUND_DURATION;
    return (Math.floor(now / ROUND_DURATION) + rounds) * ROUND_DURATION;
}

/** Read the hurry variable: true when it rose since the last read. */
function hurryRose(state: RespawnerDirectorState, ctx: DirectorContext): boolean {
    if (state.hurryVariable === undefined) return false;
    const value = getBattleVariable(ctx.engine, state.hurryVariable);
    const rose = value > state.hurrySeen;
    state.hurrySeen = value;
    return rose;
}

/** The faster pace, once its variable is set. */
function quicken(state: RespawnerDirectorState, { engine, gameTime }: DirectorContext): void {
    const { quickens } = state;
    if (!quickens || getBattleVariable(engine, quickens.whenVariable) < 1) return;
    state.delayRounds = quickens.delayRounds;
    state.maxAlive = quickens.maxAlive;
    if (state.nextSpawnAt !== null) {
        state.nextSpawnAt = Math.min(state.nextSpawnAt, spawnTimeAfter(gameTime, state.delayRounds, state.timing));
    }
    delete state.quickens;
}

/** World point the next one rises at, or null while its summoner is gone. */
function spawnPoint(state: RespawnerDirectorState, ctx: DirectorContext): { x: number; y: number } | null {
    if (state.summonerCharacterId === undefined) return state.at ? cellCentre(state.at) : null;
    const summoner = ctx.engine.units.find((u) => u.characterId === state.summonerCharacterId && u.isAlive());
    return summoner ? { x: summoner.x, y: summoner.y } : null;
}

/**
 * A random open tile of the area, on the nearest line across it that is far enough ahead of the dark edge. Null when
 * there is no edge or no such tile.
 */
function aheadOfDarkPoint(
    { area, tiles }: { area: CellArea; tiles: number },
    ctx: DirectorContext,
): { x: number; y: number } | null {
    const edge = ctx.engine.getDarkEdge();
    const terrain = ctx.engine.terrainManager;
    if (!edge || !terrain) return null;
    const minPx = edge.atPx + tiles * CELL_SIZE;
    const taken = new Set(
        ctx.engine.units.filter((u) => u.isAlive()).map((u) => {
            const { col, row } = unitCell(u);
            return `${col},${row}`;
        }),
    );
    let nearest = Infinity;
    let points: { x: number; y: number }[] = [];
    for (let row = area.row; row < area.row + area.rows; row++) {
        for (let col = area.col; col < area.col + area.cols; col++) {
            const point = cellCentre({ col, row });
            const along = edge.axis === 'x' ? point.x : point.y;
            if (along < minPx || along > nearest) continue;
            if (taken.has(`${col},${row}`) || !terrain.isPassable(point.x, point.y)) continue;
            if (along < nearest) {
                nearest = along;
                points = [];
            }
            points.push(point);
        }
    }
    if (points.length === 0) return null;
    return points[ctx.engine.generateRandomInteger(0, points.length - 1)]!;
}

/** Raise one: at `at`, or out of the dark. Undefined when there is nowhere for it. */
function spawnNext(state: RespawnerDirectorState, ctx: DirectorContext, at: { x: number; y: number } | null): Unit | undefined {
    const dark = state.summonerCharacterId === undefined ? state.aheadOfDark : undefined;
    const point = dark ? aheadOfDarkPoint(dark, ctx) : at;
    if (!point) return undefined;
    const list = state.templatesInTurn;
    const template = list?.[(state.turn ?? 0) % list.length] ?? state.template;
    // Out of the dark it takes the picked tile or none: a neighbour could be in the dark again.
    const unit = spawnScaledEnemy(ctx.engine, template, point, dark ? { maxRadiusTiles: 0 } : {});
    if (!unit) return undefined;
    if (list) state.turn = (state.turn ?? 0) + 1;
    ctx.engine.addEffect(
        new Effect({
            x: unit.x,
            y: unit.y,
            duration: SPAWN_PULSE_SEC,
            effectType: 'Pulse',
            effectData: {
                colors: [...SPAWN_PULSE_COLORS],
                maxRadius: unit.radius * SPAWN_PULSE_RADII,
                alpha: SPAWN_PULSE_ALPHA,
            },
            pauseBehaviour: 'hold',
        }),
    );
    return unit;
}

export const RESPAWNER_DIRECTOR = defineDirectorType<RespawnerDirectorConfig, RespawnerDirectorState>({
    id: RESPAWNER_DIRECTOR_TYPE,
    create(config, ctx) {
        const { hurryVariable, stopWhenVariable, summonerCharacterId, timing = 'delay' } = config;
        if (!config.at && summonerCharacterId === undefined && !config.aheadOfDark) {
            throw new Error(`respawner ${config.id}: needs \`at\`, \`summonerCharacterId\` or \`aheadOfDark\``);
        }
        const { startVariable, templatesInTurn, aheadOfDark, quickens } = config;
        const firstDelayRounds = config.firstDelayRounds ?? config.delayRounds;
        const slots = (byPlayers: CountByPlayers | undefined): number | undefined =>
            countForParty(byPlayers, ctx.engine.enemyScalingPlayerCount);
        const maxAlive = slots(config.maxAliveByPlayers) ?? 1;
        return {
            template: structuredClone(config.template),
            ...(config.at ? { at: { col: config.at.col, row: config.at.row } } : {}),
            ...(summonerCharacterId !== undefined ? { summonerCharacterId } : {}),
            delayRounds: config.delayRounds,
            timing,
            maxAlive,
            ...(hurryVariable !== undefined ? { hurryVariable } : {}),
            hurrySeconds: config.hurrySeconds ?? RESPAWNER_DEFAULT_HURRY_SECONDS,
            hurrySeen: hurryVariable !== undefined ? getBattleVariable(ctx.engine, hurryVariable) : 0,
            ...(stopWhenVariable !== undefined ? { stopWhenVariable } : {}),
            ...(startVariable !== undefined ? { startVariable, firstDelayRounds } : {}),
            ...(templatesInTurn?.length ? { templatesInTurn: structuredClone(templatesInTurn), turn: 0 } : {}),
            ...(aheadOfDark ? { aheadOfDark: structuredClone(aheadOfDark) } : {}),
            ...(quickens
                ? {
                    quickens: {
                        whenVariable: quickens.whenVariable,
                        delayRounds: quickens.delayRounds ?? config.delayRounds,
                        maxAlive: slots(quickens.maxAliveByPlayers) ?? maxAlive,
                    },
                }
                : {}),
            unitIds: [],
            nextSpawnAt: startVariable !== undefined ? null : spawnTimeAfter(ctx.gameTime, firstDelayRounds, timing),
        };
    },
    tick(state, ctx) {
        if (state.stopWhenVariable !== undefined && getBattleVariable(ctx.engine, state.stopWhenVariable) >= 1) {
            return 'finished';
        }
        if (state.startVariable !== undefined) {
            if (getBattleVariable(ctx.engine, state.startVariable) < 1) return;
            state.nextSpawnAt = spawnTimeAfter(ctx.gameTime, state.firstDelayRounds ?? state.delayRounds, state.timing);
            delete state.startVariable;
            delete state.firstDelayRounds;
            // A rise from before the start is not saved up.
            hurryRose(state, ctx);
        }
        quicken(state, ctx);
        const hurry = hurryRose(state, ctx);
        state.unitIds = state.unitIds.filter((id) => isStillInPlay(ctx.engine, id));
        if (state.unitIds.length >= state.maxAlive) {
            state.nextSpawnAt = null;
            return;
        }
        state.nextSpawnAt ??= spawnTimeAfter(ctx.gameTime, state.delayRounds, state.timing);
        if (hurry) state.nextSpawnAt = Math.min(state.nextSpawnAt, ctx.gameTime + state.hurrySeconds);
        if (ctx.gameTime < state.nextSpawnAt) return;
        const at = spawnPoint(state, ctx);
        if (!at && (state.summonerCharacterId !== undefined || !state.aheadOfDark)) return;

        const free = state.maxAlive - state.unitIds.length;
        const count = state.timing === 'roundStart' ? free : 1;
        state.nextSpawnAt = null;
        for (let i = 0; i < count; i++) {
            const unit = spawnNext(state, ctx, at);
            if (!unit) {
                state.nextSpawnAt = ctx.gameTime + BLOCKED_RETRY_SECONDS;
                break;
            }
            state.unitIds.push(unit.id);
        }
    },
    toJSON: (s) => ({
        template: structuredClone(s.template),
        ...(s.at ? { at: { ...s.at } } : {}),
        ...(s.summonerCharacterId !== undefined ? { summonerCharacterId: s.summonerCharacterId } : {}),
        delayRounds: s.delayRounds,
        ...(s.timing !== 'delay' ? { timing: s.timing } : {}),
        maxAlive: s.maxAlive,
        ...(s.hurryVariable !== undefined
            ? { hurryVariable: s.hurryVariable, hurrySeconds: s.hurrySeconds, hurrySeen: s.hurrySeen }
            : {}),
        ...(s.stopWhenVariable !== undefined ? { stopWhenVariable: s.stopWhenVariable } : {}),
        ...(s.startVariable !== undefined
            ? { startVariable: s.startVariable, firstDelayRounds: s.firstDelayRounds }
            : {}),
        ...(s.templatesInTurn ? { templatesInTurn: structuredClone(s.templatesInTurn), turn: s.turn ?? 0 } : {}),
        ...(s.aheadOfDark ? { aheadOfDark: structuredClone(s.aheadOfDark) } : {}),
        ...(s.quickens ? { quickens: { ...s.quickens } } : {}),
        unitIds: [...s.unitIds],
        ...(s.nextSpawnAt !== null ? { nextSpawnAt: s.nextSpawnAt } : {}),
    }),
    fromJSON: (d) => ({
        template: structuredClone(d.template as EnemySpawnDef),
        ...(d.at ? { at: { ...(d.at as { col: number; row: number }) } } : {}),
        ...(typeof d.summonerCharacterId === 'string' ? { summonerCharacterId: d.summonerCharacterId } : {}),
        delayRounds: Number(d.delayRounds),
        timing: d.timing === 'roundStart' ? 'roundStart' : 'delay',
        maxAlive: Number(d.maxAlive ?? 1),
        ...(typeof d.hurryVariable === 'string' ? { hurryVariable: d.hurryVariable } : {}),
        hurrySeconds: Number(d.hurrySeconds ?? RESPAWNER_DEFAULT_HURRY_SECONDS),
        hurrySeen: Number(d.hurrySeen ?? 0),
        ...(typeof d.stopWhenVariable === 'string' ? { stopWhenVariable: d.stopWhenVariable } : {}),
        ...(typeof d.startVariable === 'string'
            ? { startVariable: d.startVariable, firstDelayRounds: Number(d.firstDelayRounds ?? 0) }
            : {}),
        ...(Array.isArray(d.templatesInTurn)
            ? { templatesInTurn: structuredClone(d.templatesInTurn as EnemySpawnDef[]), turn: Number(d.turn ?? 0) }
            : {}),
        ...(d.aheadOfDark
            ? { aheadOfDark: structuredClone(d.aheadOfDark as { area: CellArea; tiles: number }) }
            : {}),
        ...(d.quickens ? { quickens: { ...(d.quickens as RespawnerQuickening) } } : {}),
        unitIds: [...((d.unitIds as string[] | undefined) ?? [])],
        nextSpawnAt: typeof d.nextSpawnAt === 'number' ? d.nextSpawnAt : null,
    }),
});
