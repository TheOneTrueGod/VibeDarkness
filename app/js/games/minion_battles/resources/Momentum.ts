/**
 * Momentum - Winddancer Core resource: the wind a chain of moves builds up.
 *
 * Every time the unit uses an ability, if that cast's place in its combo chain (`comboCount`: 1 for a fresh
 * cast, 2 for the first follow-up, ...) is greater than the unit's Momentum, it gains
 * {@link MOMENTUM_PER_GAIN}. So a single cast can lift Momentum to 1, a two-cast chain to 2, and so on: long
 * chains are the only way to build it high. It never drains on its own; abilities spend it.
 * The check runs after the cast's own cost is paid (`ability_used` fires once the cast has started).
 *
 * The Winddancer Core item attaches it (`resourceGrants`). Drawn as swirl pips (Momentum artbook): a hollow
 * green ring with faint motes when empty; a green orb with three mint arms and three counter-turning gray
 * gust arcs when full.
 */

import { Resource } from './Resource';
import type { AbilityUsedEvent, EventBus } from '../game/EventBus';
import type { Unit } from '../game/units/Unit';
import { ResourceId } from './resourceIds';
import { WIND_GRAY, WINDDANCER_THEME } from '../themes/abilityThemes';

export const MOMENTUM_MAX = 5;
export const MOMENTUM_STARTING_AMOUNT = 0;
/** Gained per qualifying cast. */
export const MOMENTUM_PER_GAIN = 1;

/** Filled orb and empty ring: the Winddancer primary (highland green). */
export const MOMENTUM_RESOURCE_COLOR = WINDDANCER_THEME.primary;
/** Swirl arms and empty-pip motes: the Winddancer secondary (pale mint). */
export const MOMENTUM_PIP_ACCENT_COLOR = WINDDANCER_THEME.secondary ?? '#bbf7d0';
/** The gust arcs turning against the arms: the shared wind gray. */
export const MOMENTUM_PIP_GUST_COLOR = WIND_GRAY;

export const MOMENTUM_TOOLTIP_LINES: readonly string[] = [
    `+${MOMENTUM_PER_GAIN} when combo > momentum`,
];

/** The gain rule on its own, so tests and previews can check it without an engine. */
export function momentumGainFor(current: number, comboCount: number): number {
    return comboCount > current ? MOMENTUM_PER_GAIN : 0;
}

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

    private boundOnAbilityUsed: ((data: AbilityUsedEvent) => void) | null = null;

    constructor() {
        super(MOMENTUM_STARTING_AMOUNT, MOMENTUM_MAX);
    }

    protected subscribe(_unit: Unit, eventBus: EventBus): void {
        this.boundOnAbilityUsed = (data: AbilityUsedEvent) => {
            if (data.unitId !== this.unitId) return;
            this.add(momentumGainFor(this.current, data.comboCount));
        };
        eventBus.on('ability_used', this.boundOnAbilityUsed);
    }

    protected unsubscribe(eventBus: EventBus): void {
        if (this.boundOnAbilityUsed) {
            eventBus.off('ability_used', this.boundOnAbilityUsed);
            this.boundOnAbilityUsed = null;
        }
    }
}
