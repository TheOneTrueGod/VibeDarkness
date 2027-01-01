import type { TerrainType } from '../terrain/TerrainType';
import type { TerrainWaterDrainedTransition } from '../terrain/FloorTile';
import type { TerrainGrownTransition } from '../terrain/TerrainManager';
import type { KnockbackSource } from './units/unitTypes';
import type { ClearedTerrainEffect } from './TerrainLayerManager';

/**
 * EventBus - Typed pub/sub event system for the battle engine.
 *
 * Game events flow through here so that resources, abilities, and other
 * systems can react without tight coupling.
 */

export type GameEventType =
    | 'damage_taken'
    | 'life_lost'
    | 'unit_healed'
    | 'damage_redirected'
    | 'round_start'
    | 'turn_start'
    | 'turn_end'
    | 'round_end'
    | 'unit_died'
    | 'unit_enraged'
    | 'unit_alerted'
    | 'action_title'
    | 'unit_phase_entered'
    | 'unit_banner'
    | 'ability_used'
    | 'unit_fade_in'
    | 'unit_exiled'
    | 'unit_returned'
    | 'unit_revived'
    | 'projectile_hit'
    | 'attack_hit'
    | 'pet_attack_hit'
    | 'terrain_stone_damaged'
    | 'terrain_water_drained'
    | 'terrain_grown'
    | 'nearby_stone_damaged'
    | 'recovery_charge_granted'
    | 'stack_members_died'
    | 'boss_exposed_cc_suppressed'
    | 'ability_bar_changed'
    | 'control_assigned'
    | 'control_released'
    | 'forced_movement_unit_collision'
    | 'forced_movement_terrain_collision'
    | 'grid_bump'
    | 'unit_slam_landed'
    | 'unit_grabbed'
    | 'unit_grab_released'
    | 'daylight_damage_pulse'
    | 'terrain_effects_cleared'
    | 'cast_ended_early'
    | 'time_stop_started'
    | 'time_stop_ended'
    | 'time_stop_exempt_changed'
    | 'world_pace_changed'
    | 'active_frame_lock_started'
    | 'active_frame_lock_ended'
    | 'fused_body_telegraph_started'
    | 'fused_body_reaction_frame'
    | 'special_tile_activated'
    | 'tile_darkness_changed'
    | 'board_piece_activated'
    | 'board_piece_moved'
    | 'board_piece_castled'
    | 'unit_departing'
    | 'unit_departed'
    | 'unit_transformed';

/** Optional combat VFX hint — does not change damage rules. */
export const DAMAGE_VISUAL_KIND_DAYLIGHT = 'daylight' as const;
export const DAMAGE_VISUAL_KIND_DARKNESS = 'darkness' as const;
/** Each kind's number colour and impact effect live in `DAMAGE_VISUAL_KIND_DEFS` (`damageVisualKinds.ts`). */
export type DamageVisualKind = typeof DAMAGE_VISUAL_KIND_DAYLIGHT | typeof DAMAGE_VISUAL_KIND_DARKNESS;

/**
 * Where a hit came from, for observers such as the combat log. Gameplay never reads it.
 * `kind` says what dealt the hit; the id fields narrow it (an ability's id, a buff type, a terrain effect type).
 */
export type DamageSourceKind = 'ability' | 'buff' | 'terrain' | 'hazard' | 'other';

export interface DamageSource {
    kind: DamageSourceKind;
    /** Set when `kind` is 'ability': the AbilityStatic id whose hit this was. */
    abilityId?: string;
    /** Set when `kind` is 'buff': the buff type that dealt it (bleed, lifted, ...). */
    buffType?: string;
    /** Set when `kind` is 'terrain': the terrain effect type (dark_thorn, ...). */
    terrainEffectType?: string;
}

