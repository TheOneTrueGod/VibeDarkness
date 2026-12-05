/**
 * Pixi textures of resource badges (`resourceIconSvgMarkup`), loaded once per resource and cached.
 * `requestResourceIconTexture` returns null until the load finishes; callers that redraw every frame
 * (targeting previews) simply show the icon from the next frame on.
 */
import { Assets, type Texture } from 'pixi.js';
import { resourceIconSvgMarkup } from '../../../ui/components/resources/resourceIconSvg';

/** Pixel size the badge is rasterised at, so it stays sharp at the closest camera zoom. */
const ICON_TEXTURE_PX = 64;

const textures = new Map<string, Texture | 'loading' | 'failed'>();

export function requestResourceIconTexture(resourceId: string): Texture | null {
    const cached = textures.get(resourceId);
    if (cached === 'loading' || cached === 'failed') return null;
    if (cached) return cached;
    const svg = resourceIconSvgMarkup(resourceId, ICON_TEXTURE_PX);
    if (!svg) {
        textures.set(resourceId, 'failed');
        return null;
    }
    textures.set(resourceId, 'loading');
    const dataUrl = 'data:image/svg+xml;base64,' + btoa(svg);
    void (Assets.load(dataUrl) as Promise<Texture>)
        .then((tex) => textures.set(resourceId, tex))
        .catch(() => textures.set(resourceId, 'failed'));
    return null;
}
