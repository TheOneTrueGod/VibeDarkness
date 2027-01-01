/**
 * The court crystal (`CourtCrystal`), 1.5 cells square: a cluster of three cut stones held by a gilt claw on a black
 * sunburst. Halo, mount and stones are layers of their own, so the halo can breathe and the stones can go out.
 */

import { aroundCircle } from '../doodads/svgShapes';

type Points = readonly (readonly [number, number])[];

/** The stones' outlines in px around the tile's centre, back to front. The dark fills the same ones once it has them. */
export const COURT_CRYSTAL_STONES: readonly Points[] = [
    [[-9, -11], [-5, -6], [-4, 7], [-8, 11], [-12, 5], [-12, -5]],
    [[9, -11], [12, -5], [12, 5], [8, 11], [4, 7], [5, -6]],
    [[0, -21], [6, -12], [7, 6], [0, 16], [-7, 6], [-6, -12]],
];
/** The bright face of the middle stone. */
export const COURT_CRYSTAL_FACET: Points = [[0, -18], [3, -11], [2, 5], [0, 12], [-4, 4], [-3, -11]];

const GOLD = '#d4a93c';
const GOLD_DARK = '#7a5c17';
const IRON = '#17121f';

const layer = (body: string): string =>
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="-30 -30 60 60" width="180" height="180">${body}</svg>`;
const outline = (points: Points): string => points.map(([x, y]) => `${x},${y}`).join(' ');

export const COURT_CRYSTAL_HALO_SVG = layer(
    `<defs><radialGradient id="halo"><stop offset="0" stop-color="#ffe7a8" stop-opacity="0.85"/><stop offset="0.5" stop-color="#ffc356" stop-opacity="0.35"/><stop offset="1" stop-color="#ffb02e" stop-opacity="0"/></radialGradient></defs>
  <circle r="30" fill="url(#halo)"/>
  ${aroundCircle(8, { x: 0, y: 0 }, 0, (_at, degrees) => `<path transform="rotate(${degrees})" d="M12 -1.6 L29 0 L12 1.6 Z" fill="#ffe7a8" opacity="0.55"/>`, 22.5)}`,
);

export const COURT_CRYSTAL_MOUNT_SVG = layer(
    `${aroundCircle(16, { x: 0, y: 0 }, 0, (_at, degrees, i) => `<path transform="rotate(${degrees})" d="M10 -3 L${i % 2 ? 19 : 25} 0 L10 3 Z" fill="${i % 2 ? GOLD_DARK : GOLD}" stroke="${IRON}" stroke-width="1"/>`)}
  <circle r="16" fill="${IRON}" stroke="${GOLD}" stroke-width="2"/>
  <circle r="12.5" fill="none" stroke="${GOLD_DARK}" stroke-width="1"/>`,
);

/** Under the stones' feet, over the stones themselves. */
const CLAW = `<path d="M-13 8 Q-12 17 0 20 Q12 17 13 8 L9 11 Q6 15 0 15.5 Q-6 15 -9 11 Z" fill="${GOLD}" stroke="${IRON}" stroke-width="1.2" stroke-linejoin="round"/>
  <circle cx="0" cy="18" r="2" fill="#8c1c2b" stroke="${GOLD_DARK}" stroke-width="0.8"/>`;

function stones(name: string, [light, middle, deep]: readonly [string, string, string], edge: string, facet: string, facetAlpha: number): string {
    return layer(
        `<defs><linearGradient id="${name}" x1="0" y1="0" x2="0.6" y2="1"><stop offset="0" stop-color="${light}"/><stop offset="0.5" stop-color="${middle}"/><stop offset="1" stop-color="${deep}"/></linearGradient></defs>
  ${COURT_CRYSTAL_STONES.map((points) => `<polygon points="${outline(points)}" fill="url(#${name})" stroke="${edge}" stroke-width="1.3" stroke-linejoin="round"/>`).join('')}
  <polygon points="${outline(COURT_CRYSTAL_FACET)}" fill="${facet}" opacity="${facetAlpha}"/>
  <path d="M-6 -12 L0 -9 L6 -12 M0 -9 V12" fill="none" stroke="${edge}" stroke-width="0.8" opacity="0.7"/>
  ${CLAW}`,
    );
}

export const COURT_CRYSTAL_LIT_SVG = stones('lit', ['#fff6d6', '#ffcf6b', '#e08a1e'], '#8a5a12', '#fffdf0', 0.85);
/** Cold glass, with only a little of the room in it. */
export const COURT_CRYSTAL_COLD_SVG = stones('cold', ['#8f9bab', '#55606f', '#2e3643'], '#1d232c', '#c3ceda', 0.3);

/** One still picture per state, for icons. */
const stacked = (...layers: string[]): string => layer(layers.map((svg) => svg.replace(/^<svg[^>]*>|<\/svg>$/g, '')).join(''));
export const COURT_CRYSTAL_LIT_ICON_SVG = stacked(COURT_CRYSTAL_HALO_SVG, COURT_CRYSTAL_MOUNT_SVG, COURT_CRYSTAL_LIT_SVG);
export const COURT_CRYSTAL_COLD_ICON_SVG = stacked(COURT_CRYSTAL_MOUNT_SVG, COURT_CRYSTAL_COLD_SVG);
