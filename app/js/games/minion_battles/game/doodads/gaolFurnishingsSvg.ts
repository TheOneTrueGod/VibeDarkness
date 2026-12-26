/**
 * Gaol art, seen from above (40 px per cell): cell fronts, straw beds, rat grates, chain rings, the yard drain and
 * posts, listening pipes, the gaoler's ledger desk, the shut gate, tally scratches and lamps; and for the Intake the
 * portcullis winch and its chain, pen straw and benches, and the standing marks prisoners were counted on. Stone and iron are
 * muted; only the small lit things take the Jailor's amber.
 */

import { JAILOR_IRON } from '../../card_defs/19_enemy_jailor/jailorConstants';
import { aroundCircle, cellSvg, endCaps, type CapPair } from './svgShapes';

const LIT = `#${JAILOR_IRON.toString(16).padStart(6, '0')}`;
const DARK = '#0e0d12';
const EDGE = '#1b1a20';
const IRON = '#6c6f79';
const IRON_LIGHT = '#a4a7b0';
const STONE = '#5a5763';
const STONE_DARK = '#3d3b45';
const STONE_LIGHT = '#77747f';
const BRASS = '#a8843a';
const BRASS_LIGHT = '#d9bd72';

/** A line with a dark edge under it, so thin iron reads on any floor. */
const rod = (d: string, width: number, color = IRON): string =>
    `<path d="${d}" fill="none" stroke="${EDGE}" stroke-width="${width + 2}" stroke-linecap="round"/><path d="${d}" fill="none" stroke="${color}" stroke-width="${width}" stroke-linecap="round"/>`;

/** An iron ring lying flat (or a link of chain, when `ry` is smaller than `rx`). */
const ring = (x: number, y: number, rx: number, ry: number, width: number, turn = 0): string => {
    const shape = `cx="${x}" cy="${y}" rx="${rx}" ry="${ry}" transform="rotate(${turn} ${x} ${y})" fill="none"`;
    return `<ellipse ${shape} stroke="${EDGE}" stroke-width="${width + 2}"/><ellipse ${shape} stroke="${IRON_LIGHT}" stroke-width="${width}"/>`;
};

// --- Cell fronts -------------------------------------------------------------------

const STRAW = (strands: string): string => `<path d="${strands}" fill="none" stroke="#8f7b42" stroke-width="1.3" stroke-linecap="round" opacity="0.75"/>`;

/** The dark inside of a cell with old straw, behind the bars. It runs edge to edge, so a row is one long front. */
const CELL_INSIDE = `<rect width="40" height="40" fill="${DARK}"/><rect y="3" width="40" height="22" fill="#2a2315"/>
  ${STRAW('M3 9 L12 6 M7 18 L17 21 M11 11 L19 15 M22 7 L31 12 M24 19 L35 16 M29 5 L36 9 M2 22 L9 16 M33 23 L38 20 M16 7 L18 13 M20 23 L27 20')}`;
const BARS = [5, 15, 25, 35].map((x) => rod(`M${x} 1 V38`, 2.6)).join('');
const CELL_BANDS = `<rect y="25" width="40" height="5" fill="${STONE_DARK}"/><rect y="25" width="40" height="1.2" fill="${IRON}"/><rect y="35" width="40" height="5" fill="${STONE}"/><rect y="35" width="40" height="1.2" fill="${STONE_LIGHT}"/>`;
const LOCK_PLATE = `<rect x="12" y="19" width="16" height="17" rx="2" fill="${EDGE}"/><rect x="13.5" y="20.5" width="13" height="14" rx="1.5" fill="${IRON}"/>
  <circle cx="20" cy="25.5" r="2.6" fill="${DARK}"/><path d="M20 26 V31.5" stroke="${DARK}" stroke-width="2"/><circle cx="16" cy="22.5" r="0.9" fill="${IRON_LIGHT}"/><circle cx="24" cy="22.5" r="0.9" fill="${IRON_LIGHT}"/><circle cx="16" cy="32.5" r="0.9" fill="${IRON_LIGHT}"/><circle cx="24" cy="32.5" r="0.9" fill="${IRON_LIGHT}"/>`;
/** West end of a run of cells: the stone jamb the bars are set into. */
const CELL_JAMB = `<rect width="8" height="40" fill="${EDGE}"/><rect x="1" y="1" width="6" height="38" fill="${STONE}"/><rect x="1" y="1" width="6" height="1.4" fill="${STONE_LIGHT}"/><path d="M1 14 H7 M1 27 H7" stroke="${STONE_DARK}" stroke-width="1.2"/>`;

/** A cell front with its lock plate (a run, drawn east-west). */
export const CELL_BARS_SVG = cellSvg(1, 1, CELL_INSIDE + BARS + CELL_BANDS + LOCK_PLATE);
/** The same front between two doors: bars only. */
export const CELL_BARS_PLAIN_SVG = cellSvg(1, 1, CELL_INSIDE + BARS + CELL_BANDS);
export const CELL_BARS_CAPS: CapPair = endCaps(CELL_INSIDE + BARS + CELL_BANDS, CELL_JAMB);

