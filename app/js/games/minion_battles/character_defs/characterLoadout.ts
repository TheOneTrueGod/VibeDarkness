/**
 * The one place that turns equipment + research into a character's ability list.
 * Used by battle setup (BaseMissionDef) and by Quest Prep / Prepare Carefully.
 *
 * Phases:
 *  1. Active research (inactive weapon nodes dropped, virtual roots added).
 *  2. Core-only equipment swaps from research.
 *  3. The equipped items' cards: the core's, the weapons', then the utility items'.
 *  4. Weapon tree (trees with virtual roots) card effects: addCard, removeCard, chained replaceCard.
 *  5. Other tree (cores, training, misc) card effects, same order.
 *
 * Weapon and utility abilities are always brought to battle; core and research cards are the player's picks.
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
import { getAbility } from '../abilities/AbilityRegistry';
import type { AbilitySource } from '../abilities/abilitySources';
import { hasVirtualRootNodes } from '../../../researchTrees/types';
import { getItemDef, type ItemDef } from './items';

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
     * Weapon-item cards (their secondary ones last) plus weapon-research cards, after the same remove/replace passes
     * as `abilityIds`, kept only if they remain on the bar, then every other ability on the bar tagged `weaponSkill`
     * (e.g. the Light Core's Swing Mace). Cards that non-weapon research adds are not weapon abilities unless they
     * carry that tag.
     */
    weaponAbilityIds: string[];
    /**
     * `weaponAbilityIds` and the cards of the equipped utility items (after research removes/replaces them). Always
     * brought to battle: the player can't unselect them in prep, and they take none of the picks.
     */
    equipmentAbilityIds: string[];
    /**
     * Cards a research `replaceCard` actually replaced (they were in the pool when replaced). A card
     * replaced more than once counts once. Used to tell which replaced cards the character once owned.
     */
    replacedCardIds: string[];
    /** Which equipped weapon or utility item put each ability on the bar (see `abilities/abilitySources`). */
    abilitySources: AbilitySource[];
}

/** Stands in for the core's cards when nothing is equipped (should not happen: new characters get a core). */
const NO_CORE_ABILITY_IDS = ['0101'];
/** A hero with no weapon still has their fists. */
const UNARMED_ABILITY_IDS = ['0120'];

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

    const items = battleEquipmentIds.map(getItemDef).filter((item) => item !== undefined);
    const weaponCards = weaponCardIds(items.filter((item) => itemSlot(item) === 'weapon'));
    const utilityCards = items.filter((item) => itemSlot(item) === 'utility').flatMap((item) => item.cardsToAdd);
    const coreCards = items.length > 0
        ? items.filter((item) => itemSlot(item) === null).flatMap((item) => item.cardsToAdd)
        : NO_CORE_ABILITY_IDS;

    let abilities = [...new Set([...coreCards, ...weaponCards, ...utilityCards])];
    const replacedCardIds = new Set<string>();
    abilities = applyCardEffectsPhase(abilities, activeResearchTrees, isWeaponTree, { replacedCardIds });
    abilities = applyCardEffectsPhase(abilities, activeResearchTrees, isNonWeaponTree, { replacedCardIds });

    let weaponAbilities = applyCardEffectsPhase(weaponCards, activeResearchTrees, isWeaponTree);
    // Non-weapon research (cores, training) may remove or replace weapon cards, but the cards it adds are
    // not weapons (unless tagged, below): a Command Core card on the bar must not count as a weapon hit
    // (pet reactions, conjuring).
    weaponAbilities = applyCardEffectsPhase(weaponAbilities, activeResearchTrees, isNonWeaponTree, { addCards: false });
    const onBar = new Set(abilities);
    const weaponAbilityIds = weaponAbilities.filter((id) => onBar.has(id));
    // Read the ability itself, not `abilityHasTag`: that answers "no tags" until the registry has loaded.
    for (const id of abilities) {
        if (getAbility(id)?.tags?.includes('weaponSkill') && !weaponAbilityIds.includes(id)) weaponAbilityIds.push(id);
    }

    const utilityAbilityIds = cardsAfterResearch(utilityCards, activeResearchTrees).filter((id) => onBar.has(id));
    const equipmentAbilityIds = [...new Set([...weaponAbilityIds, ...utilityAbilityIds])];

    return {
        activeResearchTrees,
        battleEquipmentIds,
        abilityIds: abilities,
        weaponAbilityIds,
        equipmentAbilityIds,
        replacedCardIds: [...replacedCardIds],
        abilitySources: resolveAbilitySources(items, activeResearchTrees, onBar, weaponAbilityIds),
    };
}

/** Which section of the bar an item's cards go to; null for a core, whose cards are picks. */
function itemSlot(item: ItemDef): AbilitySource['slot'] | null {
    return item.slots.includes('weapon') ? 'weapon' : item.slots.includes('utility') ? 'utility' : null;
}

/** What the equipped weapons grant: each one's own cards, then the secondary cards they share, once. */
function weaponCardIds(weapons: readonly ItemDef[]): string[] {
    if (weapons.length === 0) return UNARMED_ABILITY_IDS;
    return [...new Set([
        ...weapons.flatMap((item) => item.cardsToAdd),
        ...weapons.flatMap((item) => item.secondaryCardsToAdd ?? []),
    ])];
}

/** An item's cards as research leaves them: removed or replaced, with none added. */
function cardsAfterResearch(cardIds: readonly string[], activeResearchTrees: Record<string, string[]>): string[] {
    return [isWeaponTree, isNonWeaponTree].reduce<string[]>(
        (cards, predicate) => applyCardEffectsPhase(cards, activeResearchTrees, predicate, { addCards: false }),
        [...cardIds],
    );
}

/**
 * Each weapon or utility item's own cards after research, as they are on the bar. The first item wins a shared
 * ability; weapon abilities that stand for no item are secondary cards, weapon research or weapon skills.
 */
function resolveAbilitySources(
    items: readonly ItemDef[],
    activeResearchTrees: Record<string, string[]>,
    onBar: ReadonlySet<string>,
    weaponAbilityIds: readonly string[],
): AbilitySource[] {
    const sources = new Map<string, AbilitySource>();
    for (const item of items) {
        const slot = itemSlot(item);
        if (!slot) continue;
        for (const abilityId of cardsAfterResearch(item.cardsToAdd, activeResearchTrees)) {
            if (onBar.has(abilityId) && !sources.has(abilityId)) sources.set(abilityId, { abilityId, slot, itemId: item.id });
        }
    }
    for (const abilityId of weaponAbilityIds) {
        if (!sources.has(abilityId)) sources.set(abilityId, { abilityId, slot: 'weapon', itemId: null });
    }
    return [...sources.values()];
}
