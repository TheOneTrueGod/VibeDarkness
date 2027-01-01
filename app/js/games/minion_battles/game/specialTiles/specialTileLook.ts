/**
 * How special tiles look, shared by the battle renderer (`SpecialTileRenderer`, PixiJS shapes) and UI
 * icons (`specialTileIconDataUri`, the same shapes as SVG). Change a colour or shape here and both
 * follow. Coordinates are in px around the tile centre. A tile drawn from art instead of shapes is a
 * `SpecialTileSpriteLook` in `SPECIAL_TILE_SPRITES`.
 */

import { JAILOR_IRON } from '../../card_defs/19_enemy_jailor/jailorConstants';
import {
    COURT_CRYSTAL_COLD_ICON_SVG,
    COURT_CRYSTAL_COLD_SVG,
    COURT_CRYSTAL_FACET,
    COURT_CRYSTAL_HALO_SVG,
    COURT_CRYSTAL_LIT_ICON_SVG,
    COURT_CRYSTAL_LIT_SVG,
    COURT_CRYSTAL_MOUNT_SVG,
    COURT_CRYSTAL_STONES,
} from './courtCrystalArt';
import {
    GAOL_LAMP_LIT_SVG,
    GAOL_LAMP_OUT_SVG,
    WINCH_IDLE_SVG,
    WINCH_IDLE_TOP_SVG,
    WINCH_PLATE_SVG,
    WINCH_SPOKES_SVG,
    WINCH_TURN_DEGREES,
    WINCH_TURNED_SVG,
    WINCH_WOUND_TOP_SVG,
} from './gaolTileArt';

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

type Points = readonly (readonly [number, number])[];

/**
 * The stones of each crystal the dark can get into, in px around the tile's centre: `NightfallRenderer` fills them with
 * dark violet once the dark has the crystal.
 */
export const DARKENED_CRYSTALS: Partial<Record<string, { bodies: readonly Points[]; facet: Points }>> = {
    WallCrystal: { bodies: [CORRUPTED_CRYSTAL_LOOK.body], facet: CORRUPTED_CRYSTAL_LOOK.facet },
    CourtCrystal: { bodies: COURT_CRYSTAL_STONES, facet: COURT_CRYSTAL_FACET },
};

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

/** One picture of a sprite look, filling the look's drawn size. Layers draw in order. */
export interface SpecialTileSpriteLayer {
    svg: string;
    /** The only state the layer shows in (`dormant` while `tile.dormant`, else `active`). Default: both. */
    state?: 'dormant' | 'active';
    /** Turns about the tile centre with `activationProgress`, up to this many degrees, and stays there once active. */
    spinDegrees?: number;
    /** Fades slowly down to `floor` of its opacity and back, once every `seconds` (wall clock, looks only). */
    pulse?: { seconds: number; floor: number };
}

/** A special tile drawn from SVG art. */
export interface SpecialTileSpriteLook {
    /** Drawn size in cells (square), centred on the tile's cell. Looks only. */
    sizeTiles: number;
    layers: readonly SpecialTileSpriteLayer[];
    /** The whole picture per state, for icons. */
    icon: { dormant: string; active: string };
    /** The progress ring around this tile, where the usual one does not fit. Its fill is the def's `progressRingColor`. */
    ring?: { radius: number; width: number; trackColor: number };
}

