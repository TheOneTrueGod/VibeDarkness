/**
 * Burrow phase transition runtime: close -> sink -> travel -> rise (see `BurrowTransitionDef` in `phaseDef.ts`).
 *
 * `startBurrow` runs when a phase with `transition.kind === 'burrow'` is entered (from `phaseRuntime.startTransition`,
 * which also supplies the invulnerability: the unit is untargetable for the whole burrow). `tickBurrow` runs once per
 * tick from the phase tick hook. State is serialized (`ActiveBurrow`), all clocks are tick time, nothing is random.
 *
 * Pluggable pieces are NAMED in registries so defs stay plain data:
 *  - point rules (`registerSproutPointRule`): pick the resurfacing point from the candidates. Ships `farthestFromParty`
 *    and `nearestToParty`.
 *
 * `windup` (plain data on the def) turns the `close` stage into a tell: the unit shakes (renderer), rock chips arc out
 * from under it (`throwWindupDebris`, here) and the hole opens beneath it (renderer).
 *
 * `terraform` (plain data on the def) reshapes the ground around the sprout point as stages begin: see
 * `terraformTiles` and `TerrainManager.reshapeTerrain`.
 *  - exclusion sources (`registerSproutExclusionSource`): zones to keep away from, computed when choosing (old Briar).
 *  - stage callbacks (`registerBurrowCallback`): run when a stage begins (close the Shell, spawn trail effects).
 *
 * The renderer reads `getBurrowVisual` (stage, progress, trail line) to draw the ground mask and the trail.
 */

import { applyTerrainGrow } from '../../../terrain/terrainGrowth';
import type { EngineContext } from '../../EngineContext';
import type { Unit } from '../Unit';
import { areEnemies } from '../../teams';
import { canHit } from '../../hitRule';
import { requestReactionFrame } from '../../reactions/reactionFrame';
import { Effect } from '../../effects/Effect';
import { interruptUnitAbilities } from '../unitAbilityLifecycle';
import {
    BURROW_STAGES,
    NEAREST_TO_PARTY_RULE,
    type BurrowEruptionDef,
    type BurrowStage,
    type BurrowTerraformShape,
    type BurrowTransitionDef,
    type SproutExclusionZone,
} from './phaseDef';
import { TERRAIN_PROPERTIES } from '../../../terrain/TerrainType';
import { peekForcedCastState } from './forcedCast';
import { phasesOf, type ActiveBurrow, type UnitPhaseState } from './phaseComponent';

// ---------------------------------------------------------------------------
// Registries
// ---------------------------------------------------------------------------

export interface SproutPointContext {
    unit: Unit;
    engine: EngineContext;
    /** Living units hostile to the burrowing unit. */
    party: readonly Unit[];
    exclusionZones: readonly SproutExclusionZone[];
    minDistanceFromExclusions: number;
    /** Minimum distance to keep from every party member (world px). 0 = none. */
    minDistanceFromParty: number;
    /** Whether the unit can rise at `p`: passable now, or made passable by the burrow's own terraform. */
    canRiseAt(p: { x: number; y: number }): boolean;
}

export type SproutPointRule = (
    candidates: readonly { x: number; y: number }[],
    ctx: SproutPointContext,
) => { x: number; y: number } | null;

export type SproutExclusionSource = (unit: Unit, engine: EngineContext) => SproutExclusionZone[];
export type BurrowCallback = (unit: Unit, engine: EngineContext, stage: BurrowStage) => void;

const POINT_RULES = new Map<string, SproutPointRule>();
const EXCLUSION_SOURCES = new Map<string, SproutExclusionSource>();
const CALLBACKS = new Map<string, BurrowCallback>();

export const FARTHEST_FROM_PARTY_RULE = 'farthestFromParty';
export { NEAREST_TO_PARTY_RULE };

export function registerSproutPointRule(id: string, rule: SproutPointRule): void {
    POINT_RULES.set(id, rule);
}
export function registerSproutExclusionSource(id: string, source: SproutExclusionSource): void {
    EXCLUSION_SOURCES.set(id, source);
}
export function registerBurrowCallback(id: string, cb: BurrowCallback): void {
    CALLBACKS.set(id, cb);
}

/** True when the candidate keeps `minDistance` clear of every zone's edge. */
function clearOfZones(p: { x: number; y: number }, zones: readonly SproutExclusionZone[], minDistance: number): boolean {
    return zones.every((z) => Math.hypot(p.x - z.x, p.y - z.y) - z.radius >= minDistance);
}

