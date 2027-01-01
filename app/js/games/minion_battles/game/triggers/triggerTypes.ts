/**
 * Mission triggers — "when EVENT happens, if CONDITIONS hold, do ACTIONS" (Warcraft III style).
 *
 * Everything here is plain data: a mission lists `TriggerDef`s (JSON-serializable) and the
 * engine's `TriggerManager` runs them. To extend the system add a member to one of the unions
 * below and handle it in `TriggerManager` (events / actions) or `missionConditions.ts` (conditions).
 */

import type { TerrainType } from '../../terrain/TerrainType';
import type { TeamId } from '../teams';
import type { UnitTag } from '../units/unitTag';
import type { EnemySpawnDef, SpawnWaveEntry, VictoryCondition } from '../../storylines/types';

// ---- Regions --------------------------------------------------------------

/** An area of the map. Rects are in grid cells; circles in world px. */
export type TriggerRegion =
    | {
          type: 'rect';
          /** Top-left cell (global mission grid). */
          col: number;
          row: number;
          /** Size in cells. */
          width: number;
          height: number;
      }
    | { type: 'circle'; x: number; y: number; radiusPx: number };

// ---- Unit filters ---------------------------------------------------------

/** Which units an event cares about. Every set field must match; an empty filter matches any unit. */
export interface TriggerUnitFilter {
    /** `'anyPlayer'` = units a real player controls; `'ai'` = AI-owned units. */
    owner?: 'anyPlayer' | 'ai';
    teamId?: TeamId;
    characterId?: string;
    tag?: UnitTag;
}

// ---- Events ---------------------------------------------------------------

/**
 * Fires once for each matching unit that is inside the region now but was not on the previous
 * check (including units that appear inside it). That unit becomes the triggering unit.
 */
export interface TriggerEventUnitEntersRegion {
    type: 'unitEntersRegion';
    region: TriggerRegion;
    unit?: TriggerUnitFilter;
}

/**
 * Fires once on every sim tick, with no triggering unit. Pair it with conditions (e.g. `battleVariableAtLeast`)
 * and the default `fireOnce` to make a trigger that fires the first tick the conditions hold.
 */
export interface TriggerEventEveryTick {
    type: 'everyTick';
}

export type TriggerEvent = TriggerEventUnitEntersRegion | TriggerEventEveryTick;

// ---- Conditions -----------------------------------------------------------

/**
 * Predicate over battle state. Any mission `VictoryCondition` works as a leaf, plus boolean
 * combinators and trigger-state checks.
 */
export type TriggerCondition =
    | VictoryCondition
    | { type: 'and'; conditions: TriggerCondition[] }
    | { type: 'or'; conditions: TriggerCondition[] }
    | { type: 'not'; condition: TriggerCondition }
    /**
     * The trigger has fired. With `afterSeconds`, only once that much battle time has passed since it
     * first fired (chains timed beats, e.g. end the mission 1s after a finale starts).
     */
    | { type: 'triggerFired'; triggerId: string; afterSeconds?: number };
// (`battleVariableAtLeast` is a `VictoryCondition` leaf, so objectives and victory checks can read battle variables too.)

// ---- Actions --------------------------------------------------------------

/** Spawn a wave, exactly like a `spawnWave` level event. */
export interface TriggerActionSpawnWave {
    type: 'spawnWave';
    spawns: SpawnWaveEntry[];
    /** Extra units at exact positions (e.g. nests), as in level events. */
    extraEnemySpawns?: EnemySpawnDef[];
    /**
     * Centre every `spawns` entry on the triggering unit: entries become `spawnBehaviour: 'anywhere'`
     * with a `spawnTarget` of this radius (tiles) around it. Each entry keeps its own `inDarkness`.
     * Ignored when the event has no triggering unit.
     */
    nearTriggeringUnit?: { radiusTiles: number };
}

/**
 * Release a wave of light from every standing special tile of `fromSpecialTiles`. Each wave front
 * grows linearly from 0 to `radiusPx` over `durationSeconds` of battle time (the `LightWave` effect
 * draws the same front), and with `destroysDarkCreatures` every dark creature it reaches dies.
 * Wave progress is serialized with the trigger state.
 */
