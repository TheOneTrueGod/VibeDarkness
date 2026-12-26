/**
 * What the prison wing's walls and floors do to people, in numbers: arrow slits, plates and iron rings (the bell is in
 * `bellConstants.ts`). World seconds and world px. Nobody casts these: directors (`wallTraps`, `floorTriggers`) set them
 * off, and the abilities in this folder only give a hit its name and picture.
 *
 * The warnings are the turn based ones; the directors make them half as long again in real time (`warningSeconds`).
 */

import type { FloorTriggerEffect } from '../../game/directors/floorTriggers/floorTriggersDirector';
import type { WallTrapArrow } from '../../game/directors/wallTraps/wallTrapsDirector';
import { WARDEN_SHACKLE, WARDEN_STAKE_HITS } from '../12_enemy_warden/wardenConstants';
import { GAOL_STAKE_CHARACTER_ID, YARD_ARROW } from '../19_enemy_jailor/jailorConstants';

export const WALL_ARROW_ID = '2001';
export const IRON_RING_ID = '2002';

/**
 * The arrows of the Jailor's yard, with more warning. They hurt whoever is no hero a good deal more: one is enough for a
 * rat, four or five for a husk, nine for the Iron Warden of a lone hero.
 */
export const WALL_ARROW: Omit<WallTrapArrow, 'abilityId'> = {
    damage: YARD_ARROW.damage,
    creatureDamage: 10,
    speed: YARD_ARROW.speed,
    radius: YARD_ARROW.radius,
    warnSec: 1.5,
};
/** A plate is ready again this long after it went off: when its arrows have crossed a lane, in real time as well. */
export const PLATE_RESET_SEC = 4;

/** The Warden's chain without the Warden. */
export const IRON_RING: Extract<FloorTriggerEffect, { kind: 'chain' }> = {
    kind: 'chain',
    abilityId: IRON_RING_ID,
    lengthPx: WARDEN_SHACKLE.lengthPx,
    holdSec: WARDEN_SHACKLE.holdSec,
    stake: { characterId: GAOL_STAKE_CHARACTER_ID, name: 'Iron Ring', health: { hits: WARDEN_STAKE_HITS } },
};
/** From its chain coming off to the ring being ready again. */
export const RING_RESET_SEC = 4;