/** Distance from `p` to the nearest party member (Infinity with no party). */
function nearestPartyDistance(p: { x: number; y: number }, party: readonly Unit[]): number {
    let best = Infinity;
    for (const u of party) best = Math.min(best, Math.hypot(p.x - u.x, p.y - u.y));
    return best;
}

/**
 * Default rule: of the candidates that are passable and clear of the exclusion zones, the one whose nearest party
 * member is farthest away (first in list wins a tie). If the zones rule out every candidate they are relaxed (the unit
 * must still resurface somewhere); impassable candidates are never used. Null only when nothing is passable.
 */
/** Candidates the unit can rise at, narrowed to those clear of the exclusion zones when any are. */
function usableCandidates(
    candidates: readonly { x: number; y: number }[],
    ctx: SproutPointContext,
): { x: number; y: number }[] {
    const passable = candidates.filter((c) => ctx.canRiseAt(c));
    const clear = passable.filter((c) => clearOfZones(c, ctx.exclusionZones, ctx.minDistanceFromExclusions));
    return clear.length > 0 ? clear : passable;
}

const farthestFromParty: SproutPointRule = (candidates, ctx) => {
    const pool = usableCandidates(candidates, ctx);
    let best: { x: number; y: number } | null = null;
    let bestDist = -1;
    for (const c of pool) {
        const d = nearestPartyDistance(c, ctx.party);
        if (d > bestDist) {
            best = c;
            bestDist = d;
        }
    }
    return best;
};
registerSproutPointRule(FARTHEST_FROM_PARTY_RULE, farthestFromParty);

/**
 * Keep the move short and the fight on the party: of the usable candidates (as `farthestFromParty`), the one whose
 * nearest party member is closest, but no closer than `minDistanceFromParty`. If every candidate is too close, the
 * one with the most room. First in list wins a tie.
 */
const nearestToParty: SproutPointRule = (candidates, ctx) => {
    const pool = usableCandidates(candidates, ctx);
    let best: { x: number; y: number } | null = null;
    let bestDist = Infinity;
    for (const c of pool) {
        const d = nearestPartyDistance(c, ctx.party);
        if (d >= ctx.minDistanceFromParty && d < bestDist) {
            best = c;
            bestDist = d;
        }
    }
    return best ?? farthestFromParty(pool, ctx);
};
registerSproutPointRule(NEAREST_TO_PARTY_RULE, nearestToParty);

/** Tiles a terraform `shape` covers around world point (x, y), on a grid of `cellSize` px tiles. */
export function terraformTiles(
    shape: BurrowTerraformShape,
    x: number,
    y: number,
    cellSize: number,
): { col: number; row: number }[] {
    const reach = shape.kind === 'disc' ? shape.radiusTiles : Math.hypot(shape.lengthTiles, shape.widthTiles);
    const c0 = Math.floor(x / cellSize);
    const r0 = Math.floor(y / cellSize);
    const span = Math.ceil(reach) + 1;
    const a = shape.kind === 'strip' ? (shape.angleDeg * Math.PI) / 180 : 0;
    const dirX = Math.cos(a);
    const dirY = Math.sin(a);
    const out: { col: number; row: number }[] = [];
    for (let row = r0 - span; row <= r0 + span; row++) {
        for (let col = c0 - span; col <= c0 + span; col++) {
            // Offsets in tiles from the point to this tile's centre.
            const dx = col + 0.5 - x / cellSize;
            const dy = row + 0.5 - y / cellSize;
            if (shape.kind === 'disc') {
                if (Math.hypot(dx, dy) <= shape.radiusTiles + 1e-9) out.push({ col, row });
                continue;
            }
            const along = dx * dirX + dy * dirY;
            const across = Math.abs(-dx * dirY + dy * dirX);
            if (along >= -0.5 && along <= shape.lengthTiles && across < shape.widthTiles / 2 - 1e-9) out.push({ col, row });
        }
    }
    return out;
}

