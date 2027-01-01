/**
 * One entry point for putting a pet on the field for an owner: the mission-start spirit animal and any pet
 * spawned mid-battle (e.g. Displacement Strike's spirit clones) go through `spawnPetForOwner`.
 */
import type { AbilityModifier } from '../../../../researchTrees/types';
import { mergeAbilityModifierInto } from '../../../../researchTrees/abilityModifierMerge';
import { applyAbilityResearchModifiersToRuntime, initializeAbilityRuntimeForUnit } from '../../abilities/abilityUses';
import { peekPetState } from './components/petComponent';
import type { SpawnSource } from '../types';
import type { EphemeralExpiryPolicy, Unit } from './Unit';
import type { SpawnDefinition } from './spawning/spawnDefinition';
import type { UnitTag } from './unitTag';
import { getPetDef } from './pet_defs/petDef';
import { getDefaultHp } from './unit_defs/unitDef';
import { applyPassiveBonusToBase } from '../../../../researchTrees/passiveBonuses';
import { PassiveStatKey } from '../../../../researchTrees/types';
import { inheritOwnerAbilityModifiers, inheritOwnerAttack } from './petHelpers';

/** Default pet AI ranges (melee pets). */
const DEFAULT_PET_AI_SETTINGS = { maxRange: 50 };

export interface SpawnPetOptions {
    /** Pet def id (`PET_DEFS`), e.g. 'dog' or 'spirit_clone'. Sets the character, name and pet AI tuning. */
    petDefId: string;
    /** World position to spawn at. */
    at: { x: number; y: number };
    /** Full ability list of the pet (usually the def's list plus research grants, or a copy of another pet's). */
    abilityIds: readonly string[];
    maxHp: number;
    /**
     * Extra modifiers merged on top (flats add, see `mergeAbilityModifierInto`), after the owner's are
     * inherited, e.g. a passive's bite damage, or every modifier of the pet being copied.
     */
    abilityModifiers?: Readonly<Record<string, AbilityModifier>>;
    /**
     * Inherit the owner's research modifiers for the pet's abilities (`inheritOwnerAbilityModifiers`).
     * Default true. Pass false when `abilityModifiers` is a full copy of another pet's (already inherited),
     * so the owner's research is not counted twice.
     */
    inheritOwnerModifiers?: boolean;
    unitTags?: UnitTag[];
    /** Absolute gameTime after which the pet despawns (ephemeral pets). */
    ephemeralDespawnAtGameTime?: number | null;
    /** What happens at `ephemeralDespawnAtGameTime` (e.g. `'finishCast'` for clones; see `ephemeralExpiry.ts`). */
    ephemeralExpiryPolicy?: EphemeralExpiryPolicy;
    spawnSource: SpawnSource;
}

export interface PetSpawnEngine {
    spawnUnit(def: SpawnDefinition, spawnSource?: SpawnSource): Unit[];
}

/**
 * Spawn a pet of `owner` at `at`: pet AI hooked to the owner, owner's modifiers and Attack inherited, extra modifiers
 * applied, hp set and ability runtime initialized. Returns the pet, or undefined when the def is unknown or
 * placement failed.
 */
