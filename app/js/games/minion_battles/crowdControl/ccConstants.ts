/**
 * Global CC tuning. In-battle payloads may change freely (see project skills).
 */

/** Hard CC attempts at or below this resolved duration do not apply CC or consume threshold armour. */
export const CC_MIN_POTENCY_SEC = 0.25;

/**
 * When true, CC absorbed by an already-Exposed boss extends the Exposed window (up to the
 * resistance cap). When false the absorption is purely defensive — the timer is frozen and
 * the only visible feedback is the "Resilient" HUD text effect.
 *
 * Set false while tuning the boss fight so players can't accidentally stack exposure time.
 */
export const EXPOSED_DURATION_INCREASES_FROM_CC = false;

/** Damage multiplier an Exposed unit takes (1.2 = +20%). */
export const EXPOSED_DAMAGE_MULTIPLIER = 1.2;

/** Default Stagger (weak stun) duration when a caller has no ability-specific value. */
export const STAGGER_DEFAULT_DURATION_SEC = 0.6;

/** Stagger attempts below this resolved duration do nothing (lower than hard CC: Stagger is brief by design). */
export const STAGGER_MIN_POTENCY_SEC = 0.1;

/** Slide phase applies half the air vector; total displacement = air + slide = (1 + this) × vector magnitude. */
export const KNOCKBACK_SLIDE_DISPLACEMENT_FRACTION = 0.5;

export const KNOCKBACK_TOTAL_DISPLACEMENT_FACTOR = 1 + KNOCKBACK_SLIDE_DISPLACEMENT_FRACTION;
