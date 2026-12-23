/**
 * Library and study art, seen from above (40 px per cell): bookshelf stacks, desks, a rug, fallen books and papers.
 * The bookshelf, scribe desk and curio shelf are runs: center pieces with no side edges, and a cap for each end. All
 * are drawn east-west; `doodadRun` turns them for a north-south run.
 */

import { cellSvg, endCaps, type CapPair } from './svgShapes';

const BOOK_COLORS = ['#7a2430', '#2f4a72', '#3f6146', '#8a6a2c', '#5a3a70', '#6b4a35', '#2f6468', '#8c4a2a'];
const PAPER = '#e4d8b8';
const INK = '#5b4a35';

/** One row of books standing on a shelf: spine tops from x 0 to 40. `widths` must add up to 40. */
function bookRow(y: number, height: number, widths: readonly number[], firstColor: number): string {
    let x = 0;
    return widths
        .map((w, i) => {
            const color = BOOK_COLORS[(firstColor + i * 3) % BOOK_COLORS.length];
            // Books are not all the same depth: every third stands a little back from the shelf's edge.
            const short = i % 3 === 1 ? 2.5 : 0;
            const book =
                `<rect x="${x + 0.4}" y="${y + short / 2}" width="${w - 0.8}" height="${height - short}" rx="0.8" fill="${color}"/>` +
                `<rect x="${x + 1.4}" y="${y + short / 2 + 3}" width="${w - 2.8}" height="1.2" fill="#d4a93c" opacity="0.65"/>`;
            x += w;
            return book;
        })
        .join('');
}

/** Upright end board of a wooden shelf, on its west edge. */
export const SHELF_END = `<rect width="6" height="40" fill="#1f130a"/><rect x="0.8" y="0.8" width="4.2" height="38.4" fill="#6b4423"/><rect x="0.8" y="0.8" width="1.2" height="38.4" fill="#8a5d34"/>`;

function bookshelf(north: readonly number[], south: readonly number[], firstColor: number): string {
    return `<rect width="40" height="40" fill="#1f130a"/>
  ${bookRow(3.5, 13, north, firstColor)}
  ${bookRow(23.5, 13, south, firstColor + 2)}
  <rect y="17" width="40" height="6" fill="#6b4423"/>
  <rect y="17" width="40" height="1.2" fill="#8a5d34"/>
  <rect width="40" height="3" fill="#5a3819"/>
  <rect y="37" width="40" height="3" fill="#432812"/>
  <rect width="40" height="0.8" fill="#8a5d34"/>`;
}

/** The centers of a double-sided library stack, books facing both ways. Three of them, so a long run does not repeat. */
export const BOOKSHELF_SVGS: readonly string[] = [
    bookshelf([6, 5, 8, 5, 7, 4, 5], [5, 7, 4, 6, 5, 8, 5], 0),
    bookshelf([5, 8, 5, 6, 4, 7, 5], [7, 5, 5, 8, 4, 6, 5], 3),
    bookshelf([8, 4, 6, 5, 6, 5, 6], [4, 6, 8, 5, 6, 5, 6], 5),
].map((body) => cellSvg(1, 1, body));

export const BOOKSHELF_CAPS: CapPair = endCaps(bookshelf([6, 6, 5, 7, 5, 5, 6], [6, 5, 7, 5, 6, 5, 6], 6), SHELF_END);

const OPEN_BOOK = (x: number, y: number, turn: number): string => `<g transform="translate(${x} ${y}) rotate(${turn})">
    <rect x="-11" y="-7.5" width="22" height="15" rx="1" fill="#5a2a1c"/>
    <rect x="-10" y="-6.5" width="9.5" height="13" fill="${PAPER}"/><rect x="0.5" y="-6.5" width="9.5" height="13" fill="#efe5c9"/>
    <path d="M-8 -4 H-2.5 M-8 -1.5 H-2.5 M-8 1 H-3.5 M-8 3.5 H-2.5 M2.5 -4 H8 M2.5 -1.5 H7 M2.5 1 H8 M2.5 3.5 H6" stroke="${INK}" stroke-width="0.8"/>
  </g>`;

const CANDLE = (x: number, y: number): string =>
    `<circle cx="${x}" cy="${y}" r="4.6" fill="#a8843a"/><circle cx="${x}" cy="${y}" r="3" fill="#f4ecd0"/><circle cx="${x}" cy="${y}" r="1.4" fill="#ffb347"/>`;

const DESK_TOP = (w: number, h: number): string => `<rect x="0.5" y="0.5" width="${w - 1}" height="${h - 1}" rx="2" fill="#2c190b"/>
  <rect x="3" y="3" width="${w - 6}" height="${h - 6}" rx="1" fill="#6b4423"/>`;

