/**
 * Loss of life: HP (and maybe max HP) that is simply taken. It is not damage, so nothing that works on damage sees it:
 * no shield, block, armour, damage link, damage-taken bonus or invincibility, no `damage_taken` and what listens to it
 * (resources, interrupts), and no injury but the amount asked for. It can kill, and what keeps a unit from dying
 * (`cant_die`, lethal-damage guards) still does.
 *
 * It fires `life_lost` instead: the number over the unit, the combat log, the fingerprint. For single units, not stacks.
 */
import { debugSettingsSnapshot } from '../../../../debug/debugSettingsStore';
import type { DamageSource, EventBus } from '../EventBus';
import { addInjury } from './injury';
import type { Unit } from './Unit';
import { settleLethalHp } from './unitDamage';
import { isInCutscene } from './unitTag';

/** What is taken at once. Plain data, so settings can carry it. */
export interface LifeLoss {
    /** HP. Taken first, so a unit at full health that loses as much of both loses it once. */
    life: number;
    /** Max HP for the rest of the battle, as injury: no bonus changes it, the floor under injury still holds. */
    injury?: number;
}

/** Take life from `unit`. Returns the HP it lost: 0 for a dead one, in a cutscene, or for a player in god mode. */
export function loseLife(
    unit: Unit,
    { life, injury = 0 }: LifeLoss,
    eventBus: EventBus,
    from: { sourceUnitId: string | null; source?: DamageSource },
): number {
    if (!unit.isAlive() || isInCutscene(unit)) return 0;
    if (debugSettingsSnapshot.godModeEnabled && unit.isPlayerControlled()) return 0;
    const hpBefore = unit.hp;
    unit.hp = Math.max(0, unit.hp - Math.max(0, life));
    addInjury(unit, injury);
    const amount = hpBefore - unit.hp;
    eventBus.emit('life_lost', {
        unitId: unit.id,
        amount,
        hpBefore,
        sourceUnitId: from.sourceUnitId,
        ...(from.source ? { source: { ...from.source } } : {}),
    });
    settleLethalHp(unit, from.sourceUnitId, eventBus);
    return amount;
}
