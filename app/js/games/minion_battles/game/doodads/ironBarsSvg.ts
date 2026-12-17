/**
 * Iron bars doodad art (1x1 cell, 40x40): a barred gate over a dark opening, drawn on a wall cell so the wall reads
 * as a gate the party cannot pass. Bars sit every 10 px and the cross bands run edge to edge, so a row of them tiles
 * into one wide gate.
 */

export const IRON_BARS_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 40 40" width="40" height="40">
  <defs>
    <linearGradient id="ibGap" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#08070b"/>
      <stop offset="0.5" stop-color="#141119"/>
      <stop offset="1" stop-color="#0a090d"/>
    </linearGradient>
    <linearGradient id="ibBar" x1="0" y1="0" x2="1" y2="0">
      <stop offset="0" stop-color="#25282e"/>
      <stop offset="0.4" stop-color="#7d838c"/>
      <stop offset="0.6" stop-color="#5b6069"/>
      <stop offset="1" stop-color="#1c1e23"/>
    </linearGradient>
    <linearGradient id="ibBand" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#6e747d"/>
      <stop offset="0.5" stop-color="#3f444b"/>
      <stop offset="1" stop-color="#1e2025"/>
    </linearGradient>
  </defs>
  <rect width="40" height="40" fill="url(#ibGap)"/>
  <g fill="#000" opacity="0.45">
    <rect x="5.2" y="0" width="3.6" height="40"/>
    <rect x="15.2" y="0" width="3.6" height="40"/>
    <rect x="25.2" y="0" width="3.6" height="40"/>
    <rect x="35.2" y="0" width="3.6" height="40"/>
  </g>
  <g fill="url(#ibBar)">
    <rect x="3.4" y="0" width="3.2" height="40"/>
    <rect x="13.4" y="0" width="3.2" height="40"/>
    <rect x="23.4" y="0" width="3.2" height="40"/>
    <rect x="33.4" y="0" width="3.2" height="40"/>
  </g>
  <rect x="0" y="7" width="40" height="3.4" fill="url(#ibBand)"/>
  <rect x="0" y="29.6" width="40" height="3.4" fill="url(#ibBand)"/>
  <g fill="#9aa1ab">
    <circle cx="5" cy="8.7" r="1.1"/><circle cx="15" cy="8.7" r="1.1"/><circle cx="25" cy="8.7" r="1.1"/><circle cx="35" cy="8.7" r="1.1"/>
    <circle cx="5" cy="31.3" r="1.1"/><circle cx="15" cy="31.3" r="1.1"/><circle cx="25" cy="31.3" r="1.1"/><circle cx="35" cy="31.3" r="1.1"/>
  </g>
  <g stroke="#a78bfa" stroke-width="0.6" opacity="0.35">
    <line x1="5.6" y1="0" x2="5.6" y2="40"/><line x1="15.6" y1="0" x2="15.6" y2="40"/>
    <line x1="25.6" y1="0" x2="25.6" y2="40"/><line x1="35.6" y1="0" x2="35.6" y2="40"/>
  </g>
  <path d="M0 2 Q8 4 14 1 M22 38 Q30 35 40 38" fill="none" stroke="#5a3e1f" stroke-width="0.8" opacity="0.4"/>
</svg>`;
