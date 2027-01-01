/**
 * Throne room furnishings art (40 px per cell): the black throne, the edge of the dais it stands on, pillar tops, the
 * statues in the walls and the worn ring in the floor. All of it mirrors left to right, as the room does.
 */

import { aroundCircle, cellSvg } from './svgShapes';

const GOLD = '#c49a35';
const GOLD_DARK = '#8a6d1f';
const OBSIDIAN = '#17121f';
const OBSIDIAN_EDGE = '#08060c';
const OBSIDIAN_LIGHT = '#3b3050';
const SHEEN = '#8b6fd0';
const CRIMSON = '#6a0f1c';
const CRIMSON_DARK = '#42070f';

/** A shape and its mirror image across the middle of a piece `width` px wide. */
const mirrored = (width: number, body: string): string =>
    `${body}<g transform="translate(${width} 0) scale(-1 1)">${body}</g>`;

/** One spike of the throne's back, leaning out from the middle: dark on the far side, a sheen on the near one. */
const spike = (x: number, tipX: number, tipY: number, half: number): string =>
    `<path d="M${x - half} 62 L${tipX} ${tipY} L${x + half} 62 Z" fill="${OBSIDIAN}" stroke="${OBSIDIAN_EDGE}" stroke-width="2.5" stroke-linejoin="round"/>
  <path d="M${x} 62 L${tipX} ${tipY + 3} L${x + half - 1.5} 62 Z" fill="${OBSIDIAN_LIGHT}"/>
  <path d="M${tipX} ${tipY + 3} L${x} 60" stroke="${SHEEN}" stroke-width="1" opacity="0.7"/>`;

/**
 * 4x3 throne, seen from above and a little from the front, on 4x2 Brick: the two lower rows. Only the spikes of its back
 * reach into the top row, which is open floor.
 */
export const DARK_THRONE_SVG = cellSvg(
    4,
    3,
    `<ellipse cx="80" cy="108" rx="80" ry="12" fill="#000" opacity="0.45"/>
  <rect x="2" y="42" width="156" height="76" rx="5" fill="#241d2e" stroke="${OBSIDIAN_EDGE}" stroke-width="2.5"/>
  <rect x="7" y="47" width="146" height="66" rx="3" fill="none" stroke="${GOLD_DARK}" stroke-width="1.5"/>
  ${mirrored(160, spike(14, 3, 26, 9) + spike(32, 22, 10, 11) + spike(54, 48, 16, 12))}
  ${spike(80, 80, 1, 17)}
  <path d="M24 60 H136 L130 74 H30 Z" fill="${OBSIDIAN}" stroke="${OBSIDIAN_EDGE}" stroke-width="2"/>
  <path d="M28 62 H132" stroke="${GOLD}" stroke-width="2.5"/>
  <circle cx="80" cy="44" r="8" fill="${OBSIDIAN_EDGE}" stroke="${GOLD}" stroke-width="2"/><path d="M80 38 L84 44 L80 50 L76 44 Z" fill="#b18cff"/>
  <rect x="50" y="66" width="60" height="42" rx="5" fill="${CRIMSON_DARK}" stroke="${OBSIDIAN_EDGE}" stroke-width="2.5"/>
  <rect x="54" y="70" width="52" height="33" rx="6" fill="${CRIMSON}" stroke="${GOLD_DARK}" stroke-width="1.5"/>
  <path d="M60 78 Q80 86 100 78 M62 92 Q80 98 98 92" stroke="${CRIMSON_DARK}" stroke-width="2" fill="none"/>
  ${mirrored(
      160,
      `<path d="M26 62 H50 V104 Q50 112 42 112 H34 Q26 112 26 104 Z" fill="${OBSIDIAN}" stroke="${OBSIDIAN_EDGE}" stroke-width="2.5"/>
    <path d="M30 66 V102" stroke="${SHEEN}" stroke-width="1.2" opacity="0.6"/>
    <path d="M30 100 Q38 92 46 100 V104 Q46 109 41 109 H35 Q30 109 30 104 Z" fill="${GOLD}" stroke="${GOLD_DARK}" stroke-width="1.2"/>
    <circle cx="38" cy="102" r="2.6" fill="#b18cff"/>
    <path d="M8 74 L20 70 V106 L8 110 Z" fill="${OBSIDIAN_LIGHT}" stroke="${OBSIDIAN_EDGE}" stroke-width="2"/>`,
  )}`,
);

