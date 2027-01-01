/**
 * Wall Traps director: arrow slits in the walls of a map, in volleys that go off on a beat or on a cue.
 *
 * - **Volley:** one or more slits that belong together. All at once, or one after another with `staggerSec`; in the
 *   order they are listed, or with `shuffled` in a new random one each time.
 * - **Warned:** a slit lights up and its line shows on the floor for `arrow.warnSec` (half as long again in real time,
 *   `warningSeconds`), then an arrow flies down that line. It goes straight and stops at the first wall; sealed floor
 *   and shut gates let it through, so `reachTiles` ends a slit that faces one.
 * - **Whoever is there:** the walls do not care who they hit, unless the config says whose they are (`side`): then an
 *   arrow flies past everybody on that side. Otherwise it hits heroes and creatures alike. It is spent on the first
 *   body it hits. Heroes can block or dodge it; it deals `creatureDamage` to everybody no player controls. Nobody
 *   shot it, so nobody gets the credit for it (`NOBODY_UNIT_ID`).
 * - **Beat:** `everySec` from one announcement to the next, for ever. **Cue:** one volley each time the battle variable
 *   rises (a floor plate, a trigger). A cue that comes before the last arrow of its volley is off is dropped.
 * - Runs from the moment `startVariable` is 1 or more (at once without one) until `stopWhenVariable` is; arrows already
 *   announced still fly. All times are world seconds, so a Time Stop holds them.
 * - Drawn by `GameRenderer/renderers/TrapRenderer.ts` from this state alone.
 */

import { CELL_SIZE } from '../../../terrain/TerrainGrid';
import { getBattleVariable } from '../../battleVariables';
import { cellCentre } from '../../boardPieces/boardView';
import type { EngineContext } from '../../EngineContext';
import { ANYONE_HIT_RULE, HOSTILE_HIT_RULE } from '../../hitRule';
import { NOBODY_UNIT_ID, Projectile } from '../../projectiles/Projectile';
import { IRON_BOLT_PROJECTILE_TYPE } from '../../projectiles/projectile_defs/ironBoltDef';
import type { TeamId } from '../../teams';
import { warningSeconds } from '../../warningTime';
import { defineDirectorType, type DirectorContext, type DirectorTickStatus } from '../directorTypes';

export const WALL_TRAPS_DIRECTOR_TYPE = 'wallTraps' as const;

/** Slack for comparing world times built up from many small steps. */
const TIME_EPSILON = 1e-9;

export type SlitFacing = 'north' | 'east' | 'south' | 'west';

/** One cell the way a slit shoots, and that way in radians. */
const FACINGS: Record<SlitFacing, { dc: number; dr: number; angle: number }> = {
    north: { dc: 0, dr: -1, angle: -Math.PI / 2 },
    east: { dc: 1, dr: 0, angle: 0 },
    south: { dc: 0, dr: 1, angle: Math.PI / 2 },
    west: { dc: -1, dr: 0, angle: Math.PI },
};

/** An arrow slit: the wall cell it is in (mission-global) and the way it shoots. */
export interface ArrowSlit {
    col: number;
    row: number;
    facing: SlitFacing;
    /** Tiles its arrow flies at most, counted from the slit. Default: to the first wall. */
    reachTiles?: number;
}

export type VolleyCue =
    /** `firstSec`: when the first one is announced, counted from the start. Default 0. */
    | { kind: 'beat'; everySec: number; firstSec?: number }
    /** Goes off each time this battle variable rises. */
    | { kind: 'variable'; variable: string };

export interface WallTrapVolley {
    /** Unique within the director. */
    id: string;
    slits: readonly ArrowSlit[];
    cue: VolleyCue;
    /** World seconds from one slit's announcement to the next one's, in the order of `slits`. Default 0: all at once. */
    staggerSec?: number;
    /** With `staggerSec`: the slits take their turns in a random order, drawn anew each time. */
    shuffled?: boolean;
}

export interface WallTrapArrow {
    /** Whose picture and name a hit shows. */
    abilityId: string;
    damage: number;
    /** To units no player controls. Default `damage`. */
    creatureDamage?: number;
    /** World px a second. */
    speed: number;
    radius: number;
    /** Turn based warning; see `warningSeconds`. */
    warnSec: number;
}

export interface WallTrapsDirectorConfig {
    type: typeof WALL_TRAPS_DIRECTOR_TYPE;
    id: string;
    arrow: WallTrapArrow;
    volleys: readonly WallTrapVolley[];
    /** Whose slits these are: their arrows hurt only the enemies of that team. Default: nobody's, they hit everyone. */
    side?: TeamId;
    startVariable?: string;
    stopWhenVariable?: string;
}

