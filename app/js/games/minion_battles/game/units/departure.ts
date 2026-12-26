/**
 * Departure: a unit leaves the battle by air. It can no longer be touched, rises off the ground, flies to a point
 * (walls do not matter) and is then removed with no death: no `unit_died`, no corpse, no death effects. Objectives
 * that count a unit as gone (`noLivingUnitWithTag`, kill counters) count it.
 */

import type { EngineContext } from '../EngineContext';
import type { Unit } from './Unit';
import { addUnitTag, hasUnitTag, UnitTag } from './unitTag';
import { DEPARTURE_COMPONENT, departureOf, type DepartureDef } from './components/departure';
import { getComponentState } from './components/unitComponent';

/** Start `unit` leaving for `to`. False when it is dead or already leaving. */
export function startDeparture(
    engine: EngineContext,
    unit: Unit,
    def: DepartureDef,
    to: { x: number; y: number },
): boolean {
    if (!unit.isAlive() || departureOf(unit)) return false;
    unit.preemptAllAbilities(engine);
    unit.clearMovement();
    addUnitTag(unit, UnitTag.Invincible);
    addUnitTag(unit, UnitTag.Intangible);

    const heldUnitIds: string[] = [];
    if (def.holdsHeroes) {
        for (const hero of engine.units) {
            if (!hero.isPlayerControlled() || hasUnitTag(hero, UnitTag.Cutscene)) continue;
            addUnitTag(hero, UnitTag.Cutscene);
            heldUnitIds.push(hero.id);
        }
    }
    getComponentState(unit, DEPARTURE_COMPONENT).run = {
        def: { ...def },
        startedAtTickTime: engine.tickTime,
        from: { x: unit.x, y: unit.y },
        to: { ...to },
        heldUnitIds,
    };
    engine.eventBus.emit('unit_departing', { unitId: unit.id });
    return true;
}