/** Cells along a side of the floor. */
const FLOOR_CELLS = 20;
/** Flagstones are this big, every other row moved by half of one. */
const STONE = { w: 80, h: 40 };
const STONE_TONES = ['#6b6472', '#645d6b', '#716978', '#5f5866', '#686170'];

/** One course of flagstones, `row` cells from the top. The tones look scattered, and are the same every time. */
function flagstones(row: number): string {
    const shift = row % 2 ? -STONE.w / 2 : 0;
    return Array.from({ length: (FLOOR_CELLS * 40) / STONE.w + 1 }, (_, i) => {
        const tone = STONE_TONES[(i * 7 + row * 3 + ((i * row) % 4)) % STONE_TONES.length]!;
        return `<rect x="${shift + i * STONE.w + 1}" y="${row * STONE.h + 1}" width="${STONE.w - 2}" height="${STONE.h - 2}" rx="2" fill="${tone}"/>`;
    }).join('');
}

/**
 * 20x20 floor of the whole room: flagstones, and a dark band with a gilt line along the walls. Middling grey, so that
 * both the dark things and the bright ones that walk on it stand out.
 */
export const COURT_FLOOR_SVG = cellSvg(
    FLOOR_CELLS,
    FLOOR_CELLS,
    `<rect width="800" height="800" fill="#47414e"/>
  ${Array.from({ length: FLOOR_CELLS }, (_, row) => flagstones(row)).join('')}
  <path d="M130 405 L150 420 L146 436 M640 205 L622 222 L630 240 L612 252 M210 690 L236 700 L244 720 M560 610 L572 630 M700 520 L684 536 L690 556" stroke="#3b3541" stroke-width="1.6" fill="none"/>
  <rect x="18" y="18" width="764" height="764" fill="none" stroke="#3a3441" stroke-width="36" opacity="0.55"/>
  <rect x="40" y="40" width="720" height="720" fill="none" stroke="${GOLD_DARK}" stroke-width="2.5" opacity="0.8"/>
  <rect x="45" y="45" width="710" height="710" fill="none" stroke="#3a3441" stroke-width="1.5"/>`,
);

/** 1x1 slab for a doorway in the wall round the floor. */
export const COURT_THRESHOLD_SVG = cellSvg(
    1,
    1,
    `<rect width="40" height="40" fill="#3a3441"/><rect x="1" y="1" width="38" height="18" fill="#55505c"/><rect x="1" y="21" width="38" height="18" fill="#504a57"/>`,
);

/** 8x5 dais: a slab of pale stone with two gilt steps round its sides and front. */
export const DAIS_SVG = cellSvg(
    8,
    5,
    `<path d="M0 0 V188 Q0 200 13 200 H307 Q320 200 320 188 V0 Z" fill="#8b8390"/>
  <path d="M80 0 V180 M160 0 V180 M240 0 V180 M20 60 H300 M20 120 H300" stroke="#756d7a" stroke-width="1.5"/>
  <path d="M5 0 V188 Q5 195 12 195 H308 Q315 195 315 188 V0" fill="none" stroke="#000" stroke-width="10" opacity="0.35"/>
  <path d="M4 0 V187 Q4 196 13 196 H307 Q316 196 316 187 V0" fill="none" stroke="#5d5263" stroke-width="7"/>
  <path d="M8 0 V185 Q8 192 15 192 H305 Q312 192 312 185 V0" fill="none" stroke="${GOLD}" stroke-width="1.6"/>
  <path d="M15 0 V178 Q15 185 22 185 H298 Q305 185 305 178 V0" fill="none" stroke="#736a78" stroke-width="5"/>
  <path d="M19 0 V176 Q19 181 24 181 H296 Q301 181 301 176 V0" fill="none" stroke="${GOLD_DARK}" stroke-width="1.2"/>
  ${mirrored(320, `<path d="M26 150 L40 164 L26 178 Z M26 120 L33 127 L26 134 Z M62 178 L55 171 L48 178 Z" fill="${GOLD_DARK}" opacity="0.6"/>`)}`,
);

