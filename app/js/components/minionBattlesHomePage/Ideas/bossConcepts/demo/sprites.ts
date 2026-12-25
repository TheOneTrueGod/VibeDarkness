/**
 * Images for the demo canvas: the game's unit art and hero battle models, plus concept art from
 * `conceptSprites.ts`. Images load once and are shared; `onSpriteLoaded` lets a frozen demo redraw when one arrives.
 */
import { getPortrait } from '../../../../../games/minion_battles/character_defs/portraits';

const cache = new Map<string, HTMLImageElement>();
const listeners = new Set<() => void>();

export function onSpriteLoaded(listener: () => void): () => void {
    listeners.add(listener);
    return () => listeners.delete(listener);
}

/** The image at `url` once it has loaded; null until then. */
export function sprite(url: string): HTMLImageElement | null {
    let img = cache.get(url);
    if (!img) {
        img = new Image();
        img.onload = () => listeners.forEach((l) => l());
        img.src = url;
        cache.set(url, img);
    }
    return img.complete && img.naturalWidth > 0 ? img : null;
}

/** A hero's battle look: body colour and picture. */
export function heroLook(portraitId: string): { url: string | null; body: string } {
    const p = getPortrait(portraitId);
    const body = p ? `#${p.battleModel.bodyColor.toString(16).padStart(6, '0')}` : '#8b0000';
    return { url: p?.battleModel.modelImageUrl ?? p?.battleModel.spriteUrl ?? null, body };
}
