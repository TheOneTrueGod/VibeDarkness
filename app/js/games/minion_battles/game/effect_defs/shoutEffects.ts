/**
 * `Shout` painter (spawner: `game/shouts/shoutVfx.ts`): text in a serif face, or a rune glyph, that pops in above
 * its point, rises and fades. `emphasis` draws it bigger. Draws nothing until the effect's `delay` has passed.
 */

import { Container, Graphics, Text, TextStyle } from 'pixi.js';
import type { Effect } from '../effects/Effect';
import type { ShoutContent } from '../shouts/shoutVfx';
import { runeGlyph } from '../runes/runeGlyphs';
import type { IEffectDef } from './types';

export const SHOUT_EFFECT_TYPE = 'Shout';

export interface ShoutData {
    content: ShoutContent;
    color: number;
    glow: number;
    emphasis: boolean;
}

const SHOUT_RISE_PX = 30;
const SHOUT_OUTLINE_COLOR = 0x050508;

function createText(text: string, d: ShoutData): Text {
    const node = new Text({
        text,
        style: new TextStyle({
            fontFamily: 'Georgia, "Palatino Linotype", "Book Antiqua", "Times New Roman", serif',
            fontSize: d.emphasis ? 24 : 16,
            fontStyle: 'italic',
            fontWeight: '700',
            fill: d.color,
            stroke: { color: SHOUT_OUTLINE_COLOR, width: d.emphasis ? 4 : 3 },
            dropShadow: { alpha: 0.7, angle: Math.PI / 2, blur: 6, color: d.glow, distance: 0 },
        }),
    });
    node.anchor.set(0.5, 1);
    return node;
}

/** The glyph sitting on y = 0 (like the text's bottom anchor): glow, dark outline, then the coloured stroke. */
function createRune(symbol: number, d: ShoutData): Graphics {
    const g = new Graphics();
    const half = d.emphasis ? 17 : 12;
    const width = d.emphasis ? 4 : 3;
    const passes = [
        { color: d.glow, width: width * 3, alpha: 0.35 },
        { color: SHOUT_OUTLINE_COLOR, width: width + (d.emphasis ? 4 : 3), alpha: 1 },
        { color: d.color, width, alpha: 1 },
    ];
    for (const pass of passes) {
        for (const line of runeGlyph(symbol)) {
            line.forEach(([x, y], i) => {
                if (i === 0) g.moveTo(x * half, y * half - half);
                else g.lineTo(x * half, y * half - half);
            });
            g.stroke({ ...pass, cap: 'round', join: 'round' });
        }
    }
    return g;
}

function isWaiting(effect: Effect): boolean {
    return effect.delay !== undefined && effect.elapsed < effect.delay;
}

export const shoutEffectDef: IEffectDef = {
    createVisual(effect: Effect): Container {
        const d = effect.effectData as unknown as ShoutData;
        const container = new Container();
        const node = d.content.kind === 'text' ? createText(d.content.text, d) : createRune(d.content.symbol, d);
        node.label = 'shout';
        node.visible = !isWaiting(effect);
        container.addChild(node);
        return container;
    },
    updateVisual(visual: Container, effect: Effect): void {
        const node = visual.children[0];
        if (!node) return;
        node.visible = !isWaiting(effect);
        const p = effect.progress;
        const rise = 1 - (1 - p) ** 3;
        node.y = -SHOUT_RISE_PX * rise;
        const pop = Math.max(0, 1 - p / 0.12);
        node.scale.set(1 + pop * 0.5);
        node.alpha = p < 0.65 ? 1 : Math.max(0, 1 - (p - 0.65) / 0.35);
    },
};
