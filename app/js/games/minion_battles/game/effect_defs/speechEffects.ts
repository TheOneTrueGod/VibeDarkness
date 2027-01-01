/**
 * Lines spoken by a unit, over its head (`speak` trigger action): longer than a shout, one after another, each up long
 * enough to read. A line follows its speaker while it is on the field. Render-only, run like a `Shout`: the effects
 * hold at a pause plane.
 */

import { Container, Text, TextStyle } from 'pixi.js';
import { Effect } from '../effects/Effect';
import type { SpokenLine } from '../triggers/triggerTypes';
import type { IEffectDef, IEffectRenderContext } from './types';

export const SPEECH_EFFECT_TYPE = 'Speech';

const SPEECH_BASE_SECONDS = 1.5;
const SPEECH_SECONDS_PER_LETTER = 0.036;
const SPEECH_FADE_SECONDS = 0.2;
const SPEECH_WRAP_PX = 260;
const SPEECH_GAP_PX = 10;
const SPEECH_OUTLINE_COLOR = 0x050508;
const SPEECH_VOICES = {
    plain: { color: 0xf5f1e6, glow: 0x000000 },
    shadow: { color: 0xc4b5fd, glow: 0x7c3aed },
} as const;

export interface SpeechData {
    text: string;
    voice: 'plain' | 'shadow';
    unitId: string;
    /** From the speaker's centre up to the bottom of the line. */
    liftPx: number;
}

/** Who says a line: what an effect needs of a unit. */
export interface Speaker {
    id: string;
    x: number;
    y: number;
    radius: number;
}

export function speechSeconds(text: string): number {
    return SPEECH_BASE_SECONDS + SPEECH_SECONDS_PER_LETTER * text.length;
}

/**
 * The effects of a set of lines, each starting as the one before ends, and how long the whole set takes. A line nobody
 * can say (`speakerOf` finds none) is left out.
 */
export function createSpeechEffects(
    lines: readonly SpokenLine[],
    speakerOf: (characterId: string) => Speaker | undefined,
): { effects: Effect[]; seconds: number } {
    const effects: Effect[] = [];
    let seconds = 0;
    for (const line of lines) {
        const speaker = speakerOf(line.characterId);
        if (!speaker) continue;
        const data: SpeechData = {
            text: line.text,
            voice: line.voice ?? 'plain',
            unitId: speaker.id,
            liftPx: speaker.radius + SPEECH_GAP_PX,
        };
        const duration = speechSeconds(line.text);
        effects.push(new Effect({
            x: speaker.x,
            y: speaker.y,
            duration,
            ...(seconds > 0 ? { delay: seconds } : {}),
            effectType: SPEECH_EFFECT_TYPE,
            effectData: { ...data },
            pauseBehaviour: 'hold',
        }));
        seconds += duration;
    }
    return { effects, seconds };
}

/** Id of the unit whose line is up right now, if any: who a scene's camera shows. */
export function findSpeakingUnitId(effects: readonly Effect[]): string | null {
    for (const effect of effects) {
        if (effect.effectType !== SPEECH_EFFECT_TYPE) continue;
        const from = effect.delay ?? 0;
        if (effect.elapsed < from || effect.elapsed >= from + effect.duration) continue;
        return (effect.effectData as unknown as SpeechData).unitId;
    }
    return null;
}

export const speechEffectDef: IEffectDef = {
    createVisual(effect: Effect): Container {
        const data = effect.effectData as unknown as SpeechData;
        const voice = SPEECH_VOICES[data.voice] ?? SPEECH_VOICES.plain;
        const text = new Text({
            text: data.text,
            style: new TextStyle({
                fontFamily: 'Georgia, "Palatino Linotype", "Book Antiqua", "Times New Roman", serif',
                fontSize: 15,
                fontStyle: data.voice === 'shadow' ? 'italic' : 'normal',
                align: 'center',
                fill: voice.color,
                stroke: { color: SPEECH_OUTLINE_COLOR, width: 4 },
                dropShadow: { alpha: 0.8, angle: Math.PI / 2, blur: 6, color: voice.glow, distance: 0 },
                wordWrap: true,
                wordWrapWidth: SPEECH_WRAP_PX,
            }),
        });
        text.anchor.set(0.5, 1);
        const container = new Container();
        text.visible = false;
        container.addChild(text);
        return container;
    },
    updateVisual(visual: Container, effect: Effect, context: IEffectRenderContext): void {
        const node = visual.children[0];
        if (!node) return;
        const data = effect.effectData as unknown as SpeechData;
        const delay = effect.delay ?? 0;
        node.visible = effect.elapsed >= delay;
        const at = context.getUnitPosition?.(data.unitId) ?? effect;
        visual.x = at.x;
        visual.y = at.y;
        node.y = -data.liftPx;
        const fadeIn = Math.max(0, effect.settleSeconds) / SPEECH_FADE_SECONDS;
        const fadeOut = (delay + effect.duration - effect.elapsed) / SPEECH_FADE_SECONDS;
        node.alpha = Math.max(0, Math.min(1, fadeIn, fadeOut));
    },
};

export const SPEECH_EFFECT_DEFS: Record<string, IEffectDef> = {
    [SPEECH_EFFECT_TYPE]: speechEffectDef,
};
