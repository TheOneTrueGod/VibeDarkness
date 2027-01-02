/**
 * Unit - Base class for all units in the battle.
 *
 * Holds HP, team, owner, speed, resources, active abilities, wait lockout, and movement.
 * Supports waypoint-based pathfinding movement with terrain speed modifiers.
 * Subclasses define per-character defaults.
 */

import type { PathCell } from '../../terrain/pathCell';
import { PassiveStatKey, type AbilityModifier, type PassiveBonuses } from '../../../../researchTrees/types';
import type { ItemRoundStartRecoveryCharge } from '../../character_defs/items/types';
import { applyPassiveBonusToBase } from '../../../../researchTrees/passiveBonuses';
import { MOVEMENT_BASE_MAX, MOVEMENT_BASE_RECOVERY_PER_ROUND } from '../../resources/Movement';
import { GameObject, generateGameObjectId } from '../GameObject';
import { type TeamId } from '../teams';
import type { ActiveAbility } from '../types';
import type { AbilityNote } from '../AbilityNote';
import type { AbilitySource } from '../../abilities/abilitySources';
import { linkReservedSlots, type Resource } from '../../resources/Resource';
import type { DamageApplyOptions, EventBus } from '../EventBus';
import { refundAbilityCost, spendAbilityCost, type AbilityStatic } from '../../abilities/Ability';
import type { ActorAnimationState } from '../animation/actorAnimation';
import {
    addRecoveryChargeToUnitAbilities,
    canUseAbilityNow,
    consumeAbilityUse as consumeAbilityUseUtil,
    ensureAbilityRuntimeState as ensureAbilityRuntimeStateUtil,
    syncNestedCardAbilityState,
} from '../../abilities/abilityUses';
import type { ResolvedTarget } from '../types';
import type { Buff } from '../../buffs/Buff';
import type { TerrainAccessId } from '../../terrain/TerrainType';
import { LIFTED_BUFF_TYPE } from '../../buffs/liftedBuffType';
import { DEFAULT_UNIT_RADIUS } from './unit_defs/unitConstants';
import {
    getDefaultRadius,
    getUnitCombatCcDef,
    getUnitComponentSpecs,
    getUnitFlatDamageReductions,
    getUnitDamageTakenMultipliers,
    getUnitTerrainCrushDamage,
    getUnitCrowdMassOverride,
    getUnitSensesDef,
    isCharacterVisibleInDarkness,
    isIntangibleCharacter,
    PLAYER_CHARACTER_ID,
    resolvePlayerUnitRadius,
} from './unit_defs/unitDef';
import { evaluateSwapTriggers } from '../../abilities/abilitySwap';
import { UnitTag } from './unitTag';
import type { EngineContext } from '../EngineContext';
import { tickUnitActiveAbilities } from './unitAbilityTick';
import { localNow } from '../time/actorClock';
import type { Plan, TacticalPlan, InterruptFlag } from './unitAI/plans/types';
import {
    cancelUnitActiveAbility,
    executeUnitAbility,
    interruptUnitAbilities,
    preemptUnitAbilities,
    unitRoundStart,
} from './unitAbilityLifecycle';
import type { HoverFlightState } from './hoverFlight';
import type { PendingDeath } from './pendingDeath';
import type { HeldConjuredWeaponState } from '../conjuredWeapons/registry';
import type {
    ActiveCastBehaviourRecord,
    AISettings,
    ApplyKnockbackParams,
    DamageModifier,
    EphemeralExpiryPolicy,
    KnockbackState,
    NudgeState,
    UnitAbilityRuntimeState,
    UnitCombatSettings,
    UnitConfig,
    UnitMovement,
    UnitWalkIntent,
    UnitWalkGoal,
} from './unitTypes';
import { attachDefComponents, type UnitComponentInstance } from './components/unitComponent';
import './components/builtinComponents';
import { isUnitBurrowing } from './components/burrowingNow';
import { createCcArmourState, tickHardCcChainDecayAtRoundEnd, type UnitCcArmourState } from '../../crowdControl/ccArmourState';
import { serializeUnit } from './unitToJSON';
import { applySerializedUnitState, normalizeLegacyUnitIdentity } from './unitFromJSON';
import { moveUnitToward } from './unitCellSlide';
import { applyKnockbackToUnit } from './unitKnockback';
import { applyNudgeToUnit } from './unitNudge';
import { getUnitEffectiveSpeed, unitHasIFrames, isUnitInJuggernautWindow, getUnitLungeDistance } from './unitAbilityQueries';
import { updateUnit, tickUnitMovement, type UnitMovementTickOptions, setUnitMovement, clearUnitMovement, invalidateUnitMovementPath, setUnitWalkGoal, endWalkQueuedBeforeCast } from './unitMovementTick';
import type { DamageTakenMultiplier, FlatDamageReduction } from './flatDamageReduction';
import { applyDamageToUnit, applyDamageToUnitDetailed, tickUnitDarknessCorruption, type DamageBreakdown, type PendingFrozenHit } from './unitDamage';
import type { FrozenHitPolicy } from '../time/timeConstants';
import type { UnitTerrainHazardState } from '../terrainHazards/drowning';
import type { UnitLastTile } from '../terrainEffects/tileTransitions';
import type { SteerDirection } from '../realtime/realtimeTypes';
import { MIN_EFFECTIVE_MAX_HP_PCT } from './injury';
import type { UnitStatistics } from './unitStatistics';
import type { SenseGrant, SenseProfile } from '../visibility/senses';

