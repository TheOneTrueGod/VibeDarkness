/**
 * An in-game preview of a built spell-circle style (`game/spellCircles/spellCircles.ts`): the real circle
 * cast by a player again and again, in the studio's colours, at one intensity. Styles that take
 * `primaryColor` / `secondaryColor` data (Gravity, Light) follow the studio's palette live.
 */
import { createSpellCircleEffect } from '../../../../games/minion_battles/game/spellCircles/spellCircles';
import type { Effect } from '../../../../games/minion_battles/game/effects/Effect';
import type { FxColors } from '../fxColors';
import { makeStageUnit } from '../effectStage/EffectStage';
import type { FxStagePiece } from './types';

/** Pause between one circle ending and the next. */
const GAP_SECONDS = 0.4;

const hexNum = (hex: string) => parseInt(hex.slice(1), 16);

export interface SpellCircleStageOptions {
    id: string;
    label: string;
    caption: string;
    style: string;
    intensity: number;
    /** Seconds from the circle appearing to the cast (held longer than in battle so the motion reads). */
    castSeconds: number;
}

export function spellCircleStage(o: SpellCircleStageOptions): FxStagePiece {
    const colorData = (c: FxColors) => ({ primaryColor: hexNum(c.primary), secondaryColor: hexNum(c.secondary) });
    return {
        id: o.id,
        label: o.label,
        caption: o.caption,
        makeScene(getColors: () => FxColors) {
            const hero = makeStageUnit('hero', 'player', 'p1', 'player');
            const effects: Effect[] = [];
            let gap = 0;
            return {
                hero,
                effects,
                tick(dt, paused) {
                    const live = effects[0];
                    if (live) {
                        // Studio palette edits apply to the circle already on screen.
                        live.effectData = { ...live.effectData, ...colorData(getColors()) };
                        return;
                    }
                    if (paused) return;
                    gap -= dt;
                    if (gap > 0) return;
                    gap = GAP_SECONDS;
                    const circle = createSpellCircleEffect(
                        hero,
                        { style: o.style, intensity: o.intensity, data: colorData(getColors()) },
                        { castSeconds: o.castSeconds, abilityId: 'preview' },
                    );
                    if (circle) effects.push(circle);
                },
            };
        },
    };
}