export interface DamageApplyOptions {
    /** What dealt this hit (ability, buff, terrain...), passed through to `damage_taken`. Observer-only. */
    source?: DamageSource;
    visualKind?: DamageVisualKind;
    /**
     * What this hit does if the target is frozen (tempo 0). A Time Stop def's own policy wins over this;
     * this wins over the engine default (`DEFAULT_FROZEN_HIT_POLICY`). See `game/time/AGENTS.md`.
     */
    frozenHitPolicy?: import('./time/timeConstants').FrozenHitPolicy;
    /**
     * Fraction (0-1) of this hit that shield buffs may absorb; the rest bypasses shields and
     * continues to armour/HP. Default 1 (shields absorb everything they can).
     */
    shieldShare?: number;
    /** When true, damage links (`DamageLinkBuff`) on the target do not redirect this hit. Set on redirected hits so links never chain. */
    skipDamageLinks?: boolean;
    /**
     * When true, the target's own damage-taken modifiers (conditional multipliers and flat per-hit reductions, see
     * `units/flatDamageReduction.ts`) do not apply to this hit. Used by hits that are not an attack on the body,
     * such as node-tree Severance.
     */
    ignoreTargetModifiers?: boolean;
    /**
     * Fraction of the HP this hit removes that a player unit banks as injury, replacing
     * `DEFAULT_DAMAGE_INJURY_RATIO`. The target's passive bonuses still apply (see `units/injury.ts`).
     */
    injuryRatio?: number;
}

/**
 * Fired by the damage pipeline when a `DamageLinkBuff` moves part of a unit's HP loss onto the
 * linked unit. Handled synchronously by `registerDamageLinkListeners`, which applies the damage.
 */
export interface DamageRedirectedEvent {
    /** Unit whose HP loss was reduced. */
    fromUnitId: string;
    /** Unit that takes the redirected amount. */
    toUnitId: string;
    amount: number;
    /** `shieldShare` for the redirected hit on `toUnitId`. */
    shieldShare: number;
    /** Original attacker, kept so kill credit and reactions stay correct. */
    sourceUnitId: string | null;
    visualKind?: DamageVisualKind;
    /** `injuryRatio` of the original hit. */
    injuryRatio?: number;
    /** `source` of the original hit, so the redirected share's `damage_taken` names the same attacker. */
    source?: DamageSource;
    /**
     * Set to true by the listener that applied the redirect. When nobody handles it (no listener,
     * or the linked unit is gone) the original unit keeps the share.
     */
    handled: boolean;
}

export interface DamageTakenEvent {
    unitId: string;
    amount: number;
    sourceUnitId: string | null;
    /** Incoming damage value before armour absorption. */
    incomingDamage?: number;
    /** HP damage applied after armour absorption. */
    hpDamage?: number;
    /** Unit hp just before this instance; damage numbers show the change in rounded hp from here. */
    hpBefore?: number;
    /** Armour removed by this damage instance. */
    armourRemoved?: number;
    /** Shield-buff hp absorbed by this damage instance (consumed before armour). */
    shieldAbsorbed?: number;
    /** Damage a flat per-hit reduction (`flatDamageReduction.ts`) took off this hit before shields/armour. Omitted when 0. */
    resisted?: number;
    /** Extra damage a conditional damage-taken multiplier (`flatDamageReduction.ts`) added to this hit. Omitted when 0. */
    amplified?: number;
    /** Renderer-only hint (e.g. DayLight gold numbers). */
    visualKind?: DamageVisualKind;
    /** What dealt this hit, from `DamageApplyOptions.source`. Observer-only (combat log). */
    source?: DamageSource;
}

/** HP taken by `loseLife` (`units/lifeLoss.ts`). Not damage: nothing that answers damage should listen to it. Not serialized. */
export interface LifeLostEvent {
    unitId: string;
    /** HP the unit lost. */
    amount: number;
    hpBefore: number;
    sourceUnitId: string | null;
    /** Observer-only (combat log). */
    source?: DamageSource;
}

/** HP restored by `applyHeal` when the caller passes feedback. `amount` is the actual heal. Not serialized. */
export interface UnitHealedEvent {
    unitId: string;
    amount: number;
    sourceUnitId: string | null;
}

/** Fired once per DayLight DoT pulse that damaged at least one unit. Not serialized. */
export type DayLightDamagePulseEvent = Record<string, never>;

export interface TurnStartEvent {
    unitId: string;
}

export interface RoundStartEvent {
    roundNumber: number;
}

export interface TurnEndEvent {
    /** @deprecated Prefer {@link unitIds} for parallel batches; still set for AI-only emit paths. */
    unitId?: string;
    /** All units whose parallel order batch ended (single bus emit per batch). */
    unitIds?: string[];
}

export interface RoundEndEvent {
    roundNumber: number;
}

export interface UnitDiedEvent {
    unitId: string;
    killerUnitId: string | null;
}

