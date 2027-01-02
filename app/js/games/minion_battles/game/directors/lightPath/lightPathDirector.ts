/**
 * Light Path director: one light that moves by itself. It swings from a hook, comes down when a battle variable says so,
 * and rolls from point to point. It owns its light source. Others ask `game/arenas/lightPathView.ts` where it is.
 * World seconds; the warning of the fall is a hazard's (`warningSeconds`: longer in real time).
 *
 * - With `swing.withDark` the hook moves on as the dark edge does.
 * - Its clocks add up the ticks' own world time, so it stands still through a story pause.
 * - It rolls in straight lines and through anything: a leg across a solid tile is a mistake of the mission.
 * - The light is an ordinary one: it shows nothing on pitch dark floor (`game/lighting/pitchDark.ts`). With
 *   `liftsDark` such floor is lit under it until it has arrived, and dark again behind it.
 * - With `shatters` it waits at its last point until it is broken. Then it is gone, and so is all it did.
 * - With `sparks` every blow it takes sends sparks to the next place on a list. What they do there is up to the mission.
 */

import { tryDamageOrBlock } from '../../../abilities/blockingHelpers';
import { filterCombatHitTargets } from '../../../abilities/combatTargetFilter';
import { cellsUnderShape } from '../../../abilities/darkenFloor';
import { strikeShapesTouch } from '../../../abilities/strikeShapes';
import { CELL_SIZE } from '../../../terrain/TerrainGrid';
import { getBattleVariable, setBattleVariable } from '../../battleVariables';
import { sparkFlight } from '../../effects/sparkFlight';
import type { EngineContext } from '../../EngineContext';
import type { LightType } from '../../lighting/lightTypes';
import { LightSource } from '../../lightSources/LightSource';
import type { Unit } from '../../units/Unit';
import { applyHeal } from '../../units/unitHeal';
import { warningSeconds } from '../../warningTime';
import { defineDirectorType, type DirectorContext } from '../directorTypes';

export const LIGHT_PATH_DIRECTOR_TYPE = 'lightPath' as const;

/** A point in cells; fractions allowed (10.5 is the middle of column 10). */
export interface PathPoint {
    col: number;
    row: number;
}

export interface LightPathDirectorConfig {
    type: typeof LIGHT_PATH_DIRECTOR_TYPE;
    id: string;
    light: { amount: number; radius: number; lightType: LightType };
    /** What `LightPathRenderer` draws. */
    look: 'chandelier';
    /** A figure of eight round the hook, `reachPx` to either side. */
    swing: {
        hook: PathPoint;
        reachPx: { x: number; y: number };
        periodSec: number;
        /**
         * The hook moves on with the dark edge: it sets off as the edge passes `edgeFromPx` (world px on the edge's axis)
         * and is at `to`, swinging `reachPx` wide, when the edge is at `edgeToPx`. It falls inside that swing, so the
         * first leg of `roll` has to be open floor from all of it.
         */
        withDark?: { edgeFromPx: number; edgeToPx: number; to: PathPoint; reachPx: { x: number; y: number } };
    };
    /** Comes down where it is when `whenVariable` rises to 1 or more, and lies there for `waitSec`. */
    fall: {
        whenVariable: string;
        warnSec: number;
        fallSec: number;
        crushRadiusPx: number;
        damage: number;
        abilityId: string;
        waitSec: number;
    };
    /** Then from here to there. `waitSec`: stuck for a while once it gets there. */
    roll: readonly { to: PathPoint; pxPerSec: number; waitSec?: number }[];
    /**
     * Until it has arrived (or with `shatters`, until it is broken), dark that an attack left on the floor does nothing
     * while its full light is over it, and is back once it has moved on (`engine.liftDarkFloor`).
     */
    liftsDark?: boolean;
    /** Heroes this near it walk this much faster (casting does not change). */
    quickens?: { radiusPx: number; speed: number };
    /** Heroes in its full light get this much health back for every so many world seconds they spend there. */
    heals?: { health: number; everySec: number };
    /** Set to 1 when it has landed, and when it has reached the last point. */
    fallenVariable?: string;
    arrivedVariable?: string;
    /** Once it has arrived it goes to pieces when `whenVariable` is 1 or more. Its light goes out, and nothing of it is left. */
    shatters?: { whenVariable: string };
    /**
     * For every count of `countVariable` sparks fly out of it to the next entry of `to` (one flight to each place in it).
     * `landedVariable` rises by one as they arrive, `flySec` later: a trigger can light something there. When it shatters,
     * the sparks for every entry that is left fly out at once.
     */
    sparks?: { countVariable: string; to: readonly (readonly PathPoint[])[]; flySec: number; landedVariable: string };
    /** Small lights over some place, one lit for each count of the variable. Drawn once it has arrived, or is broken. */
    goalPips?: { at: PathPoint; variable: string; of: number };
}

