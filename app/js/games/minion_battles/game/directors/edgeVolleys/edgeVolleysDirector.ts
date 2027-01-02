/**
 * Edge Volleys director: shots in patterns, and small waves of creatures, out of the dark edge (`engine.getDarkEdge`)
 * each time a battle variable rises (a light has died, a boss calls for it), or on a beat of their own. Every shot is
 * announced by its line first (`warningSeconds`: longer in real time). World seconds.
 *
 * - A rise while `whileVariable` does not hold is dropped, as is one while there is no dark edge.
 * - A beat counts from when `whileVariable` first holds, stops when it no longer does, and then starts over.
 * - While the edge rushes, rises wait until it stands still, and then bring one volley together and the creatures of
 *   every one of them.
 * - An edge that has not come as far as the area yet shoots over its near side.
 * - A shot that would start anywhere but on open floor is left out.
 * - `shatter` comes out of the light the battle's nightfall put out last; without one it shoots nothing.
 * - Nobody shoots the shots: they hit the heroes, can be blocked or dodged, and stop at anything solid. With
 *   `shot.rockHitsToBreak` they wear stone down.
 * - Drawn by `GameRenderer/renderers/EdgeVolleysRenderer.ts` from this state alone.
 */

import type { Point, WorldRect } from '../../../abilities/strikeShapes';
import type { EnemySpawnDef } from '../../../storylines/types';
import { CELL_SIZE } from '../../../terrain/TerrainGrid';
import { findNightfallState } from '../../arenas/nightfallView';
import { getBattleVariable } from '../../battleVariables';
import { cellCentre } from '../../boardPieces/boardView';
import type { EngineContext } from '../../EngineContext';
import type { DarkEdge } from '../../lighting/pitchDark';
import { NOBODY_UNIT_ID, Projectile } from '../../projectiles/Projectile';
import { DARK_SHARD_PROJECTILE_TYPE } from '../../projectiles/projectile_defs/darkShardDef';
import { countForParty, spawnScaledEnemy, type CountByPlayers } from '../../units/spawning/spawnScaledEnemy';
import { warningSeconds } from '../../warningTime';
import { defineDirectorType, type DirectorContext } from '../directorTypes';
import type { CellArea } from '../gate/gateDirector';
import { planEdgeVolley, shatterAim, type EdgeVolleyPatternId } from './edgeVolleyPatterns';

export const EDGE_VOLLEYS_DIRECTOR_TYPE = 'edgeVolleys' as const;

/** Slack for comparing world times built up from many small steps. */
const TIME_EPSILON = 1e-9;
/** How finely a shot's way is looked along for the first thing that stops it. */
const FLIGHT_STEP_PX = 4;
/** A shot flies this much further than its line, or it would end just short of the wall instead of hitting it. */
const INTO_WALL_PX = 2 * FLIGHT_STEP_PX;
/** How finely, and how often at most, `shatter` steps out of the wall its light hangs in. */
const OUT_OF_WALL = { stepPx: 10, steps: 12 };

/** What sets a cue off: each rise of a battle variable, or a beat (the first one `firstSec` after it starts, default at once). */
export type EdgeVolleySignal =
    | { variable: string; beat?: undefined }
    | { beat: { everySec: number; firstSec?: number }; variable?: undefined };

export type EdgeVolleyCue = EdgeVolleySignal & {
    /** Only while this variable has exactly this value (say, the room the fight is in), or is in this range, ends included. */
    whileVariable?: { name: string; is: number } | { name: string; from: number; to: number };
    /** The floor its shots and creatures belong to (mission-global cells). */
    area: CellArea;
    /** Taken in turn. */
    patterns?: readonly EdgeVolleyPatternId[];
    /** Every `every`th cue also lets creatures out, just ahead of the edge. */
    wave?: { every: number; template: EnemySpawnDef; count: CountByPlayers };
};

export interface EdgeVolleysDirectorConfig {
    type: typeof EDGE_VOLLEYS_DIRECTOR_TYPE;
    id: string;
    cues: readonly EdgeVolleyCue[];
    /** `rockHitsToBreak`: stone they hit breaks after this many of them. Omit for shots that leave it alone. */
    shot: { abilityId: string; damage: number; speed: number; radius: number; warnSec: number; rockHitsToBreak?: number };
}

/** A shot that has been planned and has not flown yet. World px and world time. */
export interface EdgeVolleyShot {
    x: number;
    y: number;
    angle: number;
    /** How far it flies if it meets nobody. */
    length: number;
    /** Its line shows from then. */
    warnsAt: number;
    firesAt: number;
}