export function spawnPetForOwner(engine: PetSpawnEngine, owner: Unit, options: SpawnPetOptions): Unit | undefined {
    const petDef = getPetDef(options.petDefId);
    if (!petDef) return undefined;
    const [pet] = engine.spawnUnit(
        {
            characterId: petDef.unitCharacterId,
            name: petDef.name,
            teamId: owner.teamId,
            abilities: [...options.abilityIds],
            unitAITreeId: 'pet',
            aiSettings: { ...DEFAULT_PET_AI_SETTINGS },
            placement: { kind: 'fixedWorld', x: options.at.x, y: options.at.y },
            aiHookup: { kind: 'pet', ownerUnitId: owner.id, defId: petDef.id },
            hp: options.maxHp,
            ...(options.unitTags ? { unitTags: [...options.unitTags] } : {}),
            ...(options.ephemeralDespawnAtGameTime != null
                ? { ephemeralDespawnAtGameTime: options.ephemeralDespawnAtGameTime }
                : {}),
            ...(options.ephemeralExpiryPolicy ? { ephemeralExpiryPolicy: options.ephemeralExpiryPolicy } : {}),
        },
        options.spawnSource,
    );
    if (!pet) return undefined;
    // Research on the pet's abilities (e.g. Thorn Volley, Frenzied Flurry) lives on the owner.
    if (options.inheritOwnerModifiers !== false) inheritOwnerAbilityModifiers(pet, owner);
    // The owner's Attack (Mighty, Core Training) scales every pet's damage. Always from the owner, never a copy.
    inheritOwnerAttack(pet, owner);
    // The pet kind's own modifiers (e.g. fewer strikes a round), then the caller's. A full copy of another pet's
    // modifiers (`inheritOwnerModifiers: false`) already carries the kind's.
    if (petDef.abilityModifiers && options.inheritOwnerModifiers !== false) mergePetModifiers(pet, petDef.abilityModifiers);
    if (options.abilityModifiers) mergePetModifiers(pet, options.abilityModifiers);
    pet.maxHp = options.maxHp;
    pet.hp = options.maxHp;
    initializeAbilityRuntimeForUnit(pet);
    applyAbilityResearchModifiersToRuntime(pet, pet.abilityModifiers);
    return pet;
}

/**
 * Max health of a pet kind for this owner: `baseHp` (default: its unit's own), raised by the owner's pet health bonus.
 */
export function petMaxHpForOwner(owner: Unit, petDefId: string, baseHp?: number): number {
    const def = getPetDef(petDefId);
    const base = baseHp ?? (def ? getDefaultHp(def.unitCharacterId) : 1);
    return applyPassiveBonusToBase(base, owner.passiveBonuses?.[PassiveStatKey.PetMaxHealth]);
}

/** What to summon: a pet kind with its standard abilities. */
export interface PetSummonSpec {
    petDefId: string;
    /** Health it arrives with (max and current), before the owner's pet health bonus. Default: its unit's own. */
    maxHp?: number;
}

/**
 * Summon a standard pet of its kind: the def's own abilities, and health from {@link petMaxHpForOwner}. Used by
 * summoning abilities (Word: Command) and mission-start keywords, so both bring the same pet.
 */
export function summonPetForOwner(
    engine: PetSpawnEngine,
    owner: Unit,
    spec: PetSummonSpec,
    at: { x: number; y: number },
    spawnSource: SpawnSource,
): Unit | undefined {
    const def = getPetDef(spec.petDefId);
    if (!def) return undefined;
    return spawnPetForOwner(engine, owner, {
        petDefId: def.id,
        at,
        abilityIds: def.abilityIds,
        maxHp: petMaxHpForOwner(owner, def.id, spec.maxHp),
        spawnSource,
    });
}

function mergePetModifiers(pet: Unit, modifiers: Readonly<Record<string, AbilityModifier>>): void {
    const merged: Record<string, AbilityModifier> = { ...pet.abilityModifiers };
    for (const [abilityId, modifier] of Object.entries(modifiers)) {
        const entry: AbilityModifier = { ...(merged[abilityId] ?? {}) };
        mergeAbilityModifierInto(entry, modifier);
        merged[abilityId] = entry;
    }
    pet.abilityModifiers = merged;
}

/** Living pets of `petDefId` that `owner` has on the field. */
export function countLivingPetsOfDef(owner: Unit, units: readonly Unit[], petDefId: string): number {
    return units.filter((u) => {
        if (!u.isAlive()) return false;
        const state = peekPetState(u);
        return state?.ownerUnitId === owner.id && state.defId === petDefId;
    }).length;
}
