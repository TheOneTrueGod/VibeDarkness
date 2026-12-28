/**
 * Where the parts of the hero tile sit. Angles are degrees clockwise from the top of the ring;
 * health shares run 0 (left end of the health arc) to 1 (right end).
 */

export const RING_W = 8;
/** The health arc: 9 o'clock round the bottom to 3 o'clock. */
export const HEALTH_FROM_DEG = 262;
export const HEALTH_TO_DEG = 98;
export const HEALTH_SEGMENTS = 4;
export const SEGMENT_GAP_DEG = 3;
export const BUFF_PX = 20;
export const FOOT_PX = 10;
export const MOVE_PILL_H_PX = 15;
/** Room the movement pill and the health number take outside the ring. */
export const OVERHANG_TOP = 4;
export const OVERHANG_BOTTOM = 10;

const DEG = 180 / Math.PI;

export function heroTileHeight(size: number): number {
    return size + OVERHANG_TOP + OVERHANG_BOTTOM;
}

/** Radius of the ring's centre line, one pixel inside the tile's edge. */
export function ringRadius(size: number): number {
    return size / 2 - RING_W / 2 - 1;
}

export function moveWidth(maxMoves: number): number {
    return maxMoves * (FOOT_PX + 1) + 9;
}

export interface Seat {
    x: number;
    y: number;
}

/** Buff seats on the upper half, each side of the movement points: nearest the top first, left then right. */
export function buffSeats(size: number, maxMoves: number): Seat[] {
    const c = size / 2;
    const r = ringRadius(size);
    const first = Math.asin(Math.min(1, (moveWidth(maxMoves) / 2 + BUFF_PX / 2) / r)) * DEG;
    const step = 2 * Math.asin((BUFF_PX + 1) / 2 / r) * DEG;
    const seats: Seat[] = [];
    for (let deg = first; deg + step / 2 < HEALTH_TO_DEG; deg += step) {
        for (const side of [-1, 1]) {
            const rad = (deg * side) / DEG;
            seats.push({ x: c + r * Math.sin(rad), y: c - r * Math.cos(rad) });
        }
    }
    return seats;
}

/** More buffs than seats: the last seat counts the ones that did not fit. */
export function buffOverflow(buffCount: number, seatCount: number): { shown: number; hidden: number } {
    if (buffCount <= seatCount) return { shown: buffCount, hidden: 0 };
    const shown = Math.max(0, seatCount - 1);
    return { shown, hidden: buffCount - shown };
}

/**
 * How far along the arc each layer reaches. Injury takes the right end and health stops short of it;
 * the shield lies over the health from the left and stops at the injury too.
 */
export function healthShares(values: { hp: number; maxHp: number; injury: number; shieldHp: number }): {
    health: number;
    shield: number;
    injury: number;
} {
    const share = (v: number) => (values.maxHp > 0 ? Math.max(0, Math.min(1, v / values.maxHp)) : 0);
    const injury = share(values.injury);
    const room = 1 - injury;
    return { health: Math.min(share(values.hp), room), shield: Math.min(share(values.shieldHp), room), injury };
}

/** The stretch between two shares, cut at the gaps between segments. */
export function healthStretches(from: number, to: number): { from: number; to: number }[] {
    const gap = SEGMENT_GAP_DEG / (HEALTH_FROM_DEG - HEALTH_TO_DEG) / 2;
    const stretches: { from: number; to: number }[] = [];
    for (let i = 0; i < HEALTH_SEGMENTS; i++) {
        const a = Math.max(from, i / HEALTH_SEGMENTS + gap);
        const b = Math.min(to, (i + 1) / HEALTH_SEGMENTS - gap);
        if (b > a) stretches.push({ from: a, to: b });
    }
    return stretches;
}

/** SVG path clockwise along a circle of radius `r` about `(c, c)`, for less than a whole turn. */
export function arcPath(r: number, c: number, fromDeg: number, toDeg: number): string {
    const at = (deg: number) => {
        const rad = (deg - 90) / DEG;
        return `${(c + r * Math.cos(rad)).toFixed(2)},${(c + r * Math.sin(rad)).toFixed(2)}`;
    };
    return `M${at(fromDeg)} A${r},${r} 0 ${toDeg - fromDeg > 180 ? 1 : 0} 1 ${at(toDeg)}`;
}

/** The path for a stretch of health. Shares run anticlockwise (left to right along the bottom), so the ends swap. */
export function healthArcPath(size: number, from: number, to: number): string {
    const span = HEALTH_FROM_DEG - HEALTH_TO_DEG;
    return arcPath(ringRadius(size), size / 2, HEALTH_FROM_DEG - to * span, HEALTH_FROM_DEG - from * span);
}
