/**
 * Ritual art, seen from above (40 px per cell): circles inlaid or chalked on the floor, the pool rim, the orrery inlay,
 * binding posts, an offering slab, melted candles and shackles. The big circles are thin, see-through line work, so
 * units and the floor's own terrain stay easy to read. Their script is plain strokes, never a rune stone's glyph.
 */

import { aroundCircle, cellSvg, endCaps, starPath, type CapPair } from './svgShapes';

/** Strokes of the invented ritual script, drawn about (0, 0) with "up" pointing away from the circle's middle. */
const SCRIPT_MARKS = [
    'M0 -7 V7 M0 -3 L5 1',
    'M-4 -7 L4 7 M-4 2 H3',
    'M-4 -6 H4 M0 -6 V7',
    'M-4 6 L0 -7 L4 6',
    'M-3 -7 V7 M3 -7 V2',
    'M-4 0 A4 4 0 1 0 4 0 M0 0 V-7',
];

function scriptRing(count: number, centre: { x: number; y: number }, radius: number, scale: number): string {
    return aroundCircle(count, centre, radius, (p, deg, i) => {
        const mark = SCRIPT_MARKS[(i * 5 + Math.floor(i / 6)) % SCRIPT_MARKS.length];
        return `<path transform="translate(${p.x} ${p.y}) rotate(${deg + 90}) scale(${scale})" d="${mark}"/>`;
    });
}

const GREAT = { x: 280, y: 280 };
const GREAT_LINE = '#9d7fd8';
/** The script is a shade lighter than the lines, so it stands out between the rings. */
const GREAT_SCRIPT = '#b9a0ea';

/** A 14x14 great summoning circle: two rings with script between them, joined by an eight-pointed star. */
export const GREAT_CIRCLE_SVG = cellSvg(
    14,
    14,
    `<g fill="none" stroke="${GREAT_LINE}" stroke-linecap="round">
  <circle cx="280" cy="280" r="274" stroke-width="4" opacity="0.6"/><circle cx="280" cy="280" r="242" stroke-width="3" opacity="0.6"/>
  <g stroke="${GREAT_SCRIPT}" stroke-width="2" opacity="0.6">${scriptRing(48, GREAT, 258, 1.15)}</g>
  <path d="${starPath(8, 3, GREAT, 242, 0)}" stroke-width="3" opacity="0.3"/>
  <circle cx="280" cy="280" r="92" stroke-width="2.5" opacity="0.4"/></g>
  <g fill="#3a2a5c" stroke="${GREAT_LINE}" stroke-width="3" opacity="0.7">${aroundCircle(8, GREAT, 242, (p) => `<circle cx="${p.x}" cy="${p.y}" r="9"/>`)}</g>
  <g fill="${GREAT_LINE}" opacity="0.8">${aroundCircle(8, GREAT, 242, (p) => `<circle cx="${p.x}" cy="${p.y}" r="3"/>`)}</g>`,
);

/** A run of chain links from (0, 0) along +x. */
const CHAIN = (links: number): string =>
    Array.from({ length: links }, (_, i) =>
        i % 2 === 0
            ? `<rect x="${i * 6 - 1}" y="-3" width="9" height="6" rx="3" fill="none" stroke="#8b8a94" stroke-width="1.8"/>`
            : `<rect x="${i * 6}" y="-1" width="7" height="2" rx="1" fill="#6a6973"/>`,
    ).join('');

const BINDING = { x: 140, y: 140 };

/** A 7x7 chalked binding circle, with a chain running in from the middle of each side (put a `BindingPost` there). */
export const BINDING_CIRCLE_SVG = cellSvg(
    7,
    7,
    `<g fill="none" stroke="#dccfb8" stroke-linecap="round" opacity="0.65">
  <circle cx="140" cy="140" r="122" stroke-width="2.5" stroke-dasharray="70 3 40 2"/><circle cx="140" cy="140" r="98" stroke-width="1.8" stroke-dasharray="50 2 90 4"/>
  <g stroke-width="1.8">${scriptRing(28, BINDING, 110, 0.95)}</g></g>
  <g fill="none" stroke="#b8475a" opacity="0.6"><path d="${starPath(4, 1, BINDING, 98, 45)}" stroke-width="2"/><circle cx="140" cy="140" r="40" stroke-width="2"/></g>
  ${aroundCircle(4, BINDING, 102, (p, deg) => `<g transform="translate(${p.x} ${p.y}) rotate(${deg + 180})">${CHAIN(9)}</g>`)}`,
);

const CHALK = { x: 80, y: 80 };