export interface TriggerActionLightWave {
    type: 'lightWave';
    fromSpecialTiles: string;
    radiusPx: number;
    durationSeconds: number;
    destroysDarkCreatures?: boolean;
    /** Wave colour (default pale crystal light). */
    color?: number;
}

/**
 * Wake every dormant special tile of `defId` (standing, inside `region` when given), as if heroes had stood by it:
 * its light comes on for good and `special_tile_activated` fires. With `flickerSeconds`, the tiles come on one by
 * one over that many seconds (a fixed, coordinate-based order), each stuttering on and off (`TILE_FLICKER_PATTERN`)
 * before it stays lit. The schedule is serialized with the trigger state.
 *
 * Wakes `activationLocked` tiles too: the lock only blocks proximity activation, never a mission wake.
 */
export interface TriggerActionWakeSpecialTiles {
    type: 'wakeSpecialTiles';
    defId: string;
    /** Only tiles with this `groupId`. Omit for every tile of `defId`. */
    groupId?: string;
    /** Only tiles in this rect of grid cells. Omit for every tile of `defId`. */
    region?: Extract<TriggerRegion, { type: 'rect' }>;
    /** Spread over this many seconds, each tile flickering on. Omit or 0: all wake at once, no flicker. */
    flickerSeconds?: number;
}

/**
 * The reverse of `wakeSpecialTiles`: put every awake special tile of `defId` (standing, inside `region` when given)
 * back to dormant, so its light goes out. With `flickerSeconds`, the tiles go out one by one over that many seconds
 * in the same scattered order as the wake, each stuttering through `TILE_EXTINGUISH_PATTERN` before it stays dark.
 * With `lock`, every matched tile (awake or dormant) is `activationLocked` at once, so heroes standing by it can
 * never relight it (a later `wakeSpecialTiles` still can). The schedule is serialized with the trigger state.
 */
export interface TriggerActionExtinguishSpecialTiles {
    type: 'extinguishSpecialTiles';
    defId: string;
    /** Only tiles with this `groupId`. Omit for every tile of `defId`. */
    groupId?: string;
    /** Only tiles in this rect of grid cells. Omit for every tile of `defId`. */
    region?: Extract<TriggerRegion, { type: 'rect' }>;
    /** Spread over this many seconds, each awake tile stuttering off. Omit or 0: all at once. */
    flickerSeconds?: number;
    /** Also lock every matched tile (awake or dormant) against proximity activation for good. */
    lock?: boolean;
}

/**
 * Repaint floor cells for good (draining a channel, opening sealed floor or a wall) through
 * `TerrainManager.replaceFloorTile`. Off-grid cells and `Impassable` void are left alone.
 */
export interface TriggerActionPaintTerrain {
    type: 'paintTerrain';
    cells: readonly { col: number; row: number }[];
    terrain: TerrainType;
}

/**
 * Trade the places of units matching `units` with units matching `withUnits`, one pair every `intervalSeconds`
 * (the first pair after one interval; 0 trades every pair at once). Living units are paired in engine order when the
 * action runs; extras on either side stay put, and a pair that loses a member before its turn is skipped.
 *
 * The interval counts sim ticks, not world time, so the trades keep going through a Time Stop: put a `timeStop`
 * action before this one for a staged scene. Pending trades are serialized with the trigger state.
 */
export interface TriggerActionSwapUnits {
    type: 'swapUnits';
    units: TriggerUnitFilter;
    withUnits: TriggerUnitFilter;
    /** Only `withUnits` standing in this rect of grid cells are used. */
    region?: Extract<TriggerRegion, { type: 'rect' }>;
    intervalSeconds: number;
}

/** One posed figure of an echo. */
export interface EchoFigureDef {
    /** Character sprite key (`UnitDefEntry.characterSpriteKey`). */
    sprite: string;
    /** Offset (px) of the figure's centre from the echo's `at`. */
    dx: number;
    dy: number;
    /** Mirror the sprite. */
    faceLeft?: boolean;
    /** Appears this many seconds into the scene. Default 0. */
    enterAtSec?: number;
    /** Sprite tint. Default a pale blue. */
    tint?: number;
}

