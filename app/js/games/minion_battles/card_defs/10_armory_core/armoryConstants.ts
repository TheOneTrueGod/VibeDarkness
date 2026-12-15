/**
 * Armory Core shared constants: ability ids, weapon / token / deployable ids, the shared Charge cost,
 * the conjure every Create ability shares, each weapon's held-use count, and the palette.
 *
 * One ability's own tuning lives in its folder (`NNNN_Name/NNNNConstants.ts`). Charge pool numbers
 * (`CHARGE_MAX`, `CHARGE_MISSION_START`, `CHARGE_PER_ROUND`) live in `resources/Charge.ts`.
 */
import { AbilityGroupId, formatGroupId } from '../AbilityGroupId';
import { ResourceId } from '../../resources/resourceIds';
import { CELL_SIZE } from '../../terrain/TerrainGrid';
import { DEFAULT_THEME_SHADE_FACTOR, getThemeById } from '../../themes/abilityTheme';
import { ARMORY_THEME } from '../../themes/abilityThemes';
import type { AbilityRecoveryRule } from '../../abilities/Ability';
import type { EchoSpec } from '../../abilities/echo/echo';
import type { DroppedWeaponPullSpec } from '../../game/fieldObjects/pull';
import type { ConjureTokenPull } from '../../abilities/archetypes/defineConjure';
import type { FadeCascadeStyle } from '../../game/effects/fadeCascade';

const ARMORY_GROUP = formatGroupId(AbilityGroupId.Armory);

export const CREATE_SWORD_ABILITY_ID = `${ARMORY_GROUP}01`;
export const IMPROVISED_SWORD_ABILITY_ID = `${ARMORY_GROUP}02`;
export const THROW_SWORD_ABILITY_ID = `${ARMORY_GROUP}03`;
export const DEPLOY_TURRET_ABILITY_ID = `${ARMORY_GROUP}04`;
export const CREATE_MACE_ABILITY_ID = `${ARMORY_GROUP}05`;
export const CHARGE_MACE_ABILITY_ID = `${ARMORY_GROUP}06`;
export const WHIRL_ABILITY_ID = `${ARMORY_GROUP}07`;
export const CREATE_SHIELD_ABILITY_ID = `${ARMORY_GROUP}08`;
export const RELEASE_CHARGE_ABILITY_ID = `${ARMORY_GROUP}09`;
export const THROW_SHIELD_ABILITY_ID = `${ARMORY_GROUP}10`;
export const REPAIR_POST_ABILITY_ID = `${ARMORY_GROUP}11`;

/** Conjured weapon ids. Serialized as `heldConjuredWeapons[].defId`. */
export const ARMORY_SWORD_WEAPON_ID = 'armory_sword';
export const ARMORY_MACE_WEAPON_ID = 'armory_mace';
export const ARMORY_SHIELD_WEAPON_ID = 'armory_shield';

/** Dropped-weapon token kinds. Serialized as `DroppedWeapon.kind`. */
export const DROPPED_WEAPON_KIND_SWORD = 'sword';
export const DROPPED_WEAPON_KIND_MACE = 'mace';
export const DROPPED_WEAPON_KIND_SHIELD = 'shield';

/** Turret deployable def id. `register.ts` registers it with the turret numbers in `1004_DeployTurret/1004Constants.ts`. */
export const ARMORY_TURRET_DEF_ID = 'armory_turret';
/** Repair Post deployable def id. Registered in `register.ts` from `1011_RepairPost/1011Constants.ts`. */
export const ARMORY_REPAIR_POST_DEF_ID = 'armory_repair_post';

/** Dropped weapons Deploy Turret and Repair Post need within reach of the caster. They are destroyed on use. */
export const ARMORY_DEPLOYABLE_WEAPON_COST = 4;
/**
 * Heat for Recharge Sword, Recharge Mace and Create Shield; they cost no Charge. Each point of Heat takes one
 * Charge slot until it dissipates, and Charge above the lowered max is lost at once.
 */