/** A 2x1 prison bed: a thin ticking mattress on straw, and a belt folded on the pillow. */
export const STRAW_BED_SVG = cellSvg(
    2,
    1,
    `<rect width="80" height="40" fill="#1d1a16"/>
  ${STRAW('M2 6 L14 3 M20 4 L32 7 M46 3 L58 6 M64 5 L77 3 M3 36 L16 33 M28 37 L42 34 M54 36 L68 38 M70 34 L78 30 M1 19 L6 27 M76 12 L79 22')}
  <rect x="5" y="7" width="70" height="27" rx="4" fill="#77705f"/><path d="M27 8 V33 M37 8 V33 M47 8 V33 M57 8 V33 M67 8 V33" stroke="#5c5648" stroke-width="2"/>
  <path d="M46 8 C54 16 50 25 58 33 H71 Q75 33 75 29 V12 Q75 8 71 8 Z" fill="#4c4a54" opacity="0.85"/>
  <rect x="8" y="10" width="18" height="21" rx="4" fill="#b9b09a" stroke="#6f6857" stroke-width="1"/>
  <g fill="none" stroke="#4a2f1c" stroke-linecap="round"><rect x="11" y="15" width="12" height="11" rx="5" stroke-width="3.4"/><path d="M12 20.5 H22" stroke-width="3.4"/></g>
  <rect x="9" y="17.6" width="5" height="6" rx="0.8" fill="none" stroke="${BRASS_LIGHT}" stroke-width="1.5"/><path d="M9 20.6 H13" stroke="${BRASS_LIGHT}" stroke-width="1.2"/>`,
);

// --- In the floor ------------------------------------------------------------------

/** A 2x1 drain at floor level with two bars bent apart: where the rats come from. */
export const RAT_GRATE_SVG = cellSvg(
    2,
    1,
    `<rect x="3" y="6" width="74" height="28" rx="3" fill="${STONE_DARK}"/><rect x="3" y="6" width="74" height="1.4" fill="${STONE_LIGHT}"/>
  <rect x="7" y="10" width="66" height="20" rx="2" fill="${DARK}"/>
  ${['M13 10 V30', 'M22 10 V30', 'M31 10 C30 16 24 19 31 30', 'M45 10 C46 18 53 22 45 30', 'M55 10 V30', 'M67 10 V30'].map((d) => rod(d, 2.8)).join('')}
  <circle cx="36" cy="19" r="1.5" fill="${LIT}"/><circle cx="41" cy="19" r="1.5" fill="${LIT}"/>`,
);

/** An iron ring stapled into a flagstone, a few links lying from it. */
export const CHAIN_RING_SVG = cellSvg(
    1,
    1,
    `<rect x="4" y="4" width="32" height="32" rx="3" fill="${STONE_DARK}" opacity="0.85"/><rect x="6" y="6" width="28" height="28" rx="2" fill="${STONE}" opacity="0.85"/>
  <path d="M6 12 L12 6 M29 34 L34 29" stroke="${STONE_DARK}" stroke-width="1.2"/>
  ${ring(16, 16, 8, 8, 3.2)}${rod('M13 9 H19', 3.4)}
  ${ring(23, 23, 5, 3, 2, 45)}${rod('M26 26 L29.5 29.5', 2.4, IRON_LIGHT)}${ring(32, 32, 5, 3, 2, 45)}`,
);

const DRAIN = { x: 40, y: 40 };

/** The 2x2 round drain in the middle of the yard, with worn grooves running down to it. */
export const YARD_DRAIN_SVG = cellSvg(
    2,
    2,
    `<g fill="none" stroke-linecap="round">${['M3 4 Q13 10 23 23', 'M77 3 Q70 14 57 23', 'M4 77 Q11 66 23 57', 'M76 76 Q66 70 57 57']
        .map((d) => `<path d="${d}" stroke="${STONE_LIGHT}" stroke-width="4.2" opacity="0.35"/><path d="${d}" stroke="#17151b" stroke-width="2.4" opacity="0.6"/>`)
        .join('')}</g>
  <circle cx="40" cy="40" r="28" fill="#17151b" opacity="0.3"/>
  <circle cx="40" cy="40" r="23" fill="${STONE_DARK}"/><circle cx="40" cy="40" r="21" fill="${STONE}"/>
  <g stroke="${STONE_DARK}" stroke-width="1.2">${aroundCircle(8, DRAIN, 19, (p, deg) => `<path transform="translate(${p.x} ${p.y}) rotate(${deg})" d="M-2 0 H2"/>`, 22.5)}</g>
  <circle cx="40" cy="40" r="17" fill="${DARK}"/>
  ${['M32 27 V53', 'M40 24 V56', 'M48 27 V53'].map((d) => rod(d, 3)).join('')}${rod('M25 40 H55', 2.4)}
  ${ring(40, 40, 17, 17, 2.6)}`,
);

// --- Standing things ---------------------------------------------------------------

