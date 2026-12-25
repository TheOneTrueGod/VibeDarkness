/**
 * Putting chains on units and taking them off. The only way gameplay code changes a chain, so an old chain, its stake
 * and the look of it breaking are handled the same everywhere.
 */

import type { EngineContext } from '../EngineContext';
import { CHAIN_BREAK_EFFECT_TYPE } from '../effect_defs/jailorEffects';
import { Effect } from '../effects/Effect';
import { chainOn, writeChain, type ChainBind } from '../units/components/chainBind';
import type { Unit } from '../units/Unit';

/** What the operations need from the engine (`AbilityEngineContext` satisfies it). */
export type ChainHost = Pick<EngineContext, 'getUnit' | 'addEffect' | 'units' | 'gameTime'>;

/** Seconds the links take to scatter and fade. */
const CHAIN_BREAK_SECONDS = 0.7;

/** Put a chain on a unit. A chain it already carries comes off first. */
export function chainUnit(engine: ChainHost, unit: Unit, bind: ChainBind): void {
    const old = chainOn(unit);
    // The new one goes on before the old one is cleared away, so an anchor they share stays.
    writeChain(unit, bind);
    if (old) dropChain(engine, unit, old);
}

/** Take the chain off a unit, with a stake that was only there for it. Does nothing without a chain. */
export function releaseChain(engine: ChainHost, unit: Unit): void {
    const old = chainOn(unit);
    if (!old) return;
    writeChain(unit, null);
    dropChain(engine, unit, old);
}

/** What a chain leaves behind once it is off `unit`: broken links halfway along it, and no stake of its own. */
function dropChain(engine: ChainHost, unit: Unit, old: ChainBind): void {
    const anchor = engine.getUnit(old.anchorUnitId);
    engine.addEffect(
        new Effect({
            x: anchor ? (anchor.x + unit.x) / 2 : unit.x,
            y: anchor ? (anchor.y + unit.y) / 2 : unit.y,
            duration: CHAIN_BREAK_SECONDS,
            effectType: CHAIN_BREAK_EFFECT_TYPE,
        }),
    );
    if (!old.dropsAnchor || !anchor?.active || !anchor.isAlive()) return;
    if (engine.units.some((other) => chainOn(other)?.anchorUnitId === anchor.id)) return;
    // The despawn of bound and other temporary units (`ephemeralExpiry.ts`): gone next tick, no corpse, nobody's kill.
    anchor.ephemeralExpiryPolicy = 'immediate';
    anchor.ephemeralDespawnAtGameTime = engine.gameTime;
}
