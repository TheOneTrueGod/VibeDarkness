/**
 * `reflection` component hooks (rules in `reflection.ts`). `tick` runs once per simulation tick in the nest phase, after
 * the tick's hits have landed: it spawns the double, trades places after a hit, glides the double to its mirrored spot
 * and has it join the owner's new casts.
 */

import type { EngineContext } from '../../EngineContext';
import type { TerrainManager } from '../../../terrain/TerrainManager';
import type { Unit } from '../Unit';
import type { ResolvedTarget } from '../../types';
import type { UnitComponentHooks } from './unitComponentHooks';
import { CELL_SIZE } from '../../../terrain/TerrainGrid';
import { getNavProfileForUnit } from '../../../pathfinding/navProfile';
import { swapUnitPositions } from '../../../abilities/CastBehaviours/SwapPlacesBehaviour';
import { getAbility } from '../../../abilities/AbilityRegistry';
import { grantAbilityUses } from '../../../abilities/abilityUses';
import { Effect } from '../../effects/Effect';
import type { PulseEffectData } from '../../effect_defs/aoeEffects';
import { nearestPassablePoint } from '../../geometry/nearestPassablePoint';
import { areEnemies } from '../../teams';
import { getActorTempo } from '../../time/actorClock';
import { spawnUnit } from '../spawning/spawnUnit';
import { executeUnitAbility } from '../unitAbilityLifecycle';
import { getUnitDefEntry, type UnitDefId } from '../unit_defs/unitDef';
import { peekReflectionState, reflectionOptionsOf, type ReflectionOptions, type ReflectionState } from './reflection';

/** The double glides at most this many times as fast as its owner walks. */
export const REFLECTION_SPEED_FACTOR = 1.5;

/** Spacing (px) of the walkable-ground samples between a mirror centre and the mirrored spot. */
const WALKABLE_SAMPLE_PX = CELL_SIZE / 4;

interface Point {
    x: number;
    y: number;
}

function nearestEnemy(unit: Unit, units: readonly Unit[]): Unit | undefined {
    let best: Unit | undefined;
    let bestDist = Infinity;
    for (const u of units) {
        if (!u.isAlive() || u.isUntargetable() || !areEnemies(unit.teamId, u.teamId)) continue;
        const d = Math.hypot(u.x - unit.x, u.y - unit.y);
        if (d < bestDist) {
            best = u;
            bestDist = d;
        }
    }
    return best;
}

/** The last walkable point on the way from `from` to `to`, so the result is never on the far side of a wall. */
function walkableToward(terrain: TerrainManager | null, from: Point, to: Point): Point {
    if (!terrain) return to;
    let last: Point = nearestPassablePoint(terrain, from.x, from.y);
    const steps = Math.max(1, Math.ceil(Math.hypot(to.x - from.x, to.y - from.y) / WALKABLE_SAMPLE_PX));
    for (let i = 1; i <= steps; i++) {
        const p = { x: from.x + ((to.x - from.x) * i) / steps, y: from.y + ((to.y - from.y) * i) / steps };
        if (!terrain.isPassable(p.x, p.y)) break;
        last = p;
    }
    return last;
}

/** A spot `offsetTiles` to the owner's side: whichever side has more room, the right one on a tie. */
function besideOwner(unit: Unit, options: ReflectionOptions, terrain: TerrainManager | null): Point {
    const offset = options.offsetTiles * CELL_SIZE;
    const right = walkableToward(terrain, unit, { x: unit.x + offset, y: unit.y });
    const left = walkableToward(terrain, unit, { x: unit.x - offset, y: unit.y });
    return Math.abs(left.x - unit.x) > Math.abs(right.x - unit.x) ? left : right;
}

/** Where the double wants to be: the owner's position mirrored through its nearest enemy, on walkable ground. */
export function reflectionGoal(unit: Unit, options: ReflectionOptions, engine: Pick<EngineContext, 'units' | 'terrainManager'>): Point {
    const terrain = engine.terrainManager ?? null;
    const enemy = nearestEnemy(unit, engine.units);
    if (!enemy) return besideOwner(unit, options, terrain);
    return walkableToward(terrain, enemy, { x: 2 * enemy.x - unit.x, y: 2 * enemy.y - unit.y });
}

