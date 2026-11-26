import type { FxColors } from '../fxColors';
import type { EffectScene } from '../effectStage/EffectStage';

/**
 * One in-game preview a plan can list in an `[!FX_STUDIO]` `stage:` line: a scene for `EffectStage` (the
 * real battle renderers at zoom 2.0 and 0.5) that paints a not-yet-built look in the studio's colours.
 */
export interface FxStagePiece {
    id: string;
    label: string;
    caption?: string;
    /** Runs once per mount. `getColors` returns the studio's current colours, so palette edits apply live. */
    makeScene(getColors: () => FxColors): EffectScene;
}