/** A square stone post bound in two iron straps, a ring on top. */
export const YARD_POST_SVG = cellSvg(
    1,
    1,
    `<rect x="2" y="3" width="37" height="37" rx="4" fill="#000" opacity="0.45"/>
  <rect x="3" y="2" width="34" height="34" rx="3" fill="${EDGE}"/><rect x="5" y="4" width="30" height="30" rx="2" fill="${STONE}"/>
  <path d="M5 4 H35 L29 10 H11 Z" fill="${STONE_LIGHT}"/><path d="M5 34 H35 L29 28 H11 Z" fill="${STONE_DARK}"/>
  ${rod('M13 5 V33', 3.4)}${rod('M27 5 V33', 3.4)}
  <g fill="${IRON_LIGHT}"><circle cx="13" cy="8" r="1.2"/><circle cx="27" cy="8" r="1.2"/><circle cx="13" cy="30" r="1.2"/><circle cx="27" cy="30" r="1.2"/></g>
  <circle cx="20" cy="19" r="4.5" fill="${EDGE}"/>${ring(20, 21, 8, 8, 2.8)}<circle cx="20" cy="14" r="2.6" fill="${IRON_LIGHT}" stroke="${EDGE}" stroke-width="1"/>`,
);

/** A brass speaking pipe along a wall, from `x` to the cell's east edge, so slices tile. */
const pipeTube = (x: number): string => {
    const span = `x="${x}" width="${40 - x}"`;
    return `<rect ${span} y="14" height="12" fill="${EDGE}"/><rect ${span} y="15.5" height="9" fill="${BRASS}"/><rect ${span} y="17" height="2.4" fill="${BRASS_LIGHT}"/>`;
};
const pipeStrap = (x: number): string => `<rect x="${x}" y="11" width="6" height="18" rx="1.5" fill="${EDGE}"/><rect x="${x + 1.5}" y="12.5" width="3" height="15" fill="${IRON}"/>`;
/** West end: the pipe opens into a flared horn. */
const PIPE_HORN = `<path d="M18 14 C11 14 8 10 4 6 V34 C8 30 11 26 18 26 Z" fill="${BRASS}" stroke="${EDGE}" stroke-width="1.6"/>
  <ellipse cx="6" cy="20" rx="4.6" ry="14" fill="${BRASS_LIGHT}" stroke="${EDGE}" stroke-width="1.6"/><ellipse cx="6.4" cy="20" rx="2.6" ry="10" fill="${DARK}"/>`;
const PIPE_END = pipeTube(17) + PIPE_HORN + pipeStrap(26);

export const LISTENING_PIPE_SVG = cellSvg(1, 1, pipeTube(0) + pipeStrap(17));
/** The pipe's ends: the run starts and stops in a horn, not a sawn-off tube. */
export const LISTENING_PIPE_CAPS: CapPair = {
    start: cellSvg(1, 1, PIPE_END),
    end: cellSvg(1, 1, `<g transform="translate(40 0) scale(-1 1)">${PIPE_END}</g>`),
};

/** A 2x1 gaoler's desk: the open ledger, a pen in its well and a ring of keys. */
export const LEDGER_DESK_SVG = cellSvg(
    2,
    1,
    `<rect x="1" y="2" width="78" height="36" rx="2" fill="#24170f"/><rect x="3" y="4" width="74" height="32" rx="1" fill="#5b3d28"/><path d="M3 15 H77 M3 26 H77" stroke="#492f1f" stroke-width="1"/><rect x="3" y="4" width="74" height="1.4" fill="#7a573b"/>
  <rect x="8" y="8" width="38" height="25" rx="1.5" fill="#3a1f1a"/><path d="M10 9 Q19 7 27 10 V31 Q19 28 10 30 Z" fill="#e6dcc0"/><path d="M27 10 Q35 7 44 9 V30 Q35 28 27 31 Z" fill="#d9ceb0"/>
  <path d="M27 10 V31" stroke="#8a7c5c" stroke-width="1"/>
  <path d="M13 14 H24 M13 18 H23 M13 22 H24 M13 26 H20 M30 14 H41 M30 18 H39" stroke="#453a2c" stroke-width="1.1"/>
  <path d="M29 13.6 H42" stroke="#7c2b22" stroke-width="1"/>
  <circle cx="53" cy="12" r="4" fill="${EDGE}" stroke="${IRON}" stroke-width="1.4"/><path d="M53 12 L47 28" stroke="#ece6d6" stroke-width="2" stroke-linecap="round"/><path d="M52 14 C55 18 52 23 48 25 Z" fill="#ece6d6"/>
  <g fill="none" stroke="${LIT}" stroke-width="2" stroke-linecap="round"><circle cx="65" cy="15" r="6"/>
  <path d="M62 20 L57 30 M58.5 27 L61.5 28.5 M66 21 V32 M66 29 H69 M66 32 H69 M69 19.5 L74 28 M72 25 L75 23.5"/></g>`,
);

// --- On the walls ------------------------------------------------------------------

/** One leaf of the gate, 0 to 80: heavy bars, two bands and hinges at its outer side. */
const GATE_LEAF = `<rect x="1" y="2" width="78" height="36" fill="${DARK}"/>
  ${[11, 22, 33, 44, 55, 66].map((x) => rod(`M${x} 3 V37`, 3.4)).join('')}
  <g fill="${IRON}" stroke="${EDGE}" stroke-width="1.4"><rect x="2" y="7" width="77" height="6"/><rect x="2" y="27" width="77" height="6"/><rect x="2" y="2" width="6" height="36"/><rect x="73" y="2" width="6" height="36"/></g>
  <g fill="${IRON_LIGHT}">${[11, 22, 33, 44, 55, 66].map((x) => `<circle cx="${x}" cy="10" r="1.3"/><circle cx="${x}" cy="30" r="1.3"/>`).join('')}</g>`;

