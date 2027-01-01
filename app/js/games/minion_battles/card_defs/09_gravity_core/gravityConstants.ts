/**
 * Gravity Core tuning constants.
 *
 * Grazing rates and distance thresholds for the gravity resource (§5.5).
 * Abilities and the Gravity resource import from here — no magic numbers elsewhere.
 */

import { WINDUP_MOVEMENT_MULTIPLIERS } from '../../abilities/windupMovement';
import { FIXED_DT } from '../../game/gameConstants';
import { EARTH_CORE_STONE_HEALTH } from '../05_earth_core/earthCoreConstants';
import { CELL_SIZE } from '../../terrain/TerrainGrid';
import { DEFAULT_UNIT_RADIUS } from '../../game/units/unit_defs/unitConstants';
import {
    ROCK_SPIKE_PROJECTILE_RADIUS,
    ROCK_SPIKE_PROJECTILE_SPEED,
    ROCK_SPIKE_TRAVEL_TILES,
} from '../05_earth_core/earthCoreConstants';

/** Floor gravity gain per round when far from enemies and projectiles. */
export const GRAVITY_MIN_PER_ROUND = 2;

/** Extra gravity per round, on top of the floor, from grazing a nearby enemy unit at the closest distance. */
export const GRAVITY_GRAZE_BONUS_PER_ROUND_UNITS = 1.5;

/** Extra gravity per round, on top of the floor, from grazing a nearby enemy projectile (higher than units). */
export const GRAVITY_GRAZE_BONUS_PER_ROUND_PROJECTILES = 2;

/** Max gravity gain per round from grazing a nearby enemy unit. */
export const GRAVITY_MAX_PER_ROUND_UNITS = GRAVITY_MIN_PER_ROUND + GRAVITY_GRAZE_BONUS_PER_ROUND_UNITS;

/** Max gravity gain per round from grazing a nearby enemy projectile. */
export const GRAVITY_MAX_PER_ROUND_PROJECTILES = GRAVITY_MIN_PER_ROUND + GRAVITY_GRAZE_BONUS_PER_ROUND_PROJECTILES;

/** Edge-to-edge graze distance at/under which the max rate applies. */
export const GRAVITY_GRAZE_MIN_DISTANCE = 10;

/** Edge-to-edge graze distance at/over which only the floor rate applies. */
export const GRAVITY_GRAZE_MAX_DISTANCE = 50;

/** Ability Mode values shared by all Gravity Core cards. */
export const GRAVITY_ABILITY_MODE_PUSH = 'push';
export const GRAVITY_ABILITY_MODE_PULL = 'pull';
/** Mode-strip labels shared by all Gravity Core cards (`AbilityModesConfig.modeLabels`). */
export const GRAVITY_ABILITY_MODE_LABELS: Readonly<Record<string, string>> = {
    [GRAVITY_ABILITY_MODE_PUSH]: 'Push',
    [GRAVITY_ABILITY_MODE_PULL]: 'Pull',
};

/** Gravity Locus (0901) — point-target field tuning. */
export const GRAVITY_LOCUS_ABILITY_ID = '0901';
export const GRAVITY_LOCUS_MAX_RANGE = 180;
export const GRAVITY_LOCUS_FIELD_RADIUS = 82.5;
export const GRAVITY_LOCUS_PREFIRE_TIME = 0.7;
/** Short deploy beat after windup; the cast totals 1.7 s and the field then outlives it. */
export const GRAVITY_LOCUS_CAST_ACTIVE_DURATION = 0.1;
export const GRAVITY_LOCUS_COOLDOWN_DURATION = 0.9;
/** How long the deployed field keeps pulsing after the cast (carried by GravityLocusFieldBuff). */
export const GRAVITY_LOCUS_FIELD_DURATION = 4;
/** Pull-mode seconds between pulses. */
export const GRAVITY_LOCUS_PULSE_INTERVAL = 0.25;
/** Pull-mode nudge per pulse (px). Stops at the locus center. */
export const GRAVITY_LOCUS_PULL_NUDGE_DISTANCE = 16.8;
/**
 * Push mode: a square (two halves split down the aim line) centred on the locus and turned to face the aim.
 * Each pulse shoves enemies inside sideways, away from the aim line ("parting the waves").
 */
