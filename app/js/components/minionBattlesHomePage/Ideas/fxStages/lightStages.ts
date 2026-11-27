/**
 * In-game previews of the Light "Last light" spell circle (plan 0013): the real `light` spell-circle style
 * (`game/spellCircles/spellCircles.ts`, painted by `effect_defs/layeredSpellCircle.ts`) cast by a player
 * again and again, in the studio's colours. Each stage holds one intensity.
 */
import { SPELL_CIRCLE_STYLE_LIGHT } from '../../../../games/minion_battles/game/spellCircles/spellCircles';
import { LIGHT_IMBUEMENT_SPELL_CIRCLE_INTENSITY } from '../../../../games/minion_battles/card_defs/08_light_core/lightSpellCircle';
import { spellCircleStage } from './spellCircleStage';
import type { FxStagePiece } from './types';

/**
 * Seconds from the circle appearing to the cast. Light windups are 0.2 to 1.5 s in battle; the preview
 * holds the circle longer so its motion can be judged.
 */
const PREVIEW_CAST_SECONDS = 1.8;

const lastLightStage = (id: string, label: string, intensity: number) =>
    spellCircleStage({
        id,
        label,
        caption: 'the real light circle round a player (windup held 1.8 s)',
        style: SPELL_CIRCLE_STYLE_LIGHT,
        intensity,
        castSeconds: PREVIEW_CAST_SECONDS,
    });

export const LIGHT_STAGES: FxStagePiece[] = [
    lastLightStage('light-last-light-faint', 'Last light · intensity 0 (faintest)', 0),
    lastLightStage(
        'light-last-light-imbuement',
        `Last light · intensity ${LIGHT_IMBUEMENT_SPELL_CIRCLE_INTENSITY} (Light Imbuement, the strongest today)`,
        LIGHT_IMBUEMENT_SPELL_CIRCLE_INTENSITY,
    ),
    lastLightStage('light-last-light-full', 'Last light · intensity 1 (strongest)', 1),
];
