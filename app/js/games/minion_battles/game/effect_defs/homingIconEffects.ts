/** `HomingIcon` painter (spawner and motion in `game/effects/homingIcons.ts`): one icon flying to its target unit. */
import { Sprite, type Container } from 'pixi.js';
import type { Effect } from '../effects/Effect';
import { homingIconPose, type HomingIconData } from '../effects/homingIcons';
import type { IEffectDef, IEffectRenderContext } from './types';

export const homingIconEffectDef: IEffectDef = {
    createVisual(_effect: Effect, _context: IEffectRenderContext): Container {
        const sprite = new Sprite();
        sprite.anchor.set(0.5);
        return sprite;
    },
    updateVisual(visual: Container, effect: Effect, context: IEffectRenderContext): void {
        const sprite = visual as Sprite;
        const data = effect.effectData as unknown as HomingIconData;
        const texture = context.getEffectTexture(data.imageKey);
        sprite.visible = texture != null;
        if (!texture) return;
        sprite.texture = texture;
        const live = context.getUnitPosition?.(data.targetUnitId);
        if (live) {
            data.targetX = live.x;
            data.targetY = live.y;
        }
        const pose = homingIconPose(data, effect.elapsed - (effect.delay ?? 0), { x: data.targetX, y: data.targetY });
        sprite.position.set(pose.x, pose.y);
        sprite.alpha = pose.alpha;
        sprite.width = data.sizePx * pose.scale;
        sprite.height = data.sizePx * pose.scale;
    },
};