/** A 4x1 double gate, shut and chained across the middle with a padlock. */
export const GAOL_GATE_SVG = cellSvg(
    4,
    1,
    `${GATE_LEAF}<g transform="translate(160 0) scale(-1 1)">${GATE_LEAF}</g>
  ${[58, 69, 91, 102].map((x, i) => ring(x, i === 0 || i === 3 ? 15 : 19, 7, 4.4, 2.6, x < 80 ? 20 : -20)).join('')}
  ${ring(75, 21, 5.5, 3.4, 2.4, 60)}${ring(85, 21, 5.5, 3.4, 2.4, -60)}
  <path d="M75.5 24 V21 A4.5 4.5 0 0 1 84.5 21 V24" fill="none" stroke="${IRON_LIGHT}" stroke-width="2.4"/>
  <rect x="72" y="23" width="16" height="13" rx="2" fill="${BRASS}" stroke="${EDGE}" stroke-width="1.5"/><circle cx="80" cy="28" r="2.2" fill="${DARK}"/><path d="M80 29 V33" stroke="${DARK}" stroke-width="1.8"/>`,
);

/** One group of five: four strokes and a fifth across them. */
const FIVE = (x: number, y: number): string => `M${x} ${y} l1 16 M${x + 5} ${y - 1} l0 17 M${x + 10} ${y} l-1 16 M${x + 15} ${y} l0 15 M${x - 3} ${y + 12} l21 -8`;
const TALLY = `${FIVE(7, 6)} ${FIVE(33, 5)} ${FIVE(59, 7)} ${FIVE(16, 23)} M45 23 l1 13 M50 23 l0 14 M55 24 l-1 12`;

/** A 2x1 patch of old tally marks scratched into a wall, counted in fives: pale cuts with a dark lip. */
export const TALLY_SCRATCHES_SVG = cellSvg(
    2,
    1,
    `<g fill="none" stroke-linecap="round"><path d="${TALLY}" transform="translate(0.9 0.9)" stroke="#1a1310" stroke-width="2.2" opacity="0.8"/><path d="${TALLY}" stroke="#d8cdbd" stroke-width="1.3" opacity="0.8"/></g>`,
);

/** An iron lamp on a wall bracket, hanging out south from the cell's top edge. */
export const YARD_LAMP_SVG = cellSvg(
    1,
    1,
    `<circle cx="20" cy="24" r="16" fill="${LIT}" opacity="0.18"/><circle cx="20" cy="24" r="12" fill="${LIT}" opacity="0.22"/>
  <rect x="13" y="1" width="14" height="6" rx="1.5" fill="${IRON}" stroke="${EDGE}" stroke-width="1.4"/>${rod('M20 6 V15', 3)}
  <path d="M13 17 L17 13 H23 L27 17 Z" fill="${IRON}" stroke="${EDGE}" stroke-width="1.6"/>
  <rect x="13" y="17" width="14" height="15" rx="2" fill="${LIT}" stroke="${EDGE}" stroke-width="2.6"/>
  <path d="M20 22 C23 25 23 29 20 29 C17 29 17 25 20 22 Z" fill="#fff2cf"/>
  <path d="M16 18 V31 M24 18 V31" stroke="${EDGE}" stroke-width="1.4"/><rect x="15" y="32" width="10" height="4" rx="1" fill="${IRON}" stroke="${EDGE}" stroke-width="1.6"/>`,
);

// --- Where prisoners were taken in -------------------------------------------------

const WINCH = { x: 60, y: 60 };

/**
 * The 3x3 capstan that lifts the portcullis, let into the floor: a toothed iron plate, a wound drum and worn wooden
 * spokes lying low. Its chain leaves by the middle of the west side. Flat, so whoever walks over it reads as on top.
 */
export const PORTCULLIS_WINCH_SVG = cellSvg(
    3,
    3,
    `<circle cx="60" cy="60" r="56" fill="#17151b" opacity="0.3"/>
  <g fill="none"><circle cx="60" cy="60" r="50" stroke="${STONE_DARK}" stroke-width="9" opacity="0.8"/><circle cx="60" cy="60" r="50" stroke="#17151b" stroke-width="2" stroke-dasharray="14 8" opacity="0.6"/></g>
  <circle cx="60" cy="60" r="34" fill="${EDGE}"/><circle cx="60" cy="60" r="31" fill="${STONE_DARK}"/>
  <g fill="${IRON}">${aroundCircle(16, WINCH, 33, (p, deg) => `<rect transform="translate(${p.x} ${p.y}) rotate(${deg})" x="-2.5" y="-3" width="5" height="6"/>`)}</g>
  <g stroke-linecap="round">${aroundCircle(6, WINCH, 46, (p) => `<path d="M60 60 L${p.x} ${p.y}" stroke="${EDGE}" stroke-width="8"/><path d="M60 60 L${p.x} ${p.y}" stroke="#5b4331" stroke-width="5"/><circle cx="${p.x}" cy="${p.y}" r="3" fill="${IRON}" stroke="${EDGE}" stroke-width="1.2"/>`, 30)}</g>
  <circle cx="60" cy="60" r="21" fill="${EDGE}"/>
  ${[18, 14, 10].map((r) => `<circle cx="60" cy="60" r="${r}" fill="none" stroke="${IRON}" stroke-width="2.6" stroke-dasharray="5 2"/>`).join('')}
  <circle cx="60" cy="60" r="6.5" fill="${IRON_LIGHT}" stroke="${EDGE}" stroke-width="2"/><rect x="57.5" y="57.5" width="5" height="5" fill="${EDGE}"/>
  ${[5, 15, 25].map((x, i) => ring(x, 60, i === 1 ? 6.5 : 7, i === 1 ? 2.2 : 4.4, 2.4)).join('')}${rod('M30 60 H42', 3.2)}`,
);

