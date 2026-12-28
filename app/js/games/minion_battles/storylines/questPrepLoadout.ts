/**
 * Prep ability loadout helpers (Quest Prep + regular mission Prepare Carefully):
 * accessible pool, primary slots, secondary/attached companions.
 */

import { abilityHasTag } from '../abilities/Ability';
import { getAbility } from '../abilities/AbilityRegistry';
import type { AbilitySource } from '../abilities/abilitySources';
import { resolveCharacterLoadout } from '../character_defs/characterLoadout';
import { applyCardReplacements, getCardReplacementsFromResearch } from '../../../researchTrees/evaluator';

/**
 * Slots the player fills by choice during Quest Prep / mission ability selection. Weapon and item abilities
 * (`CharacterLoadout.equipmentAbilityIds`) come on top: always brought, never removable, only reorderable.
 */
export const PREP_ABILITY_SLOT_COUNT = 5;

/**
 * Ability IDs the Campaign Character currently has access to via equipment + research
 * (same pipeline as battle deck construction before prep filtering).
 */
export function buildAccessibleAbilityIds(
    equipment: readonly string[],
    researchTrees: Record<string, string[]> | undefined,
): string[] {
    return resolveCharacterLoadout(equipment, researchTrees).abilityIds;
}

/** What a character can bring, split for prep. All lists hold primaries only, except `accessibleIds`. */
export interface PrepAbilityPool {
    /** Everything equipment + research gives, companions included. */
    accessibleIds: string[];
    /** Every primary: equipment abilities plus the ones the player chooses between. */
    selectableIds: string[];
    /** Equipment primaries: always brought. */
    grantedIds: string[];
    /** Primaries competing for the {@link PREP_ABILITY_SLOT_COUNT} configurable slots. */
    configurableIds: string[];
    /** Which equipped item gives each ability: what puts it with the weapons or the items on the bar. */
    abilitySources: AbilitySource[];
}

export function buildPrepAbilityPool(
    equipment: readonly string[],
    researchTrees: Record<string, string[]> | undefined,
): PrepAbilityPool {
    const { abilityIds, equipmentAbilityIds, abilitySources } = resolveCharacterLoadout(equipment, researchTrees);
    const selectableIds = filterSelectableQuestPrepAbilityIds(abilityIds);
    return {
        accessibleIds: abilityIds,
        selectableIds,
        grantedIds: selectableIds.filter((id) => equipmentAbilityIds.includes(id)),
        configurableIds: selectableIds.filter((id) => !equipmentAbilityIds.includes(id)),
        abilitySources,
    };
}

/** Picks with every granted ability present and at most {@link PREP_ABILITY_SLOT_COUNT} others; order kept. */
export function withGrantedAbilities(picks: readonly string[], grantedIds: readonly string[]): string[] {
    const out: string[] = [];
    let configurable = 0;
    for (const id of new Set(picks)) {
        if (!grantedIds.includes(id) && ++configurable > PREP_ABILITY_SLOT_COUNT) continue;
        out.push(id);
    }
    // A missing one goes right before the next granted one that is there: a hero's first weapon lands ahead of Punch.
    grantedIds.forEach((id, i) => {
        if (out.includes(id)) return;
        const nextThere = grantedIds.slice(i + 1).find((later) => out.includes(later));
        out.splice(nextThere === undefined ? out.length : out.indexOf(nextThere), 0, id);
    });
    return out;
}

/**
 * Saved prep picks mapped through the research card replacements (an old pick of a replaced card
 * becomes its replacement) and de-duplicated, so a stale loadout never brings both cards.
 * `activeResearchTrees` should be active research (see `resolveCharacterLoadout`).
 */
export function mapPrepPicksThroughReplacements(
    picks: readonly string[],
    activeResearchTrees: Record<string, string[]> | undefined,
): string[] {
    const replacements = getCardReplacementsFromResearch(activeResearchTrees);
    if (replacements.size === 0) return [...new Set(picks)];
    return applyCardReplacements([...picks], replacements);
}

