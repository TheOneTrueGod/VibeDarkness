import type { AbilityModifier } from '../../../../../researchTrees/types';
import { LANTERNITE_STRIKE_ATTACKS_PER_ROUND, LANTERNITE_STRIKE_ID } from '../../../card_defs/0010_LanterniteStrike/0010Constants';

/** Lanternite Strikes a bound Lanternite (Word: Command) gets each round. */
export const BOUND_LANTERNITE_STRIKES_PER_ROUND = 2;

/**
 * Where a guarding pet stands relative to its owner, instead of wandering round them (see `petFormation.ts`).
 * - `trailingArc`: the owner's pets of this def fan out on an arc behind the way the owner last walked
 *   (`Unit.lastMoveHeading`), `distance` px from the owner, spread over `arcDegrees` (centred on straight behind).
 *   A pet within `slotTolerance` px of its slot holds still.
 */
export interface PetFollowFormation {
    kind: 'trailingArc';
    distance: number;
    arcDegrees: number;
    slotTolerance: number;
}

/** Static definition of a pet kind. Registry keyed by pet id (e.g. 'dog'). */
export interface PetDefEntry {
    id: string;
    name: string;
    /** Character ID referencing UNIT_DEFS — determines HP, speed, sprite, etc. */
    unitCharacterId: string;
    /** Radius around the owner; enemies inside cause the pet to auto-engage. */
    engageLeashRange: number;
    /** Radius around the owner; pet beyond this disengages and returns to owner. */
    returnLeashRange: number;
    /** Full ability list given to the pet unit at spawn. */
    abilityIds: string[];
    /** Ability id the pet AI auto-uses when engaging (basic attack). */
    basicAttackAbilityId: string;
    /**
     * When false, the pet never chases enemies on its own: it stays around its anchor (the point it was
     * last ordered to, or its owner while guarding) and only fights through commands, reactions and
     * ranged abilities with `aiSettings` that reach an enemy from where it stands. Default true.
     */
    autoEngage?: boolean;
    /**
     * With `autoEngage: false`: while guarding (no ordered point, so the anchor is the owner), still engage
     * enemies within `engageLeashRange` of the owner. Given an anchor point (ctx.anchorX/Y), the pet holds there
     * and does not chase. Default false.
     */
    engageWhileGuarding?: boolean;
    /** How far (px) the pet may wander from its anchor. Default 50. */
    anchorRadius?: number;
    /**
     * Abilities the pet casts in response to its owner's actions (see `game/units/petReactions.ts`).
     * Each fires only while the pet is not busy with another cast.
     */
    reactions?: readonly PetReactionDef[];
    /** Guarding pets hold a formation slot round the owner instead of wandering (see {@link PetFollowFormation}). */
    followFormation?: PetFollowFormation;
    /**
     * Modifiers this pet kind always has on its abilities (flats add), merged at spawn after the owner's, e.g. one
     * fewer Lanternite Strike per round. `maxUsesFlat` changes the pet's uses.
     */
    abilityModifiers?: Readonly<Record<string, AbilityModifier>>;
    /** False: a dead pet of this kind is gone for good (never revived by a heel; dropped from its owner). Default true. */
    revivable?: boolean;
}

/** `ownerWeaponHit`: the owner landed a hit with one of its weapon abilities; the pet casts `abilityId` at the hit unit. */
export interface PetReactionDef {
    on: 'ownerWeaponHit';
    abilityId: string;
}

const PET_DEFS: Record<string, PetDefEntry> = {
    dog: {
        id: 'dog',
        name: 'Spirit Dog',
        unitCharacterId: 'dog',
        engageLeashRange: 150,
        returnLeashRange: 300,
        // Spirit Strike (0710) answers the owner's weapon hits; Spirit Flurry (0711) follows a Sic 'em pounce.
        abilityIds: ['0701', '0702', '0710', '0711'],
        basicAttackAbilityId: '0701',
        // Guarding (the mission start, or after Guard) it follows its owner and attacks enemies near them;
        // anchored on a point it holds there instead.
        autoEngage: false,
        engageWhileGuarding: true,
        anchorRadius: 50,
        reactions: [{ on: 'ownerWeaponHit', abilityId: '0710' }],
    },
    /**
     * A short-lived illusory copy of the spirit (Displacement Strike). It hunts enemies on its own and takes
     * commands like the spirit, but has no reactions. Its real ability list (and modifiers) are copied from
     * the source spirit at spawn; `abilityIds` here is only the dog's base list.
     */
    spirit_clone: {
        id: 'spirit_clone',
        name: 'Spirit Clone',
        // The dog's body and stats with a translucent look (unit def `spirit_clone`).
        unitCharacterId: 'spirit_clone',
        // Clones roam: wide leashes, tune in playtest.
        engageLeashRange: 400,
        returnLeashRange: 700,
        abilityIds: ['0701', '0702', '0710', '0711'],
        basicAttackAbilityId: '0701',
        autoEngage: true,
        anchorRadius: 50,
    },
    /**
     * A Lanternite bound to a Light caster by Word: Command (0807). It trails behind its owner in an arc, never
     * chases, and fires Lanternite Strike at enemies in reach, twice a round. Darkness can target and kill it.
     */
    lanternite: {
        id: 'lanternite',
        name: 'Bound Lanternite',
        unitCharacterId: 'lanternite_bound',
        engageLeashRange: 200,
        returnLeashRange: 400,
        abilityIds: [LANTERNITE_STRIKE_ID],
        basicAttackAbilityId: LANTERNITE_STRIKE_ID,
        autoEngage: false,
        anchorRadius: 50,
        followFormation: { kind: 'trailingArc', distance: 55, arcDegrees: 100, slotTolerance: 14 },
        abilityModifiers: {
            [LANTERNITE_STRIKE_ID]: { maxUsesFlat: BOUND_LANTERNITE_STRIKES_PER_ROUND - LANTERNITE_STRIKE_ATTACKS_PER_ROUND },
        },
        revivable: false,
    },
};

export function getPetDef(petId: string): PetDefEntry | undefined {
    return PET_DEFS[petId];
}