/** A short memory played over the battlefield: pale posed figures and one line of text. */
export interface EchoDef {
    id: string;
    figures: readonly EchoFigureDef[];
    line: string;
    /** Length of the scene and of its Time Stop (capped at `MAX_TIME_STOP_TICK_SECONDS`). */
    seconds: number;
}

/**
 * Play the next echo: `echoes[counterVariable]`, then raise that battle variable by 1. Triggers that share `echoes`
 * and `counterVariable` therefore play the scenes in list order, whichever fires first. Past the end it does nothing.
 * The world is stopped (nobody exempt) while the scene plays.
 */
export interface TriggerActionPlayEcho {
    type: 'playEcho';
    echoes: readonly EchoDef[];
    counterVariable: string;
    /** World px the figures are placed around. */
    at: { x: number; y: number };
}

/** One thing somebody says over their head. */
export interface SpokenLine {
    /** The living unit that says it (the first one with this character id). */
    characterId: string;
    text: string;
    /** `'shadow'`: something else speaking through them. Default `'plain'`. */
    voice?: 'plain' | 'shadow';
}

/** Lines over units' heads, one after the other, each long enough to read. Render-only, apart from the pause. */
export interface TriggerActionSpeak {
    type: 'speak';
    lines: readonly SpokenLine[];
    /** The battle waits until the last line is over. */
    holdBattle?: boolean;
}

export type TriggerAction =
    | TriggerActionSpawnWave
    | TriggerActionLightWave
    | TriggerActionWakeSpecialTiles
    | TriggerActionExtinguishSpecialTiles
    | TriggerActionPaintTerrain
    | TriggerActionSwapUnits
    | TriggerActionPlayEcho
    | TriggerActionSpeak
    /** Every living unit of this character dies the usual way (events, corpse, objectives), also one nobody can hit. */
    | { type: 'defeatUnits'; characterId: string }
    /** Throw the dark edge back (`directors/nightfall`). It comes on again by itself. */
    | { type: 'pushDarkEdge'; tiles: number; seconds: number }
    | { type: 'message'; text: string; npcId?: string }
    | { type: 'revealObjectives'; objectiveIds: string[] }
    | { type: 'setTriggerEnabled'; triggerId: string; enabled: boolean }
    /** Set a battle variable (`game/battleVariables.ts`); read back with `battleVariableAtLeast`. */
    | { type: 'setBattleVariable'; variable: string; value: number }
    /** Add `amount` (may be negative) to a battle variable; an unset one counts from 0. */
    | { type: 'addBattleVariable'; variable: string; amount: number }
    /** Stop time for everyone for `seconds` of tick time (capped at `MAX_TIME_STOP_TICK_SECONDS`). */
    | { type: 'timeStop'; seconds: number }
    /** Rings spreading from a world point (px) out to `radiusPx` over `seconds`. Render-only. */
    | { type: 'pulse'; at: { x: number; y: number }; radiusPx: number; seconds: number; colors?: readonly number[] }
    /** Add `tag` to every living unit matching `units` (e.g. `UnitTag.Cutscene` on the heroes for a finale). */
    | { type: 'addUnitTag'; units?: TriggerUnitFilter; tag: UnitTag }
    /** End the battle in victory now, recording `missionResult` (default 'victory'). */
    | { type: 'victory'; missionResult?: string };

// ---- Trigger --------------------------------------------------------------

export interface TriggerDef {
    /** Stable id: referenced by `triggerFired`, `setTriggerEnabled`, level-event `afterTrigger`, and checkpoints. */
    id: string;
    /** Any one of these firing runs the trigger. */
    events: TriggerEvent[];
    /** All must hold when the event fires (implicit AND). Omit for none. */
    conditions?: TriggerCondition[];
    /** Run in order. */
    actions: TriggerAction[];
    /** Default true. A disabled trigger ignores its events until a `setTriggerEnabled` action turns it on. */
    enabled?: boolean;
    /** Default true: after the actions run once, the trigger never runs again. */
    fireOnce?: boolean;
}
