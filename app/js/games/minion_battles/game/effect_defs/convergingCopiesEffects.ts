/** Painter for `ConvergingCopies` (`effects/convergingCopies.ts`): the copies, drawn as the arriving unit will be. */

import { Container, Graphics, Sprite } from 'pixi.js';
import type { Effect } from '../effects/Effect';
import { convergingCopyPose, type ConvergingCopiesData } from '../effects/convergingCopies';
import { drawCastTint } from '../GameRenderer/renderers/castTintVisual';
import type { IEffectDef, IEffectRenderContext } from './types';

/** Stand-in body while the sprite is missing or still loading. */
const FALLBACK_COLOR = 0x9ca3af;

function dataOf(effect: Effect): ConvergingCopiesData {
    return effect.effectData as unknown as ConvergingCopiesData;
}

function createCopy(data: ConvergingCopiesData, context: IEffectRenderContext): Container {
    const copy = new Container();
    const texture = context.getCharacterTexture?.(data.sprite);
    if (texture) {
        const sprite = new Sprite(texture);
        sprite.anchor.set(0.5, 0.5);
        sprite.width = data.unitRadius * 2;
        sprite.height = data.unitRadius * 2;
        if (data.color !== undefined) sprite.tint = data.color;
        copy.addChild(sprite);
    } else {
        const body = new Graphics();
        body.circle(0, 0, data.unitRadius);
        body.fill({ color: data.color ?? FALLBACK_COLOR, alpha: 0.6 });
        copy.addChild(body);
    }
    if (data.color !== undefined) {
        const tint = new Graphics();
        drawCastTint(tint, data.unitRadius, data.color);
        copy.addChild(tint);
    }
    return copy;
}

export const convergingCopiesEffectDef: IEffectDef = {
    createVisual(effect: Effect, context: IEffectRenderContext): Container {
        const data = dataOf(effect);
        const container = new Container();
        for (let i = 0; i < data.copies; i++) container.addChild(createCopy(data, context));
        return container;
    },
    updateVisual(visual: Container, effect: Effect): void {
        const data = dataOf(effect);
        visual.children.forEach((copy, i) => {
            const pose = convergingCopyPose(data, i, effect.settleSeconds);
            copy.position.set(pose.x, pose.y);
            copy.alpha = pose.alpha;
        });
    },
};
