/**
 * Equip and release conjured weapons. A unit holds at most one of each weapon def, and each is
 * independent: equipping the mace leaves a held sword alone.
 *
 * Reloaded (held): the conjure card's slot becomes the basic attack (the held strike). That card's
 * mode toggle casts the secondary attack (the release), which never takes a slot of its own and spends
 * the basic attack's uses. The conjure card stays on the bar, inactive, so it still recovers.
 * Out of ammo: the weapon is not held and the conjure card shows again.
 *
 * Tokens: only basic attacks drop one (`landHeldWeaponStrike`, or the last use ending the weapon).
 * A secondary attack that spends the last use puts the weapon away with no token.
 * Equipped weapon abilities stay where they are.
 */
import type { Unit } from '../units/Unit';
import type { EventBus } from '../EventBus';
import { ensureAbilityRuntimeState, syncNestedCardAbilityState } from '../../abilities/abilityUses';
import type { FieldObjectHost, FieldObjectManager } from '../fieldObjects/FieldObjectManager';
import { pullDroppedWeapons } from '../fieldObjects/pull';
import {
    getConjuredWeaponDef,
    getConjuredWeaponDefByConjureAbility,
    getConjuredWeaponDefByWeaponAbility,
    type ConjuredWeaponDef,
    type HeldConjuredWeaponState,
} from './registry';

export interface ConjureHost extends FieldObjectHost {
    eventBus: EventBus;
    state?: { fieldObjects?: FieldObjectManager };
}

/** The held state of weapon `defId`, or undefined when it is out of ammo. */
export function getHeldConjuredWeapon(unit: Unit, defId: string): HeldConjuredWeaponState | undefined {
    return unit.heldConjuredWeapons.find((held) => held.defId === defId);
}

/** True while weapon `defId` is reloaded (held). */
export function isConjuredWeaponHeld(unit: Unit, defId: string): boolean {
    return getHeldConjuredWeapon(unit, defId) !== undefined;
}

/** Uses left on a held weapon's basic attack (shared with its secondary attack). 0 when not held. */
export function heldWeaponUsesLeft(unit: Unit, def: ConjuredWeaponDef): number {
    if (!isConjuredWeaponHeld(unit, def.id)) return 0;
    return unit.abilityRuntime[def.heldAbilityId]?.currentUses ?? 0;
}

/**
 * Reload `def`: its basic attack takes the conjure card's slot with `def.heldUses` uses. `engine` is
 * optional so a battle can start reloaded before the unit is in the engine; without it the bar is
 * not told (nothing is drawn yet) and no token can drop.
 */
export function equipConjuredWeapon(unit: Unit, def: ConjuredWeaponDef, engine?: ConjureHost): void {
    if (isConjuredWeaponHeld(unit, def.id)) {
        if (engine) releaseHeldConjuredWeapon(unit, engine, { defId: def.id, leaveToken: true });
        else unit.heldConjuredWeapons = unit.heldConjuredWeapons.filter((held) => held.defId !== def.id);
    }
    // The held strike takes the conjure card's slot. The release is that card's other mode.
    const conjureIndex = unit.abilities.indexOf(def.conjureAbilityId);
    if (!unit.abilities.includes(def.heldAbilityId)) {
        if (conjureIndex >= 0) unit.abilities.splice(conjureIndex, 0, def.heldAbilityId);
        else unit.abilities.push(def.heldAbilityId);
    }
    setAbilityActive(unit, def.heldAbilityId, true);
    const heldRuntime = unit.abilityRuntime[def.heldAbilityId];
    if (heldRuntime) {
        heldRuntime.maxUses = def.heldUses;
        heldRuntime.currentUses = def.heldUses;
    }
    setAbilityActive(unit, def.releaseAbilityId, true);
    setAbilityActive(unit, def.conjureAbilityId, false);
    syncNestedCardAbilityState(unit);

    unit.heldConjuredWeapons = [...unit.heldConjuredWeapons, { defId: def.id, stowedAbilityIds: [] }];
    if (engine) notifyBar(unit, engine, def.heldAbilityId);
}

/**
 * Reload every weapon with `startsReloaded` whose conjure card the unit has. Call once the unit's
 * ability runtime is set up, at battle start.
 */
export function equipStartingConjuredWeapons(unit: Unit, engine?: ConjureHost): void {
    for (const abilityId of [...unit.abilities]) {
        const def = getConjuredWeaponDefByConjureAbility(abilityId);
        if (!def?.startsReloaded || isConjuredWeaponHeld(unit, def.id)) continue;
        equipConjuredWeapon(unit, def, engine);
    }
}

