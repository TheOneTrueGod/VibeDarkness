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