/** 1x1 top of a slim round pillar, on a Brick cell: dark fluted stone in a gilt ring. A crystal hangs over its middle. */
export const PILLAR_TOP_SVG = cellSvg(
    1,
    1,
    `<rect width="40" height="40" fill="#2b2531"/>
  <rect x="1.5" y="1.5" width="37" height="37" rx="3" fill="#4a4250" stroke="#17121c" stroke-width="2"/>
  <circle cx="20" cy="20" r="16.5" fill="#37303d" stroke="#17121c" stroke-width="1.5"/>
  ${aroundCircle(12, { x: 20, y: 20 }, 14.5, ({ x, y }) => `<circle cx="${x}" cy="${y}" r="2.2" fill="#5f5666"/>`)}
  <circle cx="20" cy="20" r="11.5" fill="#241e2a" stroke="${GOLD}" stroke-width="1.8"/>
  ${mirrored(40, `<path d="M4 9 V4 H9 M4 31 V36 H9" fill="none" stroke="${GOLD_DARK}" stroke-width="1.6"/>`)}`,
);

/** 1x1 statue of a crowned king in a niche, on a wall cell; drawn for a north wall. Where his face was is broken off. */
export const WALL_STATUE_SVG = cellSvg(
    1,
    1,
    `<path d="M5 40 V14 Q5 3 20 3 Q35 3 35 14 V40 Z" fill="#150f17" stroke="#3a3038" stroke-width="2"/>
  <path d="M10 39 L13 24 Q14 19 20 19 Q26 19 27 24 L30 39 Z" fill="#8f8893" stroke="#3d3742" stroke-width="1.5" stroke-linejoin="round"/>
  <path d="M20 21 V39 M15.5 26 L14 38 M24.5 26 L26 38" stroke="#6b6470" stroke-width="1.2"/>
  <circle cx="20" cy="15" r="4.8" fill="#9d96a1" stroke="#3d3742" stroke-width="1.3"/>
  <path d="M18 12 L23 14 L20 16 L22 19 L17.5 18 Z" fill="#2a242d"/>
  <path d="M14.5 11.5 L14 5.5 L17 8.5 L20 4.5 L23 8.5 L26 5.5 L25.5 11.5 Z" fill="${GOLD}" stroke="${GOLD_DARK}" stroke-width="1"/>
  <path d="M7 40 H33" stroke="#5a515f" stroke-width="3"/>`,
);

/** 6x6 ring let into the floor, worn by feet: a crown of points round a plain middle. Lay the carpet over it. */
export const COURT_RING_SVG = cellSvg(
    6,
    6,
    `<g fill="none" opacity="0.75">
    <circle cx="120" cy="120" r="114" stroke="#4b3a1a" stroke-width="7"/>
    <circle cx="120" cy="120" r="114" stroke="${GOLD}" stroke-width="2"/>
    <circle cx="120" cy="120" r="84" stroke="#4b3a1a" stroke-width="4"/>
    <circle cx="120" cy="120" r="84" stroke="${GOLD_DARK}" stroke-width="1.5" stroke-dasharray="22 5"/>
  </g>
  ${aroundCircle(
      16,
      { x: 120, y: 120 },
      99,
      ({ x, y }, degrees, i) =>
          `<path transform="translate(${x} ${y}) rotate(${degrees})" d="${i % 2 ? 'M-7 0 L0 -5 L7 0 L0 5 Z' : 'M-12 -9 L11 0 L-12 9 L-6 0 Z'}" fill="${i % 2 ? CRIMSON : GOLD_DARK}" opacity="0.7"/>`,
  )}`,
);
