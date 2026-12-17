/**
 * Chessboard square doodad art (1x1 cell, 40x40). Each square fills its whole cell so a board of them
 * tiles seamlessly; the bevel is an inset highlight (top / left) and shadow (bottom / right) only, so
 * the board reads as a checkerboard rather than a grid of gaps.
 */

/** Pale ivory marble with faint grey veining. */
export const CHESS_SQUARE_LIGHT_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 40 40" width="40" height="40">
  <defs>
    <linearGradient id="csl" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#f4eedd"/>
      <stop offset="1" stop-color="#ddd4bf"/>
    </linearGradient>
  </defs>
  <rect width="40" height="40" fill="url(#csl)"/>
  <path d="M-2 13 C8 10 13 18 22 15 S34 7 42 10" fill="none" stroke="#a9a59c" stroke-width="0.7" opacity="0.55"/>
  <path d="M6 42 C9 32 17 30 19 22 M27 41 C29 34 35 33 41 27" fill="none" stroke="#b7b2a6" stroke-width="0.5" opacity="0.45"/>
  <path d="M0.75 39.25 V0.75 H39.25" fill="none" stroke="#fffbef" stroke-width="1.5" opacity="0.8"/>
  <path d="M0.75 39.25 H39.25 V0.75" fill="none" stroke="#9b917d" stroke-width="1.5" opacity="0.55"/>
</svg>`;

/** Near-black obsidian with a faint violet sheen and vein. */
export const CHESS_SQUARE_DARK_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 40 40" width="40" height="40">
  <defs>
    <linearGradient id="csd" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#1d1827"/>
      <stop offset="0.55" stop-color="#0e0b14"/>
      <stop offset="1" stop-color="#151021"/>
    </linearGradient>
  </defs>
  <rect width="40" height="40" fill="url(#csd)"/>
  <path d="M4 0 L40 30 L40 38 L0 4 Z" fill="#6b4aa8" opacity="0.08"/>
  <path d="M-2 27 C9 24 14 31 24 26 S35 17 42 19" fill="none" stroke="#7a55c4" stroke-width="0.6" opacity="0.4"/>
  <path d="M0.75 39.25 V0.75 H39.25" fill="none" stroke="#4a3d63" stroke-width="1.5" opacity="0.7"/>
  <path d="M0.75 39.25 H39.25 V0.75" fill="none" stroke="#000" stroke-width="1.5" opacity="0.6"/>
</svg>`;
