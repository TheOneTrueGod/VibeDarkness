/**
 * Buff type ids for the grab CC (see `crowdControl/grab/`). Split out so `unit.hasBuff(...)` callers do not
 * import the buff classes and their runtime dependencies.
 */
/** On the held unit. */
export const GRABBED_BUFF_TYPE = 'grabbed';
/** On the unit doing the holding. */
export const GRABBING_BUFF_TYPE = 'grabbing';
/** Brief immunity to grabs after any grab ends. */
export const GRAB_IMMUNE_BUFF_TYPE = 'grabImmune';