/** Put weapon `defId` away ("out of ammo"), leaving a token at the caster when `leaveToken`. */
export function releaseHeldConjuredWeapon(
    unit: Unit,
    engine: ConjureHost,
    opts: { defId: string; leaveToken: boolean },
): void {
    const held = getHeldConjuredWeapon(unit, opts.defId);
    if (!held) return;
    const def = getConjuredWeaponDef(held.defId);
    unit.heldConjuredWeapons = unit.heldConjuredWeapons.filter((entry) => entry !== held);
    if (def) {
        unit.abilities = unit.abilities.filter(
            (id) => id !== def.heldAbilityId && id !== def.releaseAbilityId,
        );
        for (const id of held.stowedAbilityIds) {
            if (!unit.abilities.includes(id)) unit.abilities.push(id);
            setAbilityActive(unit, id, true);
        }
        if (!unit.abilities.includes(def.conjureAbilityId)) unit.abilities.push(def.conjureAbilityId);
        setAbilityActive(unit, def.conjureAbilityId, true);
        if (opts.leaveToken) dropWeaponToken(unit, engine, def);
    }
    notifyBar(unit, engine);
}

/**
 * Put weapon `defId` away with no token once its basic attack has no uses left. A secondary attack
 * calls this when it spends the weapon (Throw Sword at the throw, Whirl as it starts).
 */
export function releaseConjuredWeaponIfSpent(unit: Unit, engine: ConjureHost, defId: string): void {
    const def = getConjuredWeaponDef(defId);
    if (!def || !isConjuredWeaponHeld(unit, defId)) return;
    if (heldWeaponUsesLeft(unit, def) > 0) return;
    releaseHeldConjuredWeapon(unit, engine, { defId, leaveToken: false });
}

/**
 * Call on a basic attack's impact frame (its use is already spent). The last use discards the
 * weapon with a token; an earlier use drops a token only when the def has `dropTokenEachHeldUse`.
 * A def with `heldStrikePull` first pulls the striker's dropped weapons toward `pullAim` (the
 * swing's hitbox centre); without one the pull uses the spec's walking/ring aim.
 */
export function landHeldWeaponStrike(
    unit: Unit,
    engine: ConjureHost,
    abilityId: string,
    pullAim?: { x: number; y: number },
): void {
    const def = getConjuredWeaponDefByWeaponAbility(abilityId);
    if (!def || def.heldAbilityId !== abilityId || !isConjuredWeaponHeld(unit, def.id)) return;
    if (def.heldStrikePull) pullDroppedWeapons(engine, unit, def.heldStrikePull, pullAim);
    if (heldWeaponUsesLeft(unit, def) <= 0) {
        releaseHeldConjuredWeapon(unit, engine, { defId: def.id, leaveToken: true });
    } else if (def.dropTokenEachHeldUse) {
        dropWeaponToken(unit, engine, def);
    }
}

function dropWeaponToken(unit: Unit, engine: ConjureHost, def: ConjuredWeaponDef): void {
    engine.state?.fieldObjects?.spawnDroppedWeapon(engine, {
        originX: unit.x,
        originY: unit.y,
        kind: def.tokenKind,
        ownerUnitId: unit.id,
        teamId: unit.teamId,
        abilityId: def.heldAbilityId,
    });
}

/**
 * Safety net when a weapon attack's cast ends: a weapon with no uses left goes out of ammo. After a
 * secondary attack it leaves no token; after a basic attack it leaves one unless the def says not to
 * (`leaveTokenWhenHeldUsesEnd`, for a throw whose projectile is the token).
 */
export function onConjuredWeaponCastEnded(unit: Unit, abilityId: string, engine: ConjureHost): void {
    const def = getConjuredWeaponDefByWeaponAbility(abilityId);
    if (!def || !isConjuredWeaponHeld(unit, def.id)) return;
    if (heldWeaponUsesLeft(unit, def) > 0) return;
    const leaveToken = def.heldAbilityId === abilityId && def.leaveTokenWhenHeldUsesEnd !== false;
    releaseHeldConjuredWeapon(unit, engine, { defId: def.id, leaveToken });
}

function setAbilityActive(unit: Unit, abilityId: string, active: boolean): void {
    ensureAbilityRuntimeState(unit, abilityId);
    const runtime = unit.abilityRuntime[abilityId];
    if (runtime) runtime.active = active;
}

function notifyBar(unit: Unit, engine: ConjureHost, defaultModeAbilityId?: string): void {
    engine.eventBus.emit('ability_bar_changed', {
        unitId: unit.id,
        ...(defaultModeAbilityId !== undefined ? { defaultModeAbilityId } : {}),
    });
}