export const GRAVITY_LOCUS_PUSH_LENGTH = GRAVITY_LOCUS_FIELD_RADIUS * 2;
export const GRAVITY_LOCUS_PUSH_WIDTH = GRAVITY_LOCUS_FIELD_RADIUS * 2;
/** Push-mode seconds between pulses. */
export const GRAVITY_LOCUS_PUSH_PULSE_INTERVAL = 0.5;
/** Push-mode sideways nudge per pulse (px). */
export const GRAVITY_LOCUS_PUSH_NUDGE_DISTANCE = 20;
export const GRAVITY_LOCUS_NUDGE_DURATION = 0.2;
/** Total damage the field deals to each enemy kept inside it, spread across the field's pulses (both modes). */
export const GRAVITY_LOCUS_FIELD_TOTAL_DAMAGE = 4;
/** Damage per field damage tick — ticks land on every few pulses so the total arrives within the duration. */
export const GRAVITY_LOCUS_FIELD_DAMAGE_PER_TICK = 1;
export const GRAVITY_LOCUS_GRAVITY_COST = 5;

/**
 * Repulse (Gravity Locus tier-12 upgrade) — the field ends with one stronger final pulse.
 * Pull: the field widens outward as a ring over its full life, then detonates (damage + knockback tier).
 * Push: a last sideways pulse for the explosion damage, shoving twice as far as the others.
 */
/** Field radius starts at this fraction of the full radius and expands to full radius by the time it detonates. */
export const GRAVITY_LOCUS_REPULSE_MIN_RADIUS_FRACTION = 0.2;
export const GRAVITY_LOCUS_REPULSE_EXPLOSION_DAMAGE = 4;
export const GRAVITY_LOCUS_REPULSE_KNOCKBACK_TIER = 2;
/** Push-mode final pulse shoves this many times the normal push nudge. */
export const GRAVITY_LOCUS_REPULSE_FINAL_NUDGE_MULT = 2;

/** Wide Locus (Gravity Locus tier-12 upgrade): Pull radius x1.5; Push 2x as long (forward only) and 1.5x as wide. */
export const GRAVITY_LOCUS_WIDE_LENGTH_MULT = 2;
export const GRAVITY_LOCUS_WIDE_WIDTH_MULT = 1.5;

/** Gravity granted at mission start when Gravity Core research is unlocked. */
export const GRAVITY_CORE_MISSION_START_AMOUNT = 4;

/**
 * Speed multiplier while Force Push, Gravity Locus, Lift, and Gravity Shield are casting,
 * through the end of their cooldown. The `heavy` windup preset (25% speed), set on each ability with `windupMovementUntil` at the cast's end.
 */
export const GRAVITY_CAST_MOVE_MULT = WINDUP_MOVEMENT_MULTIPLIERS.heavy;

/** Gravity Shield (0904) — ally absorb shield that lasts a short time, or until its hit limit. */
export const GRAVITY_SHIELD_MAX_RANGE = 160;
export const GRAVITY_SHIELD_PREFIRE_TIME = 0.3;
export const GRAVITY_SHIELD_ACTIVE_DURATION = 0.05;
export const GRAVITY_SHIELD_COOLDOWN_DURATION = 0.45;
/** Constant Shield value: refills to this after every hit, so each hit is reduced by this much. */
export const GRAVITY_SHIELD_FLOOR = 2;
/** Absorbs this many hits, then breaks. The last hit is still reduced. */
export const GRAVITY_SHIELD_MAX_HITS = 5;
/** How long the shield lasts, in world seconds, or until it has absorbed `GRAVITY_SHIELD_MAX_HITS`. */
export const GRAVITY_SHIELD_DURATION_SECONDS = 4;
/** Free peel: Gravity Shield costs no Gravity (its first blocks still refund some). */
export const GRAVITY_SHIELD_GRAVITY_COST = 0;
/** Gravity the caster regains each time the shield absorbs an attack, for its first `GRAVITY_SHIELD_REFUND_BLOCKS` blocks. */
export const GRAVITY_SHIELD_BLOCK_GRAVITY_REFUND = 3;
/** How many of a shield's blocks refund Gravity (the `maxTriggers` count; Leaden Shield adds more). */
export const GRAVITY_SHIELD_REFUND_BLOCKS = 2;
export const GRAVITY_SHIELD_TARGET_LABEL = 'Ally';
/** Visual scale for the apply-burst shockwave on the shielded ally. */
export const GRAVITY_SHIELD_IMPACT_SHOCKWAVE_SCALE = 0.55;