/** Sprite looks by special tile def id. */
export const SPECIAL_TILE_SPRITES: Partial<Record<string, SpecialTileSpriteLook>> = {
    /** Iron wall lamp: lit, or cold once the mission puts it out. */
    GaolLamp: {
        sizeTiles: 1,
        layers: [
            { svg: GAOL_LAMP_OUT_SVG, state: 'dormant' },
            { svg: GAOL_LAMP_LIT_SVG, state: 'active' },
        ],
        icon: { dormant: GAOL_LAMP_OUT_SVG, active: GAOL_LAMP_LIT_SVG },
    },
    /** A crystal of the king's court: a cluster of cut stones in a gilt sunburst, with a halo that breathes while it burns. */
    CourtCrystal: {
        sizeTiles: 1.5,
        layers: [
            { svg: COURT_CRYSTAL_HALO_SVG, state: 'active', pulse: { seconds: 3.2, floor: 0.55 } },
            { svg: COURT_CRYSTAL_MOUNT_SVG },
            { svg: COURT_CRYSTAL_COLD_SVG, state: 'dormant' },
            { svg: COURT_CRYSTAL_LIT_SVG, state: 'active' },
        ],
        icon: { dormant: COURT_CRYSTAL_COLD_ICON_SVG, active: COURT_CRYSTAL_LIT_ICON_SVG },
        ring: { radius: 27, width: 4, trackColor: 0x3a3226 },
    },
    /** 3 x 3 winch: the spokes go round while it is turned; turned, its chain is wound on the drum. */
    Winch: {
        sizeTiles: 3,
        layers: [
            { svg: WINCH_PLATE_SVG },
            { svg: WINCH_SPOKES_SVG, spinDegrees: WINCH_TURN_DEGREES },
            { svg: WINCH_IDLE_TOP_SVG, state: 'dormant' },
            { svg: WINCH_WOUND_TOP_SVG, state: 'active' },
        ],
        icon: { dormant: WINCH_IDLE_SVG, active: WINCH_TURNED_SVG },
        ring: { radius: 30, width: 5, trackColor: 0x6c6f79 },
    },
};

/** The progress ring's amber on iron tiles. */
export const IRON_TILE_RING_COLOR = JAILOR_IRON;

/** Script marks around the seal's ring: one short polyline per slot, between the inner and outer circle. */
function sealScript(slots: number, innerR: number, outerR: number): readonly Points[] {
    // [angle offset (radians), radius blend 0 = inner, 1 = outer] per point; the slots cycle through them.
    const marks: Points[] = [
        [[-0.16, 0], [0.04, 1], [0.16, 0.4]],
        [[0, 0], [0, 1], [0.18, 0.7]],
        [[-0.14, 0.9], [0.14, 0.9], [-0.04, 0.1]],
    ];
    return Array.from({ length: slots }, (_, i) =>
        marks[i % marks.length]!.map(([da, blend]) => {
            const angle = (i / slots) * Math.PI * 2 + da;
            const r = innerR + (outerR - innerR) * blend;
            return [Math.cos(angle) * r, Math.sin(angle) * r] as const;
        }),
    );
}

/** Seal (`Seal`): a ring of violet script, bright while whole; dim with a crack across it once broken. */
export const SEAL_LOOK = {
    outerRadius: 11,
    innerRadius: 6,
    script: sealScript(9, 7.2, 9.8),
    color: 0xc9a6ff,
    fill: 0x3b2a55,
    fillAlpha: 0.45,
    brokenAlpha: 0.4,
    crack: [[-10, -8], [-4, -4], [-5, 1], [2, 2], [1, 6], [9, 9]] as Points,
    crackColor: 0x120a1c,
    crackWidth: 2.5,
} as const;

/** Turns points around `(px, py)` by `angle` radians (clockwise on screen). */
function rotatePoints(points: Points, px: number, py: number, angle: number): Points {
    const cos = Math.cos(angle);
    const sin = Math.sin(angle);
    return points.map(
        ([x, y]) => [px + (x - px) * cos - (y - py) * sin, py + (x - px) * sin + (y - py) * cos] as const,
    );
}

const BRACE_TOP_HALF: Points = [[-7, -11], [7, -11], [7, -8], [3, -8], [3, 0], [-3, 0], [-3, -8], [-7, -8]];
const BRACE_BOTTOM_HALF: Points = [[-3, 0], [3, 0], [3, 8], [7, 8], [7, 11], [-7, 11], [-7, 8], [-3, 8]];

/** Crucible brace (`CrucibleBrace`): a dark iron strut; once broken its top half leans off a glowing crack. */
export const BRACE_LOOK = {
    topHalf: BRACE_TOP_HALF,
    bottomHalf: BRACE_BOTTOM_HALF,
    leaningTopHalf: rotatePoints(BRACE_TOP_HALF, 3, 0, 0.45),
    band: [[-5, -2], [5, -2], [5, 2], [-5, 2]] as Points,
    fill: 0x343a46,
    bandFill: 0x1f232c,
    stroke: 0x8a93a3,
    crack: [[-7, 1], [-3, -2], [-1, 1], [2, -2], [6, 0]] as Points,
    crackColor: 0xff9a5c,
    crackWidth: 1.5,
} as const;