export type {
    AISettings,
    ApplyKnockbackParams,
    DamageModifier,
    EphemeralExpiryPolicy,
    KnockbackSource,
    KnockbackState,
    UnitAbilityRuntimeState,
    UnitCombatSettings,
    UnitMovement,
    UnitWalkIntent,
    UnitWalkGoal,
} from './unitTypes';


import type { UnitAIContext } from './unitAI/contextTypes';
export type { UnitAIContext } from './unitAI/contextTypes';

export class Unit extends GameObject {
    hp: number;
    maxHp: number;
    /** Cumulative injury from damage taken (`injury.ts`): a "lost ceiling". Never mutates maxHp — see getEffectiveMaxHp(). */
    hpInjury: number = 0;
    /** Battle counts for stats screens (`unitStatistics.ts`). Never read by the simulation. */
    statistics: UnitStatistics = {};
    /**
     * Fraction of base max HP removed at fight start because the character was hungry (0, 0.25 or 0.5).
     * Informational: maxHp is already lowered when this is set (see `applyFightStartHunger`).
     */
    hungerPenalty: number = 0;
    /** Number of units in this stack. `hp` tracks the frontmost member; damage cascades through the rest. */
    stackSize: number = 1;
    speed: number;
    teamId: TeamId;
    ownerId: string; // playerId or 'ai'
    characterId: string;
    /** Campaign portrait ID for player units (`characterId === 'player'`). */
    portraitId: string | undefined;
    name: string;

    /** Attached resource instances (Rage, Mana, etc.). */
    resources: Resource[] = [];
    /** Ability runtime state (uses and recharge charges) keyed by ability id. */
    abilityRuntime: Record<string, UnitAbilityRuntimeState> = {};
    /** Per-ability modifiers derived from research. Computed once at unit creation; never changes mid-battle. */
    abilityModifiers: Record<string, AbilityModifier> = {};
    /**
     * Former stamina stat. No longer affects use recovery.
     * Still stored so older checkpoints load.
     */
    stamina: number = 1;
    /** Stacks of movement recovery slow from spell/ability effects (1 per stack = −1 movement/round). */
    movementRecoverySlowStacks: number = 0;

    /** Movement state: grid path, optional target unit, and pathfinding tick. */
    movement: UnitMovement | null = null;

    /** Ability IDs available to this unit. */
    abilities: string[] = [];
    /**
     * Ability ids that came from the equipped weapon (after research replacements).
     * A conjured weapon hides these and restores them, uses included.
     */
    weaponAbilityIds: string[] = [];
    /** Which equipped item put each ability on the bar. See `abilities/abilitySources.ts`. */
    abilitySources: AbilitySource[] = [];
    /** Item ids equipped at battle start, core included. */
    equippedItemIds: string[] = [];
    /**
     * Conjured weapons currently held ("reloaded"), at most one per weapon def. A weapon not listed is
     * "out of ammo": its conjure card shows instead. See `game/conjuredWeapons/AGENTS.md`.
     */
    heldConjuredWeapons: HeldConjuredWeaponState[] = [];

    /** Abilities currently being executed (tick-based effects in progress). */
    activeAbilities: ActiveAbility[] = [];

    /**
     * Transient: combo depth for the next cast after a Combo Cancel follow-up. NOT serialized.
     */
    pendingComboCount?: number;
    /** Transient: the chain's ability ids so far, for the next cast after a Combo Cancel follow-up. NOT serialized. */
    pendingComboChainIds?: readonly string[];

    /** Note set by the currently executing ability (e.g. stored target position). Cleared when ability ends or is overwritten. */
    abilityNote: AbilityNote | null = null;
    /**
     * Clip an ability asked this unit to play, and when it started.
     * Renderers that do not recognize the clip leave the unit's picture unchanged.
     */
    animation: ActorAnimationState | null = null;

    /**
     * Explicit radius override (spawn config / scenarios). Undefined for nearly all units,
     * in which case radius resolves from the unit def. Serialized only when set.
     */
    radiusOverride: number | undefined = undefined;

    /** Visual radius for collision and rendering. Resolves from the unit def (portrait for players) unless overridden. */
    get radius(): number {
        if (this.radiusOverride !== undefined) return this.radiusOverride;
        if (this.characterId === PLAYER_CHARACTER_ID) return resolvePlayerUnitRadius(this.portraitId);
        return getDefaultRadius(this.characterId, DEFAULT_UNIT_RADIUS);
    }

    set radius(value: number) {
        this.radiusOverride = value;
    }

    /** AI behavior settings (only used for AI-controlled units). */
    aiSettings: AISettings | null = null;

    /** True after forced movement (knockback, ability displacement); next normal move must recalculate path. */
    pathInvalidated: boolean = false;

    /** Tick at which the PathfindingManager next refreshes this unit's path (staggered by moveJitter). */
    nextRepathTick: number = 0;

    /** navEpoch at which the last plan attempt found no route; null when the last attempt succeeded. Stops unreachable goals re-searching every tick. */
    pathFailedEpoch: number | null = null;

