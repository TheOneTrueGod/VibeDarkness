/** How a small slot draws its cost: one disc per point along its top edge, or a pill per resource once there are too many. */

export interface SlotCost {
    resourceId: string;
    amount: number;
    /** The hero cannot pay it. */
    missing: boolean;
}

export interface CostDisc {
    resourceId: string;
    missing: boolean;
    /** The disc's centre, in px from the slot's centre (y grows downward). */
    x: number;
    y: number;
}

/** Costs adding up to more than this are pills. */
export const MAX_COST_DISCS = 4;
/** Where the first disc sits, clockwise from the top: a rune's upper right corner. */
const FIRST_DISC_DEG = 60;

/**
 * The cost as discs on an arc of `radiusPx` around the slot's centre, `stepPx` apart, from the right over the top to
 * the left. Null when it adds up to more than `MAX_COST_DISCS`.
 */
export function costDiscs(costs: readonly SlotCost[], radiusPx: number, stepPx: number): CostDisc[] | null {
    if (costs.reduce((sum, cost) => sum + cost.amount, 0) > MAX_COST_DISCS) return null;
    const points = costs.flatMap(({ resourceId, missing, amount }) => Array.from({ length: amount }, () => ({ resourceId, missing })));
    return points.map((point, i) => {
        const angle = (FIRST_DISC_DEG * Math.PI) / 180 - (i * stepPx) / radiusPx;
        return { ...point, x: radiusPx * Math.sin(angle), y: -radiusPx * Math.cos(angle) };
    });
}
