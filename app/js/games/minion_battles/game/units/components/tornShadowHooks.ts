/**
 * `tornShadow` component hooks (rules in `tornShadow.ts`): once per tick, fly, drift, be bitten, call hunters, and let
 * the shadow be won back.
 *
 * All on world time. A story pause stops units but not the world clock, so there the shadow's times move along with it.
 */

import { CELL_SIZE } from '../../../terrain/TerrainGrid';
import { areAllies } from '../../teams';
import { driftShadow } from '../../tornShadows/tornShadowLanding';
import { biteTornShadow, bringShadowHome, endShadowlessOnRise, keepShadowless, loseShadow } from '../../tornShadows/tornShadowOps';
import { isUnitPastEphemeralTime } from '../ephemeralExpiry';
import { isStillInPlay, spawnScaledEnemy } from '../spawning/spawnScaledEnemy';
import type { Unit } from '../Unit';
import { getUnitDefEntry, type UnitDefId } from '../unit_defs/unitDef';
import {
    isShadowPrey,
    listTornShadows,
    TORN_SHADOW_BITE_REACH_PX,
    tornShadowOf,
    type LooseShadow,
    type TornShadowState,
} from './tornShadow';
import type { UnitComponentContext, UnitComponentHooks } from './unitComponentHooks';

/** Slack for times and shares built up from many small steps. */
const EPSILON = 1e-6;
/** While nobody stands beside it, what was won back slips away at this share of the speed. */
const SLIP_SHARE = 0.5;
/** Hunters come from the dark side, up to this far (radians) to either side of it. */
const HAUNT_SPREAD_RAD = 1.2;
/** No room there: turn on, further and further round. */
const HAUNT_TURNS = [0, 0.8, -0.8, 1.6, -1.6, 2.4, -2.4, Math.PI];
const RANDOM_STEPS = 1000;

const distance = (a: { x: number; y: number }, b: { x: number; y: number }): number => Math.hypot(a.x - b.x, a.y - b.y);

/** On its way to where it comes down: fast at first. */
function fly(shadow: Unit, torn: TornShadowState, gameTime: number): void {
    const { flingSec } = torn.settings;
    const share = flingSec > 0 ? Math.min(1, (gameTime - torn.bornAt) / flingSec + EPSILON) : 1;
    const eased = 1 - (1 - share) ** 3;
    shadow.x = torn.from.x + (torn.to.x - torn.from.x) * eased;
    shadow.y = torn.from.y + (torn.to.y - torn.from.y) * eased;
    // It passes over water and low blocks: neither catches it, nor pushes it out.
    shadow.terrainHazard = null;
    shadow.wallStuckTime = 0;
    if (share >= 1) torn.phase = 'guard';
}

function drift(shadow: Unit, torn: TornShadowState, ctx: UnitComponentContext): void {
    const px = torn.settings.driftPxPerSec * ctx.dt;
    const { x, y } = driftShadow(ctx.engine.terrainManager, shadow, torn.drift, px);
    shadow.x = x;
    shadow.y = y;
}

/** Whether `unit` can bite this shadow now. One that is stunned, in a cast or already used up cannot. */
function canBite(unit: Unit, shadow: LooseShadow, gameTime: number): boolean {
    return (
        getUnitDefEntry(unit.characterId as UnitDefId)?.prefersPrey === 'tornShadow' &&
        unit.isAlive() &&
        !unit.isSpawning() &&
        !unit.localFrozen &&
        unit.isFreeToAct() &&
        unit.activeAbilities.length === 0 &&
        !isUnitPastEphemeralTime(unit, gameTime) &&
        isShadowPrey(unit, shadow) &&
        distance(unit, shadow.unit) <= TORN_SHADOW_BITE_REACH_PX
    );
}

/** Every hunter that has got to it bites once. False when that was the end of it. */
function surviveBites(shadow: LooseShadow, ctx: UnitComponentContext): boolean {
    for (const biter of ctx.units.filter((u) => canBite(u, shadow, ctx.gameTime))) {
        biteTornShadow(ctx.engine, shadow.unit, biter);
        if (!tornShadowOf(shadow.unit)) return false;
    }
    return true;
}