/** A slice of the winch's chain lying in a groove of the floor, east-west, edge to edge so slices tile. */
const CHAIN_GROOVE = (x: number): string => `<rect x="${x}" y="13" width="${40 - x}" height="14" fill="#17151b" opacity="0.55"/>`;
const CHAIN_LINKS = `${ring(10, 20, 7, 4.4, 2.4)}${ring(30, 20, 7, 4.4, 2.4)}${rod('M15 20 H25', 3)}${rod('M0 20 H5', 3)}${rod('M35 20 H40', 3)}`;
const CHAIN_EYE = `<rect x="3" y="9" width="12" height="22" rx="2" fill="${IRON}" stroke="${EDGE}" stroke-width="1.6"/>${ring(16, 20, 6, 6, 2.6)}<circle cx="7" cy="13" r="1.3" fill="${IRON_LIGHT}"/><circle cx="7" cy="27" r="1.3" fill="${IRON_LIGHT}"/>`;
const CHAIN_END = `${CHAIN_GROOVE(9)}${ring(30, 20, 7, 4.4, 2.4)}${rod('M20 20 H25', 3)}${rod('M35 20 H40', 3)}${CHAIN_EYE}`;

export const WINCH_CHAIN_SVG = cellSvg(1, 1, CHAIN_GROOVE(0) + CHAIN_LINKS);
/** The chain's ends: made fast to an eye plate, not sawn off. */
export const WINCH_CHAIN_CAPS: CapPair = {
    start: cellSvg(1, 1, CHAIN_END),
    end: cellSvg(1, 1, `<g transform="translate(40 0) scale(-1 1)">${CHAIN_END}</g>`),
};

/** A 2x1 scatter of old straw trodden into a holding pen's floor. */
export const PEN_STRAW_SVG = cellSvg(
    2,
    1,
    `<ellipse cx="38" cy="21" rx="33" ry="15" fill="#2a2315" opacity="0.55"/>
  ${STRAW('M8 15 L19 11 M12 27 L24 30 M20 19 L31 23 M26 9 L37 13 M33 31 L44 27 M39 17 L50 14 M46 24 L58 28 M55 12 L66 17 M62 23 L72 19 M17 22 L21 13 M35 21 L42 12 M52 33 L61 31 M28 27 L33 33 M66 27 L69 33 M5 22 L11 19')}`,
);

/** A 2x1 plank bench bolted along the foot of a wall (the south edge of the cell; turn it for the other walls). */
export const WALL_BENCH_SVG = cellSvg(
    2,
    1,
    `<rect x="5" y="23" width="72" height="17" rx="2" fill="#000" opacity="0.4"/>
  <rect x="3" y="20" width="74" height="17" rx="2" fill="#24170f"/><rect x="5" y="22" width="70" height="6" fill="#5b3d28"/><rect x="5" y="29" width="70" height="6" fill="#4d3322"/><rect x="5" y="22" width="70" height="1.3" fill="#7a573b"/>
  <g fill="${IRON}" stroke="${EDGE}" stroke-width="1"><rect x="11" y="19" width="6" height="19"/><rect x="63" y="19" width="6" height="19"/></g>
  <g fill="${IRON_LIGHT}"><circle cx="14" cy="25" r="1.2"/><circle cx="14" cy="32" r="1.2"/><circle cx="66" cy="25" r="1.2"/><circle cx="66" cy="32" r="1.2"/></g>`,
);

/** Where one prisoner stood to be counted: two worn footprints, a line at the toes and a scratched number. */
const standingPlace = (x: number, strokes: number): string =>
    `<ellipse cx="${x + 20}" cy="22" rx="12" ry="11" fill="${STONE_LIGHT}" opacity="0.22"/>
  <g fill="#17151b" opacity="0.5"><ellipse cx="${x + 15}" cy="24" rx="3.6" ry="7" transform="rotate(-9 ${x + 15} 24)"/><ellipse cx="${x + 25}" cy="24" rx="3.6" ry="7" transform="rotate(9 ${x + 25} 24)"/></g>
  <path d="M${x + 8} 13 H${x + 32}" stroke="#d8cdbd" stroke-width="2" opacity="0.55"/>
  <path d="${Array.from({ length: strokes }, (_, i) => `M${x + 20 - (strokes - 1) * 2 + i * 4} 4 v6`).join(' ')}" stroke="#d8cdbd" stroke-width="1.6" opacity="0.6"/>`;