/** True when the def's own terraform lays passable ground over `p` (a plain disc, at or before the rise). */
function terraformMakesPassable(def: BurrowTransitionDef, p: { x: number; y: number }, cellSize: number): boolean {
    const col = Math.floor(p.x / cellSize);
    const row = Math.floor(p.y / cellSize);
    return (def.terraform ?? []).some(
        (t) =>
            t.shape.kind === 'disc' &&
            !t.onlyOn &&
            TERRAIN_PROPERTIES[t.terrain].passable &&
            terraformTiles(t.shape, p.x, p.y, cellSize).some((tile) => tile.col === col && tile.row === row),
    );
}

/** Lay every terraform piece the def has for `stage` around the sprout point. */
function applyTerraform(def: BurrowTransitionDef, stage: BurrowStage, b: ActiveBurrow, engine: EngineContext): void {
    const tm = engine.terrainManager;
    if (!tm || !def.terraform) return;
    const cellSize = tm.grid.cellSize;
    for (const t of def.terraform) {
        if (t.stage !== stage) continue;
        tm.reshapeTerrain(t.terrain, terraformTiles(t.shape, b.toX, b.toY, cellSize), t.onlyOn ? { onlyOn: t.onlyOn } : {});
    }
}

// ---------------------------------------------------------------------------
// Lifecycle
// ---------------------------------------------------------------------------

/** Total length of a burrow transition (tick-time seconds). */
export function burrowTotalSeconds(def: BurrowTransitionDef): number {
    return BURROW_STAGES.reduce((sum, s) => sum + stageSeconds(def, s), 0);
}

function stageSeconds(def: BurrowTransitionDef, stage: BurrowStage): number {
    const v = { close: def.closeSeconds, sink: def.sinkSeconds, travel: def.travelSeconds, rise: def.riseSeconds }[stage];
    return Math.max(0, v);
}

function findBurrowDef(unit: Unit, phaseId: string): BurrowTransitionDef | undefined {
    return phasesOf(unit).find((p) => p.id === phaseId)?.transition?.burrow;
}

function chooseSproutPoint(unit: Unit, def: BurrowTransitionDef, engine: EngineContext): { x: number; y: number } {
    const zones: SproutExclusionZone[] = [...(def.exclusionZones ?? [])];
    for (const id of def.exclusionSources ?? []) zones.push(...(EXCLUSION_SOURCES.get(id)?.(unit, engine) ?? []));
    const party = engine.units.filter((u) => u.id !== unit.id && u.isAlive() && areEnemies(unit.teamId, u.teamId));
    const rule = POINT_RULES.get(def.pointRule ?? FARTHEST_FROM_PARTY_RULE);
    if (!rule) console.warn(`[phases] burrow: unknown point rule "${def.pointRule}"`);
    const tm = engine.terrainManager;
    const point = rule?.(def.sproutPoints, {
        unit,
        engine,
        party,
        exclusionZones: zones,
        minDistanceFromExclusions: def.minDistanceFromExclusions ?? 0,
        minDistanceFromParty: def.minDistanceFromParty ?? 0,
        canRiseAt: (p) => !tm || tm.isPassable(p.x, p.y) || terraformMakesPassable(def, p, tm.grid.cellSize),
    });
    return point ?? { x: unit.x, y: unit.y }; // nowhere valid: resurface where it sank
}

function runCallback(def: BurrowTransitionDef, stage: BurrowStage, unit: Unit, engine: EngineContext): void {
    const id = def.callbacks?.[stage];
    if (id === undefined) return;
    const cb = CALLBACKS.get(id);
    if (!cb) console.warn(`[phases] burrow: unknown callback "${id}"`);
    cb?.(unit, engine, stage);
}

/**
 * Whatever holds a burrow in progress: the `phase` component (a burrow transition) or the `burrowHop` component
 * (a node hopping a short way). The stage machine below works on any holder.
 */
export interface BurrowHolder {
    burrow: ActiveBurrow | null;
}

/** Begin a phase's burrow: pick the sprout point, then `beginBurrow`. */
export function startBurrow(unit: Unit, state: UnitPhaseState, phaseId: string, def: BurrowTransitionDef, engine: EngineContext): void {
    beginBurrow(unit, state, phaseId, def, chooseSproutPoint(unit, def, engine), engine);
}

/**
 * Begin a burrow to a chosen point: interrupt the unit and enter the `close` stage. `sourceId` names what started it
 * (the phase id, or the hop component's id). Drive it with `advanceBurrow` once per tick.
 */