    /**
     * Runtime-only: this tick an ability is sliding this unit (dash, lunge, moveUnit).
     * Walk orders are kept but not advanced; CrowdSpacing treats the unit as exempt.
     * Cleared each UnitManager tick; displacement primitives re-claim while still moving.
     */
    abilityOwnsMovementThisTick: boolean = false;

    /**
     * Runtime-only: this tick an ability is carrying this unit through the air (e.g. Arrange with `flight`).
     * Wall recovery is skipped, so it passes over rock without being ejected or (for structures) shattering
     * it. Cleared with `abilityOwnsMovementThisTick`; the carrier re-claims each tick and stops on landing.
     */
    inFlightThisTick: boolean = false;

    /**
     * Durable walk destination. Survives path invalidation; cleared by clearMovement / arrival.
     * When set and `movement` is empty, movement tick repaths once the unit is free to walk.
     */
    walkIntent: UnitWalkIntent | null = null;

    /**
     * Direction the unit is being steered in, or null. A steered unit walks that way every tick with no path or
     * destination, and counts as walking. Set with `setUnitSteer` (`unitSteering.ts`), never directly. Survives
     * dashes, crowd control and `clearMovement`, so walking resumes by itself. Serialized only when set.
     */
    steer: SteerDirection | null = null;

    /**
     * Unit vector of the unit's last walking step (path or steering; dashes, knockback and shoves leave it).
     * Kept after the unit stops, so it reads as "the way it last walked". Null until it first walks.
     * Used e.g. by pet follow formations (`PetFollowFormation`) to trail behind the owner.
     */
    lastMoveHeading: { x: number; y: number } | null = null;

    /** Per-controller AI context bag (serialized via toJSON/fromJSON). */
    aiContext: UnitAIContext = {};

    /** UnitAITree ID for AI-controlled units. */
    unitAITreeId: string = 'hunt';

    /** Optional tags (crystal aura, boss UI, etc.). Serialized for checkpoints when non-empty. */
    tags: UnitTag[] = [];
    /**
     * Ability modes removed from a bar slot for this unit (slot ability id -> locked mode ids), e.g. a
     * mode that needs an ability card the unit doesn't own (`AbilityModesConfig.ownedCardModes`).
     * Set at spawn from the loadout; serialized.
     */
    lockedAbilityModes: Record<string, string[]> = {};

    /**
     * When false, this unit is never auto-assigned to a player via npc control (default true).
     * Serialized only when false.
     */
    controllable: boolean = true;

    /**
     * Control group this unit belongs to (spawn stamp or assignControl). Null when ungrouped.
     * Serialized only when non-null.
     */
    controlGroupId: string | null = null;

    /** Per-unit timing/directional seed in [0, 1]. Set once at spawn; use for jitter, timing offsets, phase spreads. */
    moveJitter: number = 0;

    /** Set when shoved out of a cell; cleared on reaching a valid cell. Runtime only; prevents cascade bounce-back. */
    shoveFromCell: { col: number; row: number } | undefined = undefined;

    /** Current medium-term AI goal; serialized as relative ticks. Null = replan on next tactical tick. */
    tacticalPlan: Plan<TacticalPlan> | null = null;

    /** Events queued since last AI tick that may invalidate plans; cleared at end of AI decision. Not serialized. */
    pendingInterrupts: Set<InterruptFlag> = new Set();

    /** Seconds remaining in spawn animation (0 = not spawning). Unit is invisible and untargetable while > 0. */
    spawnTimer: number = 0;
    /** Active terrain hazard (e.g. drowning in Water); untargetable and unable to act while set. See `game/terrainHazards/`. */
    terrainHazard: UnitTerrainHazardState | null = null;
    /** Tile at the last tile-transition check; null until the first. See `game/terrainEffects/tileTransitions.ts`. */
    lastTile: UnitLastTile | null = null;
    /** Seconds remaining in grow-in scale animation (0 = not growing). Set when spawned via nestSpawn. */
    growAnimTimer: number = 0;

    /** When using the "wait" action: earliest and latest gameTime (seconds) when the wait can end. */
    waitMinEndTime: number | null = null;
    waitMaxEndTime: number | null = null;
    /**
     * Committed wait mode for the active wait lockout (`short` / `medium` / `far`).
     * Cleared when the lockout ends. Null when not waiting.
     */
    waitAbilityMode: string | null = null;
    /**
     * Set while this unit owes an answer to a reaction frame (see `game/reactions/reactionFrame.ts`): the
     * Reactable attack it may answer. Cleared by the decision in `OrderManager` (`wait` is free; acting spends
     * 1 Reflex). Serialized, so it is part of checkpoints.
     */
    reactionPending?: { abilityId: string; casterId: string };
    /** When true, the unit holds position but retains its queued movement path for the next order. */
    movementPaused: boolean = false;

    /** Darkness corruption progress 0..1. Fills only in full darkness; drains when brighter. At 1 the needle strike begins. */
    corruptionProgress: number = 0;

    /** Crystal corruption progress 0..1. Set while this unit is actively corrupting a crystal; 0 when not corrupting. */
    crystalCorruptionProgress: number = 0;

