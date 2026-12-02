/**
 * Momentum - Winddancer Core resource: a per-round budget the blades spend.
 *
 * It starts full ({@link MOMENTUM_STARTING_AMOUNT}) and refills to full at the start of every round.
 * Nothing gives it back mid-round; abilities only spend it.
 *
 * The Winddancer Core item attaches it (`resourceGrants`). Drawn as swirl pips (Momentum artbook): a hollow
 * green ring with faint motes when empty; a green orb with three mint arms and three counter-turning gray
 * gust arcs when full.
 */

import { Resource } from './Resource';
import type { EventBus } from '../game/EventBus';
import type { Unit } from '../game/units/Unit';
import { ResourceId } from './resourceIds';
import { WIND_GRAY, WINDDANCER_THEME } from '../themes/abilityThemes';

export const MOMENTUM_MAX = 3;
export const MOMENTUM_STARTING_AMOUNT = MOMENTUM_MAX;

/** Filled orb and empty ring: the Winddancer primary (highland green). */
export const MOMENTUM_RESOURCE_COLOR = WINDDANCER_THEME.primary;
/** Swirl arms and empty-pip motes: the Winddancer secondary (pale mint). */
export const MOMENTUM_PIP_ACCENT_COLOR = WINDDANCER_THEME.secondary ?? '#bbf7d0';
/** The gust arcs turning against the arms: the shared wind gray. */
export const MOMENTUM_PIP_GUST_COLOR = WIND_GRAY;

export const MOMENTUM_TOOLTIP_LINES: readonly string[] = [
    'Refills each round',
];

export class Momentum extends Resource {
    readonly id = ResourceId.Momentum;
    readonly name = 'Momentum';
    readonly color = MOMENTUM_RESOURCE_COLOR;
    readonly iconName = 'Wind';
    readonly tooltipLines = MOMENTUM_TOOLTIP_LINES;
    readonly barStyle = 'pips' as const;
    readonly pipShape = 'swirl' as const;
    readonly pipAccentColor = MOMENTUM_PIP_ACCENT_COLOR;
    readonly pipGustColor = MOMENTUM_PIP_GUST_COLOR;

    constructor() {
        super(MOMENTUM_STARTING_AMOUNT, MOMENTUM_MAX);
    }

    /** Recover all Momentum at the start of each round. */
    onRoundStart(): void {
        this.current = this.max;
    }

    protected subscribe(_unit: Unit, _eventBus: EventBus): void {
        // Recovery is onRoundStart only.
    }

    protected unsubscribe(_eventBus: EventBus): void {
        // No listeners to remove.
    }
}
