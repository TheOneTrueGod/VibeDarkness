/**
 * UnitAITree types - Tree-based AI where each unit runs its own AI.
 * Nodes have actions and edge conditions; edges only transition within the same tree (type-safe).
 */

import type { Unit } from '../Unit';
import type { Effect } from '../../effects/Effect';
import type { SpecialTile } from '../../specialTiles/SpecialTile';
import type { DarkEdge } from '../../lighting/pitchDark';
import type { BattleOrder } from '../../types';
import type { MapSegmentPOI } from '../../../terrain/segmentSchema';
import type { NinjutsuManager } from '../../ninjutsu/NinjutsuManager';
import type { MapNetworkManager } from '../../managers/mapNetwork/MapNetworkManager';
import type { AINav } from './aiNav';
import type { BoardMovePlan } from '../../boardPieces/boardTypes';

/** Light source for AI (e.g. Torch effect, crystal tile). */
export interface AILightSource {
    id: string;
    col: number;
    row: number;
    emission: number;
    radius: number;
}

/** Read-only context passed to AI nodes. Engine provides implementation. */
export interface AIContext {
    gameTick: number;
    gameTime: number;
    getUnit(id: string): Unit | undefined;
    getUnits(): Unit[];
    getSpecialTiles(): SpecialTile[];
    getAliveDefendPoints(): SpecialTile[];
    getLightSources(): AILightSource[];
    terrainManager: {
        grid: {
            worldToGrid: (x: number, y: number) => { col: number; row: number };
            gridToWorld: (col: number, row: number) => { x: number; y: number };
        };
        /** Unit-walkable at a world position (floor layer included). Optional: test stubs may omit it. */
        isPassable?(worldX: number, worldY: number): boolean;
    } | null;
    /** How nodes move units: set a walk goal, the PathfindingManager plans the path. See `aiNav.ts`. */
    nav: AINav;
    queueOrder(atTick: number, order: BattleOrder): void;
    /** True when `unitId` has an order queued for this tick or later. */
    hasPendingOrderForUnit?(unitId: string): boolean;
    emitTurnEnd(unitId: string): void;
    generateRandomInteger(min: number, max: number): number;
    WORLD_WIDTH: number;
    WORLD_HEIGHT: number;
    hasLineOfSight(fromX: number, fromY: number, toX: number, toY: number): boolean;
    cancelActiveAbility(unitId: string, abilityId: string): void;
    /**
     * Ids of units this unit bumped into (crowd-spacing overlap) this tick. Optional — engines
     * without crowd spacing (and most tests) omit it, meaning nobody ever bumps.
     */
    getBumpedUnitIds?(unitId: string): readonly string[];
    /** Spawn a purely visual effect (the sentry alert howl and mark). Omitted in tests that do not render. */
    addEffect?(effect: Effect): void;
    /** Announce that `unitId` became alerted (emits `unit_alerted`). Omitted in tests that have no event bus. */
    emitUnitAlerted?(unitId: string, targetUnitId?: string): void;
    getAbilityUsesThisRound?(unitId: string, abilityId: string): number;
    /** Named battle-wide numbers; read them with `getBattleVariable(context, id)`. Omitted by most test stubs. */
    battleVariables?: Record<string, number>;
    /** Where the pitch dark ends, or null without a dark edge (`engine.getDarkEdge`). Omitted by most test stubs. */
    getDarkEdge?(): DarkEdge | null;
    /**
     * Activate a board piece with a planned move (`game/boardPieces/boardPieceActivation.ts`): telegraph now, play
     * it `leadSec` world seconds later. False when the piece is busy or not a living board piece. Omitted in
     * engines that cannot drive board pieces (most tests); the `boardPiece` tree then holds still.
     */
    activateBoardPiece?(unit: Unit, plan: BoardMovePlan, leadSec: number): boolean;
    /** Map POIs available for AI targeting (e.g. nest sites for swarmlings). Optional — not all engines provide this. */
    mapPOIs?: readonly MapSegmentPOI[];
    /** Ninjutsu pool manager for throttling enemy attacks. Absent when ninjutsu is not configured for this session. */
    ninjutsuManager?: NinjutsuManager;
    /**
     * Read-only query surface onto the map network graph (node/edge structure, unit
     * membership/ownership). `Pick<...>` deliberately excludes `tick`/`loadFromSegments` — AI
     * trees may only query the graph, never mutate it. Optional — not all engines provide this.
     */
    mapNetwork?: Pick<
        MapNetworkManager,
        | 'getNode'
        | 'getNeighborIds'
        | 'getNeighborNodes'
        | 'findNodeContainingPosition'
        | 'findNodeForUnit'
        | 'getUnitIdsInNode'
        | 'getUnitCountsByCharacterId'
        | 'getOwnerCharacterId'
        | 'getAllNodeIds'
    >;
}

/** Node ID within a tree. Format: <tree_name>_<node_name> */
export type AINodeId = string;

/** Edge condition: when true, transition to target node. Target must be in same tree. */
export interface AIEdgeCondition<
    _TTreeName extends string,
    TNodeIds extends AINodeId = AINodeId,
> {
    /** Target node ID (must exist in same tree). */
    targetNodeId: TNodeIds;
    /** Returns true when this edge should be taken. */
    evaluate(unit: Unit, context: AIContext): boolean;
}

/** Actions a node performs when executed. Does NOT directly queue abilities. */
export interface AINodeActions {
    /** Execute this turn's actions (movement, state updates). May trigger ability selection via shared helpers. */
    execute(unit: Unit, context: AIContext): void;
}

/** A single node in a UnitAITree. */
export interface AINode<
    TTreeName extends string,
    TNodeIds extends AINodeId = AINodeId,
> {
    readonly nodeId: TNodeIds;
    readonly actions: AINodeActions;
    /** Edge conditions evaluated in order; first true condition triggers transition. */
    readonly edges: readonly AIEdgeCondition<TTreeName, TNodeIds>[];
}

/** UnitAITree: named tree with nodes. Nodes can only transition to other nodes in this tree. */
export interface UnitAITree<TTreeName extends string = string, TNodeIds extends AINodeId = AINodeId> {
    readonly name: TTreeName;
    readonly entryNodeId: TNodeIds;
    readonly nodes: Readonly<Record<TNodeIds, AINode<TTreeName, TNodeIds>>>;
}

/** Type guard: target node exists in tree. */
export function isNodeInTree<T extends UnitAITree>(
    tree: T,
    nodeId: string,
): nodeId is Extract<keyof T['nodes'], string> {
    return nodeId in tree.nodes;
}
