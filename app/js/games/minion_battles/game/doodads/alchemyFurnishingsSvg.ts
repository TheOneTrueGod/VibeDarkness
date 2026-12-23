/** Alchemy lab art, seen from above (40 px per cell): benches, a furnace, bottle shelves, vats, pipes and spills. */

import { SHELF_END } from './studyFurnishingsSvg';
import { aroundCircle, cellSvg, endCaps, type CapPair } from './svgShapes';

const COPPER = '#a8653a';
const COPPER_DARK = '#5e3420';
const COPPER_LIGHT = '#d9955f';

/** A round flask from above: glass rim, liquid and its cork or open neck. */
const FLASK = (x: number, y: number, r: number, liquid: string): string =>
    `<circle cx="${x}" cy="${y}" r="${r}" fill="${liquid}" stroke="#cfe0de" stroke-width="1.2"/>` +
    `<circle cx="${x}" cy="${y}" r="${r * 0.4}" fill="#8a6a45"/><circle cx="${x - r * 0.45}" cy="${y - r * 0.45}" r="${r * 0.2}" fill="#fff" opacity="0.8"/>`;

const SLATE_TOP = (w: number, h: number): string =>
    `<rect x="0.5" y="0.5" width="${w - 1}" height="${h - 1}" rx="2" fill="#2c1d12"/><rect x="3" y="3" width="${w - 6}" height="${h - 6}" fill="#4b4a50"/>` +
    `<rect x="3" y="3" width="${w - 6}" height="1.5" fill="#6d6c74"/>`;

/** A 2x3 distilling bench: a copper still feeding a coil and a row of flasks. */
export const DISTILLING_BENCH_SVG = cellSvg(
    2,
    3,
    `${SLATE_TOP(80, 120)}
  <circle cx="26" cy="30" r="17" fill="${COPPER_DARK}"/><circle cx="26" cy="30" r="14.5" fill="${COPPER}"/><circle cx="26" cy="30" r="7" fill="${COPPER_LIGHT}"/><circle cx="26" cy="30" r="3" fill="${COPPER_DARK}"/>
  <path d="M33 30 H56 V52" stroke="${COPPER_DARK}" stroke-width="6" fill="none"/><path d="M33 30 H56 V52" stroke="${COPPER_LIGHT}" stroke-width="2.6" fill="none"/>
  <g fill="none" stroke="#bcd3d6" stroke-width="2"><circle cx="56" cy="64" r="12"/><circle cx="56" cy="64" r="7.5"/><circle cx="56" cy="64" r="3"/></g>
  <path d="M56 76 V92" stroke="#bcd3d6" stroke-width="2"/>
  ${FLASK(56, 99, 9, '#6fbf4f')}${FLASK(22, 66, 7, '#c9572f')}${FLASK(18, 86, 6, '#7e63c4')}${FLASK(33, 103, 6.5, '#d1a53a')}
  <path d="M10 104 l9 5" stroke="#d9d5c8" stroke-width="1.6" stroke-linecap="round"/><path d="M50 12 h20 v9 h-20 Z" fill="#e4d8b8"/><path d="M53 15 h13 M53 18 h10" stroke="#5b4a35" stroke-width="0.9"/>`,
);

/** A 2x1 mixing table: mortar and pestle, scales, two flasks and a powder spill. */
export const ALCHEMY_TABLE_SVG = cellSvg(
    2,
    1,
    `${SLATE_TOP(80, 40)}
  <circle cx="16" cy="20" r="8.5" fill="#8f8d86" stroke="#5d5b55" stroke-width="1.2"/><circle cx="16" cy="20" r="5" fill="#5b7a4a"/><path d="M15 21 L24 11" stroke="#d9d5c8" stroke-width="3" stroke-linecap="round"/>
  <path d="M33 14 H51" stroke="#c49a35" stroke-width="1.8"/><circle cx="33" cy="17" r="5" fill="#c49a35"/><circle cx="51" cy="17" r="5" fill="#c49a35"/><circle cx="51" cy="17" r="2.5" fill="#e9d9a0"/>
  ${FLASK(65, 13, 6, '#3f9aa8')}${FLASK(68, 28, 5, '#c9572f')}
  <path d="M36 28 q7 -5 13 0 q3 5 -5 5 q-9 1 -8 -5 Z" fill="#e3c65a" opacity="0.85"/>`,
);