/** Open floor from which a hunter can walk to the shadow. */
function isOpenFor(ctx: UnitComponentContext, at: { x: number; y: number }, shadow: Unit): boolean {
    const terrain = ctx.engine.terrainManager;
    if (!terrain) return true;
    const cell = (px: number): number => Math.floor(px / CELL_SIZE);
    return terrain.pathQuery.isReachable('enemy', cell(at.x), cell(at.y), cell(shadow.x), cell(shadow.y));
}

/** One more hunter when it is time, unless too many are about or there is no room for one. */
function haunt(shadow: Unit, torn: TornShadowState, ctx: UnitComponentContext): void {
    if (ctx.gameTime + EPSILON < torn.nextHauntAt) return;
    const { template, everySec, distancePx, maxAlive } = torn.settings.haunt;
    torn.nextHauntAt = ctx.gameTime + everySec;
    torn.hauntIds = torn.hauntIds.filter((id) => isStillInPlay(ctx.engine, id));
    if (torn.hauntIds.length >= maxAlive) return;

    const darkSide = Math.atan2(-torn.drift.y, -torn.drift.x);
    const aside = (ctx.generateRandomInteger(-RANDOM_STEPS, RANDOM_STEPS) / RANDOM_STEPS) * HAUNT_SPREAD_RAD;
    for (const turn of HAUNT_TURNS) {
        const angle = darkSide + aside + turn;
        const at = { x: shadow.x + Math.cos(angle) * distancePx, y: shadow.y + Math.sin(angle) * distancePx };
        if (!isOpenFor(ctx, at, shadow)) continue;
        const hunter = spawnScaledEnemy(ctx.engine, template, at, { maxRadiusTiles: 1 });
        if (hunter) torn.hauntIds.push(hunter.id);
        return;
    }
}

/** Whether somebody who may win it back stands beside it: its owner, or any player of the team while the owner is down. */
function isAttended(shadow: Unit, torn: TornShadowState, ctx: UnitComponentContext): boolean {
    const isBeside = (unit: Unit): boolean =>
        unit.isAlive() && distance(unit, shadow) <= torn.settings.reclaimReachPx;
    if (isStillInPlay(ctx.engine, torn.ownerId)) {
        const owner = ctx.engine.getUnit(torn.ownerId);
        return owner !== undefined && isBeside(owner);
    }
    return ctx.units.some((u) => u.isPlayerControlled() && areAllies(u.teamId, shadow.teamId) && isBeside(u));
}

function winBack(shadow: Unit, torn: TornShadowState, ctx: UnitComponentContext): void {
    if (torn.phase === 'guard') {
        if (ctx.gameTime + EPSILON < torn.readyAt) return;
        torn.phase = 'reclaim';
    }
    const { reclaimSec } = torn.settings;
    const step = reclaimSec > 0 ? ctx.dt / reclaimSec : 1;
    torn.reclaim += isAttended(shadow, torn, ctx) ? step : -step * SLIP_SHARE;
    torn.reclaim = Math.min(1, Math.max(0, torn.reclaim));
    if (torn.reclaim >= 1 - EPSILON) bringShadowHome(ctx.engine, shadow);
}

function tickShadow(shadow: LooseShadow, ctx: UnitComponentContext): void {
    const { unit, state: torn } = shadow;
    keepShadowless(ctx.engine, torn);
    if (torn.phase === 'fling') {
        fly(unit, torn, ctx.gameTime);
        return;
    }
    drift(unit, torn, ctx);
    if (!surviveBites(shadow, ctx)) return;
    haunt(unit, torn, ctx);
    winBack(unit, torn, ctx);
}

export const TORN_SHADOW_HOOKS: UnitComponentHooks = {
    tick(ctx) {
        // A Time Stop: nothing moves and no time passes.
        if (ctx.dt <= 0) return;
        endShadowlessOnRise(ctx.engine, ctx.units);
        for (const shadow of listTornShadows(ctx)) {
            if (ctx.engine.storyPauseActive) {
                shadow.state.bornAt += ctx.dt;
                shadow.state.readyAt += ctx.dt;
                shadow.state.nextHauntAt += ctx.dt;
            } else tickShadow(shadow, ctx);
        }
    },
    /** Whatever else ends it (nothing in the game does so by itself) counts as eaten, or its cut would never be over. */
    onDeath(unit, ctx) {
        loseShadow(ctx.engine, unit);
    },
};
