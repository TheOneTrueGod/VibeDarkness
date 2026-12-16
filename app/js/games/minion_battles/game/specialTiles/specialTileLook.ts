/**
 * How special tiles look, shared by the battle renderer (`SpecialTileRenderer`, PixiJS shapes) and UI
 * icons (`specialTileIconDataUri`, the same shapes as SVG). Change a colour or shape here and both
 * follow. Coordinates are in px around the tile centre.
 */

/** Cave crystal (`Crystal`): pale-blue diamond. */
export const CRYSTAL_LOOK = { halfSize: 8, fill: 0x7dd3fc, stroke: 0x38bdf8 } as const;

/** Dark crystal (`DarkCrystal`): violet diamond. */
export const DARK_CRYSTAL_LOOK = { halfSize: 10, fill: 0x8866cc, stroke: 0x6633aa } as const;

/** Wall crystal (`WallCrystal`): amber two-tone shard with a glow once awake; grey-tinted while dormant. */
export const WALL_CRYSTAL_LOOK = {
    body: [[0, -10], [6, -1], [0, 10], [-6, -1]] as const,
    facet: [[0, -6], [3, -1], [0, 6], [-3, -1]] as const,
    fill: 0xf5d08a,
    stroke: 0xc99a3c,
    facetFill: 0xfff1c9,
    facetAlpha: 0.8,
    glowRadius: 11,
    glowColor: 0xffd27a,
    glowAlpha: 0.25,
    dormantAlpha: 0.9,
    dormantTint: 0x9aa4b0,
} as const;

/** Corrupted crystal (`CorruptedCrystal`): pale shard, tinted dark violet until purified. No glow. */
export const CORRUPTED_CRYSTAL_LOOK = {
    body: [[0, -11], [7, -1], [0, 11], [-7, -1]] as const,
    facet: [[0, -6], [3, -1], [0, 6], [-3, -1]] as const,
    fill: 0xe6efff,
    stroke: 0x9fb4d8,
    facetFill: 0xffffff,
    facetAlpha: 0.7,
    corruptTint: 0x4a2470,
} as const;

/** Apple (`Apple`): red fruit with a brown stem, a green leaf and a pale highlight. Drawn only until picked. */
export const APPLE_LOOK = {
    body: { cx: 0, cy: 2, r: 7 },
    fill: 0xd6332b,
    stroke: 0x8f1d17,
    highlight: { cx: -3, cy: -1, r: 2 },
    highlightFill: 0xffd9d0,
    highlightAlpha: 0.7,
    stem: [[0, -4], [1, -9]] as const,
    stemColor: 0x6b4423,
    leaf: [[1, -7], [7, -10], [5, -5]] as const,
    leafFill: 0x5fae3c,
} as const;

/** `#rrggbb` for a 0xRRGGBB colour. */
export function hexColor(color: number): string {
    return `#${(color & 0xffffff).toString(16).padStart(6, '0')}`;
}

/** Multiply a colour by a tint per channel, as PixiJS `tint` does. */
export function tintColor(color: number, tint: number): number {
    let out = 0;
    for (const shift of [16, 8, 0]) {
        const c = (color >> shift) & 0xff;
        const t = (tint >> shift) & 0xff;
        out |= Math.round((c * t) / 255) << shift;
    }
    return out;
}

type Points = readonly (readonly [number, number])[];

function polygon(points: Points, fill: number, extra = ''): string {
    const pts = points.map(([x, y]) => `${x},${y}`).join(' ');
    return `<polygon points="${pts}" fill="${hexColor(fill)}" ${extra}/>`;
}

function diamond(halfSize: number): Points {
    return [[0, -halfSize], [halfSize, 0], [0, halfSize], [-halfSize, 0]];
}

function svg(body: string): string {
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="-12 -12 24 24" width="24" height="24">${body}</svg>`;
}

/** Visual state of a special tile icon. */
export type SpecialTileLookState = 'default' | 'dormant' | 'active';

/** SVG markup for a crystal-type tile in a state, matching `SpecialTileRenderer`; null for defs it does not draw. */
export function specialTileIconSvg(defId: string, state: SpecialTileLookState): string | null {
    switch (defId) {
        case 'Crystal': {
            const l = CRYSTAL_LOOK;
            return svg(polygon(diamond(l.halfSize), l.fill, `stroke="${hexColor(l.stroke)}" stroke-width="1.5"`));
        }
        case 'DarkCrystal': {
            const l = DARK_CRYSTAL_LOOK;
            return svg(polygon(diamond(l.halfSize), l.fill, `stroke="${hexColor(l.stroke)}" stroke-width="1.5"`));
        }
        case 'WallCrystal': {
            const l = WALL_CRYSTAL_LOOK;
            const dormant = state === 'dormant';
            const t = (c: number) => (dormant ? tintColor(c, l.dormantTint) : c);
            const glow = dormant
                ? ''
                : `<circle cx="0" cy="0" r="${l.glowRadius}" fill="${hexColor(l.glowColor)}" fill-opacity="${l.glowAlpha}"/>`;
            const shard =
                polygon(l.body, t(l.fill), `stroke="${hexColor(t(l.stroke))}" stroke-width="1.5"`) +
                polygon(l.facet, t(l.facetFill), `fill-opacity="${l.facetAlpha}"`);
            return svg(`${glow}<g opacity="${dormant ? l.dormantAlpha : 1}">${shard}</g>`);
        }
        case 'CorruptedCrystal': {
            const l = CORRUPTED_CRYSTAL_LOOK;
            const t = (c: number) => (state === 'dormant' ? tintColor(c, l.corruptTint) : c);
            return svg(
                polygon(l.body, t(l.fill), `stroke="${hexColor(t(l.stroke))}" stroke-width="1.5"`) +
                    polygon(l.facet, t(l.facetFill), `fill-opacity="${l.facetAlpha}"`),
            );
        }
        case 'Apple': {
            const l = APPLE_LOOK;
            const [[sx1, sy1], [sx2, sy2]] = l.stem;
            return svg(
                `<line x1="${sx1}" y1="${sy1}" x2="${sx2}" y2="${sy2}" stroke="${hexColor(l.stemColor)}" stroke-width="2" stroke-linecap="round"/>` +
                    polygon(l.leaf, l.leafFill) +
                    `<circle cx="${l.body.cx}" cy="${l.body.cy}" r="${l.body.r}" fill="${hexColor(l.fill)}" stroke="${hexColor(l.stroke)}" stroke-width="1.5"/>` +
                    `<circle cx="${l.highlight.cx}" cy="${l.highlight.cy}" r="${l.highlight.r}" fill="${hexColor(l.highlightFill)}" fill-opacity="${l.highlightAlpha}"/>`,
            );
        }
        default:
            return null;
    }
}

/** `data:` URI of an SVG string, for `<img src>`. */
export function svgDataUri(svgMarkup: string): string {
    return `data:image/svg+xml;utf8,${encodeURIComponent(svgMarkup)}`;
}
