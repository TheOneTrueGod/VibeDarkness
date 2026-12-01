/**
 * Test-only helpers for Winddancer card tests.
 */
import type { GameEngine } from '../../game/GameEngine';
import type { Unit } from '../../game/units/Unit';
import { Momentum, MOMENTUM_MAX } from '../../resources/Momentum';
import { ResourceId } from '../../resources/resourceIds';

/** Gives `unit` a Momentum resource (as the Winddancer Core does) holding `amount` (default: full). */
export function giveMomentum(engine: GameEngine, unit: Unit, amount = MOMENTUM_MAX): Momentum {
    let momentum = unit.getResource(ResourceId.Momentum) as Momentum | undefined;
    if (!momentum) {
        momentum = new Momentum();
        unit.attachResource(momentum, engine.eventBus);
    }
    momentum.current = amount;
    return momentum;
}