/**
 * Attachments declared on an ability (free companions that do not occupy a prep slot).
 */
export function getAttachedAbilityIds(abilityId: string): readonly string[] {
    const ability = getAbility(abilityId);
    return ability?.attachedAbilityIds ?? [];
}

/** True when the ability is tagged `secondary` (granted by another ability; not a prep pick). */
export function isSecondaryAbility(abilityId: string): boolean {
    return abilityHasTag(abilityId, 'secondary');
}

/** True when `abilityId` is listed as an attachment of some other accessible primary. */
export function isAttachedOnlyAbility(
    abilityId: string,
    accessibleAbilityIds: readonly string[],
): boolean {
    for (const primaryId of accessibleAbilityIds) {
        if (primaryId === abilityId) continue;
        if (getAttachedAbilityIds(primaryId).includes(abilityId)) return true;
    }
    return false;
}

/**
 * Center-pane pool: accessible abilities minus secondaries and attachment-only companions.
 */
export function filterSelectableQuestPrepAbilityIds(
    accessibleAbilityIds: readonly string[],
): string[] {
    return accessibleAbilityIds.filter(
        (id) => !isSecondaryAbility(id) && !isAttachedOnlyAbility(id, accessibleAbilityIds),
    );
}

/**
 * Expand primary slot picks to include free attached companions (deduped, primaries first).
 *
 * When `accessibleAbilityIds` is provided, companions are only added if they appear in that
 * pool (e.g. Imbued Mace after Light Imbuement research). Omit it to expand every attachment.
 */
export function expandAttachedAbilityIds(
    primaryIds: readonly string[],
    accessibleAbilityIds?: readonly string[],
): string[] {
    const out: string[] = [];
    for (const id of primaryIds) {
        if (!out.includes(id)) out.push(id);
        const primaryAbility = getAbility(id);
        const nestedFallbackId = primaryAbility?.keywords?.nestedCard?.fallbackAbilityId;
        const modeSwapIds = Object.values(primaryAbility?.abilityModes?.modeAbilityIds ?? {});
        for (const attached of getAttachedAbilityIds(id)) {
            // In battle the nested-card parent already occupies that bar slot via fallback swap.
            if (nestedFallbackId && attached === nestedFallbackId) continue;
            // Mode-swap abilities share the parent's bar slot (toggle button) - no slot of their own.
            if (modeSwapIds.includes(attached)) continue;
            if (accessibleAbilityIds && !accessibleAbilityIds.includes(attached)) continue;
            if (!out.includes(attached)) out.push(attached);
        }
    }
    return out;
}

/** Add a primary to the next open slot; no-op if full or already selected. */
export function addQuestPrepAbility(
    selectedPrimaryIds: readonly string[],
    abilityId: string,
    grantedIds: readonly string[] = [],
): string[] {
    if (selectedPrimaryIds.includes(abilityId)) return [...selectedPrimaryIds];
    if (isQuestPrepSlotsFull(selectedPrimaryIds, grantedIds)) {
        return [...selectedPrimaryIds];
    }
    return [...selectedPrimaryIds, abilityId];
}

/**
 * Put `abilityId` into slot `slotIndex`: an occupied slot swaps its primary out for it, an empty
 * slot (index past the last pick) fills the next open slot. Already-selected ids are unchanged, and
 * a slot holding a granted (equipment) ability can't be swapped out.
 */
export function placeQuestPrepAbilityAt(
    selectedPrimaryIds: readonly string[],
    slotIndex: number,
    abilityId: string,
    grantedIds: readonly string[] = [],
): string[] {
    if (selectedPrimaryIds.includes(abilityId) || slotIndex < 0) return [...selectedPrimaryIds];
    if (slotIndex < selectedPrimaryIds.length) {
        if (grantedIds.includes(selectedPrimaryIds[slotIndex]!)) return [...selectedPrimaryIds];
        const next = [...selectedPrimaryIds];
        next[slotIndex] = abilityId;
        return next;
    }
    return addQuestPrepAbility(selectedPrimaryIds, abilityId, grantedIds);
}

