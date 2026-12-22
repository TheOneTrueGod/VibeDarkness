/**
 * Rune glyphs: the line art for runes 1-8. Pure data (no Pixi), so floor tiles, shouts and UI draw the same shapes.
 * No two glyphs are mirror images or rotations of each other.
 */

export const RUNE_GLYPH_COUNT = 8;

type RunePolylines = readonly (readonly [number, number][])[];

/** Index 0 is rune 1. Coordinates are in a box from -1 to 1, y down. */
const RUNE_GLYPHS: readonly RunePolylines[] = [
    // 1: stave with two branches
    [
        [[0, -1], [0, 1]],
        [[0, -1], [0.75, -0.25]],
        [[0, 0], [0.75, 0.75]],
    ],
    // 2: stave with a pennant
    [[[-0.625, 1], [-0.625, -1], [0.625, 0], [-0.625, 0.375]]],
    // 3: crossed star
    [
        [[-0.75, -1], [0.75, 1]],
        [[0.75, -1], [-0.75, 1]],
        [[-0.75, 0], [0.75, 0]],
    ],
    // 4: diamond
    [[[0, -1], [0.75, 0], [0, 1], [-0.75, 0], [0, -1]]],
    // 5: two staves joined by a slant
    [
        [[-0.625, -1], [-0.625, 1]],
        [[0.625, -1], [0.625, 1]],
        [[-0.625, -0.375], [0.625, 0.375]],
    ],
    // 6: arrow
    [
        [[0, 1], [0, -1]],
        [[-0.75, -0.375], [0, -1], [0.75, -0.375]],
    ],
    // 7: two peaks
    [[[-0.625, 1], [-0.625, -1], [0, -0.25], [0.625, -1], [0.625, 1]]],
    // 8: zigzag
    [[[-0.625, -1], [0.625, -0.375], [-0.625, 0.375], [0.625, 1]]],
];

/** The polylines of rune `symbol` (1 to {@link RUNE_GLYPH_COUNT}); empty for any other number. */
export function runeGlyph(symbol: number): RunePolylines {
    return RUNE_GLYPHS[symbol - 1] ?? [];
}