/** Two 2x1 pieces of a counting row, so neighbouring places do not repeat. */
export const STANDING_MARKS_SVGS: readonly string[] = [
    cellSvg(2, 1, standingPlace(0, 1) + standingPlace(40, 2)),
    cellSvg(2, 1, standingPlace(0, 3) + standingPlace(40, 4)),
];

// --- The long walk -----------------------------------------------------------------

/** One boot print, toes to the north. */
const footprint = (x: number, y: number, turn: number): string =>
    `<g transform="rotate(${turn} ${x} ${y})" fill="#17151b" opacity="0.34"><ellipse cx="${x}" cy="${y - 3}" rx="3" ry="4.6"/><ellipse cx="${x}" cy="${y + 5}" rx="2.3" ry="2.6"/></g>`;

/** The floor worn pale and smooth by one file of people, along `d`. */
const wornPath = (d: string): string =>
    `<path d="${d}" fill="none" stroke="#17151b" stroke-width="21" opacity="0.12"/><path d="${d}" fill="none" stroke="#d8cdbd" stroke-width="14" opacity="0.09"/>`;

/** A 1x1 slice of the worn track, north-south, edge to edge so slices tile. */
export const WORN_TRACK_SVG = cellSvg(1, 1, `${wornPath('M20 0 V40')}${footprint(15, 11, -5)}${footprint(25, 30, 5)}`);

const SHIFT_EAST = `${wornPath('M20 40 C20 20 60 20 60 0')}${footprint(22, 30, 14)}${footprint(36, 19, 58)}${footprint(52, 14, 40)}`;

/** The track stepping one column over, 2x1: in at the south of one cell, out at the north of the other. */
export const WORN_TRACK_SHIFT_EAST_SVG = cellSvg(2, 1, SHIFT_EAST);
export const WORN_TRACK_SHIFT_WEST_SVG = cellSvg(2, 1, `<g transform="translate(80 0) scale(-1 1)">${SHIFT_EAST}</g>`);

/** A 1x2 slice of the stone lips of a drain channel, east-west: one along the top edge and one along the bottom. */
const kerb = (y: number): string =>
    `<rect y="${y}" width="40" height="7" fill="${STONE_DARK}"/><rect y="${y + 1}" width="40" height="4" fill="${STONE}"/><path d="M19 ${y} v7" stroke="${EDGE}" stroke-width="1.2"/>`;
export const DRAIN_CHANNEL_SVG = cellSvg(1, 2, `${kerb(0)}${kerb(73)}<rect y="7" width="40" height="4" fill="${DARK}" opacity="0.35"/>`);

// --- Small things of the guards and the keeper (walls, drawn for a north wall) -------

const WOOD = '#5b3d28';
const WOOD_DARK = '#24170f';
/** A plank rail with two nails, everything else hangs from it. */
const RAIL = `<rect x="2" y="5" width="36" height="7" rx="1.5" fill="${WOOD}" stroke="${WOOD_DARK}" stroke-width="1.6"/><circle cx="6" cy="8.5" r="1.2" fill="${IRON_LIGHT}"/><circle cx="34" cy="8.5" r="1.2" fill="${IRON_LIGHT}"/>`;

/** A guard's hooks: a coil of rope, a leather strap and an empty hook. */
export const WALL_HOOKS_SVG = cellSvg(
    1,
    1,
    `${RAIL}${rod('M10 11 V16', 2)}${rod('M22 11 V16', 2)}${rod('M33 11 V17 Q33 21 29 19', 2)}
  <g fill="none" stroke="#8a7450"><circle cx="10" cy="24" r="7" stroke-width="2.6"/><circle cx="10" cy="25" r="4.4" stroke-width="2"/></g>
  <path d="M20 16 L19 35 H24 L23 16 Z" fill="#4a2f1c" stroke="${EDGE}" stroke-width="1.2"/><rect x="19" y="29" width="5" height="4" fill="none" stroke="${IRON_LIGHT}" stroke-width="1.2"/>`,
);

/** The winch keeper's tools: a hammer, tongs and an oil can. */
export const TOOL_RACK_SVG = cellSvg(
    1,
    1,
    `${RAIL}<path d="M9 11 V32" stroke="${EDGE}" stroke-width="5"/><path d="M9 11 V32" stroke="#7a573b" stroke-width="2.6"/><rect x="3" y="28" width="12" height="7" rx="1" fill="${IRON}" stroke="${EDGE}" stroke-width="1.4"/>
  ${rod('M19 12 L23 35', 2.2)}${rod('M24 12 L20 35', 2.2)}<circle cx="21.5" cy="23" r="1.6" fill="${IRON_LIGHT}"/>
  <path d="M29 24 h8 v11 h-8 z" fill="${STONE_LIGHT}" stroke="${EDGE}" stroke-width="1.4"/>${rod('M33 24 V19 L38 15', 1.8)}`,
);

