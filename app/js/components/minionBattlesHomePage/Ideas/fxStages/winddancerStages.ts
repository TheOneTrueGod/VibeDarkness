/**
 * In-game previews of the Winddancer "Eye of the storm" spell circle (plan 0014): the real `winddancer`
 * spell-circle style (`game/spellCircles/spellCircles.ts`, painted by `effect_defs/layeredSpellCircle.ts`) cast
 * by a player again and again, in the studio's colours. Each stage holds one intensity.
 */
import { SPELL_CIRCLE_STYLE_WINDDANCER } from '../../../../games/minion_battles/game/spellCircles/spellCircles';
import { GALE_SPIN_SPELL_CIRCLE_INTENSITY } from '../../../../games/minion_battles/card_defs/17_winddancer_core/winddancerConstants';
import { spellCircleStage } from './spellCircleStage';
import type { FxStagePiece } from './types';

/** Seconds from the circle appearing to the cast. Gale Spin winds up for 0.7 s; the preview holds the circle longer so its motion can be judged. */
const PREVIEW_CAST_SECONDS = 1.8;

const eyeStage = (id: string, label: string, intensity: number) =>
    spellCircleStage({
        id,
        label,
        caption: 'the real winddancer circle round a player (windup held 1.8 s)',
        style: SPELL_CIRCLE_STYLE_WINDDANCER,
        intensity,
        castSeconds: PREVIEW_CAST_SECONDS,
    });

export const WINDDANCER_STAGES: FxStagePiece[] = [
    eyeStage('winddancer-eye-faint', 'Eye of the storm · intensity 0 (faintest)', 0),
    eyeStage('winddancer-eye-gale-spin', `Eye of the storm · intensity ${GALE_SPIN_SPELL_CIRCLE_INTENSITY} (Gale Spin)`, GALE_SPIN_SPELL_CIRCLE_INTENSITY),
    eyeStage('winddancer-eye-full', 'Eye of the storm · intensity 1 (strongest)', 1),
];
