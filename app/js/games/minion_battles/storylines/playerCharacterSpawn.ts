/**
 * playerCharacterSpawn — builds one player character unit (loadout, passives, hunger, ability runtime,
 * resources, Reflex, senses, carried lights, pets) and adds it to the battle.
 *
 * Shared building block: mission start (`BaseMissionDef.initializeGameState`, once per player) and an admin
 * joining a battle in progress (`game/admin`, through {@link buildAdminJoinSpawnInput}) both call
 * {@link spawnPlayerCharacterUnit}. Callers decide WHERE (spawn point) and which inputs apply (prep picks,
 * quest buffs, Hunger); this module only builds and adds.
 *
 * Determinism: statement order, `allocateObjectId` sequence and RNG use match the mission-start body this
 * was extracted from, so initial states (and their fingerprints) are byte-identical to before.
 */

import { equipStartingConjuredWeapons } from '../game/conjuredWeapons/runtime';
import type { GameEngine } from '../game/GameEngine';
import type { EventBus } from '../game/EventBus';
import type { Unit } from '../game/units/Unit';
import type { SpawnSource } from '../game/types';
import type { AdminCharacterSnapshot, WorldPoint } from '../game/admin/adminCommandTypes';
import { getCharacterMaxHunger, hungerFromDelta } from '../character_defs/characterHunger';
import { applyFightStartHunger } from '../character_defs/hungerHealth';
import { createPlayerUnit } from '../game/units/index';
import { attachReflexIfKnown } from '../resources/Reflex';
import { playerKnowsReactions, type PlayerKnowledgeSource } from '../game/reactions/playerKnowledge';
import { getItemDef } from '../character_defs/items';
import type { ItemRoundStartRecoveryCharge } from '../character_defs/items/types';
import { spawnCarriedLightsFromEquipment } from '../game/lightSources/carriedLight';
import {
    activeResearchByPlayer,
    activeResearchNodeLevelsByPlayer,
    resolveCharacterLoadout,
} from '../character_defs/characterLoadout';
import type { CharacterLoadout } from '../character_defs/characterLoadout';
import { getDefaultHp, PLAYER_CHARACTER_ID } from '../game/units/unit_defs/unitDef';
import {
    applyPassiveBonusToBase,
    computePassiveBonuses,
    computePassiveBonusesFromMaps,
    DEFAULT_PASSIVE_MULT,
    getOutgoingDamageMultiplier,
} from '../../../researchTrees/passiveBonuses';
import type { TemporaryBuff } from './temporaryBuffs';
import { compileStatBags, mergePassiveBonuses } from '../../../darknessStrength/compile';
import { computeItemPassiveBonuses } from '../character_defs/items/itemPassiveBonuses';
import {
    applyChargedRocksEquipmentToAbilityRuntime,
    applyStickSwordResearchToAbilityRuntime,
    applyAbilityResearchModifiersToRuntime,
    initializeAbilityRuntimeForUnit,
} from '../abilities/abilityUses';
import {
    computeAbilityModifiersFromResearch,
    getPetsFromResearch,
    getPetAbilitiesFromResearch,
    getMissionStartResourcesFromResearch,
    getResourceMaxIncreasesFromResearch,
    getSenseGrantsFromResearch,
    getKeywordsFromResearch,
} from '../../../researchTrees/evaluator';
import type { CharacterKeywordId } from '../research/characterKeywords';
import { expandAttachedAbilityIds, filterSelectableQuestPrepAbilityIds, withGrantedAbilities } from './questPrepLoadout';
import { getAbility } from '../abilities/AbilityRegistry';
import { PassiveStatKey } from '../../../researchTrees/types';
import { getPetDef } from '../game/units/pet_defs/petDef';
import { spawnPetForOwner } from '../game/units/petSpawn';
import { AbilityGroupId, formatGroupId } from '../card_defs/AbilityGroupId';
import { getAbilityTagsForId } from '../abilities/Ability';
import { getActiveFrameLockModifiers } from '../balance/activeFrameLockTuning';
import { mergeAbilityModifierInto } from '../../../researchTrees/abilityModifierMerge';
import { expandAbilityIdsForResearchModifiers } from '../abilities/abilityModifierHelpers';
import { Ammo } from '../resources/Ammo';
import { Movement } from '../resources/Movement';
import { createResourceFromId } from '../resources/createResourceFromId';

/** Gun abilities that require an ammo resource at mission start (not melee swords). */
const AMMO_ABILITIES = new Set(['0203', '0204', '0205']);

/**
 * Attaches the resources the equipped items bring: `resourcesToAdd` as bare resources, and `resourceGrants`
 * with the item's own max and starting amount (so the core decides how big e.g. the Water bar is).
 * A resource the unit already has is left alone.
 */
