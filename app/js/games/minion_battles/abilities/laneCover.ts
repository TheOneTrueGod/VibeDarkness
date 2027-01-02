/**
 * Cover in a lane. A lane is split across into strips, and each strip ends where something solid stands in its way: a
 * pillar shelters what is right behind it while the rest of the lane runs on past it. `reaches` says how far each strip
 * comes (px along the lane), from the side where `placeInLane` answers a negative `aside` to
 * the other; without it every strip comes to the far end.
 *
 * Plain sums, so drawing code can use it too.
 */

import type { TerrainManager } from '../terrain/TerrainManager';

/** Strips of a lane that looks for cover. Ribbons are drawn one to a strip. */
export const LANE_STRIPS = 9;
/** A surge comes out of one spot and is as wide as its lane only this far on (px). */
export const LANE_FAN_PX = 110;
/** How closely a strip looks for what ends it. */
const PROBE_PX = 4;

interface Ends {
    x0: number;
    y0: number;
    x1: number;
    y1: number;
}

/** How far along a lane a spot is, and how far to the side of its middle (px). */
export function placeInLane({ x0, y0, x1, y1 }: Ends, x: number, y: number): { along: number; aside: number; length: number } {
    const length = Math.hypot(x1 - x0, y1 - y0);
    const [dx, dy] = length > 0 ? [(x1 - x0) / length, (y1 - y0) / length] : [1, 0];
    return { along: (x - x0) * dx + (y - y0) * dy, aside: (y - y0) * dx - (x - x0) * dy, length };
}

/** The strip a spot `aside` of the middle is in; beside the lane, the outermost one. */
export const stripAt = (aside: number, width: number, strips: number): number =>
    Math.max(0, Math.min(strips - 1, Math.floor((aside / width + 0.5) * strips)));

const middleOfStrip = (strip: number, width: number, strips: number): number => ((strip + 0.5) / strips - 0.5) * width;

/**
 * How far each strip comes before a wall, or undefined when none is in the way. The lane may start inside something
 * solid: only what comes after open floor ends a strip.
 */
export function wallReaches(
    terrain: Pick<TerrainManager, 'isForcedMovementPassable'> | null | undefined,
    lane: Ends,
    width: number,
): number[] | undefined {
    const { length } = placeInLane(lane, lane.x0, lane.y0);
    if (!terrain || length < 1) return undefined;
    const [dx, dy] = [(lane.x1 - lane.x0) / length, (lane.y1 - lane.y0) / length];
    const steps = Math.ceil(length / PROBE_PX);
    const reaches = Array.from({ length: LANE_STRIPS }, (_, strip) => {
        const aside = middleOfStrip(strip, width, LANE_STRIPS);
        let open = false;
        for (let step = 0; step <= steps; step++) {
            const along = (length * step) / steps;
            const off = aside * Math.min(1, along / LANE_FAN_PX);
            // Water stops nothing that runs along the floor.
            if (terrain.isForcedMovementPassable(lane.x0 + dx * along - dy * off, lane.y0 + dy * along + dx * off)) open = true;
            else if (open) return (length * (step - 1)) / steps;
        }
        return length;
    });
    return reaches.some((reach) => reach < length) ? reaches : undefined;
}

/** What ends each strip that a wall cuts short: a spot just inside it, and how far down the lane that is (0 to 1). */
export function wallSpots(lane: Ends & { reaches?: readonly number[] }, width: number): { x: number; y: number; share: number }[] {
    const { length } = placeInLane(lane, lane.x0, lane.y0);
    if (!lane.reaches || length < 1) return [];
    const [dx, dy] = [(lane.x1 - lane.x0) / length, (lane.y1 - lane.y0) / length];
    // `wallReaches` stops one step short of the wall.
    const step = length / Math.ceil(length / PROBE_PX);
    return lane.reaches.flatMap((reach, strip, { length: strips }) => {
        if (reach >= length) return [];
        const along = reach + step;
        const off = middleOfStrip(strip, width, strips) * Math.min(1, along / LANE_FAN_PX);
        return [{ x: lane.x0 + dx * along - dy * off, y: lane.y0 + dy * along + dx * off, share: Math.min(1, along / length) }];
    });
}

/** `reaches` once `body` stands in the way as well: the strips it covers end in front of it. */
export function reachesBefore(
    reaches: readonly number[] | undefined,
    lane: Ends,
    width: number,
    body: { x: number; y: number; radius: number },
): number[] {
    const { along, aside, length } = placeInLane(lane, body.x, body.y);
    const before = reaches ?? Array.from({ length: LANE_STRIPS }, () => length);
    const end = Math.max(0, along - body.radius);
    return before.map((reach, strip) =>
        along > 0 && Math.abs(middleOfStrip(strip, width, before.length) - aside) <= body.radius ? Math.min(reach, end) : reach,
    );
}
