/**
 * In-game previews of the Gravity vortex spell circle (plan 0012): the real `gravity` spell-circle style
 * (`game/spellCircles/spellCircles.ts`, painted by `effect_defs/gravitySpellCircle.ts`) cast by a player
 * again and again, in the studio's colours. Each stage holds one intensity.
 */
import { SPELL_CIRCLE_STYLE_GRAVITY } from '../../../../games/minion_battles/game/spellCircles/spellCircles';
import { spellCircleStage } from './spellCircleStage';
import type { FxStagePiece } from './types';

/**
 * Seconds from the circle appearing to the cast. Gravity windups are 0.25 to 0.4 s in battle; the preview
 * holds the circle longer so its motion can be judged.
 */
const PREVIEW_CAST_SECONDS = 1.6;

const vortexStage = (id: string, label: string, intensity: number) =>
    spellCircleStage({
        id,
        label,
        caption: 'the real gravity circle round a player (windup held 1.6 s)',
        style: SPELL_CIRCLE_STYLE_GRAVITY,
        intensity,
        castSeconds: PREVIEW_CAST_SECONDS,
    });

export const GRAVITY_STAGES: FxStagePiece[] = [
    vortexStage('grav-vortex-light', 'Vortex · intensity 0 (light)', 0),
    vortexStage('grav-vortex-locus', 'Vortex · intensity 0.4 (Gravity Locus, the heaviest today)', 0.4),
    vortexStage('grav-vortex-heavy', 'Vortex · intensity 1 (heavy)', 1),
];
