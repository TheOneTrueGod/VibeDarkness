/**
 * Hall furnishings art: feast tables, a high table, a carpet runner and wall banners (40 px per cell).
 * Each piece is drawn to tile along its run: the feast table and the runner top to bottom (no top or
 * bottom edge), the high table left to right (no side edges), so a line of them reads as one piece.
 */

/** 1x1 slice of a long feast table (runs north-south): oak boards, a pewter plate and a goblet. */
export const FEAST_TABLE_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 40 40" width="40" height="40">
  <rect x="0" y="0" width="40" height="40" fill="#6b4423"/>
  <rect x="0" y="0" width="3" height="40" fill="#3f2713"/>
  <rect x="37" y="0" width="3" height="40" fill="#3f2713"/>
  <path d="M13 0 V40 M27 0 V40" stroke="#563519" stroke-width="1"/>
  <path d="M7 4 C8 12 6 20 8 28 M33 10 C32 18 34 26 32 36" stroke="#7d5330" stroke-width="0.8" fill="none"/>
  <circle cx="18" cy="20" r="8" fill="#9aa1a6" stroke="#6e757a" stroke-width="1"/>
  <circle cx="18" cy="20" r="5" fill="#b8bec2"/>
  <path d="M15 19 C17 16 21 17 21 21 C19 23 16 22 15 19 Z" fill="#a0632e"/>
  <circle cx="30" cy="9" r="3.5" fill="#c9a23a" stroke="#8a6d1f" stroke-width="1"/>
  <circle cx="30" cy="9" r="1.8" fill="#5a1020"/>
</svg>`;

/** 1x1 slice of the lord's high table (runs east-west): dark wood under a gold runner, with a candle. */
export const HIGH_TABLE_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 40 40" width="40" height="40">
  <rect x="0" y="0" width="40" height="40" fill="#4a2c17"/>
  <rect x="0" y="0" width="40" height="3" fill="#2c190b"/>
  <rect x="0" y="37" width="40" height="3" fill="#2c190b"/>
  <rect x="0" y="13" width="40" height="14" fill="#8c1c2b"/>
  <rect x="0" y="13" width="40" height="2" fill="#d4a93c"/>
  <rect x="0" y="25" width="40" height="2" fill="#d4a93c"/>
  <circle cx="20" cy="20" r="4.5" fill="#d4a93c" stroke="#8a6d1f" stroke-width="1"/>
  <circle cx="20" cy="20" r="2.2" fill="#f4ecd0"/>
  <circle cx="20" cy="20" r="1" fill="#ffb347"/>
</svg>`;

/** 2x1 slice of a crimson carpet runner (runs north-south): gold borders down both sides, a diamond in the middle. */
export const HALL_RUNNER_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 80 40" width="80" height="40">
  <rect x="2" y="0" width="76" height="40" fill="#7a1420"/>
  <rect x="2" y="0" width="5" height="40" fill="#c49a35"/>
  <rect x="73" y="0" width="5" height="40" fill="#c49a35"/>
  <rect x="9" y="0" width="1.5" height="40" fill="#c49a35"/>
  <rect x="69.5" y="0" width="1.5" height="40" fill="#c49a35"/>
  <polygon points="40,6 54,20 40,34 26,20" fill="#5a0e17" stroke="#c49a35" stroke-width="1.5"/>
  <polygon points="40,13 47,20 40,27 33,20" fill="#c49a35" opacity="0.8"/>
</svg>`;

/** 1x1 wall banner, laid on a wall cell: a crimson pennant with gold trim hanging from a rod. */
export const WALL_BANNER_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 40 40" width="40" height="40">
  <rect x="5" y="3" width="30" height="3" rx="1.5" fill="#3a2a1a"/>
  <path d="M9 6 H31 V32 L20 38 L9 32 Z" fill="#8c1c2b" stroke="#d4a93c" stroke-width="1.5"/>
  <path d="M20 12 L25 18 L20 24 L15 18 Z" fill="#d4a93c"/>
  <circle cx="20" cy="29" r="2" fill="#d4a93c"/>
</svg>`;
