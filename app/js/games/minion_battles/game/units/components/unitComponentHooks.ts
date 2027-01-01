/**
 * Behaviour hooks for unit components, and the dispatchers `GameEngine` calls.
 *
 * Hooks are kept apart from `unitComponent.ts` (state, serialization) on purpose: hook modules import spawning and
 * lighting code that imports `Unit`, and `Unit` imports the state side. Keeping them separate avoids that cycle.
 *
 * The engine never names an enemy type. At each hook point it builds one `UnitComponentContext` and calls the matching
 * dispatcher, which walks the registered component types in registration order:
 *
 * | Dispatcher | Called from `GameEngine` | Hook |
 * |---|---|---|
 * | `runUnitComponentTick` | the nest phase of the simulation tick (after lighting, before cleanup) | `tick` |
 * | `runUnitComponentRoundMilestone` | the round-start block (after unit round-start work) and the round-half block | `onRoundMilestone` |
 * | `runUnitComponentDeath` | the `unit_died` listener, right after the def's death sequence / visual effects | `onDeath` for each component the dying unit carries |
 *
 * The `hpStep` component (`hpStepHooks.ts`) uses `tick` to cast an ability each time a unit loses another N% of max HP.
 *
 * The `phase` component (`phaseHooks.ts`) uses `tick` to end phase transitions and check non-damage phase conditions;
 * HP conditions are also checked by `UnitManager` right after `damage_taken`.
 *
 * `tick` and `onRoundMilestone` are type-level: they run once per call and iterate `ctx.units` themselves.
 * Many behaviours span units (pooled construction, a nest counting its children), and RNG draws and id allocation must
 * keep a fixed order across units, so one pass per type is the deterministic shape. `onDeath` is per unit.
 *
 * Determinism: hooks run on every client, so they may only use the engine's seeded RNG (`ctx.generateRandomInteger`),
 * `ctx.gameTime` and `ctx.engine` id allocation.
 */

import type { EventBus } from '../../EventBus';
import type { EngineContext } from '../../EngineContext';
import type { MapSegmentPOI } from '../../../terrain/segmentSchema';
import type { LightSource } from '../../lightSources/LightSource';
import type { EffectEmitter } from '../../effects/EffectEmitter';
import type { MapNetworkManager } from '../../managers/mapNetwork/MapNetworkManager';
import type { SpawnSource } from '../../types';
import type { Unit } from '../Unit';
import type { UnitComponentType } from './unitComponent';
import { LANTERNITE_COMPONENT } from './lanterniteComponent';
import { SWARM_COMPONENT } from './swarmComponent';
import { PHASE_COMPONENT } from './phaseComponent';
import { PHASE_HOOKS } from './phaseHooks';
import { HP_STEP_COMPONENT } from './hpStepComponent';
import { HP_STEP_HOOKS } from './hpStepHooks';
import { FUSED_BODY_COMPONENT } from './fusedBodyComponent';
import { FUSED_BODY_HOOKS } from './fusedBodyHooks';
import { NODE_TREE_COMPONENT } from './nodeTree';
import { NODE_TREE_HOOKS } from './nodeTreeHooks';
import { NODE_REGROWTH_COMPONENT } from './nodeRegrowth';
import { NODE_REGROWTH_HOOKS } from './nodeRegrowthHooks';
import { SPAWNER_COMPONENT } from './spawnerComponent';
import { BURROW_HOP_COMPONENT } from './burrowHop';
import { BURROW_HOP_HOOKS } from './burrowHopHooks';
import { BURROW_EMERGE_COMPONENT } from './burrowEmerge';
import { BURROW_EMERGE_HOOKS } from './burrowEmergeHooks';
import { ROUND_HOP_COMPONENT } from './roundHop';
import { ROUND_HOP_HOOKS } from './roundHopHooks';
import { CADENCE_CAST_COMPONENT } from './cadenceCast';
import { CADENCE_CAST_HOOKS } from './cadenceCastHooks';
import { FORCED_CAST_COMPONENT } from './forcedCast';
import { FORCED_CAST_HOOKS } from './forcedCastHooks';
import { SPAWNER_HOOKS } from './spawnerHooks';
import { REFLECTION_COMPONENT } from './reflection';
import { REFLECTION_HOOKS } from './reflectionHooks';
import { SHOUT_ON_HIT_COMPONENT } from './shoutOnHit';
import { SHOUT_ON_HIT_HOOKS } from './shoutOnHitHooks';
import { CHAIN_BIND_COMPONENT } from './chainBind';
import { CHAIN_BIND_HOOKS } from './chainBindHooks';
import { PROXIMITY_CAST_COMPONENT } from './proximityCast';
import { PROXIMITY_CAST_HOOKS } from './proximityCastHooks';
import { BOARD_PIECE_COMPONENT } from './boardPiece';
import { TORN_SHADOW_COMPONENT } from './tornShadow';
import { TORN_SHADOW_HOOKS } from './tornShadowHooks';
import { DEPARTURE_COMPONENT } from './departure';
import { DEPARTURE_HOOKS } from './departureHooks';
import { BOARD_PIECE_HOOKS } from '../../boardPieces/boardPieceHooks';
import { LANTERNITE_HOOKS } from '../../lanternite/lanterniteComponentHooks';
import { SWARM_HOOKS } from '../../lanternite/swarmComponentHooks';