export type LightPathPhase = 'swing' | 'warn' | 'fall' | 'wait' | 'roll' | 'stuck' | 'arrived' | 'shattered';

export interface LightPathState {
    config: LightPathDirectorConfig;
    phase: LightPathPhase;
    /** World seconds spent in this phase. */
    phaseSec: number;
    x: number;
    y: number;
    /** Where its chain hangs from right now. */
    hook: { x: number; y: number };
    /** Index of the leg it is on, while it rolls or is stuck. */
    leg: number;
    /** Where the leg began. */
    from: { x: number; y: number };
    /** How far it has rolled, counted backwards while it heads left. */
    rolledPx: number;
    /** By unit id, the walking speed of everyone it has quickened: before, and while quick. */
    quickened: Record<string, { from: number; to: number }>;
    /** By unit id, the world seconds in its light that have not healed yet. Missing: none. */
    warmedSec?: Record<string, number>;
    /** How many entries of `sparks.to` sparks have left for, and the world seconds until those in the air arrive. Missing: none. */
    sparksSent?: number;
    sparksInAir?: number[];
}

/** Slack for comparing times and distances built up from many small steps. */
const EPSILON = 1e-9;
/** Rounds its light lasts: with `noDecay`, the whole battle at full strength. */
const LIGHT_ROUNDS_TOTAL = 9999;

/** A point of the config in world px. */
export function lightPathPointPx(point: PathPoint): { x: number; y: number } {
    return { x: point.col * CELL_SIZE, y: point.row * CELL_SIZE };
}

/** The hook, and how wide it swings round it, with the dark edge at `edgePx` (null: there is none). */
function swingRound(swing: LightPathDirectorConfig['swing'], edgePx: number | null) {
    const hook = lightPathPointPx(swing.hook);
    const { withDark, reachPx } = swing;
    if (!withDark || edgePx === null) return { hook, reachPx };
    const { edgeFromPx, edgeToPx } = withDark;
    const share = Math.max(0, Math.min(1, (edgePx - edgeFromPx) / (edgeToPx - edgeFromPx)));
    const between = (a: { x: number; y: number }, b: { x: number; y: number }) => ({
        x: a.x + (b.x - a.x) * share,
        y: a.y + (b.y - a.y) * share,
    });
    return { hook: between(hook, lightPathPointPx(withDark.to)), reachPx: between(reachPx, withDark.reachPx) };
}

/** Where it is `seconds` into its swing: a figure of eight round the hook. */
export function lightPathSwingAt(
    swing: LightPathDirectorConfig['swing'],
    seconds: number,
    edgePx: number | null = null,
): { x: number; y: number } {
    const { hook, reachPx } = swingRound(swing, edgePx);
    const a = (seconds / swing.periodSec) * Math.PI * 2;
    return { x: hook.x + Math.sin(a * 2) * reachPx.x, y: hook.y - Math.sin(a) * reachPx.y };
}

function enter(state: LightPathState, phase: LightPathPhase): void {
    state.phase = phase;
    state.phaseSec = 0;
}

/** Set off on leg `index`; with no such leg it is where it was headed. */
function startLeg(state: LightPathState, engine: EngineContext, index: number): void {
    const { roll, arrivedVariable } = state.config;
    if (index >= roll.length) {
        enter(state, 'arrived');
        if (arrivedVariable !== undefined) setBattleVariable(engine, arrivedVariable, 1);
        return;
    }
    state.leg = index;
    state.from = { x: state.x, y: state.y };
    enter(state, 'roll');
}

function rollOn(state: LightPathState, engine: EngineContext, dt: number): void {
    const leg = state.config.roll[state.leg]!;
    const to = lightPathPointPx(leg.to);
    const dx = to.x - state.x;
    const dy = to.y - state.y;
    const left = Math.hypot(dx, dy);
    const step = Math.min(left, leg.pxPerSec * dt);
    state.rolledPx += dx < 0 ? -step : step;
    if (left - step > EPSILON) {
        state.x += (dx / left) * step;
        state.y += (dy / left) * step;
        return;
    }
    state.x = to.x;
    state.y = to.y;
    if (leg.waitSec) enter(state, 'stuck');
    else startLeg(state, engine, state.leg + 1);
}

