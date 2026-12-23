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
 * - **Summoner:** with `summonerCharacterId` it rises beside that unit instead, wherever it stands. While no such unit is
 *   alive nothing comes; a spawn that fell due meanwhile comes as soon as one is.
 * - **Finished** once `stopWhenVariable` is 1 or more. Units already alive stay.
 */

import { getBattleVariable } from '../../battleVariables';
import { cellCentre } from '../../boardPieces/boardView';
import { Effect } from '../../effects/Effect';
import { ROUND_DURATION } from '../../gameConstants';
import { enemyHealthMultiplierFor } from '../../units/enemyHealthScaling';
import { enemySpawnDefToSpawnDefinition } from '../../units/spawning/adapters';
import type { SpawnDefinition } from '../../units/spawning/spawnDefinition';
import { spawnUnit } from '../../units/spawning/spawnUnit';
import type { Unit } from '../../units/Unit';
import { resolveEnemySpawnStats } from '../../units/unit_defs/unitDef';
import type { EnemySpawnDef } from '../../../storylines/types';
import { defineDirectorType, type DirectorContext } from '../directorTypes';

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
    /** Mission-global cell it rises at, or the open tile nearest it. Needed unless `summonerCharacterId` is set. */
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
    maxAliveByPlayers?: readonly { minPlayers: number; count: number }[];
    /** Battle variable: when it rises, a running wait drops to `hurrySeconds`. */
    hurryVariable?: string;
    /** Default {@link RESPAWNER_DEFAULT_HURRY_SECONDS}. */
    hurrySeconds?: number;
    /** Battle variable: no more spawns once it is 1 or more. */
    stopWhenVariable?: string;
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
    /** Ids of its units still in play. */
    unitIds: string[];
    /** World time of the next spawn; null while no wait is running. */
    nextSpawnAt: number | null;
}

const SPAWN_PULSE_COLORS = [0xc4b5fd, 0x7c3aed, 0x2e1065] as const;
const SPAWN_PULSE_SEC = 0.8;
const SPAWN_PULSE_ALPHA = 0.5;
/** Outer radius of the pulse, in radii of the unit that rose. */
const SPAWN_PULSE_RADII = 3;

function maxAliveFor(config: RespawnerDirectorConfig, playerCount: number): number {
    let best: { minPlayers: number; count: number } | undefined;
    for (const entry of config.maxAliveByPlayers ?? []) {
        if (entry.minPlayers <= playerCount && (!best || entry.minPlayers > best.minPlayers)) best = entry;
    }
    return best?.count ?? 1;
}

/** World time `rounds` from `now`: a full delay, or the start of that many rounds after the current one. */
function spawnTimeAfter(now: number, rounds: number, timing: RespawnerTiming): number {
    if (timing === 'delay' || rounds <= 0) return now + rounds * ROUND_DURATION;
    return (Math.floor(now / ROUND_DURATION) + rounds) * ROUND_DURATION;
}

function isInPlay(ctx: DirectorContext, unitId: string): boolean {
    return ctx.engine.getUnit(unitId)?.isAlive() === true || ctx.engine.getExiledUnit(unitId) !== undefined;
}

/** Read the hurry variable: true when it rose since the last read. */
function hurryRose(state: RespawnerDirectorState, ctx: DirectorContext): boolean {
    if (state.hurryVariable === undefined) return false;
    const value = getBattleVariable(ctx.engine, state.hurryVariable);
    const rose = value > state.hurrySeen;
    state.hurrySeen = value;
    return rose;
}

/** World point the next one rises at, or null while its summoner is gone. */
function spawnPoint(state: RespawnerDirectorState, ctx: DirectorContext): { x: number; y: number } | null {
    if (state.summonerCharacterId === undefined) return state.at ? cellCentre(state.at) : null;
    const summoner = ctx.engine.units.find((u) => u.characterId === state.summonerCharacterId && u.isAlive());
    return summoner ? { x: summoner.x, y: summoner.y } : null;
}

function spawnNext(state: RespawnerDirectorState, ctx: DirectorContext, at: { x: number; y: number }): Unit | undefined {
    const { engine } = ctx;
    const { template } = state;
    const stats = resolveEnemySpawnStats(template);
    const healthMultiplier =
        template.teamId === 'enemy' ? enemyHealthMultiplierFor(template.characterId, engine.enemyScalingPlayerCount) : 1;
    const def: SpawnDefinition = {
        ...enemySpawnDefToSpawnDefinition(template),
        hp: Math.round(stats.hp * healthMultiplier),
        speed: stats.speed,
        unitId: undefined,
        placement: { kind: 'nearestOpenTo', ...at },
    };
    const [unit] = spawnUnit(engine, def);
    if (!unit) return undefined;
    engine.addEffect(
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
        if (!config.at && summonerCharacterId === undefined) {
            throw new Error(`respawner ${config.id}: needs \`at\` or \`summonerCharacterId\``);
        }
        return {
            template: structuredClone(config.template),
            ...(config.at ? { at: { col: config.at.col, row: config.at.row } } : {}),
            ...(summonerCharacterId !== undefined ? { summonerCharacterId } : {}),
            delayRounds: config.delayRounds,
            timing,
            maxAlive: maxAliveFor(config, ctx.engine.enemyScalingPlayerCount),
            ...(hurryVariable !== undefined ? { hurryVariable } : {}),
            hurrySeconds: config.hurrySeconds ?? RESPAWNER_DEFAULT_HURRY_SECONDS,
            hurrySeen: hurryVariable !== undefined ? getBattleVariable(ctx.engine, hurryVariable) : 0,
            ...(stopWhenVariable !== undefined ? { stopWhenVariable } : {}),
            unitIds: [],
            nextSpawnAt: spawnTimeAfter(ctx.gameTime, config.firstDelayRounds ?? config.delayRounds, timing),
        };
    },
    tick(state, ctx) {
        if (state.stopWhenVariable !== undefined && getBattleVariable(ctx.engine, state.stopWhenVariable) >= 1) {
            return 'finished';
        }
        const hurry = hurryRose(state, ctx);
        state.unitIds = state.unitIds.filter((id) => isInPlay(ctx, id));
        if (state.unitIds.length >= state.maxAlive) {
            state.nextSpawnAt = null;
            return;
        }
        state.nextSpawnAt ??= spawnTimeAfter(ctx.gameTime, state.delayRounds, state.timing);
        if (hurry) state.nextSpawnAt = Math.min(state.nextSpawnAt, ctx.gameTime + state.hurrySeconds);
        if (ctx.gameTime < state.nextSpawnAt) return;
        const at = spawnPoint(state, ctx);
        if (!at) return;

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
        unitIds: [...((d.unitIds as string[] | undefined) ?? [])],
        nextSpawnAt: typeof d.nextSpawnAt === 'number' ? d.nextSpawnAt : null,
    }),
});
