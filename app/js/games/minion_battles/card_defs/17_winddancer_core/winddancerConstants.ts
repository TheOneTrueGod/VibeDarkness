/**
 * Winddancer core numbers and ids (plan `docs/plans/done/winddancer-core.md`). All starting values; tune here.
 */

import type { ComboCostDiscount, ResourceCost } from '../../abilities/Ability';
import { ResourceId } from '../../resources/resourceIds';

export const WIND_BLADE_ABILITY_ID = '1701';
export const SWIFT_DASH_ABILITY_ID = '1702';
export const WIND_SLASH_ABILITY_ID = '1703';
export const GALE_SPIN_ABILITY_ID = '1704';
export const WHIRLING_EDGE_ABILITY_ID = '1705';

// Momentum costs
/** Momentum paid to combo out of Wind Blade, Wind Slash or Whirling Edge (on top of the follow-up's own cost). */
export const WINDDANCER_COMBO_FOLLOW_UP_MOMENTUM = 1;
/**
 * How a combo cheapens Whirling Edge and Gale Spin (`ComboCostDiscount`): `ratio` Momentum off per earlier
 * hit in the chain, rounded down, counting only hits after the first `startsAfterHits`. `{ ratio: 0.5 }`
 * would be -1 per two hits; `startsAfterHits: 2` would start the discount from the third hit.
 */
export const WINDDANCER_COMBO_COST_DISCOUNT: ComboCostDiscount = { ratio: 1, startsAfterHits: 0 };
/** The combo toll as a card's `comboFollowUpCost`. */
export const WINDDANCER_COMBO_FOLLOW_UP_COST: ResourceCost = {
    resourceId: ResourceId.Momentum,
    amount: WINDDANCER_COMBO_FOLLOW_UP_MOMENTUM,
};

// Wind Slide: the short slide that opens Wind Blade and Wind Slash (`windSlide.ts`)
export const WIND_SLIDE_BODY_LENGTHS = 1.12;
export const WIND_SLIDE_DURATION = 0.288;

// Wind Blade
export const WIND_BLADE_MAX_USES = 3;
/** `{Combo 1}`: Wind Blade can appear once in a combo chain and keep it going. */
export const WIND_BLADE_COMBO = 1;
export const WIND_BLADE_DAMAGE = 3;
export const WIND_BLADE_NUDGE_PX = 6;
/** Enemies each blade passes through before it stops (`{Pierce 1}`: two hits per blade). */
export const WIND_BLADE_PIERCE = 1;
export const WIND_BLADE_MIN_RANGE = 40;
export const WIND_BLADE_RANGE = 220;
/** Each blade's launch angle off the aim line at full range; closer aims open it wider (see below). */
export const WIND_BLADE_CURVE_DEG = 28;
/** The widest a blade opens, for the closest aims: a short, fat throw that starts out backwards. */
export const WIND_BLADE_MAX_CURVE_DEG = 135;
/**
 * Aims closer than this open past 90 degrees, so the blades start out backwards. Further aims leave forward
 * of sideways, flattening towards {@link WIND_BLADE_CURVE_DEG} at full range.
 */
export const WIND_BLADE_BACKWARD_RANGE = 70;
/** Launch angle by aim distance (linear between stops): backwards only inside {@link WIND_BLADE_BACKWARD_RANGE}. */
export const WIND_BLADE_ANGLE_BY_RANGE = [
    { chordPx: WIND_BLADE_MIN_RANGE, deg: WIND_BLADE_MAX_CURVE_DEG },
    { chordPx: WIND_BLADE_BACKWARD_RANGE, deg: 90 },
    { chordPx: WIND_BLADE_RANGE, deg: WIND_BLADE_CURVE_DEG },
] as const;
export const WIND_BLADE_SPEED = 480;
export const WIND_BLADE_OVERSHOOT_PX = 30;
export const WIND_BLADE_WINDUP = 0.25;
export const WIND_BLADE_SECOND_DELAY = 0.12;
/** The throw on its own, from its startup to the end of its cooldown (the slide comes before it). */
export const WIND_BLADE_THROW_DURATION = 1.5;
/** The whole cast: slide, then throw. */
export const WIND_BLADE_DURATION = WIND_SLIDE_DURATION + WIND_BLADE_THROW_DURATION;

// Swift Dash
export const SWIFT_DASH_MAX_USES = 2;
export const SWIFT_DASH_DISTANCE = 140;
export const SWIFT_DASH_DURATION = 0.4;
export const SWIFT_DASH_COLLISION_STEP = 4;
/** The dash's wings: length along the dash (centred on the caster) and width out from its edge, in body lengths. */
export const SWIFT_DASH_WING_LENGTH_BODY_LENGTHS = 2;
export const SWIFT_DASH_WING_WIDTH_BODY_LENGTHS = 1;
/** Share of the caster's movement an enemy on a wing slides each tick (below 1 it drifts off the back). */
export const SWIFT_DASH_WING_SLIDE_FRACTION = 0.75;