/**
 * Rune stone (`RuneStone`): a dark slab. In battle it carries the tile's glyph (`runeGlyph`); icons show
 * anonymous scratches instead, so a UI panel never gives away a mark that darkness is hiding.
 */
export const RUNE_STONE_LOOK = {
    slab: [[-9, 11], [-11, -5], [0, -12], [11, -5], [9, 11]] as Points,
    slabFill: 0x2b2a36,
    slabStroke: 0x55526a,
    glyphRadius: 8,
    glyphWidth: 2,
    asleepColor: 0x9a7fd1,
    awakeColor: 0xe2c6ff,
    glowRadius: 14,
    glowColor: 0xa96bff,
    glowAlpha: 0.35,
    scratches: [
        [[-5, -3], [-1, 5]],
        [[1, -5], [2, 3]],
        [[3, -1], [6, 4]],
    ] as readonly Points[],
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

function polyline(points: Points, color: number, width: number): string {
    const pts = points.map(([x, y]) => `${x},${y}`).join(' ');
    return `<polyline points="${pts}" fill="none" stroke="${hexColor(color)}" stroke-width="${width}" stroke-linecap="round" stroke-linejoin="round"/>`;
}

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

/** SVG markup for a tile in a state, matching `SpecialTileRenderer`; null for defs without a shared shape. */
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
        case 'Seal': {
            const l = SEAL_LOOK;
            const broken = state === 'active';
            const ring =
                `<circle cx="0" cy="0" r="${l.outerRadius}" fill="${hexColor(l.fill)}" fill-opacity="${l.fillAlpha}" stroke="${hexColor(l.color)}" stroke-width="1.5"/>` +
                `<circle cx="0" cy="0" r="${l.innerRadius}" fill="none" stroke="${hexColor(l.color)}" stroke-width="1"/>` +
                l.script.map((mark) => polyline(mark, l.color, 1)).join('');
            return svg(
                `<g opacity="${broken ? l.brokenAlpha : 1}">${ring}</g>` +
                    (broken ? polyline(l.crack, l.crackColor, l.crackWidth) : ''),
            );
        }
        case 'CrucibleBrace': {
            const l = BRACE_LOOK;
            const iron = `stroke="${hexColor(l.stroke)}" stroke-width="1"`;
            return svg(
                state === 'active'
                    ? polygon(l.bottomHalf, l.fill, iron) +
                          polygon(l.leaningTopHalf, l.fill, iron) +
                          polyline(l.crack, l.crackColor, l.crackWidth)
                    : polygon(l.topHalf, l.fill, iron) +
                          polygon(l.bottomHalf, l.fill, iron) +
                          polygon(l.band, l.bandFill, iron),
            );
        }
        case 'RuneStone': {
            const l = RUNE_STONE_LOOK;
            const awake = state === 'active';
            const glow = awake
                ? `<circle cx="0" cy="0" r="12" fill="${hexColor(l.glowColor)}" fill-opacity="${l.glowAlpha}"/>`
                : '';
            const color = awake ? l.awakeColor : l.asleepColor;
            return svg(
                glow +
                    polygon(l.slab, l.slabFill, `stroke="${hexColor(l.slabStroke)}" stroke-width="1"`) +
                    l.scratches.map((mark) => polyline(mark, color, 1.5)).join(''),
            );
        }
        default: {
            const sprite = SPECIAL_TILE_SPRITES[defId];
            return sprite ? sprite.icon[state === 'dormant' ? 'dormant' : 'active'] : null;
        }
    }
}

/** `data:` URI of an SVG string, for `<img src>`. */
export function svgDataUri(svgMarkup: string): string {
    return `data:image/svg+xml;utf8,${encodeURIComponent(svgMarkup)}`;
}