/**
 * A unit that was idle (e.g. a sleeping sentry) just became alerted and turned hostile. One event per unit
 * woken. Observer-only: the combat log, VFX and other systems may subscribe.
 */
export interface UnitAlertedEvent {
    unitId: string;
    /** The enemy that disturbed it, when there is one to blame. */
    targetUnitId?: string;
}

export interface UnitEnragedEvent {
    unitId: string;
    tag: string;
}

/**
 * Show a big action-scene title across the screen (HUD only, never serialized): flies in from the left, drifts
 * right through centre, flies out right over `durationSec` of WALL-clock time, so it keeps playing through a
 * Time Stop. Emit from an ability (e.g. when a super stops time).
 */
export interface ActionTitleEvent {
    text: string;
    durationSec: number;
    /** Fill colour (default near-white). The outline is always black. */
    color?: number;
    /** Glow colour behind the outline (default: none). */
    glowColor?: number;
}

/** A unit entered a phase (see `game/units/components/phaseDef.ts`). Fired once per phase, in order, even when one hit crosses several. */
export interface UnitPhaseEnteredEvent {
    unitId: string;
    phaseId: string;
    /** Zero-based position in the unit's phase list. */
    phaseIndex: number;
    label: string | null;
    /** Tags the phase newly added (empty when it added none). */
    tagsAdded: string[];
}

/** A unit's boss HUD banner was shown on demand (`game/unitBanner.ts`). Display only. */
export interface UnitBannerEvent {
    unitId: string;
    text: string;
    /** World seconds the banner stays up. */
    durationSec: number;
}

export interface AbilityUsedEvent {
    unitId: string;
    abilityId: string;
    /** The cast's place in its combo chain: 1 for a fresh cast, 2 for the first follow-up, and so on. */
    comboCount: number;
}

/**
 * Render cue: fade this unit's visual in from transparent over `durationMs` of wall time (display only).
 * E.g. the Displacer Spirit reappearing among its fresh decoys. Units whose def sets `appearFadeInMs`
 * fade in on their own when they first appear.
 */
export interface UnitFadeInEvent {
    unitId: string;
    durationMs: number;
}

/** A unit left play (see `game/units/exile.ts`). `x`/`y` is where it left. */
export interface UnitExiledEvent {
    unitId: string;
    reason: string;
    x: number;
    y: number;
    anchorUnitId: string | null;
}

/** An exiled unit came back into play at `x`/`y`. `reason` is the one it was exiled with. */
export interface UnitReturnedEvent {
    unitId: string;
    reason: string;
    x: number;
    y: number;
    anchorUnitId: string | null;
}

/** A dead unit came back to life where its corpse lay (see `game/units/corpses.ts`). */
export interface UnitRevivedEvent {
    unitId: string;
    sourceUnitId: string | null;
    x: number;
    y: number;
}

export interface ProjectileHitEvent {
    projectileId: string;
    targetUnitId: string;
    damage: number;
}

export interface NearbyStoneDamagedEvent {
    /** Unit who is within Earth Core nearby-stone range. */
    unitId: string;
    /** Unit that caused the stone damage, if known. */
    sourceUnitId: string | null;
    /** True when the source is self/ally for unitId. */
    causedBySelfOrAlly: boolean;
    /** Optional world/grid context for future consumers. */
    col?: number;
    row?: number;
}

export interface TerrainStoneDamagedEvent {
    col: number;
    row: number;
    worldX: number;
    worldY: number;
    previousHealth: number;
    health: number;
    maxHealth: number;
    previousTerrainType: TerrainType;
    terrainType: TerrainType;
    tier?: number;
    sourceUnitId?: string | null;
}

/**
 * A water tile dropped one water level (deep -> water -> shallow -> dirt) through
 * `TerrainManager.drainWater`. Fired only on a level change, not on every partial drain.
 */
export type TerrainWaterDrainedEvent = TerrainWaterDrainedTransition;

/**
 * Tiles grew along the `growsInto` chain (`TerrainManager.growTerrainInRadius`), e.g. Garden Heart growth turning
 * ground to grass and flowers. One event per burst. Rock and water steps also fire their own stone / water events.
 */
export type TerrainGrownEvent = TerrainGrownTransition;