export function attachResourcesFromEquipment(equippedIds: string[], unit: Unit, eventBus: EventBus): void {
    for (const itemId of equippedIds) {
        const def = getItemDef(itemId);
        for (const rid of def?.resourcesToAdd ?? []) {
            if (unit.getResource(rid)) continue;
            // Every serializable resource id has a factory, so new resource-granting items need no edit here.
            const resource = createResourceFromId(rid);
            if (resource) unit.attachResource(resource, eventBus);
        }
        for (const grant of def?.resourceGrants ?? []) {
            if (unit.getResource(grant.resourceId)) continue;
            const resource = createResourceFromId(grant.resourceId);
            if (!resource) continue;
            resource.max = grant.max;
            resource.current = Math.min(grant.max, grant.startingAmount);
            unit.attachResource(resource, eventBus);
        }
    }
}

/** Item passives: round-start recovery charges from every equipped item (stored on the unit, so serialized). */
export function collectRoundStartRecoveryCharges(equippedIds: string[]): ItemRoundStartRecoveryCharge[] {
    const out: ItemRoundStartRecoveryCharge[] = [];
    for (const itemId of equippedIds) {
        for (const charge of getItemDef(itemId)?.roundStartRecoveryCharges ?? []) {
            out.push({ ...charge });
        }
    }
    return out;
}

/** Gives a unit carrying a gun ability its Ammo resource (players at spawn, mission-start enemies). */
export function attachAmmoIfNeeded(engine: GameEngine, unit: Unit): void {
    const needsAmmo = unit.abilities.some((abilityId) => AMMO_ABILITIES.has(abilityId));
    if (!needsAmmo) return;
    if (unit.getResource('ammo')) return;
    unit.attachResource(new Ammo(), engine.eventBus);
}

/**
 * Locks, on each of the unit's ability slots with `abilityModes.ownedCardModes`, every listed mode whose
 * ability the character never owned (neither in the loadout nor a card research replaced). Shared by the
 * battle spawn and the tiny-battle harness.
 */
export function applyLockedAbilityModes(
    unit: Unit,
    loadout: Pick<CharacterLoadout, 'abilityIds' | 'replacedCardIds'>,
): void {
    const owned = new Set<string>([...loadout.abilityIds, ...loadout.replacedCardIds]);
    const locked: Record<string, string[]> = {};
    for (const abilityId of unit.abilities) {
        const modes = getAbility(abilityId)?.abilityModes;
        if (!modes?.ownedCardModes) continue;
        const lockedModes = modes.ownedCardModes.filter((mode) => {
            const modeAbilityId = modes.modeAbilityIds?.[mode];
            return !!modeAbilityId && !owned.has(modeAbilityId);
        });
        if (lockedModes.length > 0) locked[abilityId] = lockedModes;
    }
    unit.lockedAbilityModes = locked;
}

/**
 * Research resource effects on a freshly spawned player unit, after its resources are attached:
 * `increaseResourceMax` first, then `grantMissionStartResource` (so a start grant can fill the new room).
 * Neither attaches a resource the unit lacks. Shared by the battle spawn and the tiny-battle harness.
 */
export function applyResearchResourceEffects(
    unit: Unit,
    researchTrees: Record<string, string[]> | undefined,
): void {
    for (const [resourceId, amount] of getResourceMaxIncreasesFromResearch(researchTrees)) {
        const resource = unit.getResource(resourceId);
        if (resource) resource.max = Math.max(0, resource.max + amount);
    }
    for (const [resourceId, amount] of getMissionStartResourcesFromResearch(researchTrees)) {
        unit.getResource(resourceId)?.add(amount);
    }
}

/** Research `grantSense` effects become instance sense grants on the unit (serialized with it). */
function applySenseGrantsFromResearch(
    unit: Unit,
    researchTrees: Record<string, string[]> | undefined,
): void {
    for (const grant of getSenseGrantsFromResearch(researchTrees)) {
        unit.addSenseGrant(grant);
    }
}

/** Everything about one player character that {@link spawnPlayerCharacterUnit} builds from. */
export interface PlayerCharacterSpawnInput {
    playerId: string;
    name: string;
    portraitId?: string;
    /** Equipped item ids (campaign equipment or the mission's equipment for this player). */
    equippedItemIds: string[];
    /** ACTIVE research (see `activeResearchByPlayer`): inactive weapon trees dropped, virtual roots added. */
    activeResearchTrees?: Record<string, string[]>;
    /** ACTIVE multi-level research counts (see `activeResearchNodeLevelsByPlayer`). */
    activeResearchNodeLevels?: Record<string, Record<string, number>>;
    /** Quest Prep / Prepare Carefully primary picks, already mapped through research replacements. */
    prepPrimaries?: string[];
    /** Net signed campaign Hunger change (normally <= 0). Absent = 0. */
    hungerDelta?: number;
    /** Fraction of max Hunger the character starts with. Absent = full. */
    hungerStartFraction?: number;
    /** Quest-run stat buffs (`temporaryBuffs.ts`). */
    temporaryBuffs?: TemporaryBuff[];
    /** Whether this player knows Reactions in this battle (gives the unit Reflex). */
    knowsReactions: boolean;
}

