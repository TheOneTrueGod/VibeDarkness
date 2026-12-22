import { describe, expect, it } from 'vitest';
import type { Effect } from '../effects/Effect';
import { getEffectDef } from '../effect_defs';
import { SHOUT_EFFECT_TYPE, type ShoutData } from '../effect_defs/shoutEffects';
import { spawnShoutVfx, type ShoutContent } from './shoutVfx';

function shout(content: ShoutContent, delaySec?: number) {
    const effects: Effect[] = [];
    const at = { x: 100, y: 200, radius: 10 };
    spawnShoutVfx({ gameTime: 0, addEffect: (e) => effects.push(e) }, at, content, { color: 1, glow: 2 }, delaySec);
    return { effects, at };
}

describe('spawnShoutVfx', () => {
    it('carries its content and holds at a pause plane', () => {
        for (const content of [{ kind: 'text', text: 'hi' }, { kind: 'rune', symbol: 3 }] as const) {
            const [effect] = shout(content).effects;
            expect(effect!.effectType).toBe(SHOUT_EFFECT_TYPE);
            expect((effect!.effectData as unknown as ShoutData).content).toEqual(content);
            expect(effect!.pauseBehaviour).toBe('hold');
        }
    });

    it('rises from above the point and stays there when the source moves', () => {
        const { effects, at } = shout({ kind: 'rune', symbol: 1 });
        at.x = 999;
        expect(effects[0]!.x).toBe(100);
        expect(effects[0]!.y).toBeLessThan(200 - 10);
    });

    it('draws nothing until its delay has passed', () => {
        const [effect] = shout({ kind: 'rune', symbol: 2 }, 0.5).effects;
        const def = getEffectDef(effect!.effectType);
        const context = { getEffectTexture: () => null };
        const visual = def.createVisual(effect!, context);
        def.updateVisual(visual, effect!, context);
        expect(visual.children[0]!.visible).toBe(false);
        effect!.renderUpdate(0.6);
        def.updateVisual(visual, effect!, context);
        expect(visual.children[0]!.visible).toBe(true);
        expect(effect!.active).toBe(true);
    });

    it('says nothing for empty text', () => {
        expect(shout({ kind: 'text', text: '' }).effects).toHaveLength(0);
    });
});
