/** Small helpers for doodad art built from repeated shapes. Everything is rounded, so the SVG text is stable. */

const round = (n: number): number => Math.round(n * 100) / 100;

export interface SvgPoint {
    x: number;
    y: number;
}

/** The point at `degrees` (0 = east, clockwise) and `radius` from (`cx`, `cy`). */
export function polar(cx: number, cy: number, radius: number, degrees: number): SvgPoint {
    const rad = (degrees * Math.PI) / 180;
    return { x: round(cx + Math.cos(rad) * radius), y: round(cy + Math.sin(rad) * radius) };
}

/** `count` copies of a shape spaced evenly round a circle; `draw` gets each spot, its angle and its index. */
export function aroundCircle(
    count: number,
    centre: SvgPoint,
    radius: number,
    draw: (at: SvgPoint, degrees: number, index: number) => string,
    startDegrees = 0,
): string {
    return Array.from({ length: count }, (_, i) => {
        const degrees = startDegrees + (i * 360) / count;
        return draw(polar(centre.x, centre.y, radius, degrees), round(degrees), i);
    }).join('');
}

/** A star polygon's outline as a path: `points` corners, each joined to the one `skip` further round. */
export function starPath(points: number, skip: number, centre: SvgPoint, radius: number, startDegrees = -90): string {
    const at = (i: number) => polar(centre.x, centre.y, radius, startDegrees + (i * 360) / points);
    return Array.from({ length: points }, (_, i) => {
        const a = at(i);
        const b = at(i + skip);
        return `M${a.x} ${a.y} L${b.x} ${b.y}`;
    }).join(' ');
}

export interface CapPair {
    /** Closes the west end of an east-west run, the north end of a north-south one. */
    start: string;
    /** Closes the east or south end. */
    end: string;
}

/**
 * The two 1x1 cap pieces for a run whose center piece is `under` + `over`: the same cell with `endBoard` between them.
 * `endBoard` is drawn for the west edge (north when `northSouth`) and mirrored for the other one; the rest is not mirrored, so light and props
 * match the centers. `inset` moves `over` in from the board.
 */
export function endCaps(under: string, endBoard: string, over = '', inset = 0, northSouth = false): CapPair {
    const along = (px: number) => (northSouth ? `0 ${px}` : `${px} 0`);
    const cap = (first: boolean): string => {
        const shift = (body: string) => (inset ? `<g transform="translate(${along(first ? inset : -inset)})">${body}</g>` : body);
        const board = first ? endBoard : `<g transform="translate(${along(40)}) scale(${northSouth ? '1 -1' : '-1 1'})">${endBoard}</g>`;
        return cellSvg(1, 1, under + board + shift(over));
    };
    return { start: cap(true), end: cap(false) };
}

/** An SVG document `cols` x `rows` cells in size (40 px each). Images are rasterised at 2x so they stay sharp zoomed in. */
export function cellSvg(cols: number, rows: number, body: string): string {
    const w = cols * 40;
    const h = rows * 40;
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="${w * 2}" height="${h * 2}">${body}</svg>`;
}
