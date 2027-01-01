/**
 * Turn a unit into another kind of unit where it stands (a pawn promoted to a queen). It stays the same unit: same id,
 * side, place and buffs, so whatever keeps track of it (directors, spawners, objectives) still does.
 *
 * From the new kind's def it takes name, health, speed, stamina, size, static tags, damage and crowd-control rules
 * and components. A component both kinds carry keeps its state; health is full, scaled by what scaled the old kind's (party
 * size, a weakened spawn). Starting resources are not handed out. Interrupt its casts first if it has any.
 */

import { createCcArmourState } from '../../crowdControl/ccArmourState';
import type { EventBus } from '../EventBus';
import { applyCombatCrowdControlProfile } from './combatCcSpawn';
import { attachComponent } from './components/unitComponent';
import type { Unit } from './Unit';
import {
    getDefaultHp,
    getDefaultSpeed,
    getDefaultStamina,
    getUnitComponentSpecs,
    getUnitDamageTakenMultipliers,
    getUnitDefEntry,
    getUnitFlatDamageReductions,
    getUnitStaticTags,
    type UnitDefId,
} from './unit_defs/unitDef';

export interface TransformInto {
    characterId: UnitDefId;
    /** Omit to keep the abilities and the AI tree it has. */
    abilities?: readonly string[];
    unitAITreeId?: string;
}

export function transformUnit(unit: Unit, into: TransformInto, engine: { eventBus: EventBus }): void {
    const { characterId } = into;
    const was = unit.characterId;
    const healthScale = unit.maxHp / getDefaultHp(was);
    const oldTags = getUnitStaticTags(was);

    unit.characterId = characterId;
    unit.name = getUnitDefEntry(characterId)?.displayName ?? unit.name;
    unit.radiusOverride = undefined;
    unit.maxHp = Math.max(1, Math.round(getDefaultHp(characterId) * healthScale));
    unit.hpInjury = 0;
    unit.hp = unit.maxHp;
    unit.speed = getDefaultSpeed(characterId);
    unit.stamina = getDefaultStamina(characterId);
    if (into.abilities) unit.abilities = [...into.abilities];
    if (into.unitAITreeId) unit.unitAITreeId = into.unitAITreeId;

    unit.tags = [...new Set([...unit.tags.filter((tag) => !oldTags.includes(tag)), ...getUnitStaticTags(characterId)])];
    unit.flatDamageReductions = (getUnitFlatDamageReductions(characterId) ?? []).map((r) => ({ ...r }));
    unit.damageTakenMultipliers = (getUnitDamageTakenMultipliers(characterId) ?? []).map((m) => ({ ...m }));
    unit.ccArmour = createCcArmourState();
    applyCombatCrowdControlProfile(unit);

    const before = new Map(unit.components);
    for (const spec of getUnitComponentSpecs(was) ?? []) unit.components.delete(spec.type.id);
    for (const spec of getUnitComponentSpecs(characterId) ?? []) {
        const component = attachComponent(unit, spec);
        const kept = before.get(spec.type.id);
        if (kept) component.state = kept.state;
    }
    engine.eventBus.emit('unit_transformed', { unitId: unit.id, fromCharacterId: was, characterId });
}