/** Glide up to `maxDistance` towards `goal`, walking round anything in the way. */
function glideToward(double: Unit, goal: Point, maxDistance: number, terrain: TerrainManager | null): void {
    if (maxDistance <= 0) return;
    let next = goal;
    if (terrain) {
        const profile = getNavProfileForUnit(double);
        if (!terrain.pathQuery.hasLineOfWalk(profile, double.x, double.y, goal.x, goal.y)) {
            const path = terrain.pathQuery.findPath(
                double.x,
                double.y,
                Math.floor(goal.x / CELL_SIZE),
                Math.floor(goal.y / CELL_SIZE),
                profile,
                0,
            );
            const cell = path?.[0];
            if (!cell) return;
            next = { x: (cell.col + 0.5) * CELL_SIZE, y: (cell.row + 0.5) * CELL_SIZE };
        }
    }
    double.moveUnit(next.x, next.y, maxDistance);
}

function spawnDouble(unit: Unit, options: ReflectionOptions, engine: EngineContext): Unit | undefined {
    const at = besideOwner(unit, options, engine.terrainManager ?? null);
    const [double] = spawnUnit(
        engine,
        {
            characterId: options.reflectionCharacterId,
            name: getUnitDefEntry(options.reflectionCharacterId as UnitDefId)?.displayName,
            teamId: unit.teamId,
            abilities: [],
            // It never acts on its own: this component moves it and starts its casts.
            unitAITreeId: 'boundFixture',
            placement: { kind: 'fixedWorld', x: at.x, y: at.y },
        },
        'abilitySpawn',
    );
    // Rise together with an owner that is still rising.
    if (double) double.spawnTimer = unit.spawnTimer;
    return double;
}

function tradePlaces(unit: Unit, double: Unit, options: ReflectionOptions, engine: EngineContext): void {
    // The ground under the double can change (rock rising); never drop the owner into it.
    if (engine.terrainManager && !engine.terrainManager.isPassable(double.x, double.y)) return;
    swapUnitPositions(unit, double);
    const effectData: PulseEffectData = options.pulseColors ? { colors: [...options.pulseColors] } : {};
    for (const { x, y } of [unit, double]) {
        engine.addEffect(new Effect({ x, y, duration: 0.45, effectType: 'Pulse', effectData: { ...effectData } }));
    }
}

function copyTarget(target: ResolvedTarget): ResolvedTarget {
    return { ...target, ...(target.position ? { position: { ...target.position } } : {}) };
}

/** Start every cast the owner began since the last tick on the double too. */
function joinCasts(unit: Unit, double: Unit, state: ReflectionState, engine: EngineContext): void {
    const seen = state.lastCastTick ?? -1;
    let newest = seen;
    for (const active of [...unit.activeAbilities]) {
        if (active.castTick === undefined || active.castTick <= seen) continue;
        newest = Math.max(newest, active.castTick);
        const ability = getAbility(active.abilityId);
        if (!ability) continue;
        grantAbilityUses(double, ability.id, 1);
        executeUnitAbility(double, ability, active.targets.map(copyTarget), engine, active.abilityMode);
    }
    if (newest > seen) state.lastCastTick = newest;
}

function tickUnit(unit: Unit, state: ReflectionState, options: ReflectionOptions, engine: EngineContext, dt: number): void {
    const wasHit = unit.hp < (state.lastHp ?? unit.maxHp);
    state.lastHp = unit.hp;

    if (state.unitId === null) state.unitId = spawnDouble(unit, options, engine)?.id ?? null;
    const double = state.unitId !== null ? engine.getUnit(state.unitId) : undefined;
    if (!double?.isAlive()) return;

    if (wasHit) tradePlaces(unit, double, options, engine);
    if (!unit.isSpawning()) {
        const maxDistance = unit.speed * REFLECTION_SPEED_FACTOR * dt * getActorTempo(unit);
        glideToward(double, reflectionGoal(unit, options, engine), maxDistance, engine.terrainManager ?? null);
    }
    joinCasts(unit, double, state, engine);
}

export const REFLECTION_HOOKS: UnitComponentHooks = {
    tick(ctx) {
        for (const unit of [...ctx.units]) {
            const state = peekReflectionState(unit);
            const options = state ? reflectionOptionsOf(unit) : undefined;
            if (!state || !options || !unit.isAlive()) continue;
            tickUnit(unit, state, options, ctx.engine, ctx.dt);
        }
    },
    onDeath(unit, ctx) {
        const id = peekReflectionState(unit)?.unitId;
        const double = id ? ctx.engine.getUnit(id) : undefined;
        // By id: its `boundFixture` tree would keep it for as long as any other owner of this kind lives.
        if (double?.isAlive()) double.ephemeralDespawnAtGameTime = ctx.gameTime;
    },
};