/** A 4x4 working circle chalked on the floor: a hexagram in a ring of script, smudged in places. */
export const CHALK_CIRCLE_SVG = cellSvg(
    4,
    4,
    `<g fill="none" stroke="#e8dfcc" stroke-linecap="round" opacity="0.6">
  <circle cx="80" cy="80" r="74" stroke-width="2.2" stroke-dasharray="60 4 95 3"/><circle cx="80" cy="80" r="55" stroke-width="1.6" stroke-dasharray="80 5 30 2"/>
  <path d="${starPath(6, 2, CHALK, 55)}" stroke-width="1.8"/><circle cx="80" cy="80" r="17" stroke-width="1.6"/>
  <g stroke-width="1.6">${scriptRing(18, CHALK, 64.5, 0.85)}</g></g>`,
);

/** A squat stone post with an iron collar and a violet stone, for a binding circle's chains. */
export const BINDING_POST_SVG = cellSvg(
    1,
    1,
    `<rect x="2" y="2" width="36" height="36" rx="3" fill="#25232b"/><rect x="5" y="5" width="30" height="30" rx="2" fill="#5a5763"/><path d="M5 5 L13 13 M35 5 L27 13 M5 35 L13 27 M35 35 L27 27" stroke="#3d3b45" stroke-width="1.5"/>
  <circle cx="20" cy="20" r="11" fill="none" stroke="#1b1a20" stroke-width="4"/><circle cx="20" cy="20" r="11" fill="none" stroke="#85848e" stroke-width="1.4"/>
  <path d="M20 13 L26 20 L20 27 L14 20 Z" fill="#7e5cc9"/><path d="M20 13 L20 27 L14 20 Z" fill="#a98cec"/>`,
);

const MELTED_CANDLE = (x: number, y: number, r: number): string =>
    `<circle cx="${x}" cy="${y}" r="${r}" fill="#efe6cc" stroke="#b5a57a" stroke-width="0.8"/><circle cx="${x}" cy="${y}" r="${r * 0.55}" fill="#d9c894"/><circle cx="${x}" cy="${y}" r="${r * 0.3}" fill="#ffb347"/>`;

/** Candles melted onto the floor in a pool of wax. */
export const CANDLE_CLUSTER_SVG = cellSvg(
    1,
    1,
    `<path d="M9 21 C8 12 17 9 23 11 C31 12 33 19 31 25 C29 32 19 33 14 30 C10 28 9 25 9 21 Z" fill="#d8cba6" opacity="0.7"/>
  ${MELTED_CANDLE(17, 18, 4.6)}${MELTED_CANDLE(26, 20, 3.8)}${MELTED_CANDLE(20, 27, 3.2)}`,
);

const OFFERING_SLAB_TOP = `<rect width="40" height="40" fill="#1d1b22"/><rect y="3" width="40" height="34" fill="#3a3742"/><rect y="3" width="40" height="1.2" fill="#5c5868"/>
  <rect y="10" width="40" height="20" fill="#4a1f3a"/><path d="M0 11 H40 M0 29 H40" stroke="#a8843a" stroke-width="1.2"/>`;
const OFFERINGS = `<circle cx="10" cy="19" r="5.5" fill="#ddd3bb"/><rect x="7.5" y="22.5" width="5" height="4" fill="#ddd3bb"/><circle cx="8" cy="19" r="1.4" fill="#1d1b22"/><circle cx="12" cy="19" r="1.4" fill="#1d1b22"/>
  <circle cx="24" cy="20" r="6" fill="#a8843a"/><circle cx="24" cy="20" r="4.2" fill="#5a1020"/>${MELTED_CANDLE(35, 15, 3)}`;
/** West end of the slab: bare stone past the cloth's gilt hem. */
const OFFERING_SLAB_END = `<rect width="5" height="40" fill="#1d1b22"/><rect x="3" y="3" width="4" height="34" fill="#3a3742"/><rect x="3" y="3" width="4" height="1.2" fill="#5c5868"/><path d="M7.6 10.4 V29.6" stroke="#a8843a" stroke-width="1.2"/>`;

/** The center of a black offering slab (a run, drawn east-west): a skull, a bowl and a candle. */
export const OFFERING_SLAB_SVG = cellSvg(1, 1, OFFERING_SLAB_TOP + OFFERINGS);
export const OFFERING_SLAB_CAPS: CapPair = endCaps(OFFERING_SLAB_TOP, OFFERING_SLAB_END, OFFERINGS, 3);

