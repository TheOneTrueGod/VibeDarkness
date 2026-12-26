import type { Unit } from './Unit';
import type { EngineContext } from '../EngineContext';
import { CELL_SIZE } from '../../terrain/TerrainGrid';
import type { TerrainManager } from '../../terrain/TerrainManager';
import { findNearestPassableCell } from '../forceMove';
import {
    applySlingshotLaunch,
    computeSlingshotDirection,
    CONTROLLED_SLINGSHOT_AIR_TIME,
    CONTROLLED_SLINGSHOT_SLIDE_TIME,
    GENERIC_SLINGSHOT_MAGNITUDE,
    GENERIC_SLINGSHOT_AIR_TIME,
    GENERIC_SLINGSHOT_SLIDE_TIME,
    snapToCardinal,
} from './slingshotHelpers';
import { CONTROLLED_SLINGSHOT } from '../gameConstants';
import { interruptUnitAbilities } from './unitAbilityLifecycle';
import { getUnitEffectiveSpeed, isEntombedProtectionActive, isUnitImmuneToTerrainHazards } from './unitAbilityQueries';
import { hasUnitTag, UnitTag } from './unitTag';
import { isUnitBurrowing } from './components/burrowingNow';

/**
 * Wall recovery lets go of the unit. `controlled` is shared with burrows, and this runs every tick for every unit on
 * open ground, so a burrow in progress keeps its hold: only the burrow itself ends it.
 */
function releaseWallControl(unit: Unit): void {
    if (isUnitBurrowing(unit)) return;
    unit.controlled = false;
    unit.controlledUntilTime = null;
}

/**
 * Structures (e.g. nests) cannot be pushed out of a wall. When rock
 * rises on a structure's tile it shatters instead: the rock becomes rubble (via `destroyRock`, which
 * emits the usual stone-damaged transition) and the structure takes its def-level
 * `terrainCrushDamage` once. Non-rock impassable terrain (map walls) is left alone and deals no
 * damage. Returns true when the unit is a structure (the slingshot path never runs for it).
 */
export function resolveStructureInTerrain(unit: Unit, engine: EngineContext): boolean {
    if (!hasUnitTag(unit, UnitTag.Structure)) return false;
    const tm = engine.terrainManager;
    if (!tm) return true;
    const col = Math.floor(unit.x / CELL_SIZE);
    const row = Math.floor(unit.y / CELL_SIZE);
    if (tm.destroyRock(col, row, unit.id)) {
        // Flat one-time crush damage; return value unused.
        unit.takeDamage(unit.terrainCrushDamage, null, engine.eventBus, { source: { kind: 'hazard' } });
    }
    unit.wallStuckTime = 0;
    unit.wallEntryPoint = { x: unit.x, y: unit.y };
    unit.controlledSlingshotDir = null;
    releaseWallControl(unit);
    return true;
}

/** Seconds a unit must spend in a wall before being snapped to the nearest passable cell. */
export const WALL_SNAP_DELAY = 0.1;

/**
 * If the unit is inside an impassable tile, nudge it toward the nearest passable cell each tick.
 * After WALL_SNAP_DELAY seconds of continuous wall contact, fire a slingshot launch (unless an
 * Entombed ability is in a non-Cooldown phase or the unit is in a juggernaut window, in which case
 * suppression holds).
 */
