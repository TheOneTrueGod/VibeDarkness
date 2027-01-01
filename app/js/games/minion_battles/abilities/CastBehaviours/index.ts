import { MeleeAttackBehaviour } from './MeleeAttack';
import { DashBehaviour } from './DashBehaviour';
import { DashStrikeBehaviour } from './DashStrikeBehaviour';
import { LinkedAreaPulseBehaviour } from './LinkedAreaPulseBehaviour';
import { PetRelocateBehaviour, PetSpinBehaviour } from './PetBehaviours';
import { InitAbilityNoteBehaviour } from './InitAbilityNoteBehaviour';
import { ProjectileLaunchBehaviour } from './ProjectileLaunchBehaviour';
import { InstantBehaviour, type InstantOptions } from './InstantBehaviour';
import { CasterSlideBehaviour, type CasterSlideConfig } from './CasterSlideBehaviour';
import { CasterShakeBehaviour, type CasterShakeConfig } from './CasterShakeBehaviour';
import { CasterSplitFlickerBehaviour, type CasterSplitFlickerConfig } from './CasterSplitFlickerBehaviour';
import { createCharge, type ChargeConfig, type ChargeNoteLike, type ChargeBehaviour } from './ChargeBehaviour';
import { SpawnUnits, type SpawnUnitsConfig, type SpawnUnitsBehaviour } from './SpawnUnitsBehaviour';
import { Leap, type LeapConfig, type LeapBehaviour } from './LeapBehaviour';
import { GroundPatch, type GroundPatchConfig, type GroundPatchBehaviour } from './GroundPatchBehaviour';
import { GroundTrail, GroundTrailPlanner, type GroundTrailConfig, type GroundTrailBehaviour, type GroundTrailPlannerBehaviour } from './GroundTrailBehaviour';
import { terrainStrike, type TerrainStrikeBehaviour } from './TerrainStrikeBehaviour';
import { pulse, type PulseConfig, type PulseBehaviour } from './PulseBehaviour';
import { shapeStrike, type ShapeStrikeConfig, type ShapeStrikeBehaviour } from './ShapeStrikeBehaviour';
import { laneSurge, type LaneSurgeConfig, type LaneSurgeBehaviour } from './LaneSurgeBehaviour';
import { shotArcs, type ShotArcsConfig, type ShotArcsBehaviour } from './ShotArcsBehaviour';
import { arcSweep, type ArcSweepConfig, type ArcSweepBehaviour } from './ArcSweepBehaviour';
import { SpinProjectileBlockBehaviour, type SpinProjectileBlockConfig } from './SpinProjectileBlockBehaviour';
import { Arrange, type ArrangeConfig, type ArrangeBehaviour } from './ArrangeBehaviour';
import { Teleport, type TeleportConfig, type TeleportBehaviour } from './TeleportBehaviour';
import { Beam, type BeamConfig, type BeamBehaviour } from './BeamBehaviour';
import { SwapPlaces, type SwapPlacesConfig, type SwapPlacesBehaviour } from './SwapPlacesBehaviour';
import { SpellCircleBehaviour, type SpellCircleBehaviourConfig } from './SpellCircleBehaviour';
import { PinwheelBehaviour, type PinwheelConfig } from './PinwheelBehaviour';
import { DrainLightBehaviour, type DrainLightConfig } from './DrainLightBehaviour';
import { Tow, type TowOptions, type TowBehaviour } from './TowBehaviour';
import { DashWings, type DashWingsOptions, type DashWingsBehaviour } from './DashWingsBehaviour';
import { ClearHostileTerrainBehaviour, type HostileClearCells } from './ClearHostileTerrainBehaviour';
import { StretchLeash, ReelToLeash, type StretchLeashConfig, type StretchLeashBehaviour, type ReelToLeashBehaviour } from './LeashBehaviours';
import { KinematicTravel, type KinematicTravelConfig, type KinematicTravelBehaviour } from './KinematicTravelBehaviour';
import { TimeStopWindow, type TimeStopWindowConfig, type TimeStopWindowBehaviour } from './TimeStopWindowBehaviour';
import type { CastBehaviourTickContext } from '../castBehaviourTypes';