/**
 * Leaden Shield (Gravity Shield upgrade research node): hits 5 -> 7, lasts 4 -> 6 seconds, and the
 * {@link GRAVITY_SHIELD_BLOCK_GRAVITY_REFUND} refund pays out on the first 4 absorbed hits instead of the first 2.
 * The shield itself stays at {@link GRAVITY_SHIELD_FLOOR}.
 */
export const GRAVITY_SHIELD_UPGRADE_HITS_FLAT = 2;
/** Duration factor (`durationMult`): {@link GRAVITY_SHIELD_DURATION_SECONDS} (4) -> 6 seconds. */
export const GRAVITY_SHIELD_UPGRADE_DURATION_MULT = 1.5;
/** Extra refunding blocks (`triggerCapFlat`): {@link GRAVITY_SHIELD_REFUND_BLOCKS} (2) -> 4. */
export const GRAVITY_SHIELD_UPGRADE_REFUND_BLOCKS_FLAT = 2;

/** Ease Burdens (0906) — ally focal haste (tempo 2, world slows to 0.5). The speed-up comes from the time system. */
export const EASE_BURDENS_MAX_RANGE = 160;
/** Seconds from the cast to the haste landing (the whole charge, spell circle included). No cooldown after. */
export const EASE_BURDENS_PREFIRE_TIME = 0.7;
/** The ally is picked this far into the charge, so the last 0.4 s commits to them. */
export const EASE_BURDENS_SELECT_AT = 0.3;
/** The beat the haste lands in; the cast ends with it. */
export const EASE_BURDENS_ACTIVE_DURATION = 0.05;
export const EASE_BURDENS_GRAVITY_COST = 3;
export const EASE_BURDENS_MAX_USES = 1;
export const EASE_BURDENS_TARGET_LABEL = 'Ally';
/** Stacking key for the buff: re-casting on the same target refreshes instead of stacking. */
export const EASE_BURDENS_SOURCE_ID = 'ease_burdens';

/** Force Push (0902) — lift, then a fast flat fling. */
export const FORCE_PUSH_MAX_RANGE = 160;
export const FORCE_PUSH_PREFIRE_TIME = 0.25;
/** One lockstep tick. Selects after t = 0 use a single tick; the gate pauses on the tick before. */
export const FORCE_PUSH_SELECT_TICK = FIXED_DT;
/** Rise before the direction aim. Interactive targeting plays this between the two clicks. */
export const FORCE_PUSH_LIFT_DURATION = 0.2;
/** Caster punch after the direction is chosen. The body launches at the start of this window. */
export const FORCE_PUSH_RELEASE_DURATION = 0.2;
export const FORCE_PUSH_COOLDOWN_DURATION = 0.75;
export const FORCE_PUSH_HOVER_HEIGHT_PX = 14;
export const FORCE_PUSH_FALL_DURATION = 0.12;
/** Matched to Rock Spike so the carry feels like that projectile. */
export const FORCE_PUSH_FLIGHT_SPEED = ROCK_SPIKE_PROJECTILE_SPEED;
export const FORCE_PUSH_FLIGHT_DISTANCE = ROCK_SPIKE_TRAVEL_TILES * CELL_SIZE;
/** Minimum sweep thickness, matched to Rock Spike's projectile. Larger bodies use their own radius. */
export const FORCE_PUSH_HIT_RADIUS = ROCK_SPIKE_PROJECTILE_RADIUS;
/** Skip overlaps that already exist at the start of the carry. */
export const FORCE_PUSH_COLLISION_GRACE_PX = DEFAULT_UNIT_RADIUS;
/** Knockback on enemies the body passes through, and the bounce off a wall. */
export const FORCE_PUSH_KNOCKBACK_TIER = 2;
/** Damage to each enemy the flung unit hits. */
export const FORCE_PUSH_ENEMY_DAMAGE = 8;
/** Damage to the flung unit each time they hit another unit. */
export const FORCE_PUSH_FLUNG_HIT_DAMAGE = 2;
/** Damage to the flung unit when they hit a wall. */
export const FORCE_PUSH_WALL_UNIT_DAMAGE = 8;
/** Damage to a structure the flung unit hits (it takes the wall hit too). */
export const FORCE_PUSH_WALL_STRUCTURE_DAMAGE = FORCE_PUSH_WALL_UNIT_DAMAGE;
/** Damage to the wall itself: half of a fresh wall's health, so two hits destroy it. */
export const FORCE_PUSH_WALL_TERRAIN_DAMAGE = EARTH_CORE_STONE_HEALTH / 2;
/** Stun applied to the flung unit when they hit a wall. */
export const FORCE_PUSH_WALL_STUN_DURATION = 1;
/**
 * Hitstop on each body in a Force Push contact, at tempo 1: 3 lockstep ticks.
 * The shared helper scales this by that unit's tempo. There is no hitstun buff.
 */