/**
 * Builds a player character from `input`, places it at `at`, adds it to the battle (with its carried lights
 * and research pets) and returns it with its research keywords. Character keywords are NOT applied here:
 * the caller applies them (`applyCharacterKeywordsAtMissionStart`) once every unit it spawns is placed.
 */
export function spawnPlayerCharacterUnit(
    engine: GameEngine,
    input: PlayerCharacterSpawnInput,
    at: WorldPoint,
    spawnSource: SpawnSource,
): { unit: Unit; keywords: CharacterKeywordId[] } {
    const research = input.activeResearchTrees;
    const researchLevels = input.activeResearchNodeLevels;
    // Abilities come only from equipment + research (see resolveCharacterLoadout).
    const loadout = resolveCharacterLoadout(input.equippedItemIds, research);
    const equippedIds = [...loadout.battleEquipmentIds];
    const abilities = [...loadout.abilityIds];

    // Quest Prep / mission Prepare Carefully: selected primaries (+ free attached companions).
    // Pass the pre-prep accessible pool so attachments like Imbued Mace only expand when
    // research (or equipment) actually granted them.
    const accessibleBeforePrep = [...abilities];
    const prepPrimaries = input.prepPrimaries;
    if (prepPrimaries) {
        // Equipment abilities are always granted, whatever was picked; a pick the character no longer has
        // access to (its item was swapped out) is dropped.
        const granted = filterSelectableQuestPrepAbilityIds(accessibleBeforePrep).filter((id) =>
            loadout.equipmentAbilityIds.includes(id),
        );
        const usable = prepPrimaries.filter((id) => accessibleBeforePrep.includes(id));
        const picks = withGrantedAbilities(usable.length > 0 ? usable : ['0101', '0120'], granted);
        abilities.length = 0;
        abilities.push(...expandAttachedAbilityIds(picks, accessibleBeforePrep));
    }

    const spawnX = at.x;
    const spawnY = at.y;

    const getResearchNodes = (treeId: string) => research?.[treeId] ?? [];
    const researchPassives = computePassiveBonuses(research, researchLevels);
    // Player-targeted DarknessStrength bags (starters are enemy-only; hook for future packs).
    const dsPlayerBag = compileStatBags(engine.activeDarknessStrengths, {
        characterId: PLAYER_CHARACTER_ID,
    }).player;
    // Equipped items' passives (e.g. Earth Core's +1 movement) stack with research.
    const itemPassives = computeItemPassiveBonuses(equippedIds);
    const buffPassives = computePassiveBonusesFromMaps(
        (input.temporaryBuffs ?? []).map((buff) => buff.passiveBonus),
    );
    const passiveBonuses =
        mergePassiveBonuses(
            mergePassiveBonuses(mergePassiveBonuses(researchPassives, itemPassives), buffPassives),
            dsPlayerBag,
        )
        ?? researchPassives;
    const baseHp = getDefaultHp(PLAYER_CHARACTER_ID);
    const maxHp = applyPassiveBonusToBase(baseHp, passiveBonuses.maxHealth);
    const damageMultiplier = getOutgoingDamageMultiplier(passiveBonuses);
    const combatSettings =
        damageMultiplier !== DEFAULT_PASSIVE_MULT
            ? { damageModifier: { flatAmt: 0, multiplier: damageMultiplier } }
            : undefined;
    const weaponAbilityIds = loadout.weaponAbilityIds.filter((id) => abilities.includes(id));
    const unit = createPlayerUnit(
        {
            x: spawnX,
            y: spawnY,
            teamId: 'player',
            ownerId: input.playerId,
            name: input.name,
            abilities,
            portraitId: input.portraitId ?? 'warrior',
            hp: maxHp,
            maxHp,
            combatSettings,
            passiveBonuses,
            roundStartRecoveryCharges: collectRoundStartRecoveryCharges(equippedIds),
        },
        engine.eventBus,
        engine,
    );
    unit.weaponAbilityIds = weaponAbilityIds;
    unit.abilitySources = loadout.abilitySources.filter((source) => abilities.includes(source.abilityId));
    unit.equippedItemIds = [...loadout.battleEquipmentIds];
    applyLockedAbilityModes(unit, loadout);
    const maxHunger = getCharacterMaxHunger(research, researchLevels);
    applyFightStartHunger(
        unit,
        hungerFromDelta(maxHunger, input.hungerDelta ?? 0, input.hungerStartFraction),
        maxHunger,
    );
    unit.abilityModifiers = computeAbilityModifiersFromResearch(
        research,
        getAbilityTagsForId,
        expandAbilityIdsForResearchModifiers(unit.abilities),
        researchLevels,
    );
    if (engine.battleRules?.activeFrameLock) {
        // Rule-scoped balance rows (balance/activeFrameLockTuning.ts), merged like research.
        for (const abilityId of expandAbilityIdsForResearchModifiers(unit.abilities)) {
            for (const modifier of getActiveFrameLockModifiers(abilityId, getAbilityTagsForId(abilityId))) {
                const entry = unit.abilityModifiers[abilityId] ?? {};
                mergeAbilityModifierInto(entry, modifier);
                unit.abilityModifiers[abilityId] = entry;
            }
        }
    }
    initializeAbilityRuntimeForUnit(unit);
    applyAbilityResearchModifiersToRuntime(unit, unit.abilityModifiers);
    applyChargedRocksEquipmentToAbilityRuntime(unit);
    applyStickSwordResearchToAbilityRuntime(unit, getResearchNodes);
    equipStartingConjuredWeapons(unit);
    attachAmmoIfNeeded(engine, unit);
    attachResourcesFromEquipment(equippedIds, unit, engine.eventBus);
    attachReflexIfKnown(unit, engine.eventBus, input.knowsReactions);
    applyResearchResourceEffects(unit, research);
    applySenseGrantsFromResearch(unit, research);
    for (const resource of unit.resources) {
        resource.primeDisplayContext?.(unit, engine);
    }
    unit.attachResource(new Movement(), engine.eventBus);
    engine.addUnit(unit, spawnSource);
    spawnCarriedLightsFromEquipment(engine, unit, equippedIds);
    const keywords = getKeywordsFromResearch(research);

    // Spawn pets granted by research alongside this player unit.
    const petAbilitiesById = getPetAbilitiesFromResearch(research);
    const dogBiteAbilityId = `${formatGroupId(AbilityGroupId.Command)}01`;
    for (const petId of getPetsFromResearch(research)) {
        const petDef = getPetDef(petId);
        if (!petDef) continue;
        const grantedAbilities = petAbilitiesById.get(petId) ?? [];
        const abilityIds = [...petDef.abilityIds];
        for (const id of grantedAbilities) {
            if (!abilityIds.includes(id)) abilityIds.push(id);
        }
        const petBaseHp = getDefaultHp(petDef.unitCharacterId);
        const petMaxHp = applyPassiveBonusToBase(
            petBaseHp,
            passiveBonuses[PassiveStatKey.PetMaxHealth],
        );
        const biteDamageFlat = passiveBonuses[PassiveStatKey.Ability0701Damage]?.add ?? 0;
        spawnPetForOwner(engine, unit, {
            petDefId: petId,
            at: { x: spawnX + 40, y: spawnY },
            abilityIds,
            maxHp: petMaxHp,
            abilityModifiers: biteDamageFlat > 0 ? { [dogBiteAbilityId]: { damageFlat: biteDamageFlat } } : undefined,
            spawnSource,
        });
    }

    return { unit, keywords };
}