export interface RecoveryChargeGrantedEvent {
    /** Unit that received the charge(s). */
    unitId: string;
    /** Charge type granted (string to avoid cross-layer import). */
    chargeType: string;
    /** Number of charge units distributed. */
    amount: number;
    /** The specific ability that received the charge, if known. */
    abilityId?: string;
}

export interface StackMembersDiedEvent {
    unitId: string;
    /** Number of stack members that died in this damage application. */
    count: number;
}

export interface BossExposedCcSuppressedEvent {
    /** The exposed unit that absorbed the CC attempt. */
    unitId: string;
}

export interface AbilityBarChangedEvent {
    unitId: string;
    /**
     * Slot ability that just replaced a Create card. Mode selection for this id should
     * return to that ability's first mode.
     */
    defaultModeAbilityId?: string;
}

/** Fired when a unit is assigned to or released from player NPC control. */
export interface ControlChangedEvent {
    unitId: string;
    playerId: string | null;
    groupId: string | null;
}

export interface ForcedMovementUnitCollisionEvent {
    movingUnitId: string;
    struckUnitId: string;
    impact: { x: number; y: number };
    source: KnockbackSource;
}

/** A grid-bound unit was pushed into something (`units/gridBound.ts`): `blockerId`, or the end of its squares. */
export interface GridBumpEvent {
    unitId: string;
    blockerId?: string;
    impact: { x: number; y: number };
    source: KnockbackSource;
}

export interface ForcedMovementTerrainCollisionEvent {
    unitId: string;
    impact: { x: number; y: number };
    tile: { col: number; row: number };
    source: KnockbackSource;
}

/**
 * A strike or projectile from an ability landed on a unit (not blocked, not fully shield-absorbed).
 * Fired once per hit from `triggerAbilityEventFromAttack` (the ON_ATTACK_HIT path), so reactions to
 * "X hit Y with ability Z" (e.g. a pet answering its owner's weapon hits) hook one place.
 */
export interface AttackHitEvent {
    sourceUnitId: string;
    targetUnitId: string;
    abilityId: string;
}

/** A pet landed a hit on an enemy (one per `attack_hit` whose source is a pet). See `game/units/petAttackHit.ts`. */
export interface PetAttackHitEvent {
    ownerUnitId: string;
    petUnitId: string;
    targetUnitId: string;
    abilityId: string;
    /** The pet is temporary (it has a despawn time, e.g. a Displacement Strike clone). */
    temporaryPet: boolean;
}

export interface UnitSlamLandedEvent {
    unitId: string;
    position: { x: number; y: number };
    sourceAbilityId: string;
}

/** A grab landed (`crowdControl/grab/tryApplyGrab.ts`): `victimId` is held on `grabberId` for `holdSeconds`. */
export interface UnitGrabbedEvent {
    victimId: string;
    grabberId: string;
    grabDefId: string;
    sourceAbilityId: string;
    holdSeconds: number;
}

/** A grab ended (`crowdControl/grab/grabRuntime.ts`). `reason: 'completed'` ran the release payload. */
export interface UnitGrabReleasedEvent {
    victimId: string;
    grabberId: string;
    grabDefId: string;
    sourceAbilityId: string;
    reason: import('../crowdControl/grab/grabTypes').GrabEndReason;
}

/** Fired when terrain clearing (scour / gust / blast) removed ground/air effects from cells. */
export interface TerrainEffectsClearedEvent {
    cleared: ClearedTerrainEffect[];
    source?: { unitId?: string; abilityId?: string };
}

/**
 * The single "cast ended early" hook for UI, logs and interactive targeting (ITS). Emitted by the
 * interrupt pipeline (`interruptUnitAbilities`) and by `fizzleUnitActiveAbility` for every cast that
 * is removed or snapped to cooldown before it finished. Not emitted for a cast kept under
 * `duringCooldown: 'ignore'`, for natural completion, or for a same-id recast.
 */
export interface CastEndedEarlyEvent {
    unitId: string;
    abilityId: string;
    /** `ActiveAbility.startTime` of the cast that ended (identifies the cast instance). */
    castStartTime: number;
    /**
     * `interrupted`: stun / knockback pipeline. `fizzled`: an illegal select pick. `preempted`: a
     * higher-priority order replaced the cast (`preemptUnitAbilities`, see `units/castPriority.ts`).
     */
    reason: 'interrupted' | 'fizzled' | 'preempted';
    /** What happened to the cast: removed (`cancelled`), snapped to cooldown, or a cooldown-phase cast ended. */
    outcome: 'cancelled' | 'skippedToCooldown' | 'ended';
    /** Derived from unit state at emit time (knockback source while in knockback); omitted otherwise. */
    source?: KnockbackSource;
    gameTick: number;
}