/** A squat brick furnace with a glowing grate. */
export const FURNACE_SVG = cellSvg(
    1,
    1,
    `<rect x="0.5" y="0.5" width="39" height="39" rx="3" fill="#2b2422"/><rect x="3" y="3" width="34" height="34" rx="2" fill="#5e3b30"/>
  <path d="M3 12 H37 M3 28 H37 M12 3 V12 M27 3 V12 M12 28 V37 M27 28 V37" stroke="#38231c" stroke-width="1.2"/>
  <circle cx="20" cy="20" r="12" fill="#1a1412"/><circle cx="20" cy="20" r="10" fill="#c4431a"/><circle cx="20" cy="20" r="6.5" fill="#f08a2c"/><circle cx="19" cy="20" r="3" fill="#ffd98a"/>
  <path d="M14 9 V31 M20 8 V32 M26 9 V31" stroke="#1a1412" stroke-width="2.2"/>`,
);

const BOTTLE_SHELF_BOARDS = `<rect width="40" height="40" fill="#2f1d10"/><rect y="4" width="40" height="14" fill="#54341b"/><rect y="22" width="40" height="14" fill="#54341b"/><rect width="40" height="1" fill="#8a5d34"/>`;
const BOTTLES = `${FLASK(7, 11, 5, '#6fbf4f')}${FLASK(19, 11, 4.2, '#c9572f')}${FLASK(31, 11, 5.4, '#4f7fc4')}
  ${FLASK(9, 29, 5.6, '#d1a53a')}${FLASK(22, 29, 4.4, '#7e63c4')}${FLASK(33, 29, 4.6, '#b8c4bd')}`;

/** The center of a rack of bottles and jars (a run, drawn east-west). */
export const BOTTLE_SHELF_SVG = cellSvg(1, 1, BOTTLE_SHELF_BOARDS + BOTTLES);
export const BOTTLE_SHELF_CAPS: CapPair = endCaps(BOTTLE_SHELF_BOARDS, SHELF_END, BOTTLES, 3);

/** A straight copper pipe with a riveted collar, laid on the floor (runs east-west). */
export const COPPER_PIPE_SVG = cellSvg(
    1,
    1,
    `<rect y="24" width="40" height="4" fill="#000" opacity="0.25"/><rect y="14" width="40" height="11" fill="${COPPER_DARK}"/><rect y="15.5" width="40" height="7.5" fill="${COPPER}"/><rect y="16.5" width="40" height="2" fill="${COPPER_LIGHT}"/>
  <rect x="16" y="11.5" width="8" height="16" rx="1" fill="${COPPER_DARK}"/><rect x="17.5" y="13" width="5" height="13" fill="${COPPER}"/>`,
);

/** A 3x3 copper vat sunk in a small pool (deep middle cell, shallow rim), its brew slopped over the edge. */
function vat(brew: string, froth: string): string {
    return cellSvg(
        3,
        3,
        `<path d="M22 44 C16 70 22 96 48 103 C76 110 104 98 101 66 C99 34 82 18 54 20 C36 22 26 30 22 44 Z" fill="${brew}" opacity="0.35"/>
  <circle cx="60" cy="60" r="31" fill="${COPPER_DARK}"/><circle cx="60" cy="60" r="28" fill="${COPPER}"/><circle cx="60" cy="60" r="22.5" fill="${COPPER_DARK}"/><circle cx="60" cy="60" r="20.5" fill="${brew}"/>
  ${aroundCircle(8, { x: 60, y: 60 }, 28, (p) => `<circle cx="${p.x}" cy="${p.y}" r="1.8" fill="${COPPER_LIGHT}"/>`, 22.5)}
  <g fill="${froth}"><circle cx="53" cy="54" r="4.5" opacity="0.8"/><circle cx="66" cy="58" r="3" opacity="0.8"/><circle cx="58" cy="68" r="3.6" opacity="0.7"/><circle cx="69" cy="69" r="1.8"/><circle cx="50" cy="65" r="1.6"/></g>`,
    );
}