/** It lands: everyone under it, whoever's side, takes the blow once. It comes from the middle of the circle. */
function land(state: LightPathState, ctx: DirectorContext): void {
    const { engine, gameTime } = ctx;
    const { fall, fallenVariable, id } = state.config;
    const circle = { kind: 'circle' as const, x: state.x, y: state.y, r: fall.crushRadiusPx };
    const under = engine.units.filter((u) => strikeShapesTouch([circle], u));
    for (const unit of filterCombatHitTargets(under, gameTime)) {
        tryDamageOrBlock(unit, {
            engine,
            gameTime,
            eventBus: engine.eventBus,
            attackerX: state.x,
            attackerY: state.y,
            attackerId: id,
            abilityId: fall.abilityId,
            damage: fall.damage,
            attackType: 'melee',
        });
    }
    if (fallenVariable !== undefined) setBattleVariable(engine, fallenVariable, 1);
}

/** One tick of where the body is and what it is doing. */
function moveBody(state: LightPathState, ctx: DirectorContext): void {
    const { engine, dt } = ctx;
    const { swing, fall, roll, shatters } = state.config;
    state.phaseSec += dt;
    const lasted = (seconds: number): boolean => state.phaseSec + EPSILON >= seconds;

    switch (state.phase) {
        case 'swing': {
            const edgePx = engine.getDarkEdge()?.atPx ?? null;
            state.hook = swingRound(swing, edgePx).hook;
            Object.assign(state, lightPathSwingAt(swing, state.phaseSec, edgePx));
            // The floor under it, right now, is where it will come down.
            if (getBattleVariable(engine, fall.whenVariable) >= 1) enter(state, 'warn');
            return;
        }
        case 'warn':
            if (lasted(warningSeconds(engine, fall.warnSec))) enter(state, 'fall');
            return;
        case 'fall':
            if (!lasted(fall.fallSec)) return;
            land(state, ctx);
            enter(state, 'wait');
            return;
        case 'wait':
            if (lasted(fall.waitSec)) startLeg(state, engine, 0);
            return;
        case 'roll':
            rollOn(state, engine, dt);
            return;
        case 'stuck':
            if (lasted(roll[state.leg]!.waitSec ?? 0)) startLeg(state, engine, state.leg + 1);
            return;
        case 'arrived':
            if (shatters && getBattleVariable(engine, shatters.whenVariable) >= 1) enter(state, 'shattered');
            return;
        case 'shattered':
    }
}

/**
 * Keep its light burning where the body is. It belongs to nobody, so no ability can pick it up, and one that an enemy
 * drained is lit again on the next tick. The light grid reads its tile, so it only changes when it crosses into one.
 */
function carryLight(state: LightPathState, engine: EngineContext): void {
    const { id, light } = state.config;
    const lightId = `${id}:light`;
    const { x, y } = state;
    const source = engine.lightSources.find((ls) => ls.id === lightId);
    if (state.phase === 'shattered') {
        if (source) source.active = false;
        return;
    }
    if (source) {
        Object.assign(source, { x, y, active: true, lightAmount: light.amount });
        return;
    }
    engine.addLightSource(
        new LightSource({
            id: lightId,
            x,
            y,
            lightAmount: light.amount,
            radius: light.radius,
            lightType: light.lightType,
            // Whoever draws the body draws the flame.
            visualAlphaScale: 0,
            decay: {
                roundCreated: engine.roundNumber,
                initialLightAmount: light.amount,
                initialRadius: light.radius,
                roundsTotal: LIGHT_ROUNDS_TOTAL,
                noDecay: true,
            },
        }),
    );
}

function liftDark({ config: { id, liftsDark, light, shatters }, phase, x, y }: LightPathState, engine: EngineContext): void {
    if (!liftsDark) return;
    const isOver = phase === 'shattered' || (phase === 'arrived' && !shatters);
    const circle = { kind: 'circle' as const, x, y, r: light.radius * CELL_SIZE };
    engine.liftDarkFloor(id, isOver ? [] : cellsUnderShape(circle));
}

/**
 * Heroes near it walk faster. It changes their walking speed only, never their tempo, so casting is as long as ever.
 * The speed is on the unit and what it was before is here, so both are saved together.
 */