/** An arrow that has been announced and has not been shot yet. World px and world time. */
export interface WallTrapShot {
    volleyId: string;
    /** The mouth of the slit, on the edge of its wall cell. */
    x: number;
    y: number;
    /** Radians, the way it flies. */
    angle: number;
    /** How far it will fly if it meets nobody. */
    length: number;
    announcedAt: number;
    firesAt: number;
}

export interface WallTrapsState {
    config: WallTrapsDirectorConfig;
    shots: WallTrapShot[];
    /** Slits of volleys under way whose turn has not come (`staggerSec`): index in `slits`, and when it is announced. */
    waiting: { volleyId: string; slit: number; at: number }[];
    /** World time it started, or null while `startVariable` holds it. */
    startedAt: number | null;
    /** By volley id. `nextAt`: when a beat is announced next. `cueSeen`: its variable when last read, so only a rise counts. */
    volleys: Record<string, { nextAt: number; cueSeen: number }>;
}

const isSet = (engine: EngineContext, variable: string | undefined): boolean =>
    variable !== undefined && getBattleVariable(engine, variable) >= 1;

// --- When -----------------------------------------------------------------------

function begin(state: WallTrapsState, now: number): void {
    state.startedAt = now;
    for (const { id, cue } of state.config.volleys) {
        if (cue.kind === 'beat') state.volleys[id]!.nextAt = now + (cue.firstSec ?? 0);
    }
}

/** Read every cue variable, also while nothing may go off. Returns the volleys whose variable has risen. */
function readCues(state: WallTrapsState, engine: EngineContext): Set<string> {
    const risen = new Set<string>();
    for (const { id, cue } of state.config.volleys) {
        if (cue.kind !== 'variable') continue;
        const volley = state.volleys[id]!;
        const value = getBattleVariable(engine, cue.variable);
        if (value > volley.cueSeen) risen.add(id);
        volley.cueSeen = value;
    }
    return risen;
}

const isUnderWay = ({ shots, waiting }: WallTrapsState, id: string): boolean =>
    waiting.some((w) => w.volleyId === id) || shots.some((s) => s.volleyId === id);

/** Is it time for this volley? For a beat this also sets the next one, on the same beat however late this tick is. */
function isDue(state: WallTrapsState, { id, cue }: WallTrapVolley, risen: Set<string>, now: number): boolean {
    if (cue.kind === 'variable') return risen.has(id) && !isUnderWay(state, id);
    const volley = state.volleys[id]!;
    if (now + TIME_EPSILON < volley.nextAt) return false;
    // A beat that went by altogether is not made up for.
    const missed = Math.max(0, Math.floor((now - volley.nextAt) / cue.everySec));
    volley.nextAt += (missed + 1) * cue.everySec;
    return true;
}

// --- Announcing -------------------------------------------------------------------

/** How far an arrow out of this slit gets: to the first terrain that stops it, or to the end of its reach. */
function flightLength({ terrainManager }: EngineContext, { col, row, facing, reachTiles }: ArrowSlit): number {
    if (!terrainManager) return (reachTiles ?? 0) * CELL_SIZE;
    const { dc, dr } = FACINGS[facing];
    const reach = reachTiles ?? Infinity;
    let open = 0;
    while (open < reach) {
        const { x, y } = cellCentre({ col: col + dc * (open + 1), row: row + dr * (open + 1) });
        // Everything off the map stops it too.
        if (terrainManager.isProjectileObstructedAt(x, y)) break;
        open++;
    }
    return Math.min(open, reach) * CELL_SIZE;
}

function announce(state: WallTrapsState, volleyId: string, slit: ArrowSlit, { engine, gameTime }: DirectorContext): void {
    const length = flightLength(engine, slit);
    // Something solid has come to stand right in front of it.
    if (length <= 0) return;
    const { dc, dr, angle } = FACINGS[slit.facing];
    const { x, y } = cellCentre(slit);
    state.shots.push({
        volleyId,
        x: x + (dc * CELL_SIZE) / 2,
        y: y + (dr * CELL_SIZE) / 2,
        angle,
        length,
        announcedAt: gameTime,
        firesAt: gameTime + warningSeconds(engine, state.config.arrow.warnSec),
    });
}

/** Draw span (2^30): the high bits of the engine's generator are well mixed, the low ones cycle with a short period. */
const RNG_SPAN = 0x40000000;