const SCRIBE_DESK_TOP = `<rect width="40" height="40" fill="#6b4423"/>
  <rect width="40" height="3" fill="#2c190b"/><rect y="37" width="40" height="3" fill="#2c190b"/>
  <path d="M0 14 H40 M0 26 H40" stroke="#563519" stroke-width="1"/>`;
const SCRIBE_DESK_PROPS = `${OPEN_BOOK(16, 20, -6)}
  <circle cx="33" cy="12" r="3.4" fill="#17171c" stroke="#55555c" stroke-width="1"/>
  <path d="M33 12 L36.5 27" stroke="#d9d5c8" stroke-width="1.6" stroke-linecap="round"/>`;
/** West end of the desk: its dark edge turning the corner, and a board across the planks. */
const SCRIBE_DESK_END = `<rect x="3" y="3" width="5" height="34" fill="#7a5030"/><path d="M8 3 V37" stroke="#563519" stroke-width="1"/><rect width="3" height="40" fill="#2c190b"/>`;

/** The center of a long copying desk: an open book, a quill and an inkwell. */
export const SCRIBE_DESK_SVG = cellSvg(1, 1, SCRIBE_DESK_TOP + SCRIBE_DESK_PROPS);
export const SCRIBE_DESK_CAPS: CapPair = endCaps(SCRIBE_DESK_TOP, SCRIBE_DESK_END, SCRIBE_DESK_PROPS, 1.5);

/** A 2x2 reading table: an open book, a stack, a scroll and a candle. */
export const READING_TABLE_SVG = cellSvg(
    2,
    2,
    `${DESK_TOP(80, 80)}
  <path d="M3 22 H77 M3 41 H77 M3 60 H77" stroke="#563519" stroke-width="1"/>
  <g transform="translate(38 46) scale(1.35)">${OPEN_BOOK(0, 0, 8)}</g>
  <rect x="9" y="10" width="19" height="14" rx="1" fill="#2f4a72" transform="rotate(-8 18 17)"/>
  <rect x="11" y="11" width="16" height="11" rx="1" fill="#7a2430" transform="rotate(10 18 17)"/>
  <rect x="42" y="13" width="24" height="7" rx="3.5" fill="${PAPER}" stroke="#a8925f" stroke-width="1" transform="rotate(12 54 16)"/>
  ${CANDLE(66, 34)}
  <rect x="55" y="62" width="15" height="10" fill="#efe5c9" transform="rotate(-12 62 67)"/>`,
);

/** The court wizard's 3x2 desk: a star map, a crystal ball on its stand, an open tome, notes and a candle. */
export const WIZARD_DESK_SVG = cellSvg(
    3,
    2,
    `${DESK_TOP(120, 80)}
  <rect x="6" y="6" width="108" height="68" fill="none" stroke="#c49a35" stroke-width="1" opacity="0.7"/>
  <g transform="rotate(-4 38 42)"><rect x="12" y="20" width="52" height="40" fill="#26305c" stroke="#c49a35" stroke-width="1.2"/>
    <circle cx="38" cy="40" r="14" fill="none" stroke="#b9c4ee" stroke-width="0.8"/><circle cx="38" cy="40" r="7" fill="none" stroke="#b9c4ee" stroke-width="0.8"/>
    <path d="M18 27 L27 32 L34 26 M46 52 L55 49 L58 31" stroke="#b9c4ee" stroke-width="0.7" fill="none"/>
    <g fill="#f3e7b0"><circle cx="18" cy="27" r="1.4"/><circle cx="27" cy="32" r="1.2"/><circle cx="34" cy="26" r="1.6"/><circle cx="46" cy="52" r="1.2"/><circle cx="55" cy="49" r="1.5"/><circle cx="58" cy="31" r="1.3"/><circle cx="38" cy="40" r="2.4"/></g>
  </g>
  <circle cx="82" cy="27" r="12.5" fill="#a8843a"/><circle cx="82" cy="27" r="10" fill="#7e63c4"/>
  <path d="M75 27 C78 20 85 21 88 25 C85 29 80 26 77 32 Z" fill="#c9b6f2" opacity="0.7"/><circle cx="78.5" cy="22.5" r="2" fill="#fff" opacity="0.85"/>
  ${OPEN_BOOK(84, 57, 5)}
  ${CANDLE(107, 15)}
  <rect x="100" y="42" width="12" height="15" fill="#efe5c9" transform="rotate(14 106 50)"/>
  <circle cx="106" cy="67" r="3" fill="#17171c"/><path d="M106 67 L99 60" stroke="#d9d5c8" stroke-width="1.4"/>`,
);

const CURIO_SHELF_BOARDS = `<rect width="40" height="40" fill="#3a2412"/><rect y="4" width="40" height="32" fill="#54341b"/>
  <rect width="40" height="1" fill="#8a5d34"/>`;
