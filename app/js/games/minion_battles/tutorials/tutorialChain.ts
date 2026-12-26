/**
 * Live-battle side of the `localUnitChained` trigger: whether a chain holds the local player's unit now.
 * Read-only; tutorials never touch the simulation.
 */
import { liveChainOn } from '../game/chains/chainGeometry';
import type { GameEngine } from '../game/GameEngine';

/** Whether the local player's unit has a live chain on it (false without a unit). */
export function isLocalUnitChained(engine: GameEngine): boolean {
    const unit = engine.getLocalPlayerUnit();
    return unit != null && liveChainOn(engine, unit) !== null;
}
