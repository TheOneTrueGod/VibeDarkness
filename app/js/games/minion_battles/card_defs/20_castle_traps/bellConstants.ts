/**
 * The bell of the cell block in numbers: all lamps go out but a few, and whoever is not under one is struck
 * (`shelterStrike` director). World seconds; the warning is the turn based one (`warningSeconds`).
 */

export const LIGHTS_OUT_ID = '2003';

export const LIGHTS_OUT = {
    /** As much as the Jailor's own big attacks, with far more warning. */
    damage: 12,
    /** Enough for the walk to the nearest cell from anywhere in the corridor, with some of it to spare. */
    warnSec: 5,
    /** From the winch on, when it strikes the keeper's office as well: just the walk from its far corner. */
    lastWarnSec: 6,
    lockSec: 2,
    /** From the lamps coming back on until he sets off to ring again. The way to his bell and the warning are on top. */
    everySec: 4,
    /** Longer than the Head Warden's cast and hold together: nobody is on a chain that keeps them from every cell. */
    maxWaitSec: 10,
} as const;