export interface EdgeVolleysState {
    config: EdgeVolleysDirectorConfig;
    /**
     * Per cue: the variable's value when last read, how many rises or beats have been played, and how many wait for a
     * rush to end. `nextAt`: world time of the next beat, while one is counting.
     */
    cues: { seen: number; played: number; waiting: number; nextAt?: number }[];
    /** Announced shots, until they fly. */
    shots: EdgeVolleyShot[];
}

const worldRect = ({ col, row, cols, rows }: CellArea): WorldRect => ({
    x: col * CELL_SIZE,
    y: row * CELL_SIZE,
    w: cols * CELL_SIZE,
    h: rows * CELL_SIZE,
});

const isOpenFloor = ({ terrainManager }: EngineContext, { x, y }: Point): boolean =>
    terrainManager?.isPassable(x, y) ?? true;

// --- Planning --------------------------------------------------------------------

/** The light the dark put out last, moved out of its wall towards where `shatter` is aimed. */
function deadLightSpot(engine: EngineContext, area: WorldRect, edge: DarkEdge): Point | undefined {
    const dead = findNightfallState(engine)?.dead;
    const cell = dead?.[dead.length - 1];
    if (!cell) return undefined;
    const light = cellCentre(cell);
    const aim = shatterAim(area, edge, light);
    const angle = Math.atan2(aim.y - light.y, aim.x - light.x);
    let at = light;
    for (let i = 0; i < OUT_OF_WALL.steps && !isOpenFloor(engine, at); i++) {
        at = { x: at.x + Math.cos(angle) * OUT_OF_WALL.stepPx, y: at.y + Math.sin(angle) * OUT_OF_WALL.stepPx };
    }
    return at;
}

/** To the first thing that stops a shot, or `most`. */
function flightLength({ terrainManager }: EngineContext, from: Point, angle: number, most: number): number {
    if (!terrainManager) return most;
    const dx = Math.cos(angle);
    const dy = Math.sin(angle);
    let length = 0;
    while (length < most) {
        const next = Math.min(most, length + FLIGHT_STEP_PX);
        if (terrainManager.isProjectileObstructedAt(from.x + dx * next, from.y + dy * next)) break;
        length = next;
    }
    return length;
}

function announceVolley(
    state: EdgeVolleysState,
    pattern: EdgeVolleyPatternId,
    turn: number,
    area: WorldRect,
    edge: DarkEdge,
    { engine, gameTime }: DirectorContext,
): void {
    const lightAt = pattern === 'shatter' ? deadLightSpot(engine, area, edge) : undefined;
    const warning = warningSeconds(engine, state.config.shot.warnSec);
    const from: DarkEdge = { ...edge, atPx: Math.max(edge.atPx, edge.axis === 'y' ? area.y : area.x) };
    const most = Math.hypot(area.w, area.h);
    for (const { x, y, angle, delaySec } of planEdgeVolley(pattern, area, from, { lightAt, turn })) {
        if (!isOpenFloor(engine, { x, y })) continue;
        const length = flightLength(engine, { x, y }, angle, most);
        if (length <= 0) continue;
        const warnsAt = gameTime + delaySec;
        state.shots.push({ x, y, angle, length, warnsAt, firesAt: warnsAt + warning });
    }
}

/** Creatures just ahead of the edge, spread evenly over the area: as many as `waves` of them. */
function letOut(
    { template, count }: NonNullable<EdgeVolleyCue['wave']>,
    waves: number,
    area: WorldRect,
    edge: DarkEdge,
    engine: EngineContext,
): void {
    const onY = edge.axis === 'y';
    const alongStart = onY ? area.y : area.x;
    const alongEnd = alongStart + (onY ? area.h : area.w);
    const along = Math.min(alongEnd - CELL_SIZE / 2, Math.max(alongStart + CELL_SIZE / 2, edge.atPx + CELL_SIZE));
    const many = waves * (countForParty(count, engine.enemyScalingPlayerCount) ?? 0);
    for (let i = 0; i < many; i++) {
        const share = (i + 0.5) / many;
        const at = onY ? { x: area.x + area.w * share, y: along } : { x: along, y: area.y + area.h * share };
        spawnScaledEnemy(engine, template, at);
    }
}

function isCueOn({ whileVariable }: EdgeVolleyCue, engine: EngineContext): boolean {
    if (!whileVariable) return true;
    const value = getBattleVariable(engine, whileVariable.name);
    return 'is' in whileVariable ? value === whileVariable.is : value >= whileVariable.from && value <= whileVariable.to;
}

