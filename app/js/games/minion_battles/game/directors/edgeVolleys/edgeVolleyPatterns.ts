/** Patterns of shots out of the dark edge, as pure geometry: where each one starts, where it goes and how late. */

import type { Point, WorldRect } from '../../../abilities/strikeShapes';
import { CELL_SIZE } from '../../../terrain/TerrainGrid';
import type { DarkEdge } from '../../lighting/pitchDark';

/**
 * - `rows`: straight ahead, a second row in the gaps.
 * - `slant`: all leaning one way, a second row in the gaps; the next volley leans the other way.
 * - `cross`: the two halves lean towards each other.
 * - `run`: one after another along the edge.
 * - `fans`: a few points with a spread of shots each.
 * - `shatter`: out of the light that has just died.
 */
export type EdgeVolleyPatternId = 'rows' | 'slant' | 'cross' | 'run' | 'fans' | 'shatter';

export interface PlannedShot {
    x: number;
    y: number;
    angle: number;
    /** World seconds after the volley starts that its warning shows. */
    delaySec: number;
}

export interface EdgeVolleyOptions {
    /** The light that has just died, for `shatter`. */
    lightAt?: Point;
    /** Counts the volleys, so that leaning ones take turns. */
    turn: number;
}

/** Shots start this far ahead of the edge. */
const EDGE_LIP_PX = 6;

/** `shatter` aims this far past the light (or the edge, whichever is further on), in the middle of the area. */
const SHATTER_REACH_PX = 3 * CELL_SIZE;

/**
 * The area as the edge sees it: `across` runs along the edge, `along` is the way the dark moves. `onward` is that way
 * as an angle, and `lean` turns a shot off it, a positive angle towards the far end of the edge.
 */
function frame(area: WorldRect, { axis }: DarkEdge) {
    const onY = axis === 'y';
    const onward = onY ? Math.PI / 2 : 0;
    return {
        acrossStart: onY ? area.x : area.y,
        span: onY ? area.w : area.h,
        lean: (angle: number) => onward + (onY ? -angle : angle),
        spot: (along: number, across: number): Point => (onY ? { x: across, y: along } : { x: along, y: across }),
        along: (at: Point) => (onY ? at.y : at.x),
    };
}

/** Where the shots of a `shatter` out of this light are aimed, in the middle of their spread. */
export function shatterAim(area: WorldRect, edge: DarkEdge, lightAt: Point): Point {
    const { spot, along, acrossStart, span } = frame(area, edge);
    return spot(Math.max(along(lightAt), edge.atPx) + SHATTER_REACH_PX, acrossStart + span / 2);
}

export function planEdgeVolley(
    id: EdgeVolleyPatternId,
    area: WorldRect,
    edge: DarkEdge,
    { lightAt, turn }: EdgeVolleyOptions,
): PlannedShot[] {
    const { acrossStart, span, lean, spot } = frame(area, edge);
    /** Length of the edge in tiles; positions along it below are in tiles too. */
    const across = span / CELL_SIZE;
    const flip = turn % 2 ? -1 : 1;
    const shots: PlannedShot[] = [];
    const fire = (tiles: number, angle = 0, delaySec = 0): void => {
        const at = spot(edge.atPx + EDGE_LIP_PX, acrossStart + tiles * CELL_SIZE);
        shots.push({ x: at.x, y: at.y, angle: lean(angle), delaySec });
    };
    const row = (gap: number, first: number, each: (tiles: number, i: number) => void): void => {
        for (let tiles = first, i = 0; tiles < across - 1; tiles += gap, i++) each(tiles, i);
    };
    switch (id) {
        case 'rows':
            row(2.5, 1.5, (s) => fire(s));
            row(2.5, 2.75, (s) => fire(s, 0, 0.75));
            break;
        case 'slant':
            row(2.1, 1.5, (s) => fire(s, 0.55 * flip));
            row(2.1, 2.55, (s) => fire(s, 0.55 * flip, 0.8));
            break;
        case 'cross':
            row(1.9, 1.5, (s) => fire(s, s < across / 2 ? 0.5 : -0.5));
            break;
        case 'run':
            row(1.4, 1.5, (s, i) => fire(flip > 0 ? s : across - s, 0, i * 0.14));
            break;
        case 'fans':
            for (const share of across > 16 ? [0.2, 0.5, 0.8] : [0.28, 0.72]) {
                for (let i = -2; i <= 2; i++) fire(share * across, i * 0.34, share * 0.5);
            }
            break;
        case 'shatter': {
            if (!lightAt) break;
            const aim = shatterAim(area, edge, lightAt);
            const angle = Math.atan2(aim.y - lightAt.y, aim.x - lightAt.x);
            // A half circle: seven, and then six in the gaps.
            for (let i = 0; i < 13; i++) {
                const second = i > 6;
                shots.push({
                    x: lightAt.x,
                    y: lightAt.y,
                    angle: angle + ((i % 7) / 6 - 0.5) * 2.5 + (second ? 2.5 / 12 : 0),
                    delaySec: (second ? 0.5 : 0) + (i % 7) * 0.05,
                });
            }
            break;
        }
    }
    return shots;
}
