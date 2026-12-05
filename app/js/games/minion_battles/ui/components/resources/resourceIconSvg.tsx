/**
 * `ResourceIcon`'s badge as standalone SVG markup, for canvases that cannot host React (the Pixi battle
 * renderer loads it as a texture: `game/GameRenderer/renderers/resourceIconTexture.ts`). Same look: a
 * dark disc with a border and the Lucide icon in the resource's colour.
 */
import { renderToStaticMarkup } from 'react-dom/server';
import { getResourceIconParts } from './ResourceIcon';

/** `ResourceIcon`'s default background (`bg-neutral-900`). */
const BADGE_BACKGROUND = '#171717';

/** SVG markup for the resource's badge at `size` px, or null when the resource has no Lucide icon. */
export function resourceIconSvgMarkup(resourceId: string, size = 64): string | null {
    const parts = getResourceIconParts(resourceId);
    if (!parts?.Icon) return null;
    const { Icon, color } = parts;
    const border = Math.max(1, size / 22);
    const iconPx = Math.round(size * 0.55);
    const offset = (size - iconPx) / 2;
    return renderToStaticMarkup(
        <svg xmlns="http://www.w3.org/2000/svg" width={size} height={size} viewBox={`0 0 ${size} ${size}`}>
            <circle cx={size / 2} cy={size / 2} r={size / 2 - border / 2} fill={BADGE_BACKGROUND} stroke={color} strokeWidth={border} />
            <Icon x={offset} y={offset} size={iconPx} color={color} strokeWidth={2} />
        </svg>,
    );
}