export function beginBurrow(
    unit: Unit,
    state: BurrowHolder,
    sourceId: string,
    def: BurrowTransitionDef,
    to: { x: number; y: number },
    engine: EngineContext,
): void {
    interruptUnitAbilities(unit, engine);
    dropForcedCasts(unit);
    unit.clearMovement();
    state.burrow = {
        phaseId: sourceId,
        stage: 'close',
        stageStartsAtTickTime: engine.tickTime,
        stageEndsAtTickTime: engine.tickTime + stageSeconds(def, 'close'),
        fromX: unit.x,
        fromY: unit.y,
        toX: to.x,
        toY: to.y,
        ...eruptionTelegraphFields(def, unit),
        ...(def.windup ? { windupShakePx: Math.max(0, def.windup.shakePx) } : {}),
    };
    claimUnit(unit, state.burrow, def, engine);
    applyTerraform(def, 'close', state.burrow, engine);
    runCallback(def, 'close', unit, engine);
    advanceStages(unit, state, def, engine); // zero-length stages
}

/** A new burrow (e.g. a phase retreat over a hop) ends the casts still waiting on the old one, as it does running ones. */
function dropForcedCasts(unit: Unit): void {
    const forced = peekForcedCastState(unit);
    if (forced) forced.pending = [];
}

/** The telegraph fields an eruption puts on the burrow. A harmless eruption (no damage) shows no blast circle. */
function eruptionTelegraphFields(def: BurrowTransitionDef, unit: Unit): Partial<ActiveBurrow> {
    const eruption = def.eruption;
    if (!eruption || !(eruption.damage > 0)) return {};
    return {
        eruptionRadiusPx: eruptionRadiusPx(eruption, unit),
        ...(eruption.telegraphFrom === 'travel' ? { eruptionTelegraphFromTravel: true } : {}),
    };
}

/**
 * Begin a burrow that starts UNDERGROUND: the unit is put at `from` already under, waits `delaySeconds` (tick time),
 * then travels to `to` and rises. There is no close or sink stage and no stage callback. For a unit that arrives by
 * burrowing, e.g. a node grown out of its parent (`burrowEmerge`). Drive it with `advanceBurrow` like any burrow.
 */
export function beginBurrowUnderground(
    unit: Unit,
    state: BurrowHolder,
    sourceId: string,
    def: BurrowTransitionDef,
    from: { x: number; y: number },
    to: { x: number; y: number },
    engine: EngineContext,
    delaySeconds = 0,
): void {
    interruptUnitAbilities(unit, engine);
    dropForcedCasts(unit);
    unit.clearMovement();
    unit.x = from.x;
    unit.y = from.y;
    const start = engine.tickTime + Math.max(0, delaySeconds);
    state.burrow = {
        phaseId: sourceId,
        stage: 'travel',
        stageStartsAtTickTime: start,
        stageEndsAtTickTime: start + stageSeconds(def, 'travel'),
        fromX: from.x,
        fromY: from.y,
        toX: to.x,
        toY: to.y,
        ...eruptionTelegraphFields(def, unit),
    };
    claimUnit(unit, state.burrow, def, engine);
    advanceStages(unit, state, def, engine); // zero-length stages
}

/** Drop a burrow in progress (a later phase's transition supersedes it). The unit stays where it is. */
export function cancelBurrow(unit: Unit, state: BurrowHolder): void {
    if (!state.burrow) return;
    state.burrow = null;
    releaseUnit(unit);
}

/** Once per tick: advance a phase's burrow (its def is looked up from the phase id). */
export function tickBurrow(unit: Unit, state: UnitPhaseState, engine: EngineContext): void {
    const b = state.burrow;
    if (!b) return;
    const def = findBurrowDef(unit, b.phaseId);
    if (!def) {
        cancelBurrow(unit, state);
        return;
    }
    advanceBurrow(unit, state, def, engine);
}

/** Once per tick: advance stages, move the unit along the trail, keep it from acting. Clears `holder.burrow` on landing. */
export function advanceBurrow(unit: Unit, holder: BurrowHolder, def: BurrowTransitionDef, engine: EngineContext): void {
    if (!holder.burrow) return;
    advanceStages(unit, holder, def, engine);
    if (holder.burrow) claimUnit(unit, holder.burrow, def, engine);
}