    /** Darkness damage procs since the ring last drained away. See `darknessCorruptionDamage`. */
    darknessDamageProcCount: number = 0;

    /**
     * Seconds into the needle strike after the ring fills. Null while the ring is building or idle.
     * Damage lands when this reaches `DARKNESS_STRIKE_SECONDS`, then the ring resets.
     */
    darknessStrikeElapsed: number | null = null;

    /** Reduces effective tier of incoming tier-based knockback (see tryApplyKnockbackByTier). Def-sourced; no backing field. */
    get knockbackResistance(): number {
        return getUnitCombatCcDef(this.characterId)?.knockbackResistance ?? 0;
    }

    /** One-time damage when a structure shatters rock raised on its tile (see unitWallUnstick). Def-sourced. */
    get terrainCrushDamage(): number {
        return getUnitTerrainCrushDamage(this.characterId);
    }

    /** Def `crowdMass` override for the CrowdSpacing mass resolver (undefined = size-tier mass). Def-sourced. */
    get crowdMassOverride(): number | undefined {
        return getUnitCrowdMassOverride(this.characterId);
    }

    /** Def baseline senses (`UnitDefEntry.senses`, default `DEFAULT_UNIT_SENSES`). Def-sourced. Resolve with `getUnitSenses`. */
    get baseSenses(): Readonly<SenseProfile> {
        return getUnitSensesDef(this.characterId);
    }

    /** Always seen, and never drawn fainter in the dark (`UnitDefEntry.visibleInDarkness`). Def-sourced. */
    get visibleInDarkness(): boolean {
        return isCharacterVisibleInDarkness(this.characterId);
    }

    /**
     * Instance sense grants (research, abilities), merged over `baseSenses` by `getUnitSenses`.
     * Serialized when non-empty. Add with {@link addSenseGrant}.
     */
    senseGrants: SenseGrant[] = [];

    /**
     * Gated terrain this unit may mutate or draw on (`TerrainProperties.access`, e.g. `'brick'`).
     * Instance state (research grants it before battle), not def. Serialized when non-empty. Default
     * empty. Add with {@link grantTerrainAccess}; read by `TerrainManager` through the engine's resolver.
     */
    terrainAccess: Set<TerrainAccessId> = new Set();

    ccArmour: UnitCcArmourState = createCcArmourState();

    /** Active knockback state; unit cannot move while set. */
    knockback: KnockbackState | null = null;

    /**
     * Set when a knockback or nudge is applied; cleared after each tick's AI phase. Lets AI react to being
     * pushed even when the push (a one-tick nudge) has already ended by the time it thinks.
     */
    pushedSinceAiPhase = false;

    /**
     * Low hover carry (lift, fast flight, fall). Omitted from checkpoints while null.
     * While set, the unit cannot walk or take orders.
     */
    hoverFlight: HoverFlightState | null = null;

    /** Killed at 0 HP while being carried; dies when the carry ends (`pendingDeath.ts`). Omitted from checkpoints while null. */
    pendingDeath: PendingDeath | null = null;

    /** Active non-interrupting nudge displacement. Serialized. */
    nudge: NudgeState | null = null;

    /** Seconds this unit has spent inside an impassable tile. Serialized. */
    wallStuckTime: number = 0;

    /** Last world position where the unit was in passable terrain. Used for generic slingshot direction. */
    wallEntryPoint: { x: number; y: number } | null = null;

    /** Cardinal bounce direction for CONTROLLED_SLINGSHOT. Abilities set this before wall entry; cleared on exit to passable terrain. */
    controlledSlingshotDir: { x: number; y: number } | null = null;

    /** True while engine pilots this unit (CONTROLLED_SLINGSHOT, cinematic). No orders/movement; NOT CC; no boss armour. */
    controlled: boolean = false;
    /** Estimated game-time (seconds) at which the current controlled sequence ends. Used by the timeline UI. */
    controlledUntilTime: number | null = null;

    /** Active buffs/debuffs on this unit. Serialized for checkpoints. */
    buffs: Buff[] = [];

    /**
     * Local time (seconds): time this unit has experienced. Ability timelines (`ActiveAbility.startTime`),
     * movement and owner-clock buffs run on it. Advances per tick by `getUnitLocalStep`; equals
     * `engine.gameTime` exactly while pace and tempo are 1. Only meaningful once `localClockActive`.
     * Serialized (when active). See `game/time/AGENTS.md`.
     */
    localTime: number = 0;
    /** True once the engine has started this unit's local clock; until then readers use world time. */
    localClockActive: boolean = false;
    /** Local seconds this unit stepped on the current tick (transient; set by `advanceUnitLocalClocks`). */
    localStep: number = 0;
    /** Local seconds owed to this unit by a capped step (carried to the next tick). Serialized when non-zero. */
    timeDebt: number = 0;
    /**
     * True while this unit's tempo is 0 this tick (Time Stop, `freeze` modifier). Transient: set by
     * `advanceUnitLocalClocks` each tick. A frozen unit runs no abilities, movement, knockback or AI.
     */
    localFrozen: boolean = false;
    /** Frozen-hit policy of the Time Stop currently freezing this unit, if that stop defines one (transient). */
    frozenHitPolicyFromStop: FrozenHitPolicy | undefined;
    /**
     * Hits queued by the `'onResume'` frozen-hit policy, resolved in order on the first tick this unit's tempo
     * is above 0. Serialized when non-empty.
     */
    pendingFrozenHits: PendingFrozenHit[] = [];
    /** Flat per-hit damage reductions (see `flatDamageReduction.ts`). Serialized when non-empty. */
    flatDamageReductions: FlatDamageReduction[] = [];
    /** Conditional damage-taken multipliers (see `flatDamageReduction.ts`). Serialized when non-empty. */
    damageTakenMultipliers: DamageTakenMultiplier[] = [];
    /** Per-unit combat tuning values (optional, serialized). */
    combatSettings: UnitCombatSettings | undefined;
    /** Aggregated passive research bonuses (computed at mission start). Serialized. */
    passiveBonuses: PassiveBonuses | undefined;
    /** Item passives: recovery charges granted at every round start (from equipped items). Serialized when non-empty. */
    roundStartRecoveryCharges: ItemRoundStartRecoveryCharge[];

