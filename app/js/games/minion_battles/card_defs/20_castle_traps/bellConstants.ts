/**
 * The bell of the cell block in numbers: all lamps go out but a few, and whoever is not under one is struck
 * (`shelterStrike` director). World seconds; the warning is the turn based one (`warningSeconds`).
 */

export const LIGHTS_OUT_ID = '2003';

/** As much as the Jailor's own big attacks, with far more warning. */
export const LIGHTS_OUT = { damage: 12, warnSec: 4, lockSec: 2 } as const;
