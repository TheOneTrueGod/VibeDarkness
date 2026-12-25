/**
 * UnitAITree - Per-unit AI system. Each unit runs its own tree.
 */

import type { UnitAITree } from './types';
import { DEFAULT_AI_TREE } from './default';
import { ALPHA_WOLF_BOSS_AI_TREE } from './alphaWolfBoss';
import { DISPLACER_BOSS_AI_TREE } from './displacerBoss';
import { DISPLACER_CLONE_AI_TREE } from './displacerClone';
import { AGGRO_WANDER_AI_TREE } from './aggroWander';
import { LANTERNITE_PATROL_AI_TREE } from './lanternitePatrol/index';
import { LANTERNITE_NEST_IDLE_TREE } from './lanterniteNestIdle/index';
import { LANTERNITE_NETWORK_AI_TREE } from './lanterniteNetwork/index';
import { HUNT_AI_TREE } from './hunt/index';
import { PET_AI_TREE } from './pet/index';
import { SWARMLING_NETWORK_AI_TREE } from './swarmlingNetwork/index';
import { NETWORK_HUNT_AI_TREE } from './networkHunt/index';
import { SENTRY_PATROL_AI_TREE } from './sentryPatrol/index';
import { COURT_MAGICIAN_AI_TREE } from './courtMagician/index';
import { GARDEN_NODE_AI_TREE } from './gardenNode/index';
import { BOUND_FIXTURE_AI_TREE } from './boundFixture/index';
import { BOARD_PIECE_AI_TREE } from './boardPiece/index';
import { SCRIPTED_BOSS_AI_TREE } from './scriptedBoss/index';

export type { AIContext, AILightSource, UnitAITree, AINode, AIEdgeCondition, AINodeId } from './types';
export { isNodeInTree } from './types';
export { runUnitAI, getCurrentNodeId, setCurrentNodeId } from './runner';
export {
    ROUND_DURATION,
    distance,
    everyAITicks,
    findEnemies,
    getEnemiesInPerceptionAndLOS,
    buildResolvedTargets,
    getDefendPointFromContext,
    getOrPickClosestDefendPoint,
    queueWaitAndEndTurn,
    applyAIMovementToPosition,
    applyAIMovementToUnit,
    pickBestAbility,
    tryQueueAbilityOrder,
} from './utils';
export type { GridLike } from './utils';
export type { AINav } from './aiNav';
export { createAINav } from './aiNav';
export { keepAIRangeDuringCastRecovery } from './aiCastRecovery';

export type {
    UnitAIContext,
    UnitAIContextBase,
    UnitAIContextUninitialized,
    AITreeContextMap,
    AITreeId,
} from './contextTypes';
export { initTreeContext } from './contextTypes';

export { DEFAULT_AI_TREE } from './default';
export type { DefaultNodeId, DefaultAITreeContext } from './default';
export { ALPHA_WOLF_BOSS_AI_TREE } from './alphaWolfBoss';
export type { AlphaWolfBossNodeId, AlphaWolfBossAITreeContext } from './alphaWolfBoss';
export { DISPLACER_BOSS_AI_TREE } from './displacerBoss';
export type { DisplacerBossNodeId, DisplacerBossAITreeContext } from './displacerBoss';
export { DISPLACER_CLONE_AI_TREE } from './displacerClone';
export type { DisplacerCloneNodeId, DisplacerCloneAITreeContext } from './displacerClone';
export { AGGRO_WANDER_AI_TREE } from './aggroWander';
export type { AggroWanderNodeId, AggroWanderAITreeContext } from './aggroWander';

export { LANTERNITE_PATROL_AI_TREE } from './lanternitePatrol/index';
export type { LanternitePatrolAITreeContext } from './lanternitePatrol/context';
export { LANTERNITE_NETWORK_AI_TREE } from './lanterniteNetwork/index';
export type { LanterniteNetworkAITreeContext, LanterniteNetworkNodeId } from './lanterniteNetwork/context';
export { HUNT_AI_TREE } from './hunt/index';
export type { HuntNodeId, HuntAITreeContext } from './hunt/index';
export { SWARMLING_NETWORK_AI_TREE } from './swarmlingNetwork/index';
export type { SwarmlingNetworkAITreeContext, SwarmlingNetworkNodeId } from './swarmlingNetwork/index';
export { NETWORK_HUNT_AI_TREE } from './networkHunt/index';
export type { NetworkHuntAITreeContext, NetworkHuntNodeId } from './networkHunt/index';
export { SENTRY_PATROL_AI_TREE, wakeSleepingSentryFromContact } from './sentryPatrol/index';
export type { SentryPatrolAITreeContext, SentryPatrolNodeId } from './sentryPatrol/index';

/** Registry: tree ID -> tree. */
const TREE_REGISTRY: Record<string, UnitAITree> = {
    default: DEFAULT_AI_TREE,
    alphaWolfBoss: ALPHA_WOLF_BOSS_AI_TREE,
    displacerBoss: DISPLACER_BOSS_AI_TREE,
    displacerClone: DISPLACER_CLONE_AI_TREE,
    aggroWander: AGGRO_WANDER_AI_TREE,
    lanternitePatrol: LANTERNITE_PATROL_AI_TREE,
    lanterniteNestIdle: LANTERNITE_NEST_IDLE_TREE,
    lanterniteNetwork: LANTERNITE_NETWORK_AI_TREE,
    hunt: HUNT_AI_TREE,
    pet: PET_AI_TREE,
    swarmlingNetwork: SWARMLING_NETWORK_AI_TREE,
    networkHunt: NETWORK_HUNT_AI_TREE,
    sentryPatrol: SENTRY_PATROL_AI_TREE,
    courtMagician: COURT_MAGICIAN_AI_TREE,
    gardenNode: GARDEN_NODE_AI_TREE,
    boundFixture: BOUND_FIXTURE_AI_TREE,
    boardPiece: BOARD_PIECE_AI_TREE,
    scriptedBoss: SCRIPTED_BOSS_AI_TREE,
};

export function getUnitAITree(treeId: string): UnitAITree | null {
    return TREE_REGISTRY[treeId] ?? null;
}