    /** When non-null, unit dies when GameEngine.gameTime reaches this value (displacer clones, phantom decoys, etc.). */
    ephemeralDespawnAtGameTime: number | null = null;
    /** What happens at `ephemeralDespawnAtGameTime` (`ephemeralExpiry.ts`). Serialized when not `'immediate'`. */
    ephemeralExpiryPolicy: EphemeralExpiryPolicy = 'immediate';

    /**
     * Component state slices keyed by component id (see `components/unitComponent.ts`). Declared on the unit's def
     * (`UnitDefEntry.components`) or attached on first access. Read through the typed accessors each component module
     * exports (`lanterniteStateOf`, `swarmStateOf`, `petStateOf`); serialized by `serializeUnit`.
     */
    readonly components: Map<string, UnitComponentInstance> = new Map();

    /** Generational invulnerability (>0 = invulnerable). Children get max(0, this - 1), losing invuln when counter hits 0. */
    invulnerabilityGenerations: number | null = null;

    /** Active EffectEmitters created from declarative `emitterDef` on AbilityTimingInterval. Keyed by `intervalId`. Runtime-only. */
    activeTimingEmitters: Map<string, import('../effects/EffectEmitter').EffectEmitter> = new Map();

    /** Active sustained CastBehaviours for this unit's casts, by `castBehaviourRecordKey`. Runtime-only. */
    activeCastBehaviours: Map<string, ActiveCastBehaviourRecord> = new Map();

    /**
     * Set by `unitFromJSON`: the next cast tick rebuilds `activeCastBehaviours` for sustained behaviours
     * that were mid-window when the snapshot was taken. Runtime-only.
     */
    castBehavioursNeedRehydrate = false;

    constructor(config: UnitConfig) {
        super(config.id ?? generateGameObjectId('unit'), config.x, config.y);
        this.hp = config.hp;
        this.maxHp = config.maxHp ?? config.hp;
        this.speed = config.speed;
        this.teamId = config.teamId;
        this.ownerId = config.ownerId;
        this.characterId = config.characterId;
        this.portraitId = config.portraitId;
        this.name = config.name;
        this.abilities = config.abilities ?? [];
        this.aiSettings = config.aiSettings ?? null;
        this.unitAITreeId = config.unitAITreeId ?? 'hunt';
        this.radiusOverride = config.radius;
        this.stamina = config.stamina ?? 1;
        this.combatSettings = config.combatSettings;
        this.passiveBonuses = config.passiveBonuses;
        this.roundStartRecoveryCharges = config.roundStartRecoveryCharges ?? [];
        this.ephemeralDespawnAtGameTime = config.ephemeralDespawnAtGameTime ?? null;
        this.ephemeralExpiryPolicy = config.ephemeralExpiryPolicy ?? 'immediate';
        this.stackSize = config.stackSize ?? 1;
        attachDefComponents(this, getUnitComponentSpecs(config.characterId));
        const defReductions = getUnitFlatDamageReductions(config.characterId);
        if (defReductions) this.flatDamageReductions = defReductions.map((r) => ({ ...r }));
        const defMultipliers = getUnitDamageTakenMultipliers(config.characterId);
        if (defMultipliers) this.damageTakenMultipliers = defMultipliers.map((m) => ({ ...m }));
    }

    /** Attach a resource and subscribe its event listeners. */
    attachResource(resource: Resource, eventBus: EventBus): void {
        this.resources.push(resource);
        linkReservedSlots(this.resources);
        resource.attach(this, eventBus);
    }

    /** Detach all resources and unsubscribe their event listeners. */
    detachAllResources(eventBus: EventBus): void {
        for (const resource of this.resources) {
            resource.detach(eventBus);
        }
        for (const resource of this.resources) {
            resource.reservedBy = null;
            resource.reservesFrom = null;
        }
        this.resources = [];
    }

    /** Get a resource by its ID. */
    getResource(resourceId: string): Resource | undefined {
        return this.resources.find((r) => r.id === resourceId);
    }

    /** Whether this unit is controlled by a real player (not AI). */
    isPlayerControlled(): boolean {
        return this.ownerId !== 'ai';
    }

    /** Whether this unit is alive. */
    isAlive(): boolean {
        return this.hp > 0 && this.active;
    }