/** Shackles hanging from a ring, for a wall cell. */
export const WALL_SHACKLES_SVG = cellSvg(
    1,
    1,
    `<circle cx="20" cy="8" r="4" fill="none" stroke="#1b1a20" stroke-width="3.4"/><circle cx="20" cy="8" r="4" fill="none" stroke="#9a99a4" stroke-width="1.6"/>
  <path d="M17 11 L11 26 M23 11 L29 23" stroke="#1b1a20" stroke-width="4.4"/><path d="M17 11 L11 26 M23 11 L29 23" stroke="#9a99a4" stroke-width="2" stroke-dasharray="3.2 1.6"/>
  <g fill="none"><circle cx="10" cy="31" r="5" stroke="#1b1a20" stroke-width="4"/><circle cx="10" cy="31" r="5" stroke="#9a99a4" stroke-width="2"/><circle cx="30" cy="28" r="5" stroke="#1b1a20" stroke-width="4"/><circle cx="30" cy="28" r="5" stroke="#9a99a4" stroke-width="2"/></g>`,
);

/** Deep gouges clawed into the floor (2x1). */
export const CLAW_MARKS_SVG = cellSvg(
    2,
    1,
    `<g fill="#17120f" opacity="0.6"><path d="M8 9 C28 4 50 7 70 15 C48 11 28 10 8 9 Z"/><path d="M6 19 C28 14 52 17 75 26 C50 22 28 21 6 19 Z"/><path d="M11 29 C30 25 50 28 66 35 C48 32 30 31 11 29 Z"/></g>`,
);

/** A 5x5 silver rim round a scrying pool, with the moon's phases at its eight points; stars show in the water. */
export const SCRYING_RIM_SVG = cellSvg(
    5,
    5,
    `<circle cx="100" cy="100" r="86" fill="#2a2470" opacity="0.28"/>
  <circle cx="100" cy="100" r="91" fill="none" stroke="#2b2a3a" stroke-width="13"/><circle cx="100" cy="100" r="91" fill="none" stroke="#a9adc2" stroke-width="9"/><circle cx="100" cy="100" r="91" fill="none" stroke="#6f7390" stroke-width="1.5"/>
  ${aroundCircle(8, { x: 100, y: 100 }, 91, (p, _deg, i) => {
      // New moon at the east point, waxing to full at the west and waning back.
      const shade = Math.min(i, 8 - i) / 4;
      return `<circle cx="${p.x}" cy="${p.y}" r="7.5" fill="#23223a"/><circle cx="${p.x}" cy="${p.y}" r="5.5" fill="#3b3a5c"/><ellipse cx="${p.x}" cy="${p.y}" rx="${5.5 * shade}" ry="5.5" fill="#f2ecd2"/>`;
  })}
  <g fill="#e6e4ff" opacity="0.7"><circle cx="60" cy="72" r="2"/><circle cx="78" cy="52" r="1.5"/><circle cx="138" cy="66" r="2.2"/><circle cx="146" cy="112" r="1.5"/><circle cx="120" cy="146" r="2"/><circle cx="70" cy="136" r="1.8"/><circle cx="52" cy="108" r="1.4"/></g>
  <path d="M60 72 L78 52 M138 66 L146 112 L120 146" stroke="#e6e4ff" stroke-width="0.9" opacity="0.4" fill="none"/>`,
);

const ORBITS: readonly { radius: number; at: number; size: number; color: string }[] = [
    { radius: 22, at: 200, size: 3.5, color: '#b5836a' },
    { radius: 36, at: 40, size: 5, color: '#7fa3c4' },
    { radius: 50, at: 130, size: 4, color: '#b0563e' },
    { radius: 66, at: 290, size: 7, color: '#c9ab74' },
];

/** A 4x4 brass chart of the heavens set into the floor: a sun, four orbits with their worlds, and a marked rim. */
export const ORRERY_INLAY_SVG = cellSvg(
    4,
    4,
    `<circle cx="80" cy="80" r="76" fill="#1f2347" opacity="0.7"/><g fill="none" stroke="#b3924a"><circle cx="80" cy="80" r="76" stroke-width="3"/>
  ${ORBITS.map((o) => `<circle cx="80" cy="80" r="${o.radius}" stroke-width="1.2" opacity="0.8"/>`).join('')}</g>
  <g stroke="#b3924a" stroke-width="1.5">${aroundCircle(36, { x: 80, y: 80 }, 70, (p, deg, i) => `<path transform="translate(${p.x} ${p.y}) rotate(${deg})" d="M0 0 H${i % 3 === 0 ? 5 : 3}"/>`)}</g>
  <g fill="#d3b25e">${aroundCircle(8, { x: 80, y: 80 }, 9, (p, deg) => `<path transform="translate(${p.x} ${p.y}) rotate(${deg})" d="M0 -3 L7 0 L0 3 Z"/>`)}<circle cx="80" cy="80" r="8.5"/></g>
  ${ORBITS.map((o) => aroundCircle(1, { x: 80, y: 80 }, o.radius, (p) => `<circle cx="${p.x}" cy="${p.y}" r="${o.size}" fill="${o.color}" stroke="#1f2347" stroke-width="1.2"/>`, o.at)).join('')}`,
);