export const CastBehaviours = {
    /** Destroys ground/air effects hostile to the caster on the tiles `cells` picks each tick. */
    ClearHostileTerrain: (cells: HostileClearCells): ClearHostileTerrainBehaviour => new ClearHostileTerrainBehaviour(cells),
    MeleeAttack: (): MeleeAttackBehaviour => new MeleeAttackBehaviour(),
    Dash: (): DashBehaviour => new DashBehaviour(),
    /** Blink beside a unit target and dash through it, hitting only it (see DashStrikeBehaviour). */
    DashStrike: (): DashStrikeBehaviour => new DashStrikeBehaviour(),
    /** Pulse damage over a circle round the caster, one round a linked unit, and the band between. */
    LinkedAreaPulse: (): LinkedAreaPulseBehaviour => new LinkedAreaPulseBehaviour(),
    /** Move the caster's pet to the window's pixel target. */
    PetRelocate: (): PetRelocateBehaviour => new PetRelocateBehaviour(),
    /** Hold the caster's pet in a tight spin for the window. */
    PetSpin: (): PetSpinBehaviour => new PetSpinBehaviour(),
    /** Sets the caster's ability note at window open. Replaces doCardEffect initialization. */
    InitAbilityNote: (noteData: unknown): InitAbilityNoteBehaviour => new InitAbilityNoteBehaviour(noteData),
    /** Fires a projectile toward a pixel target at window open. Pair with ON_PROJECTILE_EXPIRED abilityEvents for on-hit effects. */
    ProjectileLaunch: (): ProjectileLaunchBehaviour => new ProjectileLaunchBehaviour(),
    /** Fires `fn(ctx)` once when the timing window is entered, or when it ends with `{ at: 'end' }`. Replaces `if (prevTime > 0) return` gates. */
    Instant: (fn: (ctx: CastBehaviourTickContext) => void, opts?: InstantOptions): InstantBehaviour => new InstantBehaviour(fn, opts),
    /** Render-only lunge of the caster along `direction` over its window. */
    CasterSlide: (config: CasterSlideConfig): CasterSlideBehaviour => new CasterSlideBehaviour(config),
    /** Render-only jitter whose amplitude ramps from `from` to `to` over its window. Deterministic. */
    CasterShake: (config: CasterShakeConfig): CasterShakeBehaviour => new CasterShakeBehaviour(config),
    CasterSplitFlicker: (config: CasterSplitFlickerConfig): CasterSplitFlickerBehaviour =>
        new CasterSplitFlickerBehaviour(config),
    /** Lunge movement plus a damage sweep along the path (wraps `LungeMovement`). Used by `ChargeAttack` / `MultiChargeAttack`. */
    Charge: <TNote extends ChargeNoteLike>(config: ChargeConfig<TNote>): ChargeBehaviour<TNote> => createCharge(config),
    /** Spawns a batch of units at chosen positions through the shared spawner core; can replace the previous batch. */
    SpawnUnits: (config: SpawnUnitsConfig): SpawnUnitsBehaviour => SpawnUnits(config),
    /** Airborne flight of the caster to a point (via knockback), with landing hooks. */
    Leap: (config: LeapConfig): LeapBehaviour => Leap(config),
    /** Lays a patch of ground effect (e.g. thorns) at a chosen point, with ownership replace rules. */
    GroundPatch: (config: GroundPatchConfig): GroundPatchBehaviour => GroundPatch(config),
    /** A runner head that lays a ground effect tile by tile along a heading over its window (the Creeper's thorn trail). */
    GroundTrail: (config: GroundTrailConfig): GroundTrailBehaviour => GroundTrail(config),
    /** Plans a `GroundTrail` (same config) at the start of its interval, e.g. the windup, so its tiles and rolled length are known before the first one is laid and a `groundTiles` telegraph can show them. */
    GroundTrailPlanner: (config: GroundTrailConfig): GroundTrailPlannerBehaviour => GroundTrailPlanner(config),
    /** Fluent terrain interaction (damage / consume rock, etc.) at a chosen point or tile area. Chain `.atPoint(...)`, `.damageRock()`, ... */
    TerrainStrike: (): TerrainStrikeBehaviour => terrainStrike(),
    /** Repeated pulses through its window; the damage function receives the pulse number. */
    Pulse: (config: PulseConfig): PulseBehaviour => pulse(config),
    /**
     * A warned area made of shapes (circles, rings, lanes, sectors, tiles) that hits everyone inside once when its window
     * closes. Put it on a windup interval and set `renderActivePreview: renderShapeStrikeTelegraph` on the ability.
     */
    ShapeStrike: (config: ShapeStrikeConfig): ShapeStrikeBehaviour => shapeStrike(config),
    /** A strike that runs down lanes, front first and tail after: hits again and again, and throws units out sideways. */
    LaneSurge: (config: LaneSurgeConfig): LaneSurgeBehaviour => laneSurge(config),
    /** Broad arcs of projectiles, one after another, each in the gaps of the one before and told by its lines first. */
    ShotArcs: (config: ShotArcsConfig): ShotArcsBehaviour => shotArcs(config),
    /** A whirlwind: arc segments laid around the caster one after another, each a fading effect and a hitbox. Supports Echo. */
    ArcSweep: (config: ArcSweepConfig): ArcSweepBehaviour => arcSweep(config),
    /** A blade head spinning round the caster that blocks the enemy projectiles it passes over. */
    SpinProjectileBlock: (config: SpinProjectileBlockConfig): SpinProjectileBlockBehaviour =>
        new SpinProjectileBlockBehaviour(config),
    /** Glides a group of other units into new positions (usually a formation) over its window. */
    Arrange: (config: ArrangeConfig): ArrangeBehaviour => Arrange(config),
    /** The caster blinks to a point on the window's first tick (snapped to open ground). */
    Teleport: (config?: TeleportConfig): TeleportBehaviour => Teleport(config),
    /** Caster and a chosen partner unit trade positions on the first tick (`onSwap` for effects). */
    SwapPlaces: (config: SwapPlacesConfig): SwapPlacesBehaviour => SwapPlaces(config),
    /** Sustained parallel rays that stop at the first wall or unit and damage it in blockable pulses. */
    Beam: (config: BeamConfig): BeamBehaviour => Beam(config),
    /**
     * Visual only: the caster's tree-styled spell circle (`game/spellCircles/`), landing at the window's
     * end and fizzling if the cast is cut. For medium windups on medium-scale effects; use sparingly.
     */
    SpellCircle: (config: SpellCircleBehaviourConfig): SpellCircleBehaviour => new SpellCircleBehaviour(config),
    /** Rotating arms firing projectiles on world time (see `PinwheelBehaviour`; presets in `abilities/pinwheelPresets.ts`). */
    Pinwheel: (config: PinwheelConfig): PinwheelBehaviour => new PinwheelBehaviour(config),
    /** Picks the nearest lit light at cast start, streams it to the caster, drains it at the window's end (see `DrainLightBehaviour`). */
    DrainLight: (config: DrainLightConfig): DrainLightBehaviour => new DrainLightBehaviour(config),
    /**
     * Pulls units whose edge comes within `reachBodyLengths` caster diameters along behind the moving caster,
     * by one-tick nudges (no interrupt). Put it on the same window as the caster's dash (see `TowBehaviour`).
     */
    Tow: (opts: TowOptions): TowBehaviour => Tow(opts),
    /**
     * Two wings beside a moving caster that slide the enemies on them along its heading, by one-tick nudges
     * (no interrupt). Put it on the same window as the caster's dash, after it (see `DashWingsBehaviour`).
     */
    DashWings: (opts: DashWingsOptions): DashWingsBehaviour => DashWings(opts),
    /** Lets a tethered caster reach `reachPx` past its Stem's current length (a deliberate leash stretch); an interrupt releases it. Pair with `ReelToLeash`. */
    StretchLeash: (config: StretchLeashConfig): StretchLeashBehaviour => StretchLeash(config),
    /** Pulls a tethered caster back to its leash edge over its window and releases the stretch (the Snapjaw's reel). */
    ReelToLeash: (): ReelToLeashBehaviour => ReelToLeash(),
    /**
     * Carries the caster through a list of waypoints over its window by setting its position (no forced movement,
     * so structures can travel), on an easing curve, ending exactly on the last one. Optional render-only hop
     * (`arc` leap, `hopPerSegment` steps, `hover` glide) and `onMove` / `onWaypoint` / `onLand` hooks. An interrupt
     * snaps the caster onto the nearest point of its path. Board Move (1801) is the first user.
     */
    KinematicTravel: (config: KinematicTravelConfig): KinematicTravelBehaviour => KinematicTravel(config),
    /**
     * Stops time for its window (`engine.startTimeStop`), the caster exempt by default; ends on the window's last
     * tick or an interrupt. Put it on an overlay interval to cover several intervals.
     */
    TimeStopWindow: (config?: TimeStopWindowConfig): TimeStopWindowBehaviour => TimeStopWindow(config),
};

export { BaseAttackBehaviour } from './BaseAttackBehaviour';
export { DashStrikeBehaviour } from './DashStrikeBehaviour';