    /**
     * Max HP after subtracting injury.
     * Injury is floored at MIN_EFFECTIVE_MAX_HP_PCT of maxHp (which already includes any hunger penalty).
     */
    getEffectiveMaxHp(): number {
        const pool = Math.max(0, this.maxHp);
        return Math.max(pool * MIN_EFFECTIVE_MAX_HP_PCT, pool - this.hpInjury);
    }

    /** Whether this unit takes no damage. It can still be aimed at, hit and moved; see {@link UnitTag.Invincible}. */
    isInvincible(): boolean {
        return this.tags.includes(UnitTag.Invincible) ||
            (this.invulnerabilityGenerations != null && this.invulnerabilityGenerations > 0);
    }

    /** Whether this unit is in its spawn animation (invisible and untargetable). */
    isSpawning(): boolean {
        return this.spawnTimer > 0;
    }

    /** Whether this unit is in a terrain hazard such as drowning (untargetable, cannot act). */
    isInTerrainHazard(): boolean {
        return this.terrainHazard !== null;
    }

    /**
     * Whether targeting, hitboxes, projectiles, damage, crowd spacing and pathing blockers must skip this unit:
     * Intangible, or briefly out of reach while spawning or in a terrain hazard.
     */
    isUntargetable(): boolean {
        return this.isSpawning() || this.isInTerrainHazard() || this.isIntangible();
    }

    /** Whether nothing can touch this unit: `UnitTag.Intangible`, or its character is (`UnitDefEntry.intangible`). */
    isIntangible(): boolean {
        return this.tags.includes(UnitTag.Intangible) || isIntangibleCharacter(this.characterId);
    }

    /** Return this unit's damage modifier; defaults to no bonus. */
    getDamageModifier(): DamageModifier {
        return this.combatSettings?.damageModifier ?? { flatAmt: 0, multiplier: 1 };
    }

    /** Apply damage to this unit. Returns actual damage dealt. */
    takeDamage(amount: number, sourceUnitId: string | null, eventBus: EventBus, opts?: DamageApplyOptions): number {
        return applyDamageToUnit(this, amount, sourceUnitId, eventBus, opts);
    }

    /** Apply damage to this unit, returning the full shield/armour/hp breakdown. */
    takeDamageDetailed(
        amount: number,
        sourceUnitId: string | null,
        eventBus: EventBus,
        opts?: DamageApplyOptions,
    ): DamageBreakdown {
        return applyDamageToUnitDetailed(this, amount, sourceUnitId, eventBus, opts);
    }

    /** Set movement state with a grid-cell path. Clears movement if path is empty. Sets walkIntent; clears pathInvalidated. */
    setMovement(path: PathCell[], targetUnitId: string | undefined, pathfindingTick: number, targetPixel?: { x: number; y: number }, stopRange?: number): void { setUnitMovement(this, path, targetUnitId, pathfindingTick, targetPixel, stopRange); }

    /** Clear live path and durable walk intent. */
    clearMovement(): void { clearUnitMovement(this); }

    /** Clear live path but keep walkIntent so movement can repath after forced displacement. */
    invalidateMovementPath(): void { invalidateUnitMovementPath(this); }

    /** Set a durable walk goal (unit chase or cell movement). PathfindingManager will turn this into a path. */
    setWalkGoal(goal: UnitWalkGoal): void { setUnitWalkGoal(this, goal); }

    /** Launch the unit with a knockback impulse. CC resistance is handled upstream by `tryApplyKnockbackByTier`. */
    applyKnockback(params: ApplyKnockbackParams, _eventBus: EventBus, onApplied?: (unit: Unit) => void): boolean {
        return applyKnockbackToUnit(this, params, _eventBus, onApplied);
    }

    /** Apply a non-interrupting nudge displacement (no CC gate, no path clear, no ability interrupt). */
    applyNudge(vector: { x: number; y: number }, durationSeconds: number, gameTime: number): boolean {
        return applyNudgeToUnit(this, vector, durationSeconds, gameTime);
    }

    /** Whether the unit is currently being knocked back (cannot move or act). */
    isInKnockback(): boolean {
        return this.knockback !== null;
    }

    /** Whether a hover carry currently owns this unit (cannot move or act). */
    isInHoverFlight(): boolean {
        return this.hoverFlight !== null;
    }

    /** Whether the engine is currently piloting this unit (slingshot, cinematic, etc.). */
    isControlled(): boolean {
        return this.controlled;
    }

    /**
     * Claim exclusive movement for this tick. Walk / occupancy shove / CrowdSpacing
     * treat the unit as ability-controlled until UnitManager clears the flag next tick.
     * By default the claim is the unit's own cast moving it, which ends a walk ordered before that cast
     * (`endWalkQueuedBeforeCast`). Pass `{ external: true }` when another unit's ability moves this one
     * (Arrange, pet commands): like knockback, that keeps the walk.
     */
    claimAbilityMovement(opts?: { external?: boolean }): void {
        this.abilityOwnsMovementThisTick = true;
        if (!opts?.external) endWalkQueuedBeforeCast(this);
    }

