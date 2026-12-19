/**
 * Targeting-preview graphics that can also place a world-space text label.
 * Labels are children of the same Graphics, so they follow the camera and clear with the layer.
 * It also remembers which units were drawn highlighted since the last `clear()`.
 */
import { Container, Graphics, Sprite, Text, TextStyle } from 'pixi.js';
import type { IAbilityPreviewGraphics, PreviewLabelOptions } from '../../../abilities/Ability';
import { requestResourceIconTexture } from './resourceIconTexture';

/** World-pixel size of a preview label. The camera scales it with the battlefield. */
export const PREVIEW_LABEL_FONT_PX = 13;
/** A label's resource icon is this many times its font size across. */
const PREVIEW_ICON_SCALE = 1.2;
/** Gap (world px) between a label's text and its resource icon. */
const PREVIEW_ICON_GAP_PX = 2;

export class LabelledPreviewGraphics implements IAbilityPreviewGraphics {
    private readonly highlightedUnitIds = new Set<string>();

    constructor(private readonly graphics: Graphics) {}

    /** Units highlighted on this layer since the last `clear()`. Live set: copy it to keep it. */
    getHighlightedUnitIds(): ReadonlySet<string> {
        return this.highlightedUnitIds;
    }

    markUnitHighlighted(unitId: string): void {
        this.highlightedUnitIds.add(unitId);
    }

    clear(): void {
        this.graphics.clear();
        this.highlightedUnitIds.clear();
        // `children: true` frees each label's Text and icon Sprite; the shared icon texture is kept.
        for (const child of this.graphics.removeChildren()) child.destroy({ children: true });
    }

    moveTo(x: number, y: number): void {
        this.graphics.moveTo(x, y);
    }

    lineTo(x: number, y: number): void {
        this.graphics.lineTo(x, y);
    }

    circle(x: number, y: number, radius: number): void {
        this.graphics.circle(x, y, radius);
    }

    fill(options: { color: number; alpha?: number }): void {
        this.graphics.fill(options);
    }

    stroke(options: { color: number; width: number; alpha?: number }): void {
        this.graphics.stroke(options);
    }

    label(text: string, x: number, y: number, color: number, options: PreviewLabelOptions = {}): void {
        const fontPx = options.fontPx ?? PREVIEW_LABEL_FONT_PX;
        const label = new Text({
            text,
            style: new TextStyle({
                fontSize: fontPx,
                fontWeight: '700',
                fill: color,
                align: 'center',
            }),
        });
        const group = new Container();
        group.eventMode = 'none';
        group.addChild(label);
        let width = label.width;
        const height = Math.max(label.height, options.resourceIcon ? fontPx * PREVIEW_ICON_SCALE : 0);
        if (options.resourceIcon) {
            // Space is kept while the texture loads, so the text does not jump when the icon appears.
            const iconPx = fontPx * PREVIEW_ICON_SCALE;
            const texture = requestResourceIconTexture(options.resourceIcon);
            if (texture) {
                const icon = new Sprite(texture);
                icon.width = iconPx;
                icon.height = iconPx;
                icon.position.set(width + PREVIEW_ICON_GAP_PX, (height - iconPx) / 2);
                group.addChild(icon);
            }
            width += PREVIEW_ICON_GAP_PX + iconPx;
        }
        label.position.set(0, (height - label.height) / 2);
        group.position.set(x - width / 2, options.anchor === 'center' ? y - height / 2 : y);
        this.graphics.addChild(group);
    }
}
