/**
 * Heat — the Armory's overheat, Charge's companion. An inverted resource: an ability that costs N Heat
 * raises it by N, and recovering N Heat lowers it by N. Each point of Heat takes one of Charge's slots
 * (`reservesSlotsOf`), so it lowers the most Charge the unit can hold, and it is drawn in Charge's bar from
 * the right end. {@link HEAT_DISSIPATION_PER_ROUND} dissipates at the start of each round from round 2, before Charge
 * recovers (`roundStartOrder`), so the freed slot can take that recovery.
 */

import { Resource } from './Resource';
import type { EventBus } from '../game/EventBus';
import type { Unit } from '../game/units/Unit';
import type { EngineContext } from '../game/EngineContext';
import { ResourceId } from './resourceIds';

/** Heat lost at the start of each round. */
export const HEAT_DISSIPATION_PER_ROUND = 1;
/** Orange centre of a Heat pip. */
export const HEAT_RESOURCE_COLOR = '#fb923c';
/** Red rim of a Heat pip. */
export const HEAT_BORDER_COLOR = '#dc2626';
/** Before Charge (order 0) at round start, so dissipated Heat frees a slot for Charge's recovery. */
export const HEAT_ROUND_START_ORDER = -1;

export class Heat extends Resource {
    readonly id = ResourceId.Heat;
    readonly name = 'Heat';
    readonly color = HEAT_RESOURCE_COLOR;
    readonly iconName = 'Flame';
    readonly barStyle = 'pips';
    readonly pipShape = 'flame';
    readonly pipBorderColor = HEAT_BORDER_COLOR;
    readonly inverted = true;
    readonly reservesSlotsOf = ResourceId.Charge;
    readonly roundStartOrder = HEAT_ROUND_START_ORDER;

    constructor() {
        // Capacity follows Charge's max once linked; this max only matters without a Charge.
        super(0, 0);
    }

    get perRoundLoss(): number {
        return HEAT_DISSIPATION_PER_ROUND;
    }

    /** Like Charge, skips round 1 (Charge does not recover then either, so there is no slot to free). */
    onRoundStart(_unit: Unit, engine: EngineContext): void {
        if (engine.roundNumber <= 1) return;
        this.add(HEAT_DISSIPATION_PER_ROUND);
    }

    protected subscribe(_unit: Unit, _eventBus: EventBus): void {
        // Dissipation is onRoundStart only.
    }

    protected unsubscribe(_eventBus: EventBus): void {
        // No listeners to remove.
    }
}