    /** Claim movement and airborne travel for this tick (see `inFlightThisTick`). Same `external` rule. */
    claimFlight(opts?: { external?: boolean }): void {
        this.abilityOwnsMovementThisTick = true;
        this.inFlightThisTick = true;
        if (!opts?.external) endWalkQueuedBeforeCast(this);
    }

    /**
     * Move the unit toward a world position by at most maxDistance.
     * If the unit has a movement path, checks whether a new step (current grid cell)
     * needs to be prepended to the path so pathfinding stays valid after the move.
     * A non-zero step claims exclusive movement for this tick.
     * Returns the actual distance moved.
     */
    moveUnit(towardX: number, towardY: number, maxDistance: number): number {
        return moveUnitToward(this, towardX, towardY, maxDistance);
    }

    update(dt: number, engine: unknown): void { updateUnit(this, dt, engine); }

    /**
     * Get the unit's effective speed accounting for movement penalties
     * from all active abilities. Takes the lowest penalty multiplier.
     */
    getEffectiveSpeed(gameTime: number): number { return getUnitEffectiveSpeed(this, gameTime); }

    /** Maximum movement points. Override via research/item effects. */
    getMaxMovement(): number {
        return applyPassiveBonusToBase(MOVEMENT_BASE_MAX, this.passiveBonuses?.[PassiveStatKey.MaxMovementPoints]);
    }
    /** Movement points recovered at round start before slow stacks are applied. */
    getMovementRecoveryPerRound(): number {
        return applyPassiveBonusToBase(
            MOVEMENT_BASE_RECOVERY_PER_ROUND,
            this.passiveBonuses?.[PassiveStatKey.MovementRegenPerRound],
        );
    }
    /** HP healed at round start from passives (`PassiveStatKey.HealthRegenPerRound`); 0 by default. */
    getHealthRegenPerRound(): number {
        return Math.max(0, applyPassiveBonusToBase(0, this.passiveBonuses?.[PassiveStatKey.HealthRegenPerRound]));
    }
    /** Total slow stacks reducing movement recovery this round (terrain + spell effects). */
    getMovementSlowStacks(engine: EngineContext): number {
        let stacks = this.movementRecoverySlowStacks;
        stacks += engine.terrainLayers.getGroundMovementRecoverySlowStacks(this.x, this.y);
        return stacks;
    }

    /**
     * Returns the effective lunge distance for an ability, applying terrain speed multipliers.
     * The same two terrain layers used for movement speed are applied here.
     * Designed to be extended later with per-weapon-class research bonuses.
     */
    getLungeDistance(engine: unknown, baseLungeDistance: number): number { return getUnitLungeDistance(this, engine, baseLungeDistance); }

    /**
     * Whether the unit currently has invincibility frames from any active ability.
     * When true, projectiles should not deal damage to this unit.
     */
    hasIFrames(gameTime: number): boolean { return unitHasIFrames(this, gameTime); }

    /** True while a wait order is active (see `GameEngine` wait handling). */
    isInWaitLockout(): boolean {
        return this.waitMinEndTime !== null && this.waitMaxEndTime !== null;
    }

    /** Whether the unit can take a new order (move / card / wait). */
    canAct(): boolean {
        return this.isFreeToAct() && this.activeAbilities.length === 0 && !this.isInWaitLockout();
    }

    /**
     * `canAct` without its own cast and wait checks: nothing (crowd control, knockback, flight, hazard,
     * control) is holding the unit. A casting unit that is free to act may still steer its walk, e.g. the
     * AI stepping back during a cast's recovery (`unitAI/aiCastRecovery.ts`).
     */
    isFreeToAct(): boolean {
        return (
            this.isAlive() &&
            !this.isInKnockback() &&
            !this.isInHoverFlight() &&
            !this.isInTerrainHazard() &&
            !this.hasBuff('stunned') &&
            !this.hasBuff(LIFTED_BUFF_TYPE) &&
            !this.hasBuff('exposed') &&
            !this.hasActingBlockingBuff() &&
            !this.controlled &&
            // Read from the (serialized) burrow itself: `controlled` is not saved, so it is unset right after a restore.
            !isUnitBurrowing(this)
        );
    }

    /** True while the unit is executing a timing interval tagged 'juggernaut' (immune to CC interruption). */
    isInJuggernautWindow(gameTime: number): boolean { return isUnitInJuggernautWindow(this, gameTime); }

    /** True while any buff with {@link Buff.blocksActing} is on this unit. */
    hasActingBlockingBuff(): boolean {
        return this.buffs.some((b) => b.blocksActing);
    }

    /**
     * False while any buff with {@link Buff.blocksAbilities} is on this unit (it may still move, but must not
     * start a cast), or while it is burrowing (busy until it has fully risen). The single predicate read by AI cast picks and order application.
     */
    canStartAbilities(): boolean {
        return !isUnitBurrowing(this) && !this.buffs.some((b) => b.blocksAbilities);
    }

    /** Fast check: does this unit have a buff of the given type? */
    hasBuff(buffType: string): boolean {
        return this.buffs.some((b) => b._type === buffType);
    }