export function tickWallUnstick(unit: Unit, dt: number, engine: EngineContext): void {
    const gameTime = engine.gameTime;

    if (engine.terrainManager!.isPassable(unit.x, unit.y)) {
        unit.wallEntryPoint = { x: unit.x, y: unit.y };
        unit.wallStuckTime = 0;
        unit.controlledSlingshotDir = null;
        releaseWallControl(unit);
        return;
    }

    // Structures shatter the rock instead of being ejected (they are immune to forced movement).
    if (resolveStructureInTerrain(unit, engine)) return;

    unit.wallStuckTime += dt;

    // Suppress while any Entombed ability is still in an active (non-Cooldown) phase, or while the
    // unit ignores terrain hazards (juggernaut): no ejection, no bounce damage, no interrupt.
    if (isEntombedProtectionActive(unit, engine) || isUnitImmuneToTerrainHazards(unit, gameTime)) {
        unit.wallStuckTime = 0;
        releaseWallControl(unit);
        return;
    }

    if (CONTROLLED_SLINGSHOT) {
        if (!unit.controlled) {
            unit.controlled = true;
            // Interrupt through the shared pipeline (ON_CAST_END + behaviour cleanup + interrupt policy).
            // Default policy keeps Cooldown/CoopCooldown casts, which coexist with the slingshot
            // (e.g. an Entombed Throw Rock finishing its cooldown while the unit bounces out).
            interruptUnitAbilities(unit, engine);
        }
        tickControlledSlingshot(unit, engine);
        return;
    }

    const col = Math.floor(unit.x / CELL_SIZE);
    const row = Math.floor(unit.y / CELL_SIZE);
    const nearest = findNearestPassableCell(engine.terrainManager!, col, row);
    if (!nearest) return;

    const targetX = nearest.col * CELL_SIZE + CELL_SIZE / 2;
    const targetY = nearest.row * CELL_SIZE + CELL_SIZE / 2;

    if (unit.wallStuckTime >= WALL_SNAP_DELAY) {
        const tm = engine.terrainManager;
        const dir = tm
            ? computeSlingshotDirection(unit.wallEntryPoint?.x, unit.wallEntryPoint?.y, unit.x, unit.y, tm)
            : null;
        if (dir) {
            // Flat punishment damage; return value unused, so no need for the shield/armour breakdown.
            unit.takeDamage(5, null, engine.eventBus, { source: { kind: 'hazard' } });
            // Snap to the nearest passable cell centre first so the launch arc starts on passable
            // ground. (A knockback that starts inside a wall would also carry the unit out, since
            // updateUnitKnockback ignores terrain until the unit is on passable ground, but snapping
            // keeps the eject arc predictable.)
            unit.x = targetX;
            unit.y = targetY;
            applySlingshotLaunch(
                unit, dir.x, dir.y,
                GENERIC_SLINGSHOT_MAGNITUDE, GENERIC_SLINGSHOT_AIR_TIME, GENERIC_SLINGSHOT_SLIDE_TIME,
                engine.eventBus, unit.id, 'wall_eject',
            );
            unit.wallStuckTime = 0;
            unit.wallEntryPoint = null;
        } else {
            // Last resort: teleport to nearest passable cell when no exit direction is found.
            unit.x = targetX;
            unit.y = targetY;
            unit.wallStuckTime = 0;
        }
        return;
    }

    // Nudge toward the exit at normal movement speed while below the threshold.
    const dx = targetX - unit.x;
    const dy = targetY - unit.y;
    const dist = Math.sqrt(dx * dx + dy * dy);
    if (dist > 0) {
        const step = getUnitEffectiveSpeed(unit, gameTime) * dt;
        unit.x += (dx / dist) * Math.min(step, dist);
        unit.y += (dy / dist) * Math.min(step, dist);
    }
}

const AXIS_DIRECTIONS = [{ x: 1, y: 0 }, { x: -1, y: 0 }, { x: 0, y: 1 }, { x: 0, y: -1 }] as const;

/** Bounces of one tile until a unit that sets off this way is on open ground; Infinity when it never is. */
function bouncesToOpenGround({ x, y }: Unit, dir: { x: number; y: number }, tm: TerrainManager): number {
    const { width, height, cellSize } = tm.getGridSize();
    for (let n = 1; n <= Math.max(width, height); n++) {
        if (tm.isPassable(x + dir.x * n * cellSize, y + dir.y * n * cellSize)) return n;
    }
    return Infinity;
}

