/**
 * A death that waits for a carry to end. A unit killed while a hover flight with `carriesDead` has hold of it stays
 * in the battle at 0 HP (`active`, but not `isAlive()`), so it goes on flying and hitting what is in its way. It dies
 * (`unit_died`) once nothing moves it any more: the flight and any bounce off a wall are over.
 *
 * While it waits nothing can target, hurt or heal it and it does not act, as for any unit that is not alive. Code that
 * asks "has this enemy fallen yet?" (objectives, victory) uses {@link isUnitInPlay} instead of `isAlive()`.
 */
import type { EventBus } from '../EventBus';
import type { Unit } from './Unit';

/** Serialized with the unit. */
export interface PendingDeath {
    killerUnitId: string | null;
}

/** At 0 HP and still being carried. */
export function isUnitDying(unit: Pick<Unit, 'active' | 'pendingDeath'>): boolean {
    return unit.active && unit.pendingDeath != null;
}

/** Alive, or killed but not down yet. */
export function isUnitInPlay(unit: Unit): boolean {
    return unit.isAlive() || isUnitDying(unit);
}

/** The unit has no HP left: it dies now, or when its carry ends if that carries the dead. */
export function killUnit(unit: Unit, killerUnitId: string | null, eventBus: EventBus): void {
    unit.hp = 0;
    const flight = unit.hoverFlight;
    if (flight?.carriesDead && flight.phase !== 'lift') {
        unit.pendingDeath ??= { killerUnitId };
        return;
    }
    die(unit, killerUnitId, eventBus);
}

/** Call after forced movement has run: a dying unit that nothing carries any more dies. Returns true when it did. */
export function settlePendingDeath(unit: Unit, eventBus: EventBus): boolean {
    if (!isUnitDying(unit) || unit.hoverFlight || unit.knockback) return false;
    die(unit, unit.pendingDeath!.killerUnitId, eventBus);
    return true;
}

function die(unit: Unit, killerUnitId: string | null, eventBus: EventBus): void {
    unit.pendingDeath = null;
    unit.active = false;
    eventBus.emit('unit_died', { unitId: unit.id, killerUnitId });
}
