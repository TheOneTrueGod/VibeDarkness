/**
 * Chapel furnishings art: a pew, an altar, a floor emblem and a candle stand (40 px per cell).
 * The pew tiles in a column (no top or bottom edge), so a pew 3 cells tall is three of them; the end
 * slices (`PEW_END_NORTH_SVG`, `PEW_END_SOUTH_SVG`) close a pew off short of the cell edge.
 * A pew slice is the full cell wide, so none of the stone under it shows down its sides.
 */

/** Boards, back rail and grain of a pew slice (full cell wide, full cell tall). */
const PEW_BOARDS = `
    <rect x="0" y="0" width="40" height="40" fill="#4f3118"/>
    <rect x="0" y="0" width="8" height="40" fill="#35200e"/>
    <rect x="8" y="0" width="1.5" height="40" fill="#6d4826"/>
    <path d="M16 0 V40 M27 0 V40" stroke="#42270f" stroke-width="1"/>
    <path d="M20 4 C21 12 19 20 21 28 M32 9 C31 17 33 25 31 35" stroke="#6a4624" stroke-width="0.8" fill="none"/>
    <rect x="37.5" y="0" width="2.5" height="40" fill="#2a1809"/>`;

/** A pew slice that ends at the bottom: rounded corners, a carved end board, and a soft shadow on the floor below. */
const PEW_END_SOUTH_BODY = `
  <defs><clipPath id="pewEnd"><path d="M0 0 H40 V29 Q40 33 36 33 H4 Q0 33 0 29 Z"/></clipPath></defs>
  <path d="M1 31 H39 V34 Q39 36 36 36 H4 Q1 36 1 34 Z" fill="#000" opacity="0.3"/>
  <g clip-path="url(#pewEnd)">${PEW_BOARDS}
    <rect x="0" y="28" width="40" height="5" fill="#3d2410"/>
    <rect x="0" y="28" width="40" height="1" fill="#6d4826"/>
  </g>`;

/** 1x1 slice of a long wooden pew seen from above (runs north-south): dark boards, a raised back rail on the west side. */
export const PEW_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 40 40" width="40" height="40">${PEW_BOARDS}
</svg>`;

/** The south end of a pew: stops short of the cell's bottom edge, so it doesn't butt onto the floor beyond. */
export const PEW_END_SOUTH_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 40 40" width="40" height="40">${PEW_END_SOUTH_BODY}
</svg>`;

/** The north end of a pew: the south end flipped top to bottom (the back rail stays on the west). */
export const PEW_END_NORTH_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 40 40" width="40" height="40">
  <g transform="translate(0 40) scale(1 -1)">${PEW_END_SOUTH_BODY}
  </g>
</svg>`;

/** 3x3 stone altar (laid on a 3x3 Brick block): a pale slab under a white cloth with a gold cross, a candle at each corner. */
export const ALTAR_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120" width="120" height="120">
  <rect x="6" y="6" width="108" height="108" rx="3" fill="#8a8a92" stroke="#4a4a52" stroke-width="3"/>
  <rect x="14" y="14" width="92" height="92" fill="#a4a4ac"/>
  <path d="M30 14 V106 M60 14 V106 M90 14 V106 M14 40 H106 M14 80 H106" stroke="#8a8a92" stroke-width="1" opacity="0.6"/>
  <rect x="22" y="30" width="76" height="60" fill="#e8e2d2" stroke="#b9b09a" stroke-width="2"/>
  <rect x="22" y="30" width="76" height="6" fill="#7a1420"/>
  <rect x="22" y="84" width="76" height="6" fill="#7a1420"/>
  <rect x="57" y="40" width="6" height="40" fill="#c49a35"/>
  <rect x="45" y="50" width="30" height="6" fill="#c49a35"/>
  <circle cx="16" cy="16" r="5" fill="#f4ecd0" stroke="#8a6d1f" stroke-width="1.5"/>
  <circle cx="104" cy="16" r="5" fill="#f4ecd0" stroke="#8a6d1f" stroke-width="1.5"/>
  <circle cx="16" cy="104" r="5" fill="#f4ecd0" stroke="#8a6d1f" stroke-width="1.5"/>
  <circle cx="104" cy="104" r="5" fill="#f4ecd0" stroke="#8a6d1f" stroke-width="1.5"/>
  <circle cx="16" cy="16" r="2" fill="#ffb347"/>
  <circle cx="104" cy="16" r="2" fill="#ffb347"/>
  <circle cx="16" cy="104" r="2" fill="#ffb347"/>
  <circle cx="104" cy="104" r="2" fill="#ffb347"/>
</svg>`;

/** 2x2 worn floor inlay for the centre of the chapel's cross: a rose of gilt petals in a ring, cracked and faded. */
export const CHAPEL_EMBLEM_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 80 80" width="80" height="80">
  <circle cx="40" cy="40" r="35" fill="#5b5448" stroke="#8a7c5a" stroke-width="3"/>
  <circle cx="40" cy="40" r="28" fill="none" stroke="#8a7c5a" stroke-width="1.5" stroke-dasharray="6 3"/>
  <g fill="#a08a4e" opacity="0.9">
    <ellipse cx="40" cy="22" rx="6" ry="11"/>
    <ellipse cx="40" cy="58" rx="6" ry="11"/>
    <ellipse cx="22" cy="40" rx="11" ry="6"/>
    <ellipse cx="58" cy="40" rx="11" ry="6"/>
  </g>
  <circle cx="40" cy="40" r="7" fill="#7a1420" stroke="#c49a35" stroke-width="1.5"/>
  <path d="M18 22 L30 34 L26 40 M55 60 L48 52 L52 46" stroke="#2f2a22" stroke-width="1.2" fill="none"/>
</svg>`;

/** 1x1 standing candelabrum seen from above: an iron base and three candles. */
export const CANDLE_STAND_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 40 40" width="40" height="40">
  <circle cx="20" cy="20" r="14" fill="#2b2b30" stroke="#18181c" stroke-width="2"/>
  <circle cx="20" cy="20" r="9" fill="none" stroke="#55555c" stroke-width="1.5"/>
  <path d="M20 20 L20 11 M20 20 L12 25 M20 20 L28 25" stroke="#55555c" stroke-width="2"/>
  <circle cx="20" cy="11" r="3.5" fill="#f4ecd0" stroke="#8a6d1f" stroke-width="1"/>
  <circle cx="12" cy="25" r="3.5" fill="#f4ecd0" stroke="#8a6d1f" stroke-width="1"/>
  <circle cx="28" cy="25" r="3.5" fill="#f4ecd0" stroke="#8a6d1f" stroke-width="1"/>
  <circle cx="20" cy="11" r="1.5" fill="#ffb347"/>
  <circle cx="12" cy="25" r="1.5" fill="#ffb347"/>
  <circle cx="28" cy="25" r="1.5" fill="#ffb347"/>
</svg>`;