// Wind Slash
export const WIND_SLASH_MAX_USES = 4;
export const WIND_SLASH_REACH_PX = 46;
export const WIND_SLASH_SWEEP_DEG = 150;
export const WIND_SLASH_DAMAGE = 4;
export const WIND_SLASH_NUDGE_PX = 6;
/** Distinct enemies one slash can hit. */
export const WIND_SLASH_MAX_TARGETS = 2;
export const WIND_SLASH_COMBO = 1;
export const WIND_SLASH_DURATION = 1.35;

// Gale Spin
export const GALE_SPIN_MAX_USES = 1;
/** Momentum spent to cast Gale Spin outside a combo (a combo takes {@link WINDDANCER_COMBO_COST_DISCOUNT} off). */
export const GALE_SPIN_MOMENTUM_COST = 3;
export const GALE_SPIN_WINDUP = 0.7;
export const GALE_SPIN_REACH_PX = 48;
export const GALE_SPIN_DAMAGE = 4;
/** Light knockback, spun clockwise around the caster. */
export const GALE_SPIN_KNOCKBACK_TIER = 1;
/** Seconds a unit Gale Spin hits cannot move or act. */
export const GALE_SPIN_STUN_SEC = 1;
/** Times the Cyclone blade goes round the caster. */
export const GALE_SPIN_TURNS = 3;
/** Seconds the blade takes for all its turns (the spin's Active window). */
export const GALE_SPIN_SPIN_SEC = 0.38 * GALE_SPIN_TURNS;
/** The click-to-confirm step right after the windup, just before the spin hits (one tick). */
export const GALE_SPIN_CONFIRM_SEC = 1 / 60;
/** When the spin lands: after the windup and the confirm step. */
export const GALE_SPIN_SPIN_AT = GALE_SPIN_WINDUP + GALE_SPIN_CONFIRM_SEC;
const GALE_SPIN_COOLDOWN = 0.5;
export const GALE_SPIN_DURATION = GALE_SPIN_SPIN_AT + GALE_SPIN_SPIN_SEC + GALE_SPIN_COOLDOWN;
export const GALE_SPIN_SPELL_CIRCLE_INTENSITY = 0.35;

// Whirling Edge
export const WHIRLING_EDGE_MAX_USES = 2;
/** Momentum spent to cast Whirling Edge outside a combo (a combo takes {@link WINDDANCER_COMBO_COST_DISCOUNT} off). */
export const WHIRLING_EDGE_MOMENTUM_COST = 2;
export const WHIRLING_EDGE_COMBO = 1;
/** The light Eye of the storm under the windup (below Gale Spin's). */
export const WHIRLING_EDGE_SPELL_CIRCLE_INTENSITY = 0.2;
export const WHIRLING_EDGE_RANGE = 160;
export const WHIRLING_EDGE_SPEED = 360;
export const WHIRLING_EDGE_DAMAGE = 5;
export const WHIRLING_EDGE_NUDGE_PX = 8;
/**
 * Enemies the flying blade can damage on the way. High enough that a straight throw reaches its
 * aim and stations there; past this it still flies, it just stops cutting (`overflow: 'passThrough'`).
 */
export const WHIRLING_EDGE_FLIGHT_HITS = 24;
/** Seconds the blade sits and spins once it reaches the aim (or max range). */
export const WHIRLING_EDGE_STATION_SEC = 1;
/** Seconds between station pulses. Four of these fill {@link WHIRLING_EDGE_STATION_SEC}. */
export const WHIRLING_EDGE_STATION_PULSE_SEC = 0.25;
/** Share of {@link WHIRLING_EDGE_DAMAGE} each station pulse deals. Four pulses add up to one more copy. */
export const WHIRLING_EDGE_STATION_DAMAGE_FRACTION = 0.25;
/** Collision and drawn size while the blade is sitting, relative to its flight radius. */
export const WHIRLING_EDGE_STATION_RADIUS_SCALE = 3;
export const WHIRLING_EDGE_WINDUP = 0.5;
/** Seconds the disc flies after it is created, before the combo pause. */
export const WHIRLING_EDGE_FLIGHT_BEFORE_COMBO = 0.25;

/** Body length = the unit's diameter. */
export function bodyLengthPx(unit: { radius: number }): number {
    return 2 * unit.radius;
}