export const FORCE_PUSH_HIT_STOP_SECONDS = 3 * FIXED_DT;
export const FORCE_PUSH_GRAVITY_COST = 3;
export const FORCE_PUSH_LEAN_DISTANCE = 12;
export const FORCE_PUSH_PUNCH_DISTANCE = 16;
export const FORCE_PUSH_PUNCH_RETURN = 6;
/** Sequential select labels for Force Push targeting. */
export const FORCE_PUSH_TARGET_LABEL = 'Target';
export const FORCE_PUSH_DIRECTION_LABEL = 'Direction';
/** How far the aim click is read from the lifted unit. The flight itself always goes FORCE_PUSH_FLIGHT_DISTANCE. */
export const FORCE_PUSH_AIM_MAX_DISTANCE = FORCE_PUSH_FLIGHT_DISTANCE;
export const FORCE_PUSH_AIM_MIN_DISTANCE = 8;

/**
 * Sample distances for aimed-knockback tests. Force Push no longer launches through that path.
 */
export const FORCE_PUSH_LANDING_LABEL = 'Landing';
export const FORCE_PUSH_LANDING_MAX_DISTANCE = 126;
export const FORCE_PUSH_LANDING_MIN_DISTANCE = 8;
export const FORCE_PUSH_LANDING_DISTANCE_SCALE = 1.25;

/**
 * Lift (0903) — AoE lift + slam centred on the caster; units land where they hang, then are stunned.
 * After the windup the cast pauses to confirm who is in the circle (a `confirmAtCaster` select).
 */
export const GRAVITY_INVERSION_PREFIRE_TIME = 0.4;
export const GRAVITY_INVERSION_ACTIVE_DURATION = 0.1;
export const GRAVITY_INVERSION_COOLDOWN_DURATION = 1;
/** Lift's circle radius, which is also its max range: 76.05 plus the 40px playtest bump. */
export const GRAVITY_INVERSION_AOE_RADIUS = 58.5 * 1.3 + 40;
export const GRAVITY_INVERSION_MAX_TARGETS = 5;
export const GRAVITY_INVERSION_LIFT_DURATION = 2;
export const GRAVITY_INVERSION_SLAM_DAMAGE = 6;
export const GRAVITY_INVERSION_GRAVITY_COST = 4;
/** Seconds of stun a lifted unit takes on landing (weak CC gate, so boss armour is untouched). */
export const GRAVITY_INVERSION_LANDING_STUN_SECONDS = 1;
/** Extra gap (px) beyond edge-to-edge between units Collapse gathers into its arc (see COLLAPSE_ARC_SPACING). */
export const GRAVITY_INVERSION_PULL_SLAM_SPACING = 20;

