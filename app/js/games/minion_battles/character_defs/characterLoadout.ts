/**
 * The one place that turns equipment + research into a character's ability list.
 * Used by battle setup (BaseMissionDef) and by Quest Prep / Prepare Carefully.
 *
 * Phases:
 *  1. Active research (inactive weapon nodes dropped, virtual roots added).
 *  2. Core-only equipment swaps from research.
 *  3. Each equipped item's `cardsToAdd`.
 *  4. Weapon tree (trees with virtual roots) card effects: addCard, removeCard, chained replaceCard.
 *  5. Other tree (cores, training, misc) card effects, same order.
 *  6. Fallback when nothing resulted.
 *
 * Replacement maps are built per phase so a later tree can never overwrite an earlier
 * tree's replacement for the same `fromCardId`.
 */
import { getActiveResearchNodeLevels, getActiveResearchTrees } from '../../../researchTrees/activeResearch';
import {
    applyCardReplacements,
    getCardReplacementsFromResearch,
    getDirectCardsFromResearch,
    getRemovedCardsFromResearch,
    mergeBattleEquipmentIdsFromResearch,
    type TreePredicate,
} from '../../../researchTrees/evaluator';
import { hasVirtualRootNodes } from '../../../researchTrees/types';
import { getItemDef, type EquipmentSlotType } from './items';

/**
 * Active research for every player (see `getActiveResearchTrees`). Idempotent: applying it to
 * already-active research changes nothing. Players with equipment but no stored research still
 * get their virtual weapon root. Players only present in `researchByPlayer` use empty equipment.
 */
export function activeResearchByPlayer(
    equipmentByPlayer: Record<string, readonly string[]> | undefined,
    researchByPlayer: Record<string, Record<string, string[]>> | undefined,
): Record<string, Record<string, string[]>> {
    const out: Record<string, Record<string, string[]>> = {};
    const ids = new Set([
        ...Object.keys(equipmentByPlayer ?? {}),
        ...Object.keys(researchByPlayer ?? {}),
    ]);
    for (const pid of ids) {
        out[pid] = getActiveResearchTrees(researchByPlayer?.[pid] ?? {}, equipmentByPlayer?.[pid] ?? []);
    }
    return out;
}

/** Node-level counterpart of `activeResearchByPlayer`. */
export function activeResearchNodeLevelsByPlayer(
    equipmentByPlayer: Record<string, readonly string[]> | undefined,
    levelsByPlayer: Record<string, Record<string, Record<string, number>>> | undefined,
): Record<string, Record<string, Record<string, number>>> {
    const out: Record<string, Record<string, Record<string, number>>> = {};
    for (const [pid, levels] of Object.entries(levelsByPlayer ?? {})) {
        out[pid] = getActiveResearchNodeLevels(levels, equipmentByPlayer?.[pid] ?? []);
    }
    return out;
}

export interface CharacterLoadout {
    activeResearchTrees: Record<string, string[]>;
    battleEquipmentIds: string[];
    abilityIds: string[];
    /**
     * Weapon-item cards plus weapon-research cards, after the same remove/replace passes as `abilityIds`, kept
     * only if they remain on the bar. Cards that non-weapon research adds are never weapon abilities.
     */
    weaponAbilityIds: string[];
    /**
     * Cards of the equipped weapon and utility items (after research removes/replaces them). Always brought
     * to battle: the player can't unselect them in prep. Core cards are not included; those are picks.
     */
    equipmentAbilityIds: string[];
    /**
     * Cards a research `replaceCard` actually replaced (they were in the pool when replaced). A card
     * replaced more than once counts once. Used to tell which replaced cards the character once owned.
     */
    replacedCardIds: string[];
}

const FALLBACK_ABILITY_IDS = ['0101', '0120'];

const isWeaponTree: TreePredicate = (tree) => hasVirtualRootNodes(tree);
const isNonWeaponTree: TreePredicate = (tree) => !hasVirtualRootNodes(tree);

