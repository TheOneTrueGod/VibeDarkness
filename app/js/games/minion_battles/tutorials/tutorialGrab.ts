/**
 * Live-battle side of the `localUnitGrabbed` trigger: which grabs hold the local player's unit now.
 * Read-only; tutorials never touch the simulation.
 */
import type { GameEngine } from '../game/GameEngine';
import { findGrabbedBuff } from '../crowdControl/grab/grabRuntime';

/** Def ids of the grab holding the local player's unit (empty when it is not held, or there is no unit). */
export function localGrabDefIds(engine: GameEngine): string[] {
    const unit = engine.getLocalPlayerUnit();
    const buff = unit ? findGrabbedBuff(unit) : undefined;
    return buff ? [buff.grabDefId] : [];
}
