/**
 * Grab definitions: what a grab does once it lands (how long the victim is held, what the hold looks like,
 * and the release payload). Content defines its grabs with {@link defineGrab}; the engine looks them up by id
 * (the grab buffs only serialize the id). Pixi-free so simulation code can import it.
 */

/** Effect type of one gas puff closing in on a held victim (painter: `game/effect_defs/grabEffects.ts`). */
export const GRAB_CONVERGE_PUFF_EFFECT_TYPE = 'GrabConvergePuff';
/** Effect type of a solid flash over a unit that follows it (painter: `game/effect_defs/grabEffects.ts`). */
export const UNIT_FLASH_EFFECT_TYPE = 'UnitFlash';

/** Why a grab ended (`unit_grab_released.reason`). Only `'completed'` runs the release payload. */
export type GrabEndReason =
    | 'completed'
    | 'victimGone'
    | 'grabberGone'
    | 'grabberDisabled'
    | 'victimDisplaced'
    | 'expired';

/** Fixed ticks after any grab ends during which the released unit cannot be grabbed again. */
export const GRAB_IMMUNITY_TICKS = 3;

/** Puffs that spawn on a ring around the victim and close in on it over the hold. */
export interface GrabConvergeVisualDef {
    /** How many puffs spawn. */
    count: number;
    /** Ring radius at spawn, as a multiple of the victim's radius. */
    startRadiusFactor: number;
    /** Puff size (px) at spawn. */
    sizePx: number;
    /** Puff colours, cycled per puff. */
    colors: readonly number[];
}

/** A flash over the victim that starts `leadSeconds` before the release. */
export interface GrabFlashVisualDef {
    color: number;
    leadSeconds: number;
}

/** Forced movement applied to the victim on release. */
export interface GrabThrowDef {
    /** Total ground distance (px) of the throw (air + slide). */
    distancePx: number;
    airTime: number;
    slideTime: number;
    /** `'random'`: a random direction from the engine RNG (deterministic). */
    direction: 'random';
    /**
     * When true (default), the thrown unit has combat iFrames until it lands (end of `airTime`), so other
     * attacks cannot follow up on the throw. Set false to leave it hittable in the air.
     */
    iFramesUntilLanded?: boolean;
}

/** A world-time tempo debuff applied when a hold completes. */
export interface GrabReleaseSlowDef {
    sourceId: string;
    tempo: number;
    /** World seconds. A longer duration of this same source already on the victim is kept. */
    durationSec: number;
    auraColor?: number;
}

/** What happens to the victim when a hold runs its full length. A broken grab skips this. */
export interface GrabReleaseDef {
    /** Damage dealt at release (the grabber's attacker modifiers apply). */
    damage: number;
    throw?: GrabThrowDef;
    /** Tempo debuff applied after the damage, while the victim is still alive. */
    slow?: GrabReleaseSlowDef;
}

export interface GrabDef {
    id: string;
    /** World seconds the victim is held (CC duration resists may shorten it). */
    holdSeconds: number;
    converge?: GrabConvergeVisualDef;
    flash?: GrabFlashVisualDef;
    release: GrabReleaseDef;
}

const registry = new Map<string, GrabDef>();

/** Register a grab def and return it. Call at module scope from the content that owns the grab. */
export function defineGrab(def: GrabDef): GrabDef {
    registry.set(def.id, def);
    return def;
}

export function getGrabDef(id: string): GrabDef | undefined {
    return registry.get(id);
}