const CURIOS = `<circle cx="10" cy="13" r="5.5" fill="#ddd3bb"/><rect x="7.5" y="16.5" width="5" height="4" fill="#ddd3bb"/><circle cx="8" cy="13" r="1.4" fill="#2a2018"/><circle cx="12" cy="13" r="1.4" fill="#2a2018"/>
  <circle cx="29" cy="13" r="6.5" fill="#2f6468" stroke="#c49a35" stroke-width="1.2"/><path d="M25 11 C28 8 31 11 29 14 C27 16 30 17 32 15" fill="#8a9a52"/>
  <path d="M10 24 L14 29 L10 35 L6 29 Z" fill="#8f77d6"/><path d="M10 24 L10 35 L6 29 Z" fill="#b9a6ee"/>
  <circle cx="29" cy="29" r="5" fill="#7a9a6a" stroke="#c8d6c0" stroke-width="1.2"/><circle cx="29" cy="29" r="2" fill="#5a3819"/>`;

/** The center of a shelf of curiosities: a skull, a globe, a crystal and a sealed jar. */
export const CURIO_SHELF_SVG = cellSvg(1, 1, CURIO_SHELF_BOARDS + CURIOS);
export const CURIO_SHELF_CAPS: CapPair = endCaps(CURIO_SHELF_BOARDS, SHELF_END, CURIOS, 2);

/** A 5x4 deep blue rug with gilt borders and a moon and stars. Lay it before the desk that stands on it. */
export const ARCANE_RUG_SVG = cellSvg(
    5,
    4,
    `<path d="M6 12 V148 M194 12 V148" stroke="#a8925f" stroke-width="5" stroke-dasharray="1.5 2.5"/>
  <rect x="8" y="8" width="184" height="144" fill="#252a54"/>
  <rect x="13" y="13" width="174" height="134" fill="none" stroke="#a8843a" stroke-width="3"/>
  <rect x="21" y="21" width="158" height="118" fill="#30386b" stroke="#a8843a" stroke-width="1"/>
  <path d="M112 50 A32 32 0 1 0 112 110 A25 25 0 1 1 112 50 Z" fill="#a8843a" opacity="0.8"/>
  <g fill="#a8843a" opacity="0.85"><path d="M118 70 l2.5 7.5 7.5 2.5 -7.5 2.5 -2.5 7.5 -2.5 -7.5 -7.5 -2.5 7.5 -2.5 Z"/>
    <circle cx="40" cy="40" r="3"/><circle cx="160" cy="40" r="3"/><circle cx="40" cy="120" r="3"/><circle cx="160" cy="120" r="3"/><circle cx="150" cy="80" r="2"/><circle cx="50" cy="80" r="2"/></g>`,
);

/** A few books dropped on the floor, one lying open. */
export const FALLEN_BOOKS_SVG = cellSvg(
    1,
    1,
    `<g opacity="0.92"><g transform="translate(15 15) scale(0.85)">${OPEN_BOOK(0, 0, -24)}</g>
  <rect x="21" y="21" width="13" height="9" rx="1" fill="#3f6146" transform="rotate(28 27 25)"/>
  <rect x="7" y="27" width="12" height="8" rx="1" fill="#7a2430" transform="rotate(-14 13 31)"/>
  <path d="M8.5 33.5 L18.5 31" stroke="${PAPER}" stroke-width="1.2"/></g>`,
);

/** Loose pages scattered on the floor. */
export const LOOSE_PAGES_SVG = cellSvg(
    1,
    1,
    `<g opacity="0.85"><g transform="rotate(-18 13 14)"><rect x="7" y="7" width="11" height="14" fill="${PAPER}"/><path d="M9 10 H16 M9 13 H15 M9 16 H16" stroke="${INK}" stroke-width="0.8"/></g>
  <g transform="rotate(24 28 24)"><rect x="22" y="17" width="11" height="14" fill="#d6c8a2"/><circle cx="27.5" cy="22" r="2.6" fill="none" stroke="${INK}" stroke-width="0.8"/><path d="M24 27 H31" stroke="${INK}" stroke-width="0.8"/></g>
  <rect x="9" y="27" width="10" height="8" fill="#cbbb92" transform="rotate(8 14 31)"/></g>`,
);

/** A violet court banner with a silver moon and star, for a wall cell. */
export const ARCANE_BANNER_SVG = cellSvg(
    1,
    1,
    `<rect x="5" y="3" width="30" height="3" rx="1.5" fill="#2a2030"/>
  <path d="M9 6 H31 V34 L25.5 30 L20 37 L14.5 30 L9 34 Z" fill="#47307a" stroke="#b9b4cc" stroke-width="1.4"/>
  <path d="M22 10.5 A6.5 6.5 0 1 0 22 22.5 A5 5 0 1 1 22 10.5 Z" fill="#d8d4e6"/>
  <circle cx="24.5" cy="16.5" r="1.6" fill="#d8d4e6"/><circle cx="20" cy="27" r="1.5" fill="#d8d4e6"/>`,
);
