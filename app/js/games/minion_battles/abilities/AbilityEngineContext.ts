import type { EngineContext } from '../game/EngineContext';
import type { Unit } from '../game/units/Unit';
import type { Effect } from '../game/effects/Effect';
import type { EventBus } from '../game/EventBus';
import type { TerrainManager } from '../terrain/TerrainManager';
import type { TerrainLayerManager } from '../game/TerrainLayerManager';
import type { Projectile } from '../game/projectiles/Projectile';
import type { Deployable, DeployableQuery } from '../game/deployables/Deployable';
import type { SpawnSource, ResolvedTarget } from '../game/types';
import type { PassiveBonuses } from '../../../researchTrees/types';
import type { FieldObjectManager } from '../game/fieldObjects/FieldObjectManager';
import type { LaneSurgeField } from '../game/laneSurges/laneSurgeField';
import type { SpawnDefinition } from '../game/units/spawning/spawnDefinition';

/**
 * Shared engine context for ability implementations.
 * Replaces per-file `GameEngineLike` interfaces with a single shared type.
 * Abilities needing extra engine methods can extend via intersection.
 */
export interface AbilityEngineContext {
    getUnit(id: string): Unit | undefined;
    units: Unit[];
    addEffect(effect: Effect): void;
    addProjectile(projectile: Projectile): void;
    /** Projectiles in flight (read-only view; mutate through `addProjectile` or the projectile itself). */
    readonly projectiles?: readonly Projectile[];
    /** Imperative effect emitter (`EffectEmitter` on the full GameEngine). */
    addEffectEmitter(emitter: unknown): void;
    gameTime: number;
    /** Host's active darkness-upgrade bonuses (optional on test stubs). */
    darknessUpgradeBonuses?: PassiveBonuses;
    gameTick?: number;
    /** Base pace and actor step rates (optional on test stubs; a missing one means normal speed). */
    readonly timeManager?: EngineContext['timeManager'];
    roundNumber?: number;
    /**
     * Human player-character roster size at mission start (not pets/summons).
     * Optional on test stubs; treat a missing value as 1.
     */
    enemyScalingPlayerCount?: number;
    eventBus: EventBus;
    generateRandomInteger(min: number, max: number): number;
    requestHitPause?(frames: number): void;
    terrainManager?: TerrainManager | null;
    /** Ground/air effect layers — available on the full GameEngine, optional for test stubs. */
    terrainLayers?: TerrainLayerManager;
    addUnit?(unit: Unit, spawnSource?: SpawnSource): void;
    /** Spawn units from a `SpawnDefinition` (full GameEngine; optional for test stubs). E.g. `spawnPetForOwner`. */
    spawnUnit?(def: SpawnDefinition, spawnSource?: SpawnSource): Unit[];
    /** The local player's id — used by tooltip helpers that have no caster. */
    localPlayerId?: string;
    /** Look up which research nodes a player has unlocked in a given tree. */
    getPlayerResearchNodes?(playerId: string, treeId: string): string[];
    /** Interrupt a unit mid-cast and refund any queued abilities. */
    interruptUnitAndRefundAbilities?(unit: Unit): void;
    /** Deployable queries — available on the full GameEngine, optional for test stubs. */
    findDeployables?(query: DeployableQuery): Deployable[];
    consumeDeployable?(deployable: Pick<Deployable, 'id' | 'kind'>, durabilityCost?: number): boolean;
    /** Order queue — available on the full GameEngine, optional for test stubs. */
    state?: {
        orderMgr: {
            queueOrder(
                atTick: number,
                order: { unitId: string; abilityId: string; targets: ResolvedTarget[]; castPriority?: number; followUpOf?: string },
            ): void;
            /** True when `unitId` has an order queued for this tick or later. */
            hasAnyPendingOrderForUnit?(unitId: string): boolean;
            /** Drop every order queued for `unitId` from now on. */
            dropPendingOrdersForUnit?(unitId: string): number;
        };
        fieldObjects?: FieldObjectManager;
        laneSurges?: LaneSurgeField;
    };
}