export const ARMORY_CREATE_HEAT_COST = 1;
/** Every Create ability's cost: Heat only. */
export const ARMORY_CREATE_RESOURCE_COSTS = [{ resourceId: ResourceId.Heat, amount: ARMORY_CREATE_HEAT_COST }];
/** Charge for Throw Sword, Whirl and Release Charge: the abilities that echo at the tokens. */
export const ARMORY_ECHO_CHARGE_COST = 1;
/** Uses on each Create ability, all refilled at round start. */
export const ARMORY_CREATE_MAX_USES = 2;
export const ARMORY_CREATE_RECOVERIES: AbilityRecoveryRule[] = [
    { chargeType: 'roundCharge', chargesPerRecovery: 1, usesRecovered: ARMORY_CREATE_MAX_USES },
];

/** Echo for Throw Sword, Whirl and Release Charge: repeat at the two closest dropped weapons. */
export const ARMORY_ECHO_COUNT = 2;
/** Share of a dropped weapon each echo wears off: every token echoes twice. */
export const ARMORY_ECHO_DURABILITY_COST = 0.5;
export const ARMORY_ECHO: EchoSpec = { count: ARMORY_ECHO_COUNT, durabilityCost: ARMORY_ECHO_DURABILITY_COST };

/**
 * Basic-attack uses each reload (`ConjuredWeaponDef.heldUses`). The secondary attack spends from the
 * same pool. Each is read by `register.ts` and by the basic attack, so they stay with the weapon ids.
 */
export const IMPROVISED_SWORD_MAX_USES = 3;
/** Uses on a conjured mace. The last swing drops it, the same way a conjured sword does. */
export const CHARGE_MACE_MAX_USES = 3;
/** Uses on Throw Shield, shared with Release Charge. Either one puts the buckler away. */
export const SHIELD_FOLLOWUP_USES = 1;

/** Conjure window shared by Create Sword, Create Mace and (via its own alias) Create Shield. */
export const CREATE_SWORD_CAST_DURATION = 1;
/** Speed multiplier while the swords are forming. 1 is full speed. */
export const CREATE_SWORD_MOVE_MULT = 0.5;
/** Blades in the conjure orbit. */
export const CONJURE_SWORD_COUNT = 4;
/** How far the blades travel from the caster at the widest point of the orbit, in pixels. */
export const CONJURE_SWORD_ORBIT_RADIUS = 1.5 * CELL_SIZE;
/** Full turns the ring makes while the blades go out and come back. */
export const CONJURE_SWORD_ORBIT_TURNS = 1;
/** Share of the cast spent fading in, and again fading out, at the ends of the orbit. */
export const CONJURE_SWORD_FADE_PORTION = 0.12;
/** Drawn size of each orbiting blade, relative to the card art. */
export const CONJURE_SWORD_SCALE = 0.55;
/** The orbit every Armory Create ability draws (`startConjureCast` / `defineConjure` `orbit`). */
export const ARMORY_CONJURE_ORBIT = {
    count: CONJURE_SWORD_COUNT,
    radius: CONJURE_SWORD_ORBIT_RADIUS,
    turns: CONJURE_SWORD_ORBIT_TURNS,
    fadePortion: CONJURE_SWORD_FADE_PORTION,
    scale: CONJURE_SWORD_SCALE,
} as const;

/** Recharge on a walking caster: pixels past the caster's edge, along its walk, that the pull aims at. */
export const ARMORY_RECHARGE_WALK_AHEAD = 20;
/** Recharge on a walking caster: random error around that aim point, in pixels. */
export const ARMORY_RECHARGE_WALK_SCATTER = 20;
/** Recharge on a standing caster: the band, in pixels past its edge, that tokens are drawn into. */
export const ARMORY_RECHARGE_STANDING_MIN = 10;
export const ARMORY_RECHARGE_STANDING_MAX = 30;
/** Charge Sword / Charge Mace: random error around the hitbox centre, in pixels. */
export const ARMORY_STRIKE_TOKEN_PULL_SCATTER = 30;
/** Most pixels one pull moves a weapon. */
export const ARMORY_TOKEN_PULL_MAX_DISTANCE = 50;
/** Closest dropped weapons each pull considers. */
export const ARMORY_TOKEN_PULL_NEAREST = 5;
/** Of those, how many a sword or mace strike pulls (the farthest ones). */
export const ARMORY_STRIKE_TOKEN_PULL_FARTHEST = 2;
/** Share of the Recharge cast at which its pull happens. */
export const ARMORY_RECHARGE_TOKEN_PULL_AT = 0.5;