/** Violet palette for `howlShockwaveEffectDef` on Lift slams. */
export const GRAVITY_INVERSION_SHOCKWAVE_COLORS = [0xc084fc, 0xa855f7, 0x6b21a8] as const;
/** Life of the cast wave that rolls out to the edge of Lift's circle when it goes off (ring, then particles fading). */
export const GRAVITY_INVERSION_CAST_WAVE_SECONDS = 1;
/** Visual scale for the slam shockwave rings (1 = default HowlShockwave size). */
export const GRAVITY_INVERSION_SLAM_SHOCKWAVE_SCALE = 0.5;

/** Collapse (0905) — cone gather: pulls the enemies nearest the cursor into an arc in front of the caster. */
export const COLLAPSE_ABILITY_ID = '0905';
export const COLLAPSE_PREFIRE_TIME = 0.25;
/** Total flight time (air + slide) of each pulled enemy. */
export const COLLAPSE_FLING_DURATION = 0.2;
/** The cast ends this long before the flung enemies land, so a follow-up can start while they arrive. */
export const COLLAPSE_FOLLOW_UP_OVERLAP = 0.1;
/** Width of the instant release beat (the Instant behaviour fires on entering it). */
export const COLLAPSE_RELEASE_DURATION = 0.02;
/** Post-release recovery. Release + cooldown = fling - overlap, so the cast ends `overlap` before landing. */
export const COLLAPSE_COOLDOWN_DURATION =
    COLLAPSE_FLING_DURATION - COLLAPSE_FOLLOW_UP_OVERLAP - COLLAPSE_RELEASE_DURATION;
/** Extra cooldown after the combo decision point (cast end otherwise). Skipped by cancelling into a melee. */
export const COLLAPSE_COMBO_COOLDOWN = 0.4;
/** Movement speed multiplier while that extra cooldown runs. */
export const COLLAPSE_COMBO_COOLDOWN_MOVE_MULT = 0.8;
/** Targets the cast must pull for the "Combos to melee" cancel to be offered. */
export const COLLAPSE_COMBO_MIN_HITS = 1;
export const COLLAPSE_DAMAGE = 8;
export const COLLAPSE_GRAVITY_COST = 2;
export const COLLAPSE_MAX_TARGETS = 3;
export const COLLAPSE_MAX_USES = 3;
/** Cone reach (px from the caster's centre); 143 cut by 20%. */
export const COLLAPSE_CONE_LENGTH = 114.4;
/** The cone starts this many px past the caster's edge: nothing inside the caster or this gap is pulled. */
export const COLLAPSE_CONE_INNER_GAP = 10;
export const COLLAPSE_CONE_WIDTH_DEG = 59.5;
/** Gap (px) between the caster's and a pulled enemy's edges once landed. */
export const COLLAPSE_ARC_SPACING = GRAVITY_INVERSION_PULL_SLAM_SPACING;
/** Angular offset of the outermost landing slots from the aim line. */
export const COLLAPSE_ARC_SPREAD_DEG = 25;
export const COLLAPSE_KNOCKBACK_TIER = 3;
/** Stagger lingers this long after the enemy lands (total stagger = fling + linger). */
export const COLLAPSE_STAGGER_LINGER = 0.4;
/** Landing pixel distance clamps for the aimed pull (cone length plus slack). */
export const COLLAPSE_LANDING_MIN_DISTANCE = 1;
/** Added to the (research-scaled) cone length for the landing max-distance clamp. */
export const COLLAPSE_LANDING_SLACK = 40;
export const COLLAPSE_TARGET_LABEL = 'Cone';
/** Collapse tier-12 upgrade research node: damage 8 -> 12, targets 3 -> 5, cone reach +50%. */
export const COLLAPSE_UPGRADE_DAMAGE_FLAT = 4;
export const COLLAPSE_UPGRADE_MAX_TARGETS_FLAT = 2;
export const COLLAPSE_UPGRADE_RANGE_MULT = 1.5;

/**
 * Singularity (0907) — a slow micro black hole launched along the aim: it shrinks as it drifts, damages
 * each enemy it touches once (up to {@link SINGULARITY_MAX_HITS}), and tugs nearby enemies toward its centre
 * a few times each, every tug weaker than the last.
 */
