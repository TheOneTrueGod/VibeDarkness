/**
 * Hitbox - Static interface for ability/effect hit detection.
 */

import type { Unit } from '../game/units/Unit';

/** Minimal engine-like context for hitbox queries. */
export interface HitboxEngineContext {
    units: Unit[];
    getUnit(id: string): Unit | undefined;
    /** Current battle time; used to evaluate combat iFrames after geometry. */
    gameTime: number;
}

/** Caster-like position for preview drawing. */
export interface HitboxPreviewCaster {
    x: number;
    y: number;
    /** Body radius when the preview caster is a unit. Ring inner edges read this. */
    radius?: number;
    /** Copied onto lunge virtual casters so cone/range previews can read research mods. */
    abilityModifiers?: { [abilityId: string]: { rangeMult?: number; maxTargetsFlat?: number } };
}

/**
 * Static interface for hitbox types.
 * Subclasses implement getUnitsInHitbox and renderPreview as static methods.
 */
export interface IHitbox {
    getUnitsInHitbox(
        engine: HitboxEngineContext,
        caster: Unit,
        ...args: number[]
    ): Unit[];

}

/**
 * Base hitbox class.
 */
export abstract class Hitbox {
}
