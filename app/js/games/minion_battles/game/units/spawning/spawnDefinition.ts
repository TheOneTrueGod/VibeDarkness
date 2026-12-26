/**
 * SpawnDefinition — the single, strongly-typed contract for "what/where/AI-state" describing a
 * unit to be spawned. Every spawn code path (mission bootstrap, level events, nest ticks,
 * abilities) resolves down to one or more of these and hands them to `spawnUnit()`
 * (./spawnUnit.ts), the single code path allowed to construct and add a unit to the battle.
 *
 * Decision logic (which role, which POI, which angle) stays caller-side — a SpawnDefinition only
 * ever carries already-decided, concrete values. See game/lanternite/AGENTS.md for the ecology
 * background this was built to unify.
 */

import type { TeamId } from '../../teams';
import type { UnitTag } from '../unitTag';
import type { SentryPatrolConfig } from '../unitAI/sentryPatrol/context';
import type { AISettings, EphemeralExpiryPolicy, UnitCombatSettings } from '../unitTypes';
import type {
    LanterniteNestMissionConfig,
    SwarmNestMissionConfig,
} from './nestMissionConfigs';

/** Where to place a spawned unit. */
export type SpawnPlacement =
    | { kind: 'fixedWorld'; x: number; y: number }
    | { kind: 'fixedGrid'; col: number; row: number }
    | { kind: 'edgeOfMap' }
    | {
          kind: 'anywhere';
          inDarkness?: boolean;
          target?: { x: number; y: number; radius: number };
          zoneId?: string;
          /** Inclusive box of grid cells. `zoneId` wins over it; it wins over `target`. */
          rect?: { minCol: number; minRow: number; maxCol: number; maxRow: number };
          /** Area short of valid tiles → the rest spawn anywhere on the map (same `inDarkness`). */
          fallbackToAnywhere?: boolean;
      }
    | { kind: 'closestToPlayers'; inDarkness?: boolean }
    | {
          kind: 'closestEnemySpawnPoint';
          /** Tiles within this radius (in cells) of the POI are candidates. 0 = the POI cell itself. */
          radius?: number;
          inDarkness?: boolean;
          matchesTags?: string[];
      }
    | {
          kind: 'networkNearestOwnedLeaf';
          /** Only leaf nodes owned by one of these characterIds are eligible. Omit to match any owned leaf node. */
          ownerCharacterIds?: string[];
          /** Tiles within this radius (in cells) of the node are candidates. 0 = the node's own cell. */
          radius?: number;
          inDarkness?: boolean;
          /** Max distance (in tiles) from the nearest living player for a leaf node to be eligible. Omitted = no cap. */
          maxDistance?: number;
      }
    | {
          kind: 'relativeToUnit';
          anchorUnitId: string;
          /** Random annulus around the anchor (default min = anchor's own radius). */
          minRadiusPx?: number;
          maxRadiusPx: number;
          /** Explicit fixed offset instead of a random annulus draw, when set. */
          fixedOffset?: { dx: number; dy: number };
      }
    | {
          /**
           * `distanceTiles` from `from` toward the map edge nearest `from` (`towardNearestEdge.ts`).
           * Falls back to the nearest in-bounds, passable tile with no unit on it; `from`'s own tile never
           * counts. Each unit of a stacked spawn takes its own tile.
           */
          kind: 'towardNearestEdge';
          from: { x: number; y: number };
          distanceTiles: number;
      }
    | {
          /**
           * Evenly spaced on a circle of `radiusPx` round (`x`, `y`) (`ringAround.ts`). A slot in a wall or on a
           * tile with a living unit is nudged to the nearest open tile walkable from the centre, at most
           * `maxNudgeTiles` (default {@link RING_AROUND_DEFAULT_NUDGE_TILES}) past the ring. Deterministic (no RNG).
           */
          kind: 'ringAround';
          x: number;
          y: number;
          radiusPx: number;
          /** Angle of the first slot in radians. Default 0 (right of the centre). */
          startAngle?: number;
          maxNudgeTiles?: number;
      }
    | {
          /**
           * The passable tile with no living unit on it nearest the cell holding (`x`, `y`): Chebyshev
           * rings outward from that cell, first valid cell in ring order, placed at the cell centre.
           * Each unit of a stacked spawn takes its own tile. Nothing within `maxRadiusTiles` (default
           * {@link NEAREST_OPEN_TO_DEFAULT_RADIUS_TILES}) → no spawn. Deterministic (no RNG), so it suits
           * a clicked point decided on one client and replayed on every other.
           */
          kind: 'nearestOpenTo';
          x: number;
          y: number;
          maxRadiusTiles?: number;
      };