/**
 * Recharge Sword and Recharge Mace: halfway through, pull the 5 closest dropped weapons just ahead of
 * a walking caster, or into the 10–30px band around a standing one.
 */
export const ARMORY_RECHARGE_TOKEN_PULL: ConjureTokenPull = {
    at: ARMORY_RECHARGE_TOKEN_PULL_AT,
    pull: {
        aimAhead: ARMORY_RECHARGE_WALK_AHEAD,
        aimScatter: ARMORY_RECHARGE_WALK_SCATTER,
        standingBand: { min: ARMORY_RECHARGE_STANDING_MIN, max: ARMORY_RECHARGE_STANDING_MAX },
        maxDistance: ARMORY_TOKEN_PULL_MAX_DISTANCE,
        nearest: ARMORY_TOKEN_PULL_NEAREST,
    },
};

/**
 * Charge Sword and Charge Mace, on each hit: of the 5 closest dropped weapons, pull the 2 farthest
 * toward the centre of the swing's hitbox.
 */
export const ARMORY_STRIKE_TOKEN_PULL: DroppedWeaponPullSpec = {
    aimScatter: ARMORY_STRIKE_TOKEN_PULL_SCATTER,
    maxDistance: ARMORY_TOKEN_PULL_MAX_DISTANCE,
    nearest: ARMORY_TOKEN_PULL_NEAREST,
    farthest: ARMORY_STRIKE_TOKEN_PULL_FARTHEST,
};

/** Quench, read from the Armory theme (`themes/abilityThemes.ts`). Roles: `themes/AGENTS.md`. */
const ARMORY_RESOLVED_THEME = getThemeById(ARMORY_THEME.id);
export const ARMORY_PRIMARY_COLOR = ARMORY_RESOLVED_THEME.primary;
export const ARMORY_SECONDARY_COLOR = ARMORY_RESOLVED_THEME.secondary;
export const ARMORY_FONT_COLOR = ARMORY_RESOLVED_THEME.font ?? '#000000';
/** Remaining share of each primary channel for grips and empty pips. */
export const ARMORY_PRIMARY_SHADE_FACTOR = ARMORY_THEME.shadeFactor ?? DEFAULT_THEME_SHADE_FACTOR;

export const ARMORY_PRIMARY_SHADE_COLOR = ARMORY_RESOLVED_THEME.shade;
export const ARMORY_PRIMARY_COLOR_NUM = ARMORY_RESOLVED_THEME.primaryNum;
export const ARMORY_SECONDARY_COLOR_NUM = ARMORY_RESOLVED_THEME.secondaryNum;
export const ARMORY_PRIMARY_SHADE_COLOR_NUM = ARMORY_RESOLVED_THEME.shadeNum;

/**
 * The Armory's swing style: Whirl's cascading, fading polygons (primary to secondary), played very
 * fast across a basic attack's hitbox bar on its impact frame, left end to right end, in four
 * sections (`spawnBandCascade` with `bandAcrossSwing`, `game/effects/fadeCascade.ts`). Visual only:
 * the hit is the ability's own. Charge Sword and Charge Mace use it.
 */
export const ARMORY_SWING_CASCADE: FadeCascadeStyle = {
    segments: 4,
    sweepSeconds: 0.06,
    segmentLifetime: 0.1,
    visual: { colorFrom: ARMORY_PRIMARY_COLOR_NUM, colorTo: ARMORY_SECONDARY_COLOR_NUM },
};

// Dropped-weapon flight numbers are engine defaults in `game/fieldObjects/landing.ts`.
// The card-art tip offset is `ConjuredWeaponDef.art.tipOffsetRad` (default in `game/conjuredWeapons/registry.ts`).
// Effect and projectile type ids live with their defs: `game/effect_defs/weaponEffects.ts`
// (`WEAPON_ORBIT_EFFECT_TYPE`, `WEAPON_DISCARD_ARC_EFFECT_TYPE`, `WEAPON_WHIRL_EFFECT_TYPE`)
// and `game/projectiles/projectile_defs/foldedTurretDef.ts` (`TURRET_DEPLOY_PROJECTILE_TYPE`).