/** Remove a primary (and its attached companions leave with it). Granted abilities stay. */
export function removeQuestPrepAbility(
    selectedPrimaryIds: readonly string[],
    abilityId: string,
    grantedIds: readonly string[] = [],
): string[] {
    if (grantedIds.includes(abilityId)) return [...selectedPrimaryIds];
    return selectedPrimaryIds.filter((id) => id !== abilityId);
}

/**
 * Move the primary at `fromIndex` into the gap `insertIndex` (0 = before the first card,
 * `length` = after the last). Out-of-range or no-op moves return an unchanged copy.
 */
export function moveQuestPrepAbility(
    selectedPrimaryIds: readonly string[],
    fromIndex: number,
    insertIndex: number,
): string[] {
    const next = [...selectedPrimaryIds];
    if (fromIndex < 0 || fromIndex >= next.length) return next;
    if (insertIndex < 0 || insertIndex > next.length) return next;
    const [moved] = next.splice(fromIndex, 1);
    next.splice(insertIndex > fromIndex ? insertIndex - 1 : insertIndex, 0, moved!);
    return next;
}

/**
 * Read-only (under/at cap) loadouts always hold every selectable primary, but keep the player's
 * chosen order: requested ids that are still selectable first, then any missing ones appended.
 */
export function readOnlyPrepSelection(
    requestedIds: readonly string[],
    selectableIds: readonly string[],
): string[] {
    const kept = requestedIds.filter((id, i) => selectableIds.includes(id) && requestedIds.indexOf(id) === i);
    return [...kept, ...selectableIds.filter((id) => !kept.includes(id))];
}

/** Whether every configurable slot is filled (granted abilities don't count). */
export function isQuestPrepSlotsFull(
    selectedPrimaryIds: readonly string[],
    grantedIds: readonly string[] = [],
): boolean {
    return selectedPrimaryIds.filter((id) => !grantedIds.includes(id)).length >= PREP_ABILITY_SLOT_COUNT;
}

/** Selection UI only when there are more configurable abilities than slots for them. */
export function needsMissionAbilitySelection(configurableCount: number): boolean {
    return configurableCount > PREP_ABILITY_SLOT_COUNT;
}

/** Mission Prepare Carefully: all primaries auto-brought; picker hidden; unselect disabled. */
export function isMissionPrepReadOnly(configurableCount: number): boolean {
    return configurableCount <= PREP_ABILITY_SLOT_COUNT;
}

/**
 * Ready gate for mission ability loadout.
 * At/under cap: all selectable primaries must be selected (auto).
 * Over cap: every granted ability plus PREP_ABILITY_SLOT_COUNT others required.
 */
export function isMissionPrepAbilityReady(
    selectedPrimaryIds: readonly string[],
    selectableIds: readonly string[],
    grantedIds: readonly string[] = [],
): boolean {
    if (isMissionPrepReadOnly(selectableIds.length - grantedIds.length)) {
        if (selectedPrimaryIds.length !== selectableIds.length) return false;
        return selectableIds.every((id) => selectedPrimaryIds.includes(id));
    }
    return (
        grantedIds.every((id) => selectedPrimaryIds.includes(id))
        && isQuestPrepSlotsFull(selectedPrimaryIds, grantedIds)
    );
}

/**
 * Initial prep selection (Quest Prep + mission Prepare Carefully):
 * under/at cap → all selectable, in the remembered order (new ones appended);
 * over cap with remembered picks → remembered ids that are still selectable (up to slot count);
 * over cap with no previous loadout → first {@link PREP_ABILITY_SLOT_COUNT} selectable.
 * Granted (equipment) abilities are always in.
 */
export function resolveInitialMissionSelection(
    selectableIds: readonly string[],
    rememberedIds: readonly string[],
    grantedIds: readonly string[] = [],
): string[] {
    const remembered = rememberedIds.filter((id) => selectableIds.includes(id));
    if (isMissionPrepReadOnly(selectableIds.length - grantedIds.length)) {
        return remembered.length > 0
            ? readOnlyPrepSelection(withGrantedAbilities(remembered, grantedIds), selectableIds)
            : [...selectableIds];
    }
    return withGrantedAbilities(remembered.length > 0 ? remembered : selectableIds, grantedIds);
}

