/** Fits any number of equal boxes in a fixed space, so a panel keeps its size and what is inside it shrinks. */
import React from 'react';

export interface Box {
    w: number;
    h: number;
}

/** The largest scale, up to `maxScale`, at which `count` boxes fit in `space`, and the columns that give it. */
export function fitBoxes(count: number, item: Box, space: Box, gap: number, maxScale = 1): { cols: number; scale: number } {
    let best = { cols: 1, scale: 0 };
    for (let cols = 1; cols <= count; cols++) {
        const rows = Math.ceil(count / cols);
        const scale = Math.min(maxScale, (space.w - gap * (cols - 1)) / cols / item.w, (space.h - gap * (rows - 1)) / rows / item.h);
        if (scale > best.scale + 0.001) best = { cols, scale };
    }
    return best;
}

/** Shares a space between two groups, one over the other, so that the one that has to shrink more shrinks least. */
export function splitSpace(space: Box, gap: number, top: { count: number; item: Box }, bottom: { count: number; item: Box }): [Box, Box] {
    const total = space.h - gap;
    let best = { topH: Math.floor(total / 2), scale: 0 };
    for (let topH = 1; topH < total; topH++) {
        const scale = Math.min(
            fitBoxes(top.count, top.item, { w: space.w, h: topH }, gap).scale,
            fitBoxes(bottom.count, bottom.item, { w: space.w, h: total - topH }, gap).scale,
        );
        if (scale > best.scale + 0.001) best = { topH, scale };
    }
    return [{ w: space.w, h: best.topH }, { w: space.w, h: total - best.topH }];
}

/** Draws `items` as large as `space` allows, a short last row centred. `children` gets each item and its scale. */
export function FitBoxes<T extends { id: string }>({
    items,
    item,
    space,
    gap = 6,
    maxScale = 1,
    children,
}: {
    items: readonly T[];
    item: Box;
    space: Box;
    gap?: number;
    maxScale?: number;
    children: (item: T, scale: number) => React.ReactNode;
}) {
    if (items.length === 0) return null;
    const { cols, scale } = fitBoxes(items.length, item, space, gap, maxScale);
    const w = item.w * scale;
    return (
        <div className="flex flex-wrap content-center justify-center" style={{ gap, width: Math.ceil(cols * w + gap * (cols - 1)) }}>
            {items.map((it) => (
                <div key={it.id} className="flex items-center justify-center" style={{ width: Math.floor(w * 100) / 100, height: item.h * scale }}>
                    {children(it, scale)}
                </div>
            ))}
        </div>
    );
}