export const SINGULARITY_ABILITY_ID = '0907';
export const SINGULARITY_GRAVITY_COST = 4;
export const SINGULARITY_PREFIRE_TIME = 1.1;
/** The launch beat (the projectile leaves at its start). */
export const SINGULARITY_LAUNCH_DURATION = 0.05;
export const SINGULARITY_COOLDOWN_DURATION = 0.6;
/** Drift speed (px/s): slow enough to read as a floating orb. */
export const SINGULARITY_SPEED = 55;
/** Seconds the orb lives; it always flies its full range (`speed x lifetime`). */
export const SINGULARITY_LIFETIME = 3.5;
export const SINGULARITY_RANGE = SINGULARITY_SPEED * SINGULARITY_LIFETIME;
/**
 * Hitbox radius at launch, shrinking linearly to {@link SINGULARITY_END_RADIUS} by the end of its life. It is
 * the orb's black core; the soft halo round it (`LENSED_ORB_LOOK.haloShare`, about 33 px at launch) is only an effect.
 */
export const SINGULARITY_START_RADIUS = 14;
export const SINGULARITY_END_RADIUS = SINGULARITY_START_RADIUS / 2;
/** Contact damage: once per enemy the orb touches. */
export const SINGULARITY_DAMAGE = 4;
/** Damage each pull pulse deals to every enemy in reach, hit or not (at most one per entry of the tug list). */
export const SINGULARITY_PULL_DAMAGE = 1;
/** Casts per round. */
export const SINGULARITY_USES_PER_ROUND = 2;
/** Distinct enemies it damages on contact; after that it keeps going and only knocks enemies back. */
export const SINGULARITY_MAX_HITS = 5;
/** Most enemies one gravity-well pulse can reach (nearest first). */
export const SINGULARITY_PULSE_MAX_TARGETS = 5;
/** Heavy knockback on each enemy the orb hits, along its travel. The pull then lets it go (it still takes pulse damage). */
export const SINGULARITY_KNOCKBACK_TIER = 3;
/**
 * The orb forms inside the caster over the windup and grows to full size here: this share of the way from the
 * caster's centre to the launch point (the caster's edge), so it sits just short of where it launches.
 */
export const SINGULARITY_HELD_SHARE = 0.85;
/** The pull reaches this far past the hitbox edge (edge-aware: enemy edge to orb edge). */
export const SINGULARITY_PULL_REACH = 40;
/** Seconds between pull pulses. */
export const SINGULARITY_PULL_INTERVAL = 0.25;
/** Each enemy's successive tugs (px): one entry per pulse, so this also caps pulses (tugs and pulse damage) per enemy (4). */
export const SINGULARITY_PULL_NUDGES: readonly number[] = [7, 5, 4, 3];
/** How long each tug takes to play out. */
export const SINGULARITY_PULL_NUDGE_DURATION = 0.15;

// ---------------------------------------------------------------------------
// Spell circle (the vortex, `game/spellCircles/gravityVortex.ts`)
// ---------------------------------------------------------------------------

/**
 * How strong each Gravity ability's vortex looks (0 light .. 1 heavy), set per ability as a design call
 * (roughly: bigger, slower casts read heavier). Keep today's abilities under {@link GRAVITY_SPELL_CIRCLE_MAX_INTENSITY}
 * so stronger abilities added later have room to look heavier.
 */
export const GRAVITY_SPELL_CIRCLE_MAX_INTENSITY = 0.5;
export const GRAVITY_LOCUS_SPELL_CIRCLE_INTENSITY = 0.4;
export const FORCE_PUSH_SPELL_CIRCLE_INTENSITY = 0.12;
export const GRAVITY_INVERSION_SPELL_CIRCLE_INTENSITY = 0.2;
export const GRAVITY_SHIELD_SPELL_CIRCLE_INTENSITY = 0.04;
export const COLLAPSE_SPELL_CIRCLE_INTENSITY = 0.05;
export const EASE_BURDENS_SPELL_CIRCLE_INTENSITY = 0.3;
export const SINGULARITY_SPELL_CIRCLE_INTENSITY = 0.35;