export type UnitComponentMilestone = 'round_start' | 'round_half';

/** Everything a hook may touch. Built by the engine; `dt` is 0 outside the simulation tick. */
export interface UnitComponentContext {
    gameTime: number;
    /** World seconds this tick (0 for milestones and death). */
    dt: number;
    units: Unit[];
    eventBus: EventBus;
    /** The engine, for id allocation and as the `EngineContext` managers expect. */
    engine: EngineContext;
    addUnit(unit: Unit, spawnSource?: SpawnSource): void;
    mapPOIs: readonly MapSegmentPOI[];
    mapNetwork: MapNetworkManager;
    lightLevelEnabled: boolean;
    addLightSource(ls: LightSource): void;
    lightSources: LightSource[];
    addEffectEmitter(emitter: EffectEmitter): void;
    generateRandomInteger(min: number, max: number): number;
}

export interface UnitComponentHooks {
    /** Once per simulation tick, in the nest phase. Iterate `ctx.units` and act on units carrying the component. */
    tick?(ctx: UnitComponentContext): void;
    /** Round start / round half. */
    onRoundMilestone?(milestone: UnitComponentMilestone, ctx: UnitComponentContext): void;
    /** A unit carrying this component died. `ctx.units` still contains it. */
    onDeath?(unit: Unit, ctx: UnitComponentContext, killerUnitId?: string | null): void;
}

interface HookEntry {
    type: UnitComponentType<any, any>;
    hooks: UnitComponentHooks;
}