/** A Time Stop began (`engine.startTimeStop`). For VFX/UI. */
export interface TimeStopStartedEvent {
    id: string;
    sourceActorId: string | null;
    durationTicks: number;
    exemptActorIds: string[];
    exemptRate: number;
    gameTick: number;
}

/** A Time Stop ended: it ran its tick-time duration (`expired`) or was ended early (`ended`). */
export interface TimeStopEndedEvent {
    id: string;
    sourceActorId: string | null;
    reason: 'expired' | 'ended';
    gameTick: number;
}

/**
 * An actor joined (`exempt: true`) or left (`exempt: false`) a running Time Stop's exempt set
 * (`engine.addTimeStopExempt` / `removeTimeStopExempt`). Units feel it from the next tick's clock advance.
 */
export interface TimeStopExemptChangedEvent {
    /** The Time Stop's id. */
    id: string;
    actorId: string;
    exempt: boolean;
    gameTick: number;
}

/**
 * An Active Frame Time Lock opened (`game/activeFrameLock/`): its Time Stop `timeStopId` freezes everything but the
 * casters (`casterIds`, in (ownerId, unitId) order), their casts' projectiles and the units they strike.
 */
export interface ActiveFrameLockStartedEvent {
    timeStopId: string;
    casterIds: string[];
    gameTick: number;
}

/**
 * An Active Frame Time Lock closed: nothing in it still moved (`settled`) or its Time Stop ran out (`cap`). Its
 * casters are released at one order pause formed on this tick.
 */
export interface ActiveFrameLockEndedEvent {
    timeStopId: string;
    casterIds: string[];
    reason: import('../abilities/activeFrameLockTypes').ActiveFrameLockEndReason;
    gameTick: number;
}

/** World pace changed value at a tick boundary (focal dilation start/stop, Time Stop start/stop). */
export interface WorldPaceChangedEvent {
    previousPace: number;
    worldPace: number;
    gameTick: number;
}

/**
 * A fused body's telegraph window (its last seconds) just opened. Fires once, on the tick the window starts: that
 * tick is the reaction frame for a Reactable burst. See `units/components/fusedBodyComponent.ts`.
 */
export interface FusedBodyTelegraphStartedEvent {
    unitId: string;
    x: number;
    y: number;
    radiusPx: number;
    /** World seconds until the burst. */
    secondsLeft: number;
}

/** A dormant special tile finished its proximity activation (see `ProximityActivationSpec`). */
export interface SpecialTileActivatedEvent {
    tileId: string;
    defId: string;
    col: number;
    row: number;
}

/** A board piece was activated with a move it plays `leadSec` of world time later (`activateBoardPiece`). */
export interface BoardPieceActivatedEvent {
    unitId: string;
    plan: import('./boardPieces/boardTypes').BoardMovePlan;
    /** World time the move plays. */
    executeAt: number;
    leadSec: number;
}

/** A board piece started playing a move (its Board Move cast began). */
export interface BoardPieceMovedEvent {
    unitId: string;
    plan: import('./boardPieces/boardTypes').BoardMovePlan;
}

/** A board piece escaped a killing blow by trading places with one of its own pieces. */
export interface BoardPieceCastledEvent {
    unitId: string;
    partnerId: string;
}

/** A unit started, or finished, leaving the battle by air (`units/departure.ts`). */
export interface UnitDepartureEvent {
    unitId: string;
}

/** A unit became another kind of unit (`units/transformUnit.ts`). */
export interface UnitTransformedEvent {
    unitId: string;
    fromCharacterId: string;
    characterId: string;
}

export interface TileDarknessChangedEvent {
    col: number;
    row: number;
    /** Darkness added by this change; negative when some was taken away. */
    amount: number;
    /** New total darkness on the tile. */
    total: number;
    unitId?: string;
    abilityId?: string;
}

