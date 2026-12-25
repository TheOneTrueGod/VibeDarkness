/**
 * UnitAIContext type system.
 *
 * Each AI tree defines its own context interface (in its folder's context.ts).
 * UnitAIContext is a discriminated union keyed on `aiTree`.
 */

export type { UnitAIContextBase } from './contextBase';

import type { UnitAIContextBase } from './contextBase';
import type { DefaultAITreeContext } from './default/context';
import type { AlphaWolfBossAITreeContext } from './alphaWolfBoss/context';
import type { DisplacerBossAITreeContext } from './displacerBoss/context';
import type { DisplacerCloneAITreeContext } from './displacerClone/context';
import type { AggroWanderAITreeContext } from './aggroWander/context';
import type { LanternitePatrolAITreeContext } from './lanternitePatrol/context';
import type { LanterniteNetworkAITreeContext } from './lanterniteNetwork/context';
import type { HuntAITreeContext } from './hunt/context';
import type { PetAITreeContext } from './pet/context';
import type { SwarmlingNetworkAITreeContext } from './swarmlingNetwork/context';
import type { NetworkHuntAITreeContext } from './networkHunt/context';
import type { SentryPatrolAITreeContext } from './sentryPatrol/context';
import type { CourtMagicianAITreeContext } from './courtMagician/context';
import type { GardenNodeAITreeContext } from './gardenNode/context';
import type { BoardPieceAITreeContext } from './boardPiece/context';
import type { ScriptedBossAITreeContext } from './scriptedBoss/context';

/** Maps tree IDs to their typed context shape. Extend when adding a new tree. */
export interface AITreeContextMap {
    default: DefaultAITreeContext;
    alphaWolfBoss: AlphaWolfBossAITreeContext;
    displacerBoss: DisplacerBossAITreeContext;
    displacerClone: DisplacerCloneAITreeContext;
    aggroWander: AggroWanderAITreeContext;
    lanternitePatrol: LanternitePatrolAITreeContext;
    lanterniteNestIdle: UnitAIContextBase & { aiTree: 'lanterniteNestIdle' };
    lanterniteNetwork: LanterniteNetworkAITreeContext;
    hunt: HuntAITreeContext;
    pet: PetAITreeContext;
    swarmlingNetwork: SwarmlingNetworkAITreeContext;
    networkHunt: NetworkHuntAITreeContext;
    sentryPatrol: SentryPatrolAITreeContext;
    courtMagician: CourtMagicianAITreeContext;
    gardenNode: GardenNodeAITreeContext;
    boundFixture: UnitAIContextBase & { aiTree: 'boundFixture' };
    boardPiece: BoardPieceAITreeContext;
    scriptedBoss: ScriptedBossAITreeContext;
}

export type AITreeId = keyof AITreeContextMap;

/** Uninitialized context (before first AI tick or for non-AI units). */
export interface UnitAIContextUninitialized extends UnitAIContextBase {
    aiTree?: undefined;
}

/** Discriminated union of all tree contexts + uninitialized fallback. */
export type UnitAIContext = AITreeContextMap[AITreeId] | UnitAIContextUninitialized;

/**
 * Initialize or narrow a unit's AI context for a specific tree.
 * Preserves shared fields (aiState, targetUnitId) when switching.
 */
export function initTreeContext<K extends AITreeId>(
    treeId: K,
    existing?: UnitAIContext,
): AITreeContextMap[K] {
    return { ...existing, aiTree: treeId } as AITreeContextMap[K];
}