export const GREEN_VAT_SVG = vat('#4f8f3a', '#a6dd7f');
export const AMBER_VAT_SVG = vat('#a8641c', '#f0bd62');

/** A 5x5 iron rim round a great crucible pool, with four lugs; the brew shows through. */
export const CRUCIBLE_RIM_SVG = cellSvg(
    5,
    5,
    `<circle cx="100" cy="100" r="86" fill="#86b52e" opacity="0.5"/>
  <circle cx="100" cy="100" r="91" fill="none" stroke="#1d1c20" stroke-width="13"/><circle cx="100" cy="100" r="91" fill="none" stroke="#4a4950" stroke-width="9"/><circle cx="100" cy="100" r="86.5" fill="none" stroke="${COPPER}" stroke-width="2.5"/>
  ${aroundCircle(24, { x: 100, y: 100 }, 91.5, (p) => `<circle cx="${p.x}" cy="${p.y}" r="2" fill="#85848e"/>`, 7.5)}
  ${aroundCircle(4, { x: 100, y: 100 }, 91, (p, deg) => `<g transform="translate(${p.x} ${p.y}) rotate(${deg})"><rect x="-9" y="-10" width="17" height="20" rx="2" fill="#1d1c20"/><rect x="-7" y="-8" width="13" height="16" rx="1" fill="${COPPER}"/></g>`)}
  <g fill="#d3ec9a" opacity="0.55"><circle cx="62" cy="78" r="5"/><circle cx="71" cy="70" r="2.6"/><circle cx="132" cy="124" r="4.4"/><circle cx="122" cy="134" r="2.2"/><circle cx="84" cy="138" r="3.4"/><circle cx="130" cy="66" r="3"/></g>`,
);

/** A 2x2 burn left on the floor by an explosion. */
export const SCORCH_MARK_SVG = cellSvg(
    2,
    2,
    `<defs><radialGradient id="s"><stop offset="0" stop-color="#0d0a09" stop-opacity="0.75"/><stop offset="0.55" stop-color="#17110e" stop-opacity="0.5"/><stop offset="1" stop-color="#17110e" stop-opacity="0"/></radialGradient></defs>
  <circle cx="40" cy="40" r="38" fill="url(#s)"/>
  <g stroke="#0d0a09" stroke-linecap="round" opacity="0.5">${aroundCircle(11, { x: 40, y: 40 }, 20, (p, deg, i) => `<path transform="translate(${p.x} ${p.y}) rotate(${deg})" d="M0 0 H${8 + ((i * 5) % 9)}" stroke-width="${2 + (i % 3)}"/>`)}</g>`,
);

/** A smashed flask in its own puddle. */
export const BROKEN_GLASS_SVG = cellSvg(
    1,
    1,
    `<path d="M8 18 C9 9 20 8 27 11 C35 14 34 25 28 30 C20 35 9 30 8 18 Z" fill="#6a9a3c" opacity="0.4"/>
  <g fill="#cfe0de" opacity="0.8"><path d="M14 14 l6 2 -3 5 Z"/><path d="M24 17 l5 4 -6 1 Z"/><path d="M16 25 l5 -1 -1 5 Z"/><path d="M29 27 l3 2 -4 1 Z"/><path d="M9 23 l3 1 -3 2 Z"/></g>`,
);
