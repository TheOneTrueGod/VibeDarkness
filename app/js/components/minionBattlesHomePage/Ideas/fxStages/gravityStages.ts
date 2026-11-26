/**
 * In-game previews of the Gravity vortex spell circle (plan 0012): the real `gravity` spell-circle style
 * (`game/spellCircles/spellCircles.ts`, painted by `effect_defs/gravitySpellCircle.ts`) cast by a player
 * again and again, in the studio's colours. Each stage holds one intensity.
 */
import { createSpellCircleEffect, SPELL_CIRCLE_STYLE_GRAVITY } from '../../../../games/minion_battles/game/spellCircles/spellCircles';
import type { Effect } from '../../../../games/minion_battles/game/effects/Effect';
import type { FxColors } from '../fxColors';
import { makeStageUnit } from '../effectStage/EffectStage';
import type { FxStagePiece } from './types';

/**
 * Seconds from the circle appearing to the cast. Gravity windups are 0.25 to 0.4 s in battle; the preview
 * holds the circle longer so its motion can be judged.
 */
const PREVIEW_CAST_SECONDS = 1.6;
/** Pause between one circle ending and the next. */
const GAP_SECONDS = 0.4;

const hexNum = (hex: string) => parseInt(hex.slice(1), 16);

function vortexStage(id: string, label: string, intensity: number): FxStagePiece {
    return {
        id,
        label,
        caption: 'the real gravity circle round a player (windup held 1.6 s)',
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
                        const c = getColors();
                        live.effectData = { ...live.effectData, primaryColor: hexNum(c.primary), secondaryColor: hexNum(c.secondary) };
                        return;
                    }
                    if (paused) return;
                    gap -= dt;
                    if (gap > 0) return;
                    gap = GAP_SECONDS;
                    const c = getColors();
                    const circle = createSpellCircleEffect(
                        hero,
                        {
                            style: SPELL_CIRCLE_STYLE_GRAVITY,
                            intensity,
                            data: { primaryColor: hexNum(c.primary), secondaryColor: hexNum(c.secondary) },
                        },
                        { castSeconds: PREVIEW_CAST_SECONDS, abilityId: 'preview' },
                    );
                    if (circle) effects.push(circle);
                },
            };
        },
    };
}

export const GRAVITY_STAGES: FxStagePiece[] = [
    vortexStage('grav-vortex-light', 'Vortex · intensity 0 (light)', 0),
    vortexStage('grav-vortex-locus', 'Vortex · intensity 0.4 (Gravity Locus, the heaviest today)', 0.4),
    vortexStage('grav-vortex-heavy', 'Vortex · intensity 1 (heavy)', 1),
];