/** Rises or beats of this cue since the last tick, while it `isOn`. What comes while it is off is dropped. */
function newSignals(cue: EdgeVolleyCue, record: EdgeVolleysState['cues'][number], isOn: boolean, { engine, gameTime }: DirectorContext): number {
    if (cue.beat) {
        if (!isOn) {
            delete record.nextAt;
            return 0;
        }
        record.nextAt ??= gameTime + (cue.beat.firstSec ?? 0);
        if (gameTime + TIME_EPSILON < record.nextAt) return 0;
        record.nextAt += cue.beat.everySec;
        return 1;
    }
    const value = getBattleVariable(engine, cue.variable);
    const rises = value - record.seen;
    record.seen = value;
    return isOn ? Math.max(0, rises) : 0;
}

/** Play all the rises and beats of a cue that wait. */
function playCue(state: EdgeVolleysState, index: number, ctx: DirectorContext): void {
    const cue = state.config.cues[index]!;
    const record = state.cues[index]!;
    const rises = record.waiting;
    record.waiting = 0;
    const edge = ctx.engine.getDarkEdge();
    if (!edge) return;
    const area = worldRect(cue.area);
    const patterns = cue.patterns ?? [];
    if (patterns.length > 0) {
        // The turn counts the uses of one pattern, so a leaning one changes sides even when others come in between.
        const pattern = patterns[record.played % patterns.length]!;
        announceVolley(state, pattern, Math.floor(record.played / patterns.length), area, edge, ctx);
    }
    const wavesBy = (played: number): number => (cue.wave ? Math.floor(played / cue.wave.every) : 0);
    const waves = wavesBy(record.played + rises) - wavesBy(record.played);
    record.played += rises;
    if (cue.wave && waves > 0) letOut(cue.wave, waves, area, edge, ctx.engine);
}

// --- Shooting ---------------------------------------------------------------------

function shoot({ shot }: EdgeVolleysDirectorConfig, at: EdgeVolleyShot, engine: EngineContext): void {
    const projectile = new Projectile({
        x: at.x,
        y: at.y,
        velocityX: Math.cos(at.angle) * shot.speed,
        velocityY: Math.sin(at.angle) * shot.speed,
        damage: shot.damage,
        sourceTeamId: 'enemy',
        sourceUnitId: NOBODY_UNIT_ID,
        sourceAbilityId: shot.abilityId,
        maxDistance: at.length + INTO_WALL_PX,
        projectileType: DARK_SHARD_PROJECTILE_TYPE,
        // A wall that has come up since it was announced is cover.
        modifiers: ['stopsAtWalls'],
        rockHitsToBreak: shot.rockHitsToBreak,
    });
    projectile.radius = shot.radius;
    engine.addProjectile(projectile);
}

function shootDue(state: EdgeVolleysState, { engine, gameTime }: DirectorContext): void {
    const isDue = (shot: EdgeVolleyShot): boolean => gameTime + TIME_EPSILON >= shot.firesAt;
    const due = state.shots.filter(isDue);
    if (due.length === 0) return;
    state.shots = state.shots.filter((shot) => !isDue(shot));
    for (const shot of due) shoot(state.config, shot, engine);
}

// --- The director -------------------------------------------------------------------

export const EDGE_VOLLEYS_DIRECTOR = defineDirectorType<EdgeVolleysDirectorConfig, EdgeVolleysState>({
    id: EDGE_VOLLEYS_DIRECTOR_TYPE,
    create: (config, { engine }) => ({
        config: structuredClone(config),
        // What a variable stands at now is no rise.
        cues: config.cues.map(({ variable }) => ({ seen: variable === undefined ? 0 : getBattleVariable(engine, variable), played: 0, waiting: 0 })),
        shots: [],
    }),
    tick(state, ctx) {
        // World time stands still, and so does the dark.
        if (ctx.dt <= 0) return;
        shootDue(state, ctx);
        const rushing = findNightfallState(ctx.engine)?.rush != null;
        state.config.cues.forEach((cue, index) => {
            const record = state.cues[index]!;
            record.waiting += newSignals(cue, record, isCueOn(cue, ctx.engine), ctx);
            if (record.waiting > 0 && !rushing) playCue(state, index, ctx);
        });
    },
    toJSON: (state) => structuredClone(state) as unknown as Record<string, unknown>,
    fromJSON: (data) => structuredClone(data) as unknown as EdgeVolleysState,
});
