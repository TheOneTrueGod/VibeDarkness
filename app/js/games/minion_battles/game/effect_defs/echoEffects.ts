/**
 * Echoes (`playEcho` trigger action): a short memory played over the battlefield as pale, see-through figures with one
 * line of text above them. Render-only. The effects run on wall time, so they play through the scene's Time Stop, and
 * hold at a pause plane so they stay in step with it.
 */

import { Container, Graphics, Sprite, Text, TextStyle } from 'pixi.js';
import { Effect } from '../effects/Effect';
import { MAX_TIME_STOP_TICK_SECONDS } from '../time/timeConstants';
import type { EchoDef } from '../triggers/triggerTypes';
import { CHARACTER_SPRITE_SCALE } from '../units/unit_defs/unitDef';
import type { IEffectDef, IEffectRenderContext } from './types';

export const ECHO_FIGURE_EFFECT_TYPE = 'EchoFigure';
export const ECHO_LINE_EFFECT_TYPE = 'EchoLine';

export const ECHO_COLOR = 0xbfe6ff;
/** Body radius the figures are drawn at: a little larger than a hero, so the scene reads at a glance. */
const ECHO_FIGURE_RADIUS = 20;
const ECHO_FIGURE_SIZE = ECHO_FIGURE_RADIUS * 2 * CHARACTER_SPRITE_SCALE;
const ECHO_FIGURE_ALPHA = 0.6;
const ECHO_FADE_SECONDS = 0.5;
/** Gap between the highest figure's head and the bottom of the line. */
const ECHO_LINE_GAP_PX = 12;
const ECHO_LINE_WIDTH_PX = 300;

export interface EchoFigureData {
    sprite: string;
    tint: number;
    faceLeft: boolean;
}

export interface EchoLineData {
    line: string;
}

/** The effects of one echo around `at`: a figure each, then its line. All end together with the scene. */
export function createEchoEffects(echo: EchoDef, at: { x: number; y: number }): Effect[] {
    const seconds = Math.min(echo.seconds, MAX_TIME_STOP_TICK_SECONDS);
    const effects: Effect[] = [];
    for (const figure of echo.figures) {
        const enterAt = Math.max(0, figure.enterAtSec ?? 0);
        if (enterAt >= seconds) continue;
        const data: EchoFigureData = {
            sprite: figure.sprite,
            tint: figure.tint ?? ECHO_COLOR,
            faceLeft: figure.faceLeft === true,
        };
        effects.push(new Effect({
            x: at.x + figure.dx,
            y: at.y + figure.dy,
            duration: seconds - enterAt,
            ...(enterAt > 0 ? { delay: enterAt } : {}),
            effectType: ECHO_FIGURE_EFFECT_TYPE,
            effectData: { ...data },
            pauseBehaviour: 'hold',
        }));
    }
    if (echo.line) {
        const data: EchoLineData = { line: echo.line };
        const top = Math.min(0, ...echo.figures.map((f) => f.dy));
        effects.push(new Effect({
            x: at.x,
            y: at.y + top - ECHO_FIGURE_SIZE / 2 - ECHO_LINE_GAP_PX,
            duration: seconds,
            effectType: ECHO_LINE_EFFECT_TYPE,
            effectData: { ...data },
            pauseBehaviour: 'hold',
        }));
    }
    return effects;
}

/** Where an echo is playing right now, if one is: what a scene's camera shows. */
export function findEchoSpot(effects: readonly Effect[]): { x: number; y: number } | null {
    const echo = effects.find(({ effectType }) => effectType === ECHO_LINE_EFFECT_TYPE || effectType === ECHO_FIGURE_EFFECT_TYPE);
    return echo ? { x: echo.x, y: echo.y } : null;
}

/** 0 before the effect's delay, up to 1 over the fade-in, and back to 0 at its end. */
function echoFade(effect: Effect): number {
    const age = effect.elapsed - (effect.delay ?? 0);
    const left = effect.duration - age;
    return Math.max(0, Math.min(1, age / ECHO_FADE_SECONDS, left / ECHO_FADE_SECONDS));
}

/** Stand-in shape for a sprite that is missing or still loading. */
function createSilhouette(tint: number): Graphics {
    const g = new Graphics();
    const r = ECHO_FIGURE_RADIUS;
    g.circle(0, -r * 0.45, r * 0.32);
    g.poly([-r * 0.5, r * 0.8, -r * 0.3, -r * 0.05, r * 0.3, -r * 0.05, r * 0.5, r * 0.8]);
    g.fill(tint);
    return g;
}

function createFigure(data: EchoFigureData, context: IEffectRenderContext): Sprite | null {
    const texture = context.getCharacterTexture?.(data.sprite);
    if (!texture) return null;
    const sprite = new Sprite(texture);
    sprite.anchor.set(0.5, 0.5);
    sprite.width = ECHO_FIGURE_SIZE;
    sprite.height = ECHO_FIGURE_SIZE;
    if (data.faceLeft) sprite.scale.x *= -1;
    sprite.tint = data.tint;
    return sprite;
}

export const echoFigureEffectDef: IEffectDef = {
    createVisual(effect: Effect, context: IEffectRenderContext): Container {
        const data = effect.effectData as unknown as EchoFigureData;
        const container = new Container();
        const glow = new Graphics();
        glow.ellipse(0, ECHO_FIGURE_SIZE * 0.45, ECHO_FIGURE_SIZE * 0.5, ECHO_FIGURE_SIZE * 0.16);
        glow.fill({ color: data.tint, alpha: 0.35 });
        container.addChild(glow, createFigure(data, context) ?? createSilhouette(data.tint));
        container.alpha = 0;
        return container;
    },
    updateVisual(visual: Container, effect: Effect): void {
        visual.alpha = ECHO_FIGURE_ALPHA * echoFade(effect);
    },
};

export const echoLineEffectDef: IEffectDef = {
    createVisual(effect: Effect): Text {
        const text = new Text({
            text: (effect.effectData as unknown as EchoLineData).line,
            style: new TextStyle({
                fontFamily: 'Georgia, "Palatino Linotype", "Book Antiqua", "Times New Roman", serif',
                fontSize: 16,
                fontStyle: 'italic',
                align: 'center',
                fill: ECHO_COLOR,
                stroke: { color: 0x050508, width: 4 },
                wordWrap: true,
                wordWrapWidth: ECHO_LINE_WIDTH_PX,
            }),
        });
        text.anchor.set(0.5, 1);
        text.alpha = 0;
        return text;
    },
    updateVisual(visual: Container, effect: Effect): void {
        visual.alpha = echoFade(effect);
    },
};