/**
 * The axis direction in which a unit is bounced out of a wall: back the way it came, so it does not come out on the
 * other side. Two of them lead back when it went in at an angle, and the bigger part may run along the inside of the
 * wall: the one that is out sooner. Any other direction only when neither gets out.
 */
function wayOutOfWall(unit: Unit, tm: TerrainManager): { x: number; y: number } {
    const back = computeSlingshotDirection(unit.wallEntryPoint?.x, unit.wallEntryPoint?.y, unit.x, unit.y, tm);
    const straightBack = back && snapToCardinal(back.x, back.y);
    const backwards = straightBack
        ? [straightBack, ...AXIS_DIRECTIONS.filter((dir) => dir.x * straightBack.x + dir.y * straightBack.y === 0 && dir.x * back.x + dir.y * back.y > 0)]
        : [];
    for (const directions of [backwards, AXIS_DIRECTIONS]) {
        let best: { x: number; y: number } | null = null;
        let fewest = Infinity;
        for (const dir of directions) {
            const bounces = bouncesToOpenGround(unit, dir, tm);
            if (bounces < fewest) [best, fewest] = [dir, bounces];
        }
        if (best) return { x: best.x, y: best.y };
    }
    return straightBack ?? { x: 1, y: 0 };
}

/**
 * CONTROLLED_SLINGSHOT variant of wall ejection. Called from tickWallUnstick when the flag
 * is enabled. Bounces the unit one tile per 0.2 s in a cardinal direction, dealing 5 damage
 * per bounce. Chains automatically through walls; reverses at map edges.
 */
export function tickControlledSlingshot(unit: Unit, engine: EngineContext): void {
    const tm = engine.terrainManager!;

    // Suppress while the current bounce arc is still in flight.
    if (unit.knockback !== null) {
        unit.wallStuckTime = 0;
        return;
    }

    // First entry into a wall: honour WALL_SNAP_DELAY (lets Entombed abilities suppress).
    // Subsequent bounces in a chain: fire immediately (controlledSlingshotDir already set).
    if (unit.controlledSlingshotDir === null && unit.wallStuckTime < WALL_SNAP_DELAY) {
        return;
    }

    // Compute cardinal direction on first bounce of a new chain.
    unit.controlledSlingshotDir ??= wayOutOfWall(unit, tm);

    let { x: dirX, y: dirY } = unit.controlledSlingshotDir;

    // Reverse direction when the next tile would be outside the map bounds.
    const { width, height, cellSize } = tm.getGridSize();
    const nextCol = Math.floor((unit.x + dirX * cellSize) / cellSize);
    const nextRow = Math.floor((unit.y + dirY * cellSize) / cellSize);
    if (nextCol < 0 || nextRow < 0 || nextCol >= width || nextRow >= height) {
        dirX = -dirX;
        dirY = -dirY;
        unit.controlledSlingshotDir = { x: dirX, y: dirY };
    }

    // Flat punishment damage; return value unused, so no need for the shield/armour breakdown.
    unit.takeDamage(5, null, engine.eventBus, { source: { kind: 'hazard' } });

    // Arc knockback: exactly one tile, 0.2 s air, terrain-bypassing so the unit travels through walls.
    unit.applyKnockback({
        knockbackVector: { x: dirX * cellSize, y: dirY * cellSize },
        knockbackAirTime: CONTROLLED_SLINGSHOT_AIR_TIME,
        knockbackSlideTime: CONTROLLED_SLINGSHOT_SLIDE_TIME,
        knockbackSource: { unitId: unit.id, abilityId: 'controlled_wall_bounce' },
        passThroughTerrain: true,
    }, engine.eventBus);

    unit.controlledUntilTime = engine.gameTime + CONTROLLED_SLINGSHOT_AIR_TIME + CONTROLLED_SLINGSHOT_SLIDE_TIME;
    unit.wallStuckTime = 0;
    unit.wallEntryPoint = null;
}