function quickenHeroes(state: LightPathState, engine: EngineContext): void {
    const { quickens } = state.config;
    if (!quickens) return;
    const near = (unit: Unit): boolean =>
        state.phase !== 'shattered' && unit.isAlive() && unit.isPlayerControlled() && Math.hypot(unit.x - state.x, unit.y - state.y) <= quickens.radiusPx;

    for (const [unitId, { from, to }] of Object.entries(state.quickened)) {
        const unit = engine.getUnit(unitId) ?? engine.getCorpses().find((c) => c.unit.id === unitId)?.unit;
        // One who is off the map keeps the entry, and is slowed down when it is back.
        if (!unit || near(unit)) continue;
        // Somebody else may have changed the speed meanwhile: then only the bonus comes off.
        unit.speed = unit.speed === to ? from : unit.speed - (to - from);
        delete state.quickened[unitId];
    }
    for (const unit of engine.units) {
        if (state.quickened[unit.id] || !near(unit)) continue;
        const from = unit.speed;
        unit.speed = from * quickens.speed;
        state.quickened[unit.id] = { from, to: unit.speed };
    }
}

/** Time in the light counts for each hero by itself, and what they have of it is kept while they are out of it. */
function healHeroes(state: LightPathState, { engine, dt }: DirectorContext): void {
    const { heals, light, id } = state.config;
    if (!heals || dt <= 0 || state.phase === 'shattered') return;
    const warmed = (state.warmedSec ??= {});
    for (const unit of engine.units) {
        if (!unit.isAlive() || !unit.isPlayerControlled()) continue;
        if (Math.hypot(unit.x - state.x, unit.y - state.y) > light.radius * CELL_SIZE) continue;
        const sec = (warmed[unit.id] ?? 0) + dt;
        const times = Math.floor((sec + EPSILON) / heals.everySec);
        warmed[unit.id] = Math.max(0, sec - times * heals.everySec);
        if (times > 0) applyHeal(unit, times * heals.health, { eventBus: engine.eventBus, sourceUnitId: id });
    }
}

/** Sparks for every blow since the last tick, and the ones that arrive in this one. */
function sendSparks(state: LightPathState, { engine, dt }: DirectorContext): void {
    const { sparks } = state.config;
    if (!sparks) return;
    const { countVariable, landedVariable, to, flySec } = sparks;
    const inAir = (state.sparksInAir ?? []).map((left) => left - dt);
    const landed = inAir.filter((left) => left <= EPSILON).length;
    if (landed > 0) setBattleVariable(engine, landedVariable, getBattleVariable(engine, landedVariable) + landed);
    state.sparksInAir = inAir.filter((left) => left > EPSILON);

    const due = state.phase === 'shattered' ? to.length : Math.min(to.length, Math.floor(getBattleVariable(engine, countVariable)));
    for (let i = state.sparksSent ?? 0; i < due; i++) {
        to[i]!.forEach((place, j) => engine.addEffect(sparkFlight(state, lightPathPointPx(place), flySec, i * 7 + j)));
        state.sparksInAir.push(flySec);
    }
    state.sparksSent = Math.max(state.sparksSent ?? 0, due);
}

export const LIGHT_PATH_DIRECTOR = defineDirectorType<LightPathDirectorConfig, LightPathState>({
    id: LIGHT_PATH_DIRECTOR_TYPE,
    create(config, ctx) {
        const start = lightPathSwingAt(config.swing, 0);
        const state: LightPathState = {
            config: structuredClone(config),
            phase: 'swing',
            phaseSec: 0,
            x: start.x,
            y: start.y,
            hook: lightPathPointPx(config.swing.hook),
            leg: 0,
            from: { ...start },
            rolledPx: 0,
            quickened: {},
        };
        // Lit before the first tick, so the mission's opening light pass already sees it.
        carryLight(state, ctx.engine);
        return state;
    },
    tick(state, ctx) {
        moveBody(state, ctx);
        carryLight(state, ctx.engine);
        liftDark(state, ctx.engine);
        quickenHeroes(state, ctx.engine);
        healHeroes(state, ctx);
        sendSparks(state, ctx);
    },
    toJSON: (state) => structuredClone(state) as unknown as Record<string, unknown>,
    fromJSON(data) {
        const state = structuredClone(data) as unknown as LightPathState;
        // A battle saved before the hook could move.
        state.hook ??= lightPathPointPx(state.config.swing.hook);
        return state;
    },
});