/** A board of keys, each on its own nail, one nail bare. */
export const KEY_RACK_SVG = cellSvg(
    1,
    1,
    `<rect x="1" y="5" width="38" height="31" rx="2" fill="${WOOD}" stroke="${WOOD_DARK}" stroke-width="1.8"/>
  ${[8, 20, 32].map((x) => `<circle cx="${x}" cy="10" r="1.4" fill="${IRON_LIGHT}"/>`).join('')}
  ${[8, 20].map((x) => `${ring(x, 16, 4, 4, 1.8)}${rod(`M${x} 20 V31 M${x} 27 h4 M${x} 31 h3`, 1.6, IRON_LIGHT)}`).join('')}`,
);

/** A keeper's three-legged stool, knocked over so it lies flat. */
export const TIPPED_STOOL_SVG = cellSvg(
    1,
    1,
    `<ellipse cx="20" cy="24" rx="16" ry="9" fill="#000" opacity="0.25"/>
  <g stroke-linecap="round">${['M16 20 L33 10', 'M17 23 L35 22', 'M16 26 L31 33'].map((d) => `<path d="${d}" stroke="${WOOD_DARK}" stroke-width="5"/><path d="${d}" stroke="${WOOD}" stroke-width="2.6"/>`).join('')}</g>
  <ellipse cx="13" cy="23" rx="6" ry="11" fill="${WOOD}" stroke="${WOOD_DARK}" stroke-width="2"/><ellipse cx="12" cy="23" rx="3" ry="7" fill="none" stroke="#7a573b" stroke-width="1"/>`,
);

// --- What tells one cell from the next ----------------------------------------------

/** A child's drawing pinned up: a house, and two people holding hands, one of them small. */
export const CHILDS_DRAWING_SVG = cellSvg(
    1,
    1,
    `<g transform="rotate(-6 20 21)"><rect x="5" y="8" width="30" height="26" fill="#d9ceb0" stroke="#6f6857" stroke-width="1"/>
  <g fill="none" stroke="#453a2c" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round"><path d="M9 30 V21 L14 16 L19 21 V30 Z M12 30 v-4 h3 v4"/>
  <circle cx="25" cy="19" r="2.4"/><path d="M25 22 v5 l-2 4 M25 27 l2 4 M25 23 l-3 3 M25 23 l4 2"/><circle cx="31" cy="24" r="1.8"/><path d="M31 26 v2.6 l-1.4 2.6 M31 28.6 l1.4 2.6 M31 27 l-2 -2"/></g>
  <circle cx="20" cy="10.5" r="1.6" fill="#7c2b22"/></g>`,
);

/** A cook's stained apron, hung on a hook by its neck loop. */
export const COOKS_APRON_SVG = cellSvg(
    1,
    1,
    `<circle cx="20" cy="6" r="2.6" fill="${IRON_LIGHT}" stroke="${EDGE}" stroke-width="1"/><path d="M15 14 Q20 1 25 14" fill="none" stroke="#b9b09a" stroke-width="1.8"/>
  <path d="M14 13 H26 L27 21 L33 37 H7 L13 21 Z" fill="#cfc7b2" stroke="#4a4538" stroke-width="1.6" stroke-linejoin="round"/>
  <path d="M13 21 L5 24 M27 21 L35 24" stroke="#b9b09a" stroke-width="1.8"/><rect x="14" y="26" width="12" height="6" fill="none" stroke="#8d8570" stroke-width="1.2"/>
  <ellipse cx="23" cy="20" rx="3.4" ry="2.4" fill="#7a5a3a" opacity="0.7"/><ellipse cx="14" cy="33" rx="3" ry="2" fill="#6b2f22" opacity="0.6"/>`,
);

/** A brass plate where a name should be, scraped bare. */
export const NAME_PLATE_SVG = cellSvg(
    1,
    1,
    `<rect x="3" y="13" width="34" height="17" rx="2" fill="${BRASS}" stroke="${EDGE}" stroke-width="1.8"/><rect x="6" y="16" width="28" height="11" fill="none" stroke="#6e5626" stroke-width="1.2"/>
  <path d="M10 24 L17 19 M15 25 L24 18 M23 24 L29 20" stroke="${BRASS_LIGHT}" stroke-width="1" opacity="0.8"/>
  <circle cx="6" cy="21.5" r="1.3" fill="${DARK}"/><circle cx="34" cy="21.5" r="1.3" fill="${DARK}"/>`,
);

/** A tin bowl with a wooden spoon, on the floor. */
export const TIN_BOWL_SVG = cellSvg(
    1,
    1,
    `<ellipse cx="18" cy="24" rx="12" ry="11" fill="#000" opacity="0.3"/><circle cx="17" cy="22" r="11" fill="${IRON_LIGHT}" stroke="${EDGE}" stroke-width="1.6"/><circle cx="17" cy="22" r="7.5" fill="${IRON}"/><ellipse cx="17" cy="23" rx="4.5" ry="3.6" fill="#3a3320"/>
  <path d="M25 31 L36 12" stroke="${WOOD_DARK}" stroke-width="4" stroke-linecap="round"/><path d="M25 31 L36 12" stroke="#8a6a45" stroke-width="2" stroke-linecap="round"/><ellipse cx="25" cy="31" rx="3" ry="4" transform="rotate(30 25 31)" fill="#8a6a45" stroke="${WOOD_DARK}" stroke-width="1.2"/>`,
);