/** Default distance, in tiles, a `ringAround` placement may nudge a unit past its ring. */
export const RING_AROUND_DEFAULT_NUDGE_TILES = 3;

/** Default ring-search radius, in tiles, of a `nearestOpenTo` placement. */
export const NEAREST_OPEN_TO_DEFAULT_RADIUS_TILES = 6;

/**
 * Resolved AI-hookup state to apply to the spawned unit. Each variant carries only concrete,
 * already-decided values — never decision logic. `unitAITreeId` (on SpawnDefinition itself)
 * still needs to be set explicitly by the caller; this union only supplies the state the chosen
 * tree consumes (see game/units/unitAI/index.ts's TREE_REGISTRY for which tree expects what).
 */
export type SpawnAiHookup =
    | { kind: 'none' }
    | {
          kind: 'lanternite';
          /** Legacy non-networked patrol. */
          patrolFarWorld?: { x: number; y: number };
          patrolLeg?: 'toFar' | 'toNest';
          /** Networked lanternite. */
          role?: 'scout' | 'defender';
          targetNestPoiId?: string;
          /** Scout only — scoutConstruction.ts reads nestConfig.scoutConstructionSec. */
          nestConfig?: LanterniteNestMissionConfig;
          constructionAngle?: number;
          attackReadyAtGameTime?: number;
          nestOwnerUnitId?: string;
      }
    | { kind: 'lanterniteNest'; nestConfig: LanterniteNestMissionConfig; homeNestPoiId?: string }
    | { kind: 'swarm'; orbitAngle?: number; nestOwnerUnitId?: string }
    | { kind: 'swarmNest'; nestConfig: SwarmNestMissionConfig; homeNestPoiId?: string }
    | { kind: 'pet'; ownerUnitId: string; defId: string }
    | ({ kind: 'sentryPatrol' } & SentryPatrolConfig);

export interface SpawnDefinition {
    // ---- what ----
    characterId: string;
    name?: string;
    hp?: number;
    speed?: number;
    stackSize?: number;
    abilities: string[];
    aiSettings?: AISettings | null;
    radius?: number;
    unitTags?: UnitTag[];
    teamId: TeamId;
    /** Default 'ai'. */
    ownerId?: string;
    controlGroupId?: string;
    controllable?: boolean;
    combatSettings?: UnitCombatSettings;
    /** Absolute gameTime after which this unit despawns (ephemeral summons). */
    ephemeralDespawnAtGameTime?: number | null;
    /** What happens at `ephemeralDespawnAtGameTime` (default `'immediate'`; see `ephemeralExpiry.ts`). */
    ephemeralExpiryPolicy?: EphemeralExpiryPolicy;
    invulnerabilityGenerations?: number;
    /** Stable checkpoint id (e.g. nests referenced by lanternite patrol/hookup fields). */
    unitId?: string;
    stamina?: number;
    /** Omitted -> resolved by spawnUnit's single fallback chain (see spawnUnit.ts). */
    unitAITreeId?: string;

    // ---- where ----
    placement: SpawnPlacement;

    // ---- AI state ----
    /** Default { kind: 'none' }. */
    aiHookup?: SpawnAiHookup;

    // ---- batch ----
    /** Default 1. spawnUnit() loops internally and returns one Unit per successful placement. */
    count?: number;
}
