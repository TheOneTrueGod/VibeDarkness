/**
 * Kennel cage doodad art: a 2x2-cell iron cage seen from above, on a laid-brick floor, with straw
 * bedding, a water bowl and the gate on its east side (toward the kennel's run). 80x80 = 2x2 cells.
 */

export const KENNEL_CAGE_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 80 80" width="80" height="80">
  <defs>
    <pattern id="kcBrick" width="20" height="10" patternUnits="userSpaceOnUse">
      <rect width="20" height="10" fill="#4a3a33"/>
      <rect x="0.6" y="0.6" width="18.8" height="4" rx="0.6" fill="#8d4f3c"/>
      <rect x="-9.4" y="5.6" width="18.8" height="4" rx="0.6" fill="#7f4535"/>
      <rect x="10.6" y="5.6" width="18.8" height="4" rx="0.6" fill="#93563f"/>
      <rect x="2" y="1.2" width="7" height="1" fill="#a86a52" opacity="0.6"/>
    </pattern>
    <linearGradient id="kcShade" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#000" stop-opacity="0.35"/>
      <stop offset="0.25" stop-color="#000" stop-opacity="0"/>
    </linearGradient>
  </defs>
  <!-- Brick floor, shaded under the back of the cage -->
  <rect x="2" y="2" width="76" height="76" fill="url(#kcBrick)"/>
  <rect x="2" y="2" width="76" height="76" fill="url(#kcShade)"/>
  <!-- Straw bedding in the north-west corner -->
  <path d="M8 10 C18 6 32 9 36 16 C38 24 28 30 16 29 C8 28 5 18 8 10 Z" fill="#c9a548" opacity="0.85"/>
  <path d="M11 14 l10 -3 M14 20 l14 -4 M12 25 l12 -2 M22 13 l9 5 M18 22 l10 3" stroke="#8f7329" stroke-width="1" stroke-linecap="round" opacity="0.8"/>
  <!-- Water bowl and a bone -->
  <circle cx="60" cy="62" r="6" fill="#5b5f66" stroke="#2f3238" stroke-width="1.5"/>
  <circle cx="60" cy="62" r="3.8" fill="#3d5f7a"/>
  <path d="M20 58 l12 6" stroke="#e8dfc8" stroke-width="2.4" stroke-linecap="round"/>
  <circle cx="19" cy="56.5" r="1.8" fill="#e8dfc8"/><circle cx="18.5" cy="59.5" r="1.8" fill="#e8dfc8"/>
  <circle cx="33" cy="63" r="1.8" fill="#e8dfc8"/><circle cx="32" cy="66" r="1.8" fill="#e8dfc8"/>
  <!-- Bars (the cage roof seen from above) -->
  <g stroke="#2a2a30" stroke-width="1.6" opacity="0.85">
    <path d="M12 3 V77 M20 3 V77 M28 3 V77 M36 3 V77 M44 3 V77 M52 3 V77 M60 3 V77 M68 3 V77"/>
  </g>
  <path d="M3 40 H77" stroke="#2a2a30" stroke-width="2.2" opacity="0.9"/>
  <!-- Frame -->
  <rect x="3" y="3" width="74" height="74" fill="none" stroke="#1c1c21" stroke-width="3.5"/>
  <rect x="3" y="3" width="74" height="74" fill="none" stroke="#5a5a64" stroke-width="1" opacity="0.6"/>
  <!-- Gate on the east side: hinges and a latch -->
  <rect x="74" y="26" width="6" height="28" fill="#1c1c21"/>
  <rect x="75.5" y="28" width="3" height="4" fill="#6b6b75"/>
  <rect x="75.5" y="48" width="3" height="4" fill="#6b6b75"/>
  <circle cx="77" cy="40" r="2" fill="#a88a3c"/>
</svg>`;
