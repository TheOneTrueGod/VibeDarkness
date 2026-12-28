/**
 * Item definitions. Equipped items define a unit's available abilities at battle start.
 * Characters have equipment; story choices add/swap items (e.g. by slot).
 * Slot layout (how many weapon/utility slots exist) is determined by the equipped core.
 */

import type { RecoveryChargeType } from '../../abilities/Ability';
import type { LightType } from '../../game/lighting/lightTypes';
import type { PassiveBonusMap } from '../../../../researchTrees/types';

export type EquipmentSlotType = 'core' | 'weapon' | 'utility';

/** How an item's attacks reach their targets. Drives the Melee / Ranged equipment filters. */
export type ItemAttackRange = 'melee' | 'ranged';

/** Slot layout granted by a core item. Only core items define this. */
export interface CoreSlotLayout {
    weaponSlots: number;
    utilitySlots: number;
}

/** Item passive: recovery charge granted to the wielder's abilities at the start of every round. */
export interface ItemRoundStartRecoveryCharge {
    chargeType: RecoveryChargeType;
    amount: number;
}

/**
 * A resource an item attaches with its own max and starting amount. The item, not the resource, owns these
 * numbers (e.g. the Blood Mage core sets Water's bar), so another core can give the same resource a different bar.
 */
export interface ItemResourceGrant {
    resourceId: string;
    /** Max the resource is attached with. */
    max: number;
    /** Amount it starts a battle with, capped at `max`. */
    startingAmount: number;
}

/** A light that follows the wearer for the whole battle and goes out when they die. */
export interface ItemCarriedLight {
    /** Brightness (light emission). */
    lightAmount: number;
    radius: number;
    /** Light channel. Defaults to FireLight. */
    lightType?: LightType;
}

export interface ItemDef {
    id: string;
    name: string;
    /** Short flavour description shown in the item tooltip or character editor. */
    description?: string;
    /** Slots this item can fill (e.g. 'weapon'). Core defines how many of each exist. */
    slots: EquipmentSlotType[];
    /** Melee or ranged; required on weapon items (equipment filters group by it). */
    attackRange?: ItemAttackRange;
    /** Ability card IDs granted when this item is equipped. */
    cardsToAdd: string[];
    /**
     * Weapons only: abilities granted beside the weapon's own, such as Punch. Any number of weapons can share one:
     * the hero gets it once, after every weapon's own cards, and it never stands for the item on the bar.
     */
    secondaryCardsToAdd?: string[];
    /** Resource IDs to attach to the unit when this item is equipped. */
    resourcesToAdd?: string[];
    /** Resources to attach when this item is equipped, with the item's own max and starting amount. */
    resourceGrants?: ItemResourceGrant[];
    /**
     * Item passive: recovery charges granted to the wielder at the start of every round (e.g. +1 Light
     * Charge). Copied onto the unit at mission start, so it is serialized with the unit.
     */
    roundStartRecoveryCharges?: ItemRoundStartRecoveryCharge[];
    /**
     * Item passive: a light that follows the wearer for the whole battle and goes out when they die.
     * Spawned once at mission start (see `spawnCarriedLightsFromEquipment`); ownerless, so Devour Light never eats it.
     */
    carriedLight?: ItemCarriedLight;
    /**
     * Item passive: stat bonuses while equipped (e.g. +1 max movement), in the same bag shape as research
     * `passiveBonus`. Merged with research passives at mission start (see `computeItemPassiveBonuses`).
     */
    passiveBonus?: PassiveBonusMap;
    /** Icon filename under character_defs/items/assets (e.g. '001_rocks.svg'). */
    icon: string;
    /** If set, this is a core item that defines how many weapon/utility slots the character has. */
    slotLayout?: CoreSlotLayout;
    /** Upgrade tier within its slot line (1 = base item). Used by tier-unlock rewards. */
    tier?: number;
    /** Id of the item this one upgrades. The upgrade is offered while that item is equipped. */
    upgradesFrom?: string;
    /** Campaigns whose tier-unlock rewards may unlock this item. */
    campaignIds?: string[];
}