/** A pair of worn boots set side by side, as if their owner meant to come back. */
export const BOOTS_SVG = cellSvg(
    1,
    1,
    [9, 23]
        .map(
            (x) => `<path d="M${x} 14 Q${x} 7 ${x + 5} 7 Q${x + 9} 7 ${x + 9} 14 L${x + 8} 31 Q${x + 4} 35 ${x + 1} 31 Z" fill="#4a2f1c" stroke="${EDGE}" stroke-width="1.6"/>
  <ellipse cx="${x + 4.5}" cy="27" rx="3" ry="4" fill="${DARK}"/><path d="M${x + 2} 12 h5 M${x + 2} 16 h5" stroke="#8a7450" stroke-width="1"/>`,
        )
        .join(''),
);

// --- The Listening Room and the yard -------------------------------------------------

/**
 * The listener's chair, 3x3: a high-backed seat in the middle and nine brass pipes, one from each cell, coming in from
 * all round and ending at its head. The pipes leave the picture at the middle of each side, to meet runs of pipe there.
 */
export const LISTENING_CHAIR_SVG = cellSvg(
    3,
    3,
    `<g fill="none" stroke-linecap="round">${[
        'M0 60 H38', 'M120 60 H82', 'M60 0 V34', 'M60 120 V88', 'M14 6 Q22 30 42 40', 'M106 6 Q98 30 78 40',
        'M12 112 Q18 90 40 76', 'M108 112 Q102 90 80 76', 'M32 0 Q34 20 50 34',
    ]
        .map((d) => `<path d="${d}" stroke="${EDGE}" stroke-width="9"/><path d="${d}" stroke="${BRASS}" stroke-width="6"/><path d="${d}" stroke="${BRASS_LIGHT}" stroke-width="1.6"/>`)
        .join('')}</g>
  <rect x="36" y="34" width="52" height="60" rx="6" fill="#000" opacity="0.4"/>
  <rect x="36" y="30" width="48" height="58" rx="5" fill="${WOOD_DARK}"/>
  <rect x="40" y="32" width="40" height="17" rx="4" fill="${WOOD}"/><rect x="42" y="34" width="36" height="2" fill="#7a573b"/>
  <rect x="47" y="51" width="26" height="31" rx="4" fill="#4c4a54" stroke="${EDGE}" stroke-width="1.4"/><ellipse cx="60" cy="69" rx="8" ry="9" fill="${DARK}" opacity="0.4"/>
  ${[37, 73].map((x) => `<rect x="${x}" y="48" width="10" height="38" rx="3" fill="${WOOD}" stroke="${WOOD_DARK}" stroke-width="1.6"/><circle cx="${x + 5}" cy="82" r="3" fill="${IRON}"/>`).join('')}
  ${[48, 60, 72].map((x) => `<circle cx="${x}" cy="40" r="5.5" fill="${BRASS}" stroke="${EDGE}" stroke-width="1.4"/><circle cx="${x}" cy="40" r="2.8" fill="${DARK}"/>`).join('')}`,
);

/** The prison's bell, 2x2, hung in a square iron frame: seen from above, a heavy bronze dome with its crown and yoke. */
export const YARD_BELL_SVG = cellSvg(
    2,
    2,
    `<ellipse cx="44" cy="46" rx="32" ry="31" fill="#000" opacity="0.45"/>
  <g>${['M7 7 L20 20', 'M73 7 L60 20', 'M7 73 L20 60', 'M73 73 L60 60'].map((d) => rod(d, 5)).join('')}</g>
  ${[[2, 2], [68, 2], [2, 68], [68, 68]].map(([x, y]) => `<rect x="${x}" y="${y}" width="10" height="10" rx="2" fill="${IRON}" stroke="${EDGE}" stroke-width="1.8"/><circle cx="${x! + 5}" cy="${y! + 5}" r="1.5" fill="${IRON_LIGHT}"/>`).join('')}
  <circle cx="40" cy="40" r="30" fill="${EDGE}"/><circle cx="40" cy="40" r="28" fill="#5e4a2a"/><circle cx="40" cy="40" r="24" fill="#4a3a22"/>
  <circle cx="40" cy="40" r="19" fill="#6b552f"/><circle cx="38" cy="38" r="12" fill="#7d6538"/>
  <path d="M18 31 A24 24 0 0 1 34 17" fill="none" stroke="#b39a62" stroke-width="2.6" stroke-linecap="round" opacity="0.7"/>
  <path d="M55 24 L51 32 L54 37" fill="none" stroke="${DARK}" stroke-width="1.2"/>
  <rect x="7" y="35" width="66" height="10" rx="2" fill="${IRON}" stroke="${EDGE}" stroke-width="2"/><rect x="8" y="36" width="64" height="2" fill="${IRON_LIGHT}"/>
  ${[11, 69].map((x) => `<circle cx="${x}" cy="40" r="2.2" fill="${IRON_LIGHT}"/>`).join('')}
  ${ring(40, 40, 8, 8, 3.4)}`,
);
