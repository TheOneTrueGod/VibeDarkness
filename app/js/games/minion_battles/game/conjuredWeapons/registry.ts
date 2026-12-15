/**
 * Conjured weapons replace their conjure card with a held strike. The release ability is that
 * card's mode toggle, not a second slot. The held record is instance state and is serialized on the unit.
 *
 * Terms (see `AGENTS.md`): a weapon is "reloaded" while held and "out of ammo" while its conjure card
 * shows. The held strike is the weapon's basic attack; the release is its secondary attack, which spends
 * the basic attack's uses (`abilities/sharedUses.ts`).
 */
import { registerSharedUses } from '../../abilities/sharedUses';
import type { DroppedWeaponPullSpec } from '../fieldObjects/pull';

/** Upright card picture for the orbit, the discard arc and the dropped token. */
export interface ConjuredWeaponArt {
    /** Pixi-loadable image URL (an imported `.svg`). */
    url: string;
    /** Added to a direction so the picture's tip points along it. Default `DEFAULT_WEAPON_TIP_OFFSET`. */
    tipOffsetRad?: number;
}

/** Card art points up, so a quarter turn makes the tip point along the angle. */
export const DEFAULT_WEAPON_TIP_OFFSET = Math.PI / 2;

export interface ConjuredWeaponDef {
    id: string;
    conjureAbilityId: string;
    heldAbilityId: string;
    releaseAbilityId: string;
    /** Dropped-weapon kind left on the ground when the weapon is discarded. Serialized on the token. */
    tokenKind: string;
    /** Picture drawn for this weapon and its token. */
    art: ConjuredWeaponArt;
    /** Uses on the basic attack each time the weapon is reloaded. The secondary attack spends these too. */
    heldUses: number;
    /** Reloaded at the start of a battle: the unit holds the weapon without casting its conjure card. Default false. */
    startsReloaded?: boolean;
    /**
     * When the held ability's last use ends the weapon, leave a token at the caster.
     * Default true. A release that drops its own token, or that should leave nothing, sets this false.
     */
    leaveTokenWhenHeldUsesEnd?: boolean;
    /**
     * Every landed held strike drops a token, not just the last. The weapon stays in hand until its
     * uses run out; the last strike's token is the discarded weapon itself. See `landHeldWeaponStrike`.
     */
    dropTokenEachHeldUse?: boolean;
    /**
     * Each landed held strike pulls the striker's dropped weapons this way (`../fieldObjects/pull.ts`),
     * toward the strike's aim point, before that strike's own token drops. See `landHeldWeaponStrike`.
     */
    heldStrikePull?: DroppedWeaponPullSpec;
}

export interface HeldConjuredWeaponState {
    defId: string;
    /**
     * Weapon-origin abilities hidden while this weapon is held. New equips leave this empty.
     * A loaded save may still list them; release puts them back.
     */
    stowedAbilityIds: string[];
}

const CONJURED_WEAPONS = new Map<string, ConjuredWeaponDef>();
const BY_TOKEN_KIND = new Map<string, ConjuredWeaponDef>();
const BY_CONJURE_ABILITY = new Map<string, ConjuredWeaponDef>();

const BY_WEAPON_ABILITY = new Map<string, ConjuredWeaponDef>();

export function registerConjuredWeapon(def: ConjuredWeaponDef): void {
    CONJURED_WEAPONS.set(def.id, def);
    BY_TOKEN_KIND.set(def.tokenKind, def);
    BY_CONJURE_ABILITY.set(def.conjureAbilityId, def);
    BY_WEAPON_ABILITY.set(def.heldAbilityId, def);
    BY_WEAPON_ABILITY.set(def.releaseAbilityId, def);
    // The secondary attack spends and shows the basic attack's uses.
    registerSharedUses(def.releaseAbilityId, def.heldAbilityId);
}

/** The weapon whose basic (held) or secondary (release) attack this is, or undefined. */
export function getConjuredWeaponDefByWeaponAbility(abilityId: string): ConjuredWeaponDef | undefined {
    return BY_WEAPON_ABILITY.get(abilityId);
}

/** The weapon a conjure card (Create Sword, say) makes, or undefined for any other ability. */
export function getConjuredWeaponDefByConjureAbility(abilityId: string): ConjuredWeaponDef | undefined {
    return BY_CONJURE_ABILITY.get(abilityId);
}

export function getConjuredWeaponDef(id: string): ConjuredWeaponDef | undefined {
    return CONJURED_WEAPONS.get(id);
}

/** The weapon whose dropped token has this kind. */
export function getConjuredWeaponDefByTokenKind(kind: string): ConjuredWeaponDef | undefined {
    return BY_TOKEN_KIND.get(kind);
}

/** Tip offset for a token kind's art. Unknown kinds use the default. */
export function weaponTipOffset(kind: string): number {
    return BY_TOKEN_KIND.get(kind)?.art.tipOffsetRad ?? DEFAULT_WEAPON_TIP_OFFSET;
}