    /** Add a buff to this unit. Caller sets appliedAtTime/appliedAtRound on the buff. */
    addBuff(buff: Buff, gameTime: number, roundNumber: number, eventBus?: import('../../game/EventBus').EventBus): void {
        // Owner-clock buffs measure their duration on this unit's local time (see `Buff.clock`).
        buff.appliedAtTime = buff.clock === 'owner' ? localNow(this, gameTime) : gameTime;
        buff.appliedAtRound = roundNumber;
        this.buffs.push(buff);
        evaluateSwapTriggers(this, { type: 'buffApplied', buffType: buff._type }, eventBus);
    }

    /** Let this unit mutate and draw on terrain gated by `id` (see `TerrainProperties.access`). */
    grantTerrainAccess(id: TerrainAccessId): void {
        this.terrainAccess.add(id);
    }

    /** True when this unit holds terrain access `id`. */
    hasTerrainAccess(id: TerrainAccessId): boolean {
        return this.terrainAccess.has(id);
    }

    /** Add an instance sense grant (a copy is stored, so frozen presets can be passed directly). */
    addSenseGrant(grant: SenseGrant): void {
        this.senseGrants.push({ ...grant });
    }

    /** Interrupt all active abilities (e.g. when stunned). Refunds unless skip-to-cooldown. */
    /** Stun / hard-CC interrupt. Same pipeline as knockback interrupts (see `interruptUnitAbilities`). */
    interruptAllAbilities(engine: EngineContext): void { interruptUnitAbilities(this, engine); }

    /** End every running cast for a higher-priority claim, no refund (see `preemptUnitAbilities`, `castPriority.ts`). */
    preemptAllAbilities(engine: EngineContext): void { preemptUnitAbilities(this, engine); }

    tickActiveAbilities(dt: number, engine: EngineContext, onNaturalCompletion: () => void): void {
        tickUnitActiveAbilities(this, dt, engine, onNaturalCompletion);
    }

    onRoundStart(_roundNumber: number, engine: EngineContext): void { unitRoundStart(this, engine); }

    onRoundEnd(_roundNumber: number): void {
        tickHardCcChainDecayAtRoundEnd(this);
    }

    tickDarknessCorruption(dt: number, engine: EngineContext): void { tickUnitDarknessCorruption(this, dt, engine); }

    tickMovement(dt: number, engine: EngineContext, opts?: UnitMovementTickOptions): void {
        tickUnitMovement(this, dt, engine, opts);
    }

    // ---- Ability management OOP wrappers ----

    addRecoveryCharge(type: import('../../abilities/abilityUses').RecoveryChargeType, amount: number, rng: () => number): void { addRecoveryChargeToUnitAbilities(this, type, amount, rng); }
    syncNestedCardState(): void { syncNestedCardAbilityState(this); }
    ensureAbilityRuntimeState(abilityId: string): void { ensureAbilityRuntimeStateUtil(this, abilityId); }
    canUseAbility(ability: AbilityStatic): boolean { return canUseAbilityNow(this, ability); }
    consumeAbilityUse(abilityId: string): boolean { return consumeAbilityUseUtil(this, abilityId); }
    spendAbilityCost(ability: AbilityStatic): boolean { return spendAbilityCost(this, ability); }
    refundAbilityCost(ability: AbilityStatic, elapsed: number): void { refundAbilityCost(this, ability, elapsed); }

    cancelActiveAbility(abilityId: string, engine: EngineContext): void { cancelUnitActiveAbility(this, abilityId, engine); }

    /** Knockback interrupt. Same pipeline as stun interrupts (see `interruptUnitAbilities`). */
    interruptAndRefundAbilities(engine: EngineContext): void { interruptUnitAbilities(this, engine); }

    executeAbility(
        ability: AbilityStatic,
        targets: ResolvedTarget[],
        engine: EngineContext,
        orderAbilityMode?: string,
        castPriority?: number,
    ): void { executeUnitAbility(this, ability, targets, engine, orderAbilityMode, castPriority); }

    /** Set the ability note (overwrites any existing). Used by abilities during execution. */
    setAbilityNote(note: { abilityId: string; abilityNote: unknown } | null): void {
        this.abilityNote = note as AbilityNote | null;
    }

    /** Clear the ability note. */
    clearAbilityNote(): void {
        this.abilityNote = null;
    }

    toJSON(currentGameTick: number = 0): Record<string, unknown> {
        return serializeUnit(this, currentGameTick);
    }

    static fromJSON(data: Record<string, unknown>, eventBus: EventBus, currentGameTick: number = 0): Unit {
        const { characterId, portraitId } = normalizeLegacyUnitIdentity(data);
        const unit = new Unit({
            id: data.id as string,
            x: data.x as number,
            y: data.y as number,
            hp: data.hp as number,
            maxHp: data.maxHp as number,
            speed: data.speed as number,
            teamId: data.teamId as TeamId,
            ownerId: data.ownerId as string,
            characterId,
            portraitId,
            name: data.name as string,
            abilities: data.abilities as string[],
            stamina: (data.stamina as number | undefined) ?? 1,
            combatSettings: data.combatSettings as UnitCombatSettings | undefined,
            passiveBonuses: data.passiveBonuses as import('../../../../researchTrees/types').PassiveBonuses | undefined,
            roundStartRecoveryCharges: data.roundStartRecoveryCharges as ItemRoundStartRecoveryCharge[] | undefined,
        });
        applySerializedUnitState(unit, data, eventBus, currentGameTick);
        return unit;
    }
}

