import type { Container } from 'pixi.js';
import type { Effect } from '../effects/Effect';
import type { EffectImageKey } from '../effectImages';
import type { Texture as TextureType } from 'pixi.js';

/** Effect definition: responsible for drawing one effect type. */
export interface IEffectDef {
    /** Create the Pixi visual for this effect. */
    createVisual(effect: Effect, context: IEffectRenderContext): Container;
    /** Update the visual each frame (clear and redraw based on effect state). */
    updateVisual(visual: Container, effect: Effect, context: IEffectRenderContext): void;
    /**
     * Draw under units instead of over them (a spell circle's glow and shadow on the ground, with the
     * caster's body standing on it). Default false.
     */
    drawUnderUnits?: boolean;
}

export interface IEffectRenderContext {
    getEffectTexture(imageKey: EffectImageKey): TextureType | null;
    /** Optional: for effects that mimic unit appearance (e.g. Afterimage). */
    getCharacterTexture?(characterId: string): TextureType | null;
    /**
     * Optional: live world position of a unit (undefined once it is gone), for effects that follow
     * units (e.g. a chain between a thrower and its reeled victim). Read-only.
     */
    getUnitPosition?(unitId: string): { x: number; y: number } | undefined;
}