/**
 * The character's default loadout (`lastMissionAbilityIds`) after the player picks or reorders
 * prep slots, or null when the stored default already matches (nothing to save). Order is kept, since reordering alone changes the default.
 */
export function defaultLoadoutAfterPrepChange(
    storedDefault: readonly string[],
    selectedPrimaryIds: readonly string[],
): string[] | null {
    const next = [...selectedPrimaryIds];
    if (next.length === 0) return null;
    if (next.length === storedDefault.length && next.every((id, i) => storedDefault[i] === id)) {
        return null;
    }
    return next;
}

/** Copy of research trees with `nodeId` present on `treeId` (idempotent). */
export function researchTreesWithGrantedNode(
    trees: Record<string, string[]> | undefined,
    treeId: string,
    nodeId: string,
): Record<string, string[]> {
    const next: Record<string, string[]> = { ...(trees ?? {}) };
    const existing = next[treeId] ?? [];
    if (!existing.includes(nodeId)) {
        next[treeId] = [...existing, nodeId];
    }
    return next;
}

/**
 * Add abilities that became selectable (research grant, newly equipped item) to the prep loadout.
 * A pick that is no longer selectable (its item was replaced) hands its slot to the first new
 * ability, so an upgraded weapon keeps its place; remaining new abilities fill empty slots.
 * Does not backfill abilities the player already skipped when they built the loadout.
 * Granted (equipment) abilities go in first and are always included.
 */
export function fillEmptyPrepSlotsWithNewAbilities(
    selectedPrimaryIds: readonly string[],
    previousSelectableIds: readonly string[],
    nextSelectableIds: readonly string[],
    grantedIds: readonly string[] = [],
): string[] {
    const nextSet = new Set(nextSelectableIds);
    const previousSet = new Set(previousSelectableIds);
    const isNew = (id: string) => !previousSet.has(id) && !selectedPrimaryIds.includes(id);
    const incoming = [
        ...grantedIds.filter((id) => !selectedPrimaryIds.includes(id)),
        ...nextSelectableIds.filter((id) => isNew(id) && !grantedIds.includes(id)),
    ];
    const filled: string[] = [];
    for (const id of selectedPrimaryIds) {
        if (nextSet.has(id)) filled.push(id);
        else if (incoming.length > 0) filled.push(incoming.shift()!);
    }
    return withGrantedAbilities([...filled, ...incoming.filter((id) => !grantedIds.includes(id))], grantedIds);
}

/** Equipment after equipping `itemId` and removing `replaceItemIds` (mirrors backend `CharacterManager::equipItem`). */
export function equipmentWithEquippedItem(
    equipment: readonly string[],
    itemId: string,
    replaceItemIds: readonly string[] = [],
): string[] {
    const kept = equipment.filter((id) => !replaceItemIds.includes(id));
    return kept.includes(itemId) ? kept : [...kept, itemId];
}

/** What a story choice changes on the character, for re-deriving the prep loadout. */
export type StoryChoiceLoadoutChange = {
    equipItem?: { itemId: string; replaceItemIds?: readonly string[] };
    researchGrant?: { treeId: string; nodeId: string };
};

export type PrepLoadoutAfterStoryChoiceParams = StoryChoiceLoadoutChange & {
    selectedPrimaryIds: readonly string[];
    equipment: readonly string[];
    researchTrees: Record<string, string[]> | undefined;
};

/**
 * Prep loadout after a story choice equips an item and/or grants research: newly accessible
 * primaries are added (replacing abilities of an unequipped item in place).
 */