function advanceStages(unit: Unit, state: BurrowHolder, def: BurrowTransitionDef, engine: EngineContext): void {
    for (;;) {
        const b = state.burrow;
        if (!b) return;
        if (b.stage === 'travel') applyTravelPosition(unit, b, engine.tickTime);
        if (b.stage === 'close') throwWindupDebris(unit, b, def, engine);
        if (engine.tickTime < b.stageEndsAtTickTime) return;

        const next = BURROW_STAGES[BURROW_STAGES.indexOf(b.stage) + 1];
        if (next === undefined) {
            unit.x = b.toX;
            unit.y = b.toY;
            landEruption(unit, b, def, engine);
            unit.clearMovement();
            state.burrow = null;
            releaseUnit(unit);
            return;
        }
        b.stage = next;
        b.stageStartsAtTickTime = b.stageEndsAtTickTime;
        b.stageEndsAtTickTime += stageSeconds(def, next);
        if (next === 'travel') {
            unit.x = b.fromX;
            unit.y = b.fromY;
        }
        applyTerraform(def, next, b, engine);
        runCallback(def, next, unit, engine);
        if (next === 'rise') openEruption(unit, b, def, engine);
    }
}

export const BURROW_ERUPTION_LABEL = 'burrow_eruption';

/** The eruption's radius for this unit: `radiusPx`, else `radiusUnitRadii` times the unit's radius. */
export function eruptionRadiusPx(eruption: BurrowEruptionDef, unit: Pick<Unit, 'radius'>): number {
    return eruption.radiusPx ?? unit.radius * (eruption.radiusUnitRadii ?? 0);
}

/** The rise begins: if the eruption is reactable, this tick is its reaction frame (the telegraph is the whole rise). */
function openEruption(unit: Unit, b: ActiveBurrow, def: BurrowTransitionDef, engine: EngineContext): void {
    const eruption = def.eruption;
    if (!eruption || eruption.reactable === false) return;
    requestReactionFrame(engine, {
        sourceUnitId: unit.id,
        area: { kind: 'circle', x: b.toX, y: b.toY, radius: b.eruptionRadiusPx ?? eruptionRadiusPx(eruption, unit) },
        label: eruption.label ?? BURROW_ERUPTION_LABEL,
    });
}

/** The rise completed: the burst lands on everything still inside the circle. */
function landEruption(unit: Unit, b: ActiveBurrow, def: BurrowTransitionDef, engine: EngineContext): void {
    const eruption = def.eruption;
    if (!eruption) return;
    const radius = b.eruptionRadiusPx ?? eruptionRadiusPx(eruption, unit);
    for (const target of eruption.damage > 0 ? [...engine.units] : []) {
        if (target.id === unit.id || !target.isAlive() || target.isUntargetable() || !canHit(eruption.hitRule, unit.teamId, target)) continue;
        if (Math.hypot(target.x - unit.x, target.y - unit.y) > radius + target.radius) continue;
        target.takeDamage(eruption.damage, unit.id, engine.eventBus, { source: { kind: 'buff', buffType: 'phase' } });
    }
    engine.addEffect(
        new Effect({ x: unit.x, y: unit.y, duration: 0.6, effectType: 'Pulse', effectData: { colors: [0xe9d5ff] } }),
    );
    if (eruption.rockShower) throwRockShower(engine, unit.x, unit.y, radius, eruption.rockShower.count);
    applyTerrainGrow(engine.terrainManager, eruption.grow, unit.x, unit.y, radius, {
        sourceUnitId: unit.id,
        seed: engine.gameTick,
    });
}

/**
 * Rock chips thrown up and out from where the unit surfaced, falling back under gravity. Visual only; the spread is a
 * fixed pattern (index-based, no RNG) so it never touches the simulation's random stream.
 */
function throwRockShower(engine: EngineContext, x: number, y: number, radius: number, count: number): void {
    for (let i = 0; i < count; i++) {
        const jitter = ((i * 7919) % 97) / 97; // 0-1, uneven from chip to chip
        const angle = (i / count) * Math.PI * 2 + jitter * 0.6;
        const speed = radius * (0.9 + jitter * 0.9);
        engine.addEffect(
            new Effect({
                x: x + Math.cos(angle) * radius * 0.15,
                y: y + Math.sin(angle) * radius * 0.15,
                duration: 0.45 + jitter * 0.25,
                effectType: 'RockChipParticle',
                effectData: {
                    imageKey: 'rockChip',
                    vx: Math.cos(angle) * speed,
                    vy: Math.sin(angle) * speed - (90 + jitter * 70),
                    ay: 420,
                    dampingK: 1.5,
                    scale: 0.45 + jitter * 0.4,
                },
            }),
        );
    }
}

