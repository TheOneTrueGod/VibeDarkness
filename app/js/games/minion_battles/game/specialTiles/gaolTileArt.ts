/**
 * The gaol's special tiles, seen from above (40 px per cell): the iron wall lamp (`GaolLamp`), lit and put out, and
 * the winch (`Winch`), in layers so its spokes can turn. Both follow the gaol's furnishing art
 * (`doodads/gaolFurnishingsSvg.ts`: `YARD_LAMP_SVG`, `PORTCULLIS_WINCH_SVG`); only a lit lamp takes the Jailor's amber.
 */

import { JAILOR_IRON } from '../../card_defs/19_enemy_jailor/jailorConstants';
import { aroundCircle, cellSvg } from '../doodads/svgShapes';

const LIT = `#${JAILOR_IRON.toString(16).padStart(6, '0')}`;
const DARK = '#0e0d12';
const EDGE = '#1b1a20';
const IRON = '#6c6f79';
const IRON_LIGHT = '#a4a7b0';
const STONE_DARK = '#3d3b45';

/** A line with a dark edge under it, so thin iron reads on any floor. */
const rod = (d: string, width: number, color = IRON): string =>
    `<path d="${d}" fill="none" stroke="${EDGE}" stroke-width="${width + 2}" stroke-linecap="round"/><path d="${d}" fill="none" stroke="${color}" stroke-width="${width}" stroke-linecap="round"/>`;

/** A link of chain, or an iron ring. */
const link = (x: number, y: number, rx: number, ry: number, width: number, turn = 0): string => {
    const shape = `cx="${x}" cy="${y}" rx="${rx}" ry="${ry}" transform="rotate(${turn} ${x} ${y})" fill="none"`;
    return `<ellipse ${shape} stroke="${EDGE}" stroke-width="${width + 2}"/><ellipse ${shape} stroke="${IRON_LIGHT}" stroke-width="${width}"/>`;
};

// --- The wall lamp -----------------------------------------------------------------

/** Bracket, hood and foot of the lantern: the same iron lit or out. */
const LAMP_IRON = `<rect x="13" y="1" width="14" height="6" rx="1.5" fill="${IRON}" stroke="${EDGE}" stroke-width="1.4"/>${rod('M20 6 V15', 3)}
  <path d="M11 18 L16 13 H24 L29 18 Z" fill="${IRON}" stroke="${EDGE}" stroke-width="1.6"/>`;
const LAMP_BARS = `<path d="M16 19 V33 M24 19 V33" stroke="${EDGE}" stroke-width="1.4"/><rect x="14" y="33" width="12" height="4" rx="1" fill="${IRON}" stroke="${EDGE}" stroke-width="1.6"/>`;
const lampGlass = (fill: string): string =>
    `<rect x="13" y="18" width="14" height="16" rx="2" fill="${fill}" stroke="${EDGE}" stroke-width="2.6"/>`;

export const GAOL_LAMP_LIT_SVG = cellSvg(
    1,
    1,
    `<circle cx="20" cy="25" r="19" fill="${LIT}" opacity="0.2"/><circle cx="20" cy="25" r="13" fill="${LIT}" opacity="0.28"/>
  ${LAMP_IRON}${lampGlass(LIT)}
  <path d="M20 20 C25 25 25 31 20 31 C15 31 15 25 20 20 Z" fill="#ffd27a"/><path d="M20 24 C22.5 26.5 22.5 30 20 30 C17.5 30 17.5 26.5 20 24 Z" fill="#fff2cf"/>
  ${LAMP_BARS}`,
);

/** Cold iron, an empty black glass, a blackened wick and a thread of smoke. */
export const GAOL_LAMP_OUT_SVG = cellSvg(
    1,
    1,
    `<circle cx="20" cy="25" r="13" fill="#000" opacity="0.3"/>
  ${LAMP_IRON}${lampGlass(DARK)}
  <path d="M20 31 V27" stroke="#4a4650" stroke-width="2.2" stroke-linecap="round"/><path d="M15.5 21 L18 20" stroke="${IRON_LIGHT}" stroke-width="1" opacity="0.55"/>
  ${LAMP_BARS}
  <path d="M29 16 C34 13 29 10 33 7 C36 5 34 3 35 1" fill="none" stroke="#b9bcc6" stroke-width="1.5" stroke-linecap="round" opacity="0.5"/>`,
);

// --- The winch ---------------------------------------------------------------------

const HUB = { x: 60, y: 60 };

