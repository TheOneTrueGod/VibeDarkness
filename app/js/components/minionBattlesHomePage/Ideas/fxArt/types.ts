import type { ComponentType } from 'react';
import type { FxColors } from '../fxColors';

export type FxArtBackground = 'dark' | 'ground';

export interface FxArtProps {
    colors: FxColors;
    background: FxArtBackground;
    /**
     * How strong the cast looks, 0..1 (see `SpellCircleSpec.intensity`). Only pieces marked
     * {@link FxArtPiece.intensity} read it; tiles pass 0.3 when nothing sets it.
     */
    intensity: number;
}

/**
 * One concept-art piece a plan can list in an `art:` line: an animated SVG body painted from the
 * palette's colours. Rendered inside an `<svg viewBox="0 0 w h">` by `FxArtTile`.
 */
export interface FxArtPiece {
    id: string;
    label: string;
    /** A few words under the label. */
    caption?: string;
    /** viewBox width and height. */
    size: [number, number];
    /** Width on a palette card; the studio draws it 1.4x. */
    displayWidth: number;
    /** True when the piece reads `intensity`: the studio then draws an intensity slider for it. */
    intensity?: boolean;
    Render: ComponentType<FxArtProps>;
}

export const ART_BACKGROUNDS: Record<FxArtBackground, string> = { dark: '#07090d', ground: '#3a4433' };