export type GameEventDataMap = {
    damage_taken: DamageTakenEvent;
    life_lost: LifeLostEvent;
    unit_healed: UnitHealedEvent;
    damage_redirected: DamageRedirectedEvent;
    round_start: RoundStartEvent;
    turn_start: TurnStartEvent;
    turn_end: TurnEndEvent;
    round_end: RoundEndEvent;
    unit_died: UnitDiedEvent;
    unit_enraged: UnitEnragedEvent;
    unit_alerted: UnitAlertedEvent;
    action_title: ActionTitleEvent;
    unit_phase_entered: UnitPhaseEnteredEvent;
    unit_banner: UnitBannerEvent;
    ability_used: AbilityUsedEvent;
    unit_fade_in: UnitFadeInEvent;
    unit_exiled: UnitExiledEvent;
    unit_returned: UnitReturnedEvent;
    unit_revived: UnitRevivedEvent;
    projectile_hit: ProjectileHitEvent;
    attack_hit: AttackHitEvent;
    pet_attack_hit: PetAttackHitEvent;
    terrain_stone_damaged: TerrainStoneDamagedEvent;
    terrain_water_drained: TerrainWaterDrainedEvent;
    terrain_grown: TerrainGrownEvent;
    nearby_stone_damaged: NearbyStoneDamagedEvent;
    recovery_charge_granted: RecoveryChargeGrantedEvent;
    stack_members_died: StackMembersDiedEvent;
    boss_exposed_cc_suppressed: BossExposedCcSuppressedEvent;
    ability_bar_changed: AbilityBarChangedEvent;
    control_assigned: ControlChangedEvent;
    control_released: ControlChangedEvent;
    forced_movement_unit_collision: ForcedMovementUnitCollisionEvent;
    forced_movement_terrain_collision: ForcedMovementTerrainCollisionEvent;
    grid_bump: GridBumpEvent;
    unit_slam_landed: UnitSlamLandedEvent;
    unit_grabbed: UnitGrabbedEvent;
    unit_grab_released: UnitGrabReleasedEvent;
    daylight_damage_pulse: DayLightDamagePulseEvent;
    terrain_effects_cleared: TerrainEffectsClearedEvent;
    cast_ended_early: CastEndedEarlyEvent;
    time_stop_started: TimeStopStartedEvent;
    time_stop_ended: TimeStopEndedEvent;
    time_stop_exempt_changed: TimeStopExemptChangedEvent;
    world_pace_changed: WorldPaceChangedEvent;
    active_frame_lock_started: ActiveFrameLockStartedEvent;
    active_frame_lock_ended: ActiveFrameLockEndedEvent;
    fused_body_telegraph_started: FusedBodyTelegraphStartedEvent;
    /** A Reactable fused body's reaction frame opened (`reactionLeadSeconds` before the burst). */
    fused_body_reaction_frame: FusedBodyTelegraphStartedEvent;
    special_tile_activated: SpecialTileActivatedEvent;
    tile_darkness_changed: TileDarknessChangedEvent;
    board_piece_activated: BoardPieceActivatedEvent;
    board_piece_moved: BoardPieceMovedEvent;
    board_piece_castled: BoardPieceCastledEvent;
    unit_departing: UnitDepartureEvent;
    unit_departed: UnitDepartureEvent;
    unit_transformed: UnitTransformedEvent;
};

type EventCallback<T extends GameEventType> = (data: GameEventDataMap[T]) => void;

export class EventBus {
    private listeners: Map<GameEventType, Set<EventCallback<GameEventType>>> = new Map();

    on<T extends GameEventType>(event: T, callback: EventCallback<T>): void {
        if (!this.listeners.has(event)) {
            this.listeners.set(event, new Set());
        }
        this.listeners.get(event)!.add(callback as EventCallback<GameEventType>);
    }

    off<T extends GameEventType>(event: T, callback: EventCallback<T>): void {
        const set = this.listeners.get(event);
        if (set) {
            set.delete(callback as EventCallback<GameEventType>);
            if (set.size === 0) {
                this.listeners.delete(event);
            }
        }
    }

    emit<T extends GameEventType>(event: T, data: GameEventDataMap[T]): void {
        const set = this.listeners.get(event);
        if (set) {
            for (const callback of set) {
                callback(data);
            }
        }
    }

    /** Remove all listeners. Used during teardown. */
    clear(): void {
        this.listeners.clear();
    }
}