/** The turns a volley's slits take: their indexes, as listed or shuffled. */
function slitOrder({ slits, shuffled }: WallTrapVolley, engine: EngineContext): number[] {
    const order = slits.map((_, i) => i);
    if (!shuffled) return order;
    for (let i = order.length - 1; i > 0; i--) {
        const j = Math.floor((engine.generateRandomInteger(0, RNG_SPAN - 1) / RNG_SPAN) * (i + 1));
        [order[i], order[j]] = [order[j]!, order[i]!];
    }
    return order;
}

function announceWaiting(state: WallTrapsState, ctx: DirectorContext): void {
    const isTurn = ({ at }: { at: number }): boolean => ctx.gameTime + TIME_EPSILON >= at;
    const turns = state.waiting.filter(isTurn);
    if (turns.length === 0) return;
    state.waiting = state.waiting.filter((w) => !isTurn(w));
    for (const { volleyId, slit } of turns) {
        const volley = state.config.volleys.find((v) => v.id === volleyId)!;
        announce(state, volleyId, volley.slits[slit]!, ctx);
    }
}

// --- Shooting ---------------------------------------------------------------------

function shoot({ arrow, side }: WallTrapsDirectorConfig, shot: WallTrapShot, engine: EngineContext): void {
    const bolt = new Projectile({
        x: shot.x,
        y: shot.y,
        velocityX: Math.cos(shot.angle) * arrow.speed,
        velocityY: Math.sin(shot.angle) * arrow.speed,
        damage: arrow.damage,
        ...(arrow.creatureDamage !== undefined ? { creatureDamage: arrow.creatureDamage } : {}),
        // Nobody's arrow is an enemy's to whatever stops or shows those. Whom it hits is up to the rule alone.
        sourceTeamId: side ?? 'enemy',
        hitRule: side ? HOSTILE_HIT_RULE : ANYONE_HIT_RULE,
        sourceUnitId: NOBODY_UNIT_ID,
        sourceAbilityId: arrow.abilityId,
        maxDistance: shot.length,
        projectileType: IRON_BOLT_PROJECTILE_TYPE,
        // A wall that has come up since it was announced is cover.
        modifiers: ['stopsAtWalls'],
    });
    bolt.radius = arrow.radius;
    engine.addProjectile(bolt);
}

function shootDue(state: WallTrapsState, { engine, gameTime }: DirectorContext): void {
    const isDueNow = (shot: WallTrapShot): boolean => gameTime + TIME_EPSILON >= shot.firesAt;
    const due = state.shots.filter(isDueNow);
    if (due.length === 0) return;
    state.shots = state.shots.filter((shot) => !isDueNow(shot));
    for (const shot of due) shoot(state.config, shot, engine);
}

// --- The director -------------------------------------------------------------------

function tick(state: WallTrapsState, ctx: DirectorContext): DirectorTickStatus {
    // World time stands still, and so do the walls.
    if (ctx.dt <= 0) return;
    const { engine, gameTime: now } = ctx;
    const { config } = state;
    shootDue(state, ctx);
    const risen = readCues(state, engine);
    if (isSet(engine, config.stopWhenVariable)) {
        state.waiting = [];
        return state.shots.length === 0 ? 'finished' : undefined;
    }
    if (state.startedAt === null) {
        if (!isSet(engine, config.startVariable)) return;
        begin(state, now);
    }
    for (const volley of config.volleys) {
        if (!isDue(state, volley, risen, now)) continue;
        const { id, staggerSec = 0 } = volley;
        slitOrder(volley, engine).forEach((slit, turn) => {
            state.waiting.push({ volleyId: id, slit, at: now + turn * staggerSec });
        });
    }
    announceWaiting(state, ctx);
}

export const WALL_TRAPS_DIRECTOR = defineDirectorType<WallTrapsDirectorConfig, WallTrapsState>({
    id: WALL_TRAPS_DIRECTOR_TYPE,
    create(config, { engine, gameTime }) {
        const state: WallTrapsState = {
            config: structuredClone(config),
            shots: [],
            waiting: [],
            startedAt: null,
            volleys: Object.fromEntries(config.volleys.map(({ id }) => [id, { nextAt: 0, cueSeen: 0 }])),
        };
        // What a cue variable stands at now is no rise.
        readCues(state, engine);
        if (config.startVariable === undefined) begin(state, gameTime);
        return state;
    },
    tick,
    toJSON: (state) => structuredClone(state) as unknown as Record<string, unknown>,
    fromJSON: (data) => structuredClone(data) as unknown as WallTrapsState,
});
