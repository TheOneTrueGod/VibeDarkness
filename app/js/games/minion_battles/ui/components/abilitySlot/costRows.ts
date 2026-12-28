/** How a small slot packs its cost: discs in rows of two, or a disc with a number once there are too many to count. */

export interface SlotCost {
    resourceId: string;
    amount: number;
    /** The hero cannot pay it. */
    missing: boolean;
}

export interface CostChip {
    resourceId: string;
    missing: boolean;
    /** Set on a chip that stands for the whole amount. */
    amount?: number;
}

const DISCS_PER_ROW = 2;
/** Three rows of discs is as far down as they go before they cover the art. */
const MAX_DISCS = 3 * DISCS_PER_ROW;

export function costRows(costs: readonly SlotCost[]): CostChip[][] {
    const discs = costs.reduce((sum, cost) => sum + cost.amount, 0) <= MAX_DISCS;
    if (!discs) return costs.map(({ resourceId, missing, amount }) => [{ resourceId, missing, amount }]);
    const chips = costs.flatMap(({ resourceId, missing, amount }) => Array.from({ length: amount }, () => ({ resourceId, missing })));
    const rows: CostChip[][] = [];
    for (let i = 0; i < chips.length; i += DISCS_PER_ROW) rows.push(chips.slice(i, i + DISCS_PER_ROW));
    return rows;
}