function applyCardEffectsPhase(
    abilities: string[],
    activeResearchTrees: Record<string, string[]>,
    predicate: TreePredicate,
    opts: { addCards?: boolean; replacedCardIds?: Set<string> } = {},
): string[] {
    let out = [...abilities];
    if (opts.addCards !== false) {
        for (const cardId of getDirectCardsFromResearch(activeResearchTrees, predicate)) {
            if (!out.includes(cardId)) out.push(cardId);
        }
    }
    const removed = getRemovedCardsFromResearch(activeResearchTrees, predicate);
    if (removed.size > 0) out = out.filter((id) => !removed.has(id));
    const replacements = getCardReplacementsFromResearch(activeResearchTrees, predicate);
    if (replacements.size > 0) {
        if (opts.replacedCardIds) {
            for (const id of out) {
                if (replacements.has(id)) opts.replacedCardIds.add(id);
            }
        }
        out = applyCardReplacements(out, replacements);
    }
    return out;
}

export function resolveCharacterLoadout(
    equipment: readonly string[],
    researchTrees: Record<string, string[]> | undefined,
): CharacterLoadout {
    const activeResearchTrees = getActiveResearchTrees(researchTrees ?? {}, equipment);
    const battleEquipmentIds = mergeBattleEquipmentIdsFromResearch(
        [...equipment],
        activeResearchTrees,
    ).equipmentIds;

    let abilities: string[] = [];
    for (const itemId of battleEquipmentIds) {
        const item = getItemDef(itemId);
        if (!item) continue;
        for (const cardId of item.cardsToAdd) {
            if (!abilities.includes(cardId)) abilities.push(cardId);
        }
    }
    // Fallback if no equipment (should not happen if new characters get a core).
    if (abilities.length === 0) abilities.push(...FALLBACK_ABILITY_IDS);

    const replacedCardIds = new Set<string>();
    abilities = applyCardEffectsPhase(abilities, activeResearchTrees, isWeaponTree, { replacedCardIds });
    abilities = applyCardEffectsPhase(abilities, activeResearchTrees, isNonWeaponTree, { replacedCardIds });

    if (abilities.length === 0) abilities.push(...FALLBACK_ABILITY_IDS);

    let weaponAbilities = itemSeedAbilityIds(battleEquipmentIds, ['weapon']);
    weaponAbilities = applyCardEffectsPhase(weaponAbilities, activeResearchTrees, isWeaponTree);
    // Non-weapon research (cores, training) may remove or replace weapon cards, but the cards it adds are
    // not weapons: a Command Core card on the bar must not count as a weapon hit (pet reactions, conjuring).
    weaponAbilities = applyCardEffectsPhase(weaponAbilities, activeResearchTrees, isNonWeaponTree, { addCards: false });
    const onBar = new Set(abilities);
    const weaponAbilityIds = weaponAbilities.filter((id) => onBar.has(id));

    let equipmentAbilities = itemSeedAbilityIds(battleEquipmentIds, ['weapon', 'utility']);
    for (const predicate of [isWeaponTree, isNonWeaponTree]) {
        equipmentAbilities = applyCardEffectsPhase(equipmentAbilities, activeResearchTrees, predicate, { addCards: false });
    }
    const equipmentAbilityIds = equipmentAbilities.filter((id) => onBar.has(id));

    return {
        activeResearchTrees,
        battleEquipmentIds,
        abilityIds: abilities,
        weaponAbilityIds,
        equipmentAbilityIds,
        replacedCardIds: [...replacedCardIds],
    };
}

/** Cards granted by the equipped items that fit any of `slots`. */
function itemSeedAbilityIds(equipmentIds: readonly string[], slots: readonly EquipmentSlotType[]): string[] {
    const seeds: string[] = [];
    for (const itemId of equipmentIds) {
        const item = getItemDef(itemId);
        if (!item?.slots.some((slot) => slots.includes(slot))) continue;
        for (const cardId of item.cardsToAdd) {
            if (!seeds.includes(cardId)) seeds.push(cardId);
        }
    }
    return seeds;
}