/** The toothed iron plate let into the floor. */
const WINCH_PLATE = `<circle cx="60" cy="60" r="56" fill="#17151b" opacity="0.3"/>
  <g fill="none"><circle cx="60" cy="60" r="50" stroke="${STONE_DARK}" stroke-width="9" opacity="0.8"/><circle cx="60" cy="60" r="50" stroke="#17151b" stroke-width="2" stroke-dasharray="14 8" opacity="0.6"/></g>
  <circle cx="60" cy="60" r="34" fill="${EDGE}"/><circle cx="60" cy="60" r="31" fill="${STONE_DARK}"/>
  <g fill="${IRON}">${aroundCircle(16, HUB, 33, (p, deg) => `<rect transform="translate(${p.x} ${p.y}) rotate(${deg})" x="-2.5" y="-3" width="5" height="6"/>`)}</g>`;

/** Six worn wooden spokes, the first at 30 degrees. A sixth of a turn looks the same, so turn them by something else. */
const WINCH_SPOKES = `<g stroke-linecap="round">${aroundCircle(6, HUB, 46, (p) => `<path d="M60 60 L${p.x} ${p.y}" stroke="${EDGE}" stroke-width="8"/><path d="M60 60 L${p.x} ${p.y}" stroke="#5b4331" stroke-width="5"/><circle cx="${p.x}" cy="${p.y}" r="3" fill="${IRON}" stroke="${EDGE}" stroke-width="1.2"/>`, 30)}</g>`;

const drum = (radii: readonly number[]): string =>
    `<circle cx="60" cy="60" r="21" fill="${EDGE}"/>
  ${radii.map((r) => `<circle cx="60" cy="60" r="${r}" fill="none" stroke="${IRON}" stroke-width="2.6" stroke-dasharray="5 2"/>`).join('')}
  <circle cx="60" cy="60" r="6.5" fill="${IRON_LIGHT}" stroke="${EDGE}" stroke-width="2"/><rect x="57.5" y="57.5" width="5" height="5" fill="${EDGE}"/>`;

/** Slack: a short drum, and the chain lying loose out to the east side. */
const WINCH_IDLE_TOP = `${drum([17, 11])}
  ${link(84, 61, 5, 3, 2.2, 25)}${link(93, 65, 5.5, 2, 2.2, 12)}${link(102, 63, 5, 3.4, 2.2, -28)}${link(112, 60, 6.5, 4, 2.4)}${rod('M76 60 H79', 3.2)}`;

/** Wound: the chain wraps the drum in heavy turns, runs out taut, and a pawl holds the plate. */
const WINCH_WOUND_TOP = `${drum([10])}
  <g fill="none">${[18.5, 13.5].map((r) => `<circle cx="60" cy="60" r="${r}" stroke="${IRON_LIGHT}" stroke-width="3.8" stroke-dasharray="7 2.4"/><circle cx="60" cy="60" r="${r}" stroke="${EDGE}" stroke-width="1.2" stroke-dasharray="3 6.4" stroke-dashoffset="-2"/>`).join('')}</g>
  ${[86, 100, 114].map((x) => link(x, 42, 6.5, 4.2, 2.6)).join('')}${[93, 107].map((x) => link(x, 42, 6.5, 1.8, 2.4)).join('')}
  ${rod('M60 41.5 H80', 3.6, IRON_LIGHT)}
  <path d="M28 92 L40 80 L44 86 Z" fill="${IRON_LIGHT}" stroke="${EDGE}" stroke-width="1.8" stroke-linejoin="round"/><circle cx="28" cy="92" r="4.5" fill="${IRON}" stroke="${EDGE}" stroke-width="1.8"/>`;

export const WINCH_PLATE_SVG = cellSvg(3, 3, WINCH_PLATE);
export const WINCH_SPOKES_SVG = cellSvg(3, 3, WINCH_SPOKES);
export const WINCH_IDLE_TOP_SVG = cellSvg(3, 3, WINCH_IDLE_TOP);
export const WINCH_WOUND_TOP_SVG = cellSvg(3, 3, WINCH_WOUND_TOP);

/** How far the spokes turn while the winch is turned: not a multiple of the 60 degrees between them. */
export const WINCH_TURN_DEGREES = 150;

/** The whole winch as one picture, as it stands before and after (icons and the def's image). */
export const WINCH_IDLE_SVG = cellSvg(3, 3, WINCH_PLATE + WINCH_SPOKES + WINCH_IDLE_TOP);
export const WINCH_TURNED_SVG = cellSvg(
    3,
    3,
    `${WINCH_PLATE}<g transform="rotate(${WINCH_TURN_DEGREES} 60 60)">${WINCH_SPOKES}</g>${WINCH_WOUND_TOP}`,
);