/**
 * Windup chips due by now: `debrisCount` spread evenly over the close stage, each popped out from under the unit's
 * feet and arcing up and away under gravity. Visual only; the spread is index-based (no RNG).
 */
function throwWindupDebris(unit: Unit, b: ActiveBurrow, def: BurrowTransitionDef, engine: EngineContext): void {
    const count = def.windup?.debrisCount ?? 0;
    if (count <= 0) return;
    const due = Math.min(count, Math.ceil(stageProgress(b, engine.tickTime) * count));
    const r = unit.radius;
    for (let i = b.windupDebrisThrown ?? 0; i < due; i++) {
        const jitter = ((i * 7919) % 97) / 97;
        // Golden-angle steps so consecutive chips fly to opposite sides.
        const angle = i * 2.39996 + jitter * 0.5;
        const dirX = Math.cos(angle);
        const dirY = Math.sin(angle);
        const speed = r * (1.6 + jitter * 1.4);
        engine.addEffect(
            new Effect({
                x: unit.x + dirX * r * 0.5,
                y: unit.y + r * 0.7 + dirY * r * 0.2,
                duration: 0.5 + jitter * 0.25,
                effectType: 'RockChipParticle',
                effectData: {
                    imageKey: 'rockChip',
                    vx: dirX * speed,
                    vy: dirY * speed * 0.35 - (150 + jitter * 90),
                    ay: 640,
                    dampingK: 0.6,
                    scale: 0.3 + jitter * 0.3,
                },
            }),
        );
    }
    b.windupDebrisThrown = Math.max(b.windupDebrisThrown ?? 0, due);
}

function stageProgress(b: ActiveBurrow, tickTime: number): number {
    const len = b.stageEndsAtTickTime - b.stageStartsAtTickTime;
    if (len <= 0) return 1;
    return Math.min(1, Math.max(0, (tickTime - b.stageStartsAtTickTime) / len));
}

function applyTravelPosition(unit: Unit, b: ActiveBurrow, tickTime: number): void {
    const t = stageProgress(b, tickTime);
    unit.x = b.fromX + (b.toX - b.fromX) * t;
    unit.y = b.fromY + (b.toY - b.fromY) * t;
}

/** `Unit.controlled` is not serialized, so it is re-asserted every tick while the (serialized) burrow lasts. */
function claimUnit(unit: Unit, b: ActiveBurrow, def: BurrowTransitionDef, engine: EngineContext): void {
    unit.controlled = true;
    unit.controlledUntilTime = engine.gameTime + Math.max(0, remainingSeconds(b, def, engine));
    unit.clearMovement();
}

function remainingSeconds(b: ActiveBurrow, def: BurrowTransitionDef, engine: EngineContext): number {
    let rest = b.stageEndsAtTickTime - engine.tickTime;
    for (const s of BURROW_STAGES.slice(BURROW_STAGES.indexOf(b.stage) + 1)) rest += stageSeconds(def, s);
    return rest;
}

function releaseUnit(unit: Unit): void {
    unit.controlled = false;
    unit.controlledUntilTime = null;
}

// ---------------------------------------------------------------------------
// Renderer read
// ---------------------------------------------------------------------------

export interface BurrowVisual {
    stage: BurrowStage;
    /** 0-1 within the current stage. */
    stageProgress: number;
    /** 0 = fully above ground, 1 = fully under (the ground mask cuts the sprite at `1 - depth`). */
    depth: number;
    /** The burrow trail: from where it sank to where it will rise. */
    trail: { fromX: number; fromY: number; toX: number; toY: number };
}

/** What the renderer needs to draw a burrowing unit, or null when it is not burrowing. */
export function getBurrowVisual(state: BurrowHolder | undefined, tickTime: number): BurrowVisual | null {
    const b = state?.burrow;
    if (!b) return null;
    const p = stageProgress(b, tickTime);
    const depth = b.stage === 'close' ? 0 : b.stage === 'sink' ? p : b.stage === 'travel' ? 1 : 1 - p;
    return {
        stage: b.stage,
        stageProgress: p,
        depth,
        trail: { fromX: b.fromX, fromY: b.fromY, toX: b.toX, toY: b.toY },
    };
}