/**
 * Spawn input for an admin joining a battle in progress with one of their campaign characters
 * (`AdminCommand` `joinCharacter`). Research is filtered to ACTIVE research for that one player (as mission
 * start does), Reactions come from the snapshot's knowledge keys (or knowledge the engine already holds for
 * the issuer). No prep picks, no quest buffs, no Hunger change: the character joins with its full campaign
 * loadout at full Hunger.
 */
export function buildAdminJoinSpawnInput(
    snapshot: AdminCharacterSnapshot,
    issuerPlayerId: string,
    engine: PlayerKnowledgeSource,
): PlayerCharacterSpawnInput {
    const equippedItemIds = [...snapshot.equippedItemIds];
    const equipmentMap = { [issuerPlayerId]: equippedItemIds };
    const activeResearchTrees = activeResearchByPlayer(equipmentMap, {
        [issuerPlayerId]: snapshot.researchTrees ?? {},
    })[issuerPlayerId];
    const activeResearchNodeLevels = snapshot.researchNodeLevels
        ? activeResearchNodeLevelsByPlayer(equipmentMap, {
              [issuerPlayerId]: snapshot.researchNodeLevels,
          })[issuerPlayerId]
        : undefined;
    const knowsReactions =
        playerKnowsReactions(
            { playerKnowledgeKeysByPlayer: { [issuerPlayerId]: snapshot.knowledgeKeys ?? [] } },
            issuerPlayerId,
        ) || playerKnowsReactions(engine, issuerPlayerId);
    return {
        playerId: issuerPlayerId,
        name: snapshot.name,
        portraitId: snapshot.portraitId,
        equippedItemIds,
        activeResearchTrees,
        activeResearchNodeLevels,
        knowsReactions,
    };
}