/** Dispatch order. Lanternite before swarm matches the order the engine ran them in before components existed. */
const HOOK_ENTRIES: HookEntry[] = [
    { type: LANTERNITE_COMPONENT, hooks: LANTERNITE_HOOKS },
    { type: SWARM_COMPONENT, hooks: SWARM_HOOKS },
    // Phases last: they read the world after this tick's spawns, and their `tick` ends transitions then checks conditions.
    { type: PHASE_COMPONENT, hooks: PHASE_HOOKS },
    // After phases: a step cast sees any phase (enrage) the same hit entered.
    { type: HP_STEP_COMPONENT, hooks: HP_STEP_HOOKS },
    // Fused bodies are independent of every other component (world-clock fuse, own death handling).
    { type: FUSED_BODY_COMPONENT, hooks: FUSED_BODY_HOOKS },
    // Node trees: the leash clamp, and death handling (tether to Briar, parent's onLastChildDied).
    { type: NODE_TREE_COMPONENT, hooks: NODE_TREE_HOOKS },
    // Regrowth: after node trees (a window opened by this tick's death hooks is already counted) and after phases
    // (a retreat that began this tick cancels it before it can regrow).
    { type: NODE_REGROWTH_COMPONENT, hooks: NODE_REGROWTH_HOOKS },
    // Burrow hops: after the leash clamp; a hop's destination already keeps every tether within its leash.
    { type: BURROW_HOP_COMPONENT, hooks: BURROW_HOP_HOOKS },
    // Emergence (a unit arriving by burrowing, e.g. a grown node): beside hops, the same stage machine.
    { type: BURROW_EMERGE_COMPONENT, hooks: BURROW_EMERGE_HOOKS },
    // Round hops (a unit that moves once a round, e.g. the Garden Heart): after phases (a retreat wins) and before
    // emergence ticks next tick for anything it carried.
    { type: ROUND_HOP_COMPONENT, hooks: ROUND_HOP_HOOKS },
    // Cadence casts: after phases and hops, so a unit that started burrowing this tick (controlled) does not cast.
    { type: CADENCE_CAST_COMPONENT, hooks: CADENCE_CAST_HOOKS },
    // Forced casts held back by a burrow: after every burrow source, so they fire on the tick the unit has risen.
    { type: FORCED_CAST_COMPONENT, hooks: FORCED_CAST_HOOKS },
    // Generic spawners (Hive Gourd): after node trees so a child spawned this tick is not leashed until next tick.
    { type: SPAWNER_COMPONENT, hooks: SPAWNER_HOOKS },
    // Board pieces: after phases and cadence casts, so a piece stunned this tick (controlled) loses its move.
    { type: BOARD_PIECE_COMPONENT, hooks: BOARD_PIECE_HOOKS },
    // Departures: after board pieces, so one that starts this tick is already on its way.
    { type: DEPARTURE_COMPONENT, hooks: DEPARTURE_HOOKS },
    // Reflections: after everything that can start a cast this tick, so the double joins it at once.
    { type: REFLECTION_COMPONENT, hooks: REFLECTION_HOOKS },
    // Shouts: after reflections, so a shout rises above the place the unit has just traded to.
    { type: SHOUT_ON_HIT_COMPONENT, hooks: SHOUT_ON_HIT_HOOKS },
    // Proximity casts: after phases, so a unit stunned or in a transition this tick does not cast.
    { type: PROXIMITY_CAST_COMPONENT, hooks: PROXIMITY_CAST_HOOKS },
    // Torn shadows: after everything that moves a unit, so they see where their owners stand at the end of the tick.
    { type: TORN_SHADOW_COMPONENT, hooks: TORN_SHADOW_HOOKS },
    // Chains last: whatever moved a chained unit this tick, it ends the tick inside its length.
    { type: CHAIN_BIND_COMPONENT, hooks: CHAIN_BIND_HOOKS },
];

/** Append hooks for a component type (tests and future components). Returns a function that unregisters them. */
export function registerUnitComponentHooks(type: UnitComponentType<any, any>, hooks: UnitComponentHooks): () => void {
    const entry: HookEntry = { type, hooks };
    HOOK_ENTRIES.push(entry);
    return () => {
        const i = HOOK_ENTRIES.indexOf(entry);
        if (i >= 0) HOOK_ENTRIES.splice(i, 1);
    };
}

/** Component types that have hooks, in dispatch order. */
export function listHookedComponentIds(): string[] {
    return HOOK_ENTRIES.map((e) => e.type.id);
}

export function runUnitComponentTick(ctx: UnitComponentContext): void {
    for (const e of HOOK_ENTRIES) e.hooks.tick?.(ctx);
}

export function runUnitComponentRoundMilestone(milestone: UnitComponentMilestone, ctx: UnitComponentContext): void {
    for (const e of HOOK_ENTRIES) e.hooks.onRoundMilestone?.(milestone, ctx);
}

export function runUnitComponentDeath(unit: Unit, ctx: UnitComponentContext, killerUnitId: string | null = null): void {
    for (const e of HOOK_ENTRIES) {
        if (unit.components.has(e.type.id)) e.hooks.onDeath?.(unit, ctx, killerUnitId);
    }
}