export function prepLoadoutAfterStoryChoice(params: PrepLoadoutAfterStoryChoiceParams): string[] {
    const previous = buildPrepAbilityPool(params.equipment, params.researchTrees);
    const nextEquipment = params.equipItem
        ? equipmentWithEquippedItem(params.equipment, params.equipItem.itemId, params.equipItem.replaceItemIds)
        : params.equipment;
    const nextResearchTrees = params.researchGrant
        ? researchTreesWithGrantedNode(params.researchTrees, params.researchGrant.treeId, params.researchGrant.nodeId)
        : params.researchTrees;
    const next = buildPrepAbilityPool(nextEquipment, nextResearchTrees);
    const selected =
        params.selectedPrimaryIds.length > 0
            ? params.selectedPrimaryIds
            : resolveInitialMissionSelection(previous.selectableIds, [], previous.grantedIds);
    return fillEmptyPrepSlotsWithNewAbilities(
        selected,
        previous.selectableIds,
        next.selectableIds,
        next.grantedIds,
    );
}

export type PrepLoadoutAfterResearchGrantParams = {
    selectedPrimaryIds: readonly string[];
    equipment: readonly string[];
    researchTrees: Record<string, string[]> | undefined;
    treeId: string;
    nodeId: string;
};

/**
 * Prep loadout after granting one research node: auto-fill empty slots with newly
 * granted primaries (same behaviour as Prepare Carefully under the slot cap).
 */
export function prepLoadoutAfterResearchGrant(
    params: PrepLoadoutAfterResearchGrantParams,
): string[] {
    return prepLoadoutAfterStoryChoice({
        selectedPrimaryIds: params.selectedPrimaryIds,
        equipment: params.equipment,
        researchTrees: params.researchTrees,
        researchGrant: { treeId: params.treeId, nodeId: params.nodeId },
    });
}

export type CurrentPrepLoadoutParams = {
    playerId: string;
    characterId: string | undefined;
    missionPrepLoadoutsByPlayer?: Record<string, string[]>;
    questPrepLoadoutsByPlayer?: Record<string, string[]>;
    questAbilityLoadoutsByCharacterId?: Record<string, string[]>;
};

/** Frozen Quest Prep loadout if present; otherwise Prepare Carefully picks. */
export function currentPrepLoadoutForPlayer(params: CurrentPrepLoadoutParams): string[] {
    const quest =
        params.questPrepLoadoutsByPlayer?.[params.playerId]
        ?? (params.characterId ? params.questAbilityLoadoutsByCharacterId?.[params.characterId] : undefined);
    if (quest && quest.length > 0) {
        return [...quest];
    }
    const mission = params.missionPrepLoadoutsByPlayer?.[params.playerId];
    return mission && mission.length > 0 ? [...mission] : [];
}

function sameIdList(a: readonly string[], b: readonly string[]): boolean {
    return a.length === b.length && a.every((id, i) => id === b[i]);
}

/**
 * Loadout to persist with a research-granting story/quest choice, or `undefined`
 * when empty slots do not change.
 */
export function prepLoadoutPrimaryIdsForResearchGrant(
    params: CurrentPrepLoadoutParams & Omit<PrepLoadoutAfterResearchGrantParams, 'selectedPrimaryIds'>,
): string[] | undefined {
    return prepLoadoutPrimaryIdsForStoryChoice({
        ...params,
        researchGrant: { treeId: params.treeId, nodeId: params.nodeId },
    });
}

/**
 * Loadout to persist with a story choice that equips an item and/or grants research, or
 * `undefined` when the choice changes nothing (no change described, or same slots).
 */
export function prepLoadoutPrimaryIdsForStoryChoice(
    params: CurrentPrepLoadoutParams & Omit<PrepLoadoutAfterStoryChoiceParams, 'selectedPrimaryIds'>,
): string[] | undefined {
    if (!params.equipItem && !params.researchGrant) return undefined;
    const selected = currentPrepLoadoutForPlayer(params);
    const next = prepLoadoutAfterStoryChoice({
        selectedPrimaryIds: selected,
        equipment: params.equipment,
        researchTrees: params.researchTrees,
        equipItem: params.equipItem,
        researchGrant: params.researchGrant,
    });
    if (next.length === 0 || sameIdList(next, selected)) {
        return undefined;
    }
    return next;
}
