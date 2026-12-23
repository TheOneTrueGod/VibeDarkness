/**
 * Bound units: units that belong to a master of another character type on the same team (the Court
 * Magician's crystals, the Displacer Spirit's clones). A def opts in with `UnitDefEntry.boundToCharacterId`;
 * the master's abilities find its units with `getBoundUnits`, and a bound unit fades when no master of
 * that type is left (`despawnIfMasterGone`, called from the bound unit's AI). A unit whose def has
 * `standsInFor` set to the master's id counts as a living master for that check.
 */

import type { Unit } from './Unit';
import { getUnitDefEntry, type UnitDefId } from './unit_defs/unitDef';

/** Living units of `characterId` on `owner`'s team (never `owner` itself), in engine order. */
export function getBoundUnits(units: readonly Unit[], owner: Unit, characterId: string): Unit[] {
    return units.filter(
        (u) => u.id !== owner.id && u.isAlive() && u.characterId === characterId && u.teamId === owner.teamId,
    );
}

/** Master character id a bound unit belongs to (`UnitDefEntry.boundToCharacterId`), if any. */
export function getBoundMasterCharacterId(unit: Unit): string | undefined {
    return getUnitDefEntry(unit.characterId as UnitDefId)?.boundToCharacterId;
}

/** The living master `unit` is bound to, if there is one (not a stand-in). */
export function getBoundMaster(units: readonly Unit[], unit: Unit): Unit | undefined {
    const masterId = getBoundMasterCharacterId(unit);
    return masterId === undefined
        ? undefined
        : units.find((u) => u.isAlive() && u.characterId === masterId && u.teamId === unit.teamId);
}

/** Whether `u` is `masterCharacterId`, or stands in for it (`UnitDefEntry.standsInFor`). */
function countsAsMaster(u: Unit, masterCharacterId: string): boolean {
    return (
        u.characterId === masterCharacterId ||
        getUnitDefEntry(u.characterId as UnitDefId)?.standsInFor === masterCharacterId
    );
}

/**
 * When no living `masterCharacterId` unit (or stand-in) remains on `unit`'s team, schedule `unit` to despawn now
 * (same path as ephemeral summons) and return true.
 */
export function despawnIfMasterGone(
    unit: Unit,
    context: { getUnits(): Unit[]; gameTime: number },
    masterCharacterId: string,
): boolean {
    const masterAlive = context
        .getUnits()
        .some((u) => u.isAlive() && u.teamId === unit.teamId && countsAsMaster(u, masterCharacterId));
    if (masterAlive) return false;
    unit.ephemeralDespawnAtGameTime = context.gameTime;
    return true;
}
