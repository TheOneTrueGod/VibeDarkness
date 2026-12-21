export type { CampaignResourceKey } from '../types';
import type { CampaignResourceKey } from '../types';
import type { SenseGrant } from '../games/minion_battles/game/visibility/senses';
import type { CharacterKeywordId } from '../games/minion_battles/research/characterKeywords';

export type CampaignResourceCost = Partial<Record<CampaignResourceKey, number>>;

export type Requirement =
    | { type: 'accountKnowledge'; key: string }
    | { type: 'campaignResourceMin'; resource: CampaignResourceKey; min: number }
    | { type: 'characterHasEquippedItem'; itemId: string }
    | { type: 'characterHasCore' }
    | { type: 'characterHasTrait'; trait: string }
    | { type: 'anyResearched'; treeId: string; nodeIds: string[] }
    | { type: 'notResearched'; treeId: string; nodeId: string }
    /** Only grantable as a quest/mission reward — not purchasable on Upgrades. */
    | { type: 'missionReward' };

export const MISSION_REWARD_REQUIREMENT: Requirement = { type: 'missionReward' };

/** Player-facing label for `{ type: 'missionReward' }`. */
export const MISSION_REWARD_REQUIREMENT_LABEL = 'Mission reward';

/** `canResearchNode` missing key when a node is mission-reward-only. */
export const MISSION_REWARD_MISSING = 'mission_reward';

/** `canResearchNode` missing key when a node is disabled for non-admins. */
export const DISABLED_RESEARCH_MISSING = 'disabled_node';

export type ResearchEffect =
    /**
     * CORE-ONLY: swaps an equipped core item (e.g. BasicCore → EarthCore) when the node is researched.
     * Research never grants or swaps weapons; weapon trees change abilities via `replaceCard` / `addCard`.
     */
    | { type: 'replaceEquippedItem'; fromItemId: string; toItemId: string }
    | { type: 'replaceCard'; fromCardId: string; toCardId: string }
    | { type: 'addCard'; cardId: string }
    | { type: 'removeCard'; cardId: string }
    | { type: 'grantPet'; petId: string }
    /** Grant an extra ability id to a pet kind at mission start (merged into spawn ability list). */
    | { type: 'grantPetAbility'; petId: string; abilityId: string }
    /**
     * Adds `amount` to a battle resource the unit already has at mission start. It never attaches the
     * resource: a unit without it (no item `resourcesToAdd`, no ability that costs it) gets nothing.
     */
    | { type: 'grantMissionStartResource'; resourceId: string; amount: number }
    /**
     * Raises the max of a battle resource the unit already has at mission start (applied before
     * `grantMissionStartResource`, so a matching start grant fills the new room). Never attaches it.
     */
    | { type: 'increaseResourceMax'; resourceId: string; amount: number }
    /**
     * Adds a sense grant (darkvision, tremorsense, ...) to the player unit at mission start
     * (`Unit.addSenseGrant`). Merge rules live in `game/visibility/senses.ts`.
     */
    | { type: 'grantSense'; grant: SenseGrant }
    /**
     * Gives the character a keyword (`games/minion_battles/research/characterKeywords.ts`): a named trait
     * with a reminder card and mission-start behaviour (e.g. Lanternite Affinity's nest).
     */
    | { type: 'grantKeyword'; keyword: CharacterKeywordId };

/**
 * Specifies which abilities a modifier targets.
 * tag: applies to all abilities in the unit's deck that carry that tag (string to avoid circular imports — use AbilityTag values).
 */
export type AbilitySpecification =
    | { type: 'abilityId'; abilityId: string }
    | { type: 'tag'; tag: string }
    /**
     * Every ability a node of `treeId` modifies (`modifiesAbility.to`) when that node's display `tier` is in
     * [`minTier` (default 0), `maxTier`]. Resolved from the tree definitions alone, so it does not need the
     * unit's abilities. Weapons with `maxTier: 1` is each weapon's basic ability (its virtual root).
     * Resolve with `resolveSpecifiedAbilityIds` (`abilitySpecification.ts`).
     */
    | { type: 'researchTreeTier'; treeId: string; maxTier: number; minTier?: number }
    /**
     * `abilityId` and every ability research swaps it for (`replaceCard` chains from it, followed through
     * every tree), e.g. Punch and Double / Strong / Sneaky / Charging Punch. Resolved from the tree
     * definitions alone (`abilitySpecification.ts`).
     */
    | { type: 'abilityLine'; abilityId: string };

/** Aggregated per-ability modifier passed to ability logic at runtime. */
export interface AbilityModifier {
    damageFlat?: number;
    maxUsesFlat?: number;
    /** Uses restored at the start of each round (capped at max uses), on top of the ability's own recoveries. */
    roundRecoveryFlat?: number;
    /** Flat bonus added to explosion/AOE damage (e.g. throw_charged_rock splash). */
    explosionDamageFlat?: number;
    /** Multiplier applied to the ability's lingering duration (e.g. Gravity Locus field). Merged by product. */
    durationMult?: number;
    /** Multiplier applied to the ability's reach / cone outer radius. Merged by product. */
    rangeMult?: number;
    /**
     * Multiplier applied to the ability's area (so its radii and widths grow by the square root). Merged by
     * product. Read with `getAreaRadiusScale` (`abilities/abilityModifierHelpers.ts`).
     */
    areaMult?: number;
    /**
     * Multiplier on an aimed shape's extent along the aim (a rectangle's length). The shape decides where it
     * grows (e.g. Gravity Locus's Push field keeps its back edge and grows forward). Merged by product.
     * Read with `getLengthScale` (`abilities/abilityModifierScales.ts`).
     */
    lengthMult?: number;
    /**
     * Multiplier on a shape's extent across the aim (a rectangle's width). Round shapes have no aim, so their
     * radius takes this one. Merged by product. Read with `getWidthScale` (`abilities/abilityModifierScales.ts`).
     */
    widthMult?: number;
    /**
     * Extra repeats of the ability's repeated element (dash strikes, thorns, pulses...). Each ability decides
     * how its timeline absorbs them (e.g. Spirit Flurry keeps its total time, Fling Thorns runs longer).
     */
    repeatCountFlat?: number;
    /**
     * Extra pets a pet command also goes to (`PetAbilitySource.pack`, the `{Pack N}` keyword). Additive merge.
     * Read with `getPackCount` (`abilities/abilityModifierScales.ts`).
     */
    packCountFlat?: number;
    /**
     * Extra tiles on each side of a tile-based area (3x3 -> 5x5 per +1). Additive merge. Read with
     * `getTileAreaHalfWidth` (`abilities/abilityModifierScales.ts`).
     */
    tileAreaRadiusFlat?: number;
    /** Knockback tier granted or raised on this ability (take max when merging). */
    knockbackTier?: number;
    /** Tags to add to this ability for this unit (e.g. 'Entombed'). String to avoid circular imports — use AbilityTag values. */
    addTags?: readonly string[];
    /**
     * Max casts per Combo Cancel chain (research-granted, e.g. Rapid Throw). On a research node's
     * `abilityResearchModifiers` it is `{Combo N}` per rank instead: the evaluator scales it to N * level + 1.
     */
    comboMax?: number;
    /** Combo with no chain limit; wins over `comboMax`. */
    comboUnlimited?: boolean;
    /**
     * Flat bonus added to resources this ability grants (e.g. Gather Light). `abilityEvents` `grantResource`
     * effects add it automatically.
     */
    resourceGainFlat?: number;
    /** Flat bonus added to this ability's primary resource cost. */
    resourceCostFlat?: number;
    /**
     * Extra targets a strike can hit (`numTargets` on its hitbox). Additive merge.
     * Read with `getMaxTargets` (`abilities/abilityModifierScales.ts`).
     */
    maxTargetsFlat?: number;
    /**
     * Flat bonus to the shield value the ability grants (a Constant Shield's floor). Additive merge.
     * Read with `getShieldValue` (`abilities/abilityModifierScales.ts`).
     */
    shieldFlat?: number;
    /**
     * Extra hits a hit-limited shield from the ability absorbs before it breaks. Additive merge.
     * Read with `getShieldMaxHits` (`abilities/abilityModifierScales.ts`).
     */
    shieldHitsFlat?: number;
    /**
     * Extra fires for each of this ability's capped event rules (`maxTriggers` conditions), e.g. a shield's
     * "first block" refund paying out on more blocks. Additive merge; uncapped rules are unaffected.
     */
    triggerCapFlat?: number;
}

/** Goes on a research node — specifies which ability to target and what to change. */
export interface AbilityResearchModifier extends AbilityModifier {
    abilitySpecification: AbilitySpecification;
}

/**
 * Passive research stat keys.
 * Ability-specific flat damage uses `ability_<abilityId>_damage`
 * (e.g. Ability0701Damage = 'ability_0701_damage' for Dog Bite).
 */
export enum PassiveStatKey {
    MaxHealth = 'maxHealth',
    /** Maximum Hunger a campaign character can store. */
    MaxHunger = 'maxHunger',
    AllDamage = 'all_damage',
    /** Attack stat: each point adds `ATTACK_DAMAGE_MULT_PER_POINT` (10%) to all damage dealt. */
    Attack = 'attack',
    EarthDamage = 'earth_damage',
    PetMaxHealth = 'pet_maxHealth',
    Ability0701Damage = 'ability_0701_damage',
    MaxMovementPoints = 'maxMovementPoints',
    MovementRegenPerRound = 'movementRegenPerRound',
    /** Flat HP healed at each round start (`Unit.getHealthRegenPerRound`). */
    HealthRegenPerRound = 'healthRegenPerRound',
    /**
     * Share of HP damage a player unit banks as injury (`game/units/injury.ts`). `add` is in percentage
     * points (-5 turns 30% into 25%); `mult` scales the result.
     */
    InjuryPct = 'injuryPct',
    /** Presence (add > 0) unlocks Light's tile-based per-round recovery. */
    LightRegenEnabled = 'lightRegenEnabled',
    /** Gravity per round added to the Gravity resource's floor (far-from-enemies) rate. */
    GravityMinPerRound = 'gravityMinPerRound',
    /** Gravity per round added to the Gravity resource's closest-graze (max) rates, unit and projectile. */
    GravityMaxPerRound = 'gravityMaxPerRound',
    /** Darkness upgrade: flat max health added to enemy slimes (`enemy_unit_<characterId>_<stat>`). */
    EnemyUnitSlimeMaxHealthBonus = 'enemy_unit_slime_max_health_bonus',
    /** Darkness upgrade: extra wedge projectiles fired by enemy slimes. */
    EnemyUnitSlimeExtraProjectiles = 'enemy_unit_slime_extra_projectiles',
}

/** Damage dealt multiplier added per point of the Attack stat (+10% per point). */
export const ATTACK_DAMAGE_MULT_PER_POINT = 0.1;

/** Per-stat add/mult contribution from a passive node (totals at max level). */
export interface PassiveBonusEntry {
    add?: number;
    mult?: number;
}

/** Map of passive stat → add/mult granted at full node levels. */
export type PassiveBonusMap = Partial<Record<PassiveStatKey, PassiveBonusEntry>>;

/**
 * Aggregated passive bonuses for a character (computed at mission start / Stat Bonuses tab).
 * `add` values are summed across nodes; `mult` is `1 + sum(nodeMult - 1)` across nodes.
 */
export type PassiveBonuses = Partial<Record<PassiveStatKey, { add: number; mult: number }>>;

/** Per-tree map of nodeId → purchased level for multi-level (passive) nodes. */
export type ResearchNodeLevels = Record<string, Record<string, number>>;

/** How a character obtained a research node (or one of its levels). */
export enum ResearchSource {
    Purchased = 'Purchased',
    Admin = 'Admin',
    QuestReward = 'QuestReward',
}

/** Per-tree map of nodeId → source of each owned level (index 0 = level 1). */
export type ResearchNodeSources = Record<string, Record<string, ResearchSource[]>>;

export interface ResearchNodeDef {
    id: string;
    title: string;
    description: string;
    flavorText?: string;
    /** One-line plain summary (e.g. hover text for Darkness Upgrade reward cards). */
    summary?: string;
    /** Stable ordering used for deterministic application. Lower applies first. */
    order: number;
    /** Display tier shown in the research tree view (1 = base, 2 = first upgrade, etc.). */
    tier?: number;
    /**
     * Rank of each level of a multi-level node (index 0 = level 1), for core trees whose ranks
     * gate on tree level. Later levels reuse the last entry. Omit to use `tier` for every level;
     * when set, `tier` should equal the first entry (it is what the UI sorts and badges by).
     */
    levelTiers?: readonly number[];
    /**
     * When true, this node is work-in-progress: hidden from research selection UI and
     * excluded from available-node / mission-reward discovery.
     */
    draft?: boolean;
    /**
     * When true, hidden from non-admins (Upgrades graph/grid and discovery).
     * Admins still see the node and can grant it.
     */
    disabled?: boolean;
    /** Extra tags for this node, added to its tree's tags (see {@link ResearchTag}). */
    tags?: ResearchTag[];
    /**
     * Draw this node with another tree's colour and icon (e.g. a core-specific Training node in its
     * core's chrome). The node still lives in, and is stored under, its own tree.
     */
    chromeTreeId?: string;
    /**
     * Free "virtual" root of a weapon: counts as researched automatically while any of these
     * items is equipped, and is never persisted. Nodes that depend on it (through `prereqNodeIds`
     * or a same-tree `anyResearched` requirement) are only active while it is.
     * Read the ids through {@link getVirtualRootItemIds}.
     */
    virtualRootFor?: string | readonly string[];
    /** Graph position. Ignored (and may be omitted) when the tree uses `layout: 'rows'`. */
    position?: { x: number; y: number };
    prereqNodeIds: string[];
    exclusiveWithNodeIds: string[];
    requirements: Requirement[];
    cost: CampaignResourceCost;
    /**
     * When true, each purchase costs `cost` multiplied by the target level (currentLevel + 1).
     * E.g. base `{ metal: 5 }` at level 0 → 5 metal; level 1 → 10 metal for the next rank.
     */
    purchaseCostMultipliesByTargetLevel?: boolean;
    effects: ResearchEffect[];
    /** Ability parameter modifications granted by this node. Merged additively across all researched nodes. */
    abilityResearchModifiers?: AbilityResearchModifier[];
    /**
     * Optional hint when a node changes an ability in a way the effects do not describe
     * (no `replaceCard`, `addCard`, or `abilityResearchModifiers`). The hover preview
     * derives grants, replacements, and stat diffs on its own; this pair is only the
     * fallback card. Same id both sides means "this ability changes", not a new card.
     * Virtual roots grant the bound item's `cardsToAdd` as Unlocks; do not treat this pair
     * as a rewrite.
     */
    modifiesAbility?: { from: string; to: string };
    /**
     * Max purchasable levels for this node. Omit or `1` = binary unlock.
     * Passive nodes with `passiveBonus` typically set this &gt; 1.
     */
    levels?: number;
    /**
     * Max passive bonuses granted at full `levels`. Contribution scales with current level:
     * `floor(add * L / Max)` and `(mult - 1) * L / Max`.
     */
    passiveBonus?: PassiveBonusMap;
    /**
     * Extra resources granted at the end of a victorious mission while this node is active
     * (darkness upgrades). Scaled per level for levelled nodes.
     */
    bonusRewards?: Partial<Record<CampaignResourceKey, number>>;
}

/** Tags of a node: its tree's tags plus any it declares itself. */
export function getResearchNodeTags(
    tree: Pick<ResearchTreeDef, 'tags'>,
    node: Pick<ResearchNodeDef, 'tags'>,
): ResearchTag[] {
    return [...new Set([...(tree.tags ?? []), ...(node.tags ?? [])])];
}

/** True when the node is WIP and must not appear in research selection / discovery. */
export function isDraftResearchNode(node: Pick<ResearchNodeDef, 'draft'>): boolean {
    return node.draft === true;
}

/** True when the node is admin-only (hidden from players). */
export function isDisabledResearchNode(node: Pick<ResearchNodeDef, 'disabled'>): boolean {
    return node.disabled === true;
}

/** A node from another tree shown inside this tree's panel. Purchasing stores it under fromTreeId. */
export interface CrossTreeNodeRef {
    fromTreeId: string;
    nodeId: string;
    position: { x: number; y: number };
}

/**
 * Category tags used to target research (e.g. campsite reward slots).
 * - `weapon`: weapon upgrades (Throw Rock, Swing Mace, Raise Shield and everything in their trees)
 * - `stat`: stat upgrades (the Training tree)
 * - `core`: trees tied to a core item (Light, Earth, Command, Gravity, Blood Mage)
 * - `equipment`: trees whose nodes are bound to equipment (the Weapons tree); listed after all other trees in the Upgrades sidebar
 * - `restSpot`: offered only at rest spots that allow it (an opt-in tag, see {@link OPT_IN_RESEARCH_TAGS})
 */
export type ResearchTag = 'weapon' | 'stat' | 'core' | 'equipment' | 'restSpot';

/**
 * Tags that keep a node out of every filter reward slot except those that name the tag, as their `tag` or
 * in `allowTags`. A `restSpot` node (e.g. Bright Reserves) is offered by the rest spots that allow it, and
 * by nothing else that draws from its tree.
 */
export const OPT_IN_RESEARCH_TAGS: readonly ResearchTag[] = ['restSpot'];

/** True when a slot asking for `slotTag` and `allowTags` may offer a node with these tags. */
export function researchTagsAllowedBySlot(
    nodeTags: readonly ResearchTag[],
    slotTag: ResearchTag | undefined,
    allowTags: readonly ResearchTag[] | undefined,
): boolean {
    return nodeTags.every(
        (tag) => !OPT_IN_RESEARCH_TAGS.includes(tag) || tag === slotTag || (allowTags?.includes(tag) ?? false),
    );
}

/** Item ids that make this node a virtual root (empty for ordinary nodes). */
export function getVirtualRootItemIds(node: Pick<ResearchNodeDef, 'virtualRootFor'>): readonly string[] {
    const ids = node.virtualRootFor;
    if (ids == null) return [];
    return typeof ids === 'string' ? [ids] : ids;
}

/** True when the node is a free virtual root (see `ResearchNodeDef.virtualRootFor`). */
export function isVirtualRootNode(node: Pick<ResearchNodeDef, 'virtualRootFor'>): boolean {
    return getVirtualRootItemIds(node).length > 0;
}

/** True when the tree holds equipment-bound virtual roots (the Weapons tree). */
export function hasVirtualRootNodes(tree: Pick<ResearchTreeDef, 'nodes'>): boolean {
    return tree.nodes.some(isVirtualRootNode);
}

/** Sidebar group a research tree is listed under in the Upgrades tab. */
export type ResearchTreeCategory = 'training' | 'cores' | 'weapons' | 'darkness';

/** Upgrades-tab sidebar groups, in display order. */
export const RESEARCH_TREE_CATEGORIES: ReadonlyArray<{ id: ResearchTreeCategory; label: string }> = [
    { id: 'training', label: 'Training' },
    { id: 'cores', label: 'Cores' },
    { id: 'weapons', label: 'Weapons' },
    { id: 'darkness', label: 'Darkness Upgrades' },
];

/** Category a tree is grouped under; trees without one (e.g. test fixtures) count as cores. */
export function getResearchTreeCategory(tree: Pick<ResearchTreeDef, 'category'>): ResearchTreeCategory {
    return tree.category ?? 'cores';
}

export interface ResearchTreeDef {
    id: string;
    title: string;
    /** Sidebar group in the Upgrades tab (see {@link RESEARCH_TREE_CATEGORIES}). Defaults to `'cores'`. */
    category?: ResearchTreeCategory;
    /**
     * Theme id (`games/minion_battles/themes/abilityThemes.ts`, e.g. `'earth'`, `'armory'`). Primary is
     * the border; an explicit secondary / font give the card and pill fill / text. See
     * `resolveResearchTreeChrome`.
     */
    theme: string;
    /** Small icon shown on this tree's cards and sidebar row. */
    icon: string;
    /**
     * CSS colour of a circle drawn behind {@link icon} wherever it shows (cards, chips, sidebar).
     * Set it when the icon would otherwise blend into the tree's card fill.
     */
    iconBackdrop?: string;
    /** Tree-level requirements to show/allow (unless it has any node researched). */
    accessRequirements: Requirement[];
    /** Tags inherited by every node in this tree (see {@link ResearchTag}). */
    tags?: ResearchTag[];
    /**
     * Abilities this tree owns without needing an access item (e.g. Training owns Punch). Used to
     * show and sort trees by the player's abilities; see `collectResearchTreeAbilityIds`.
     */
    ownedAbilityIds?: string[];
    nodes: ResearchNodeDef[];
    /**
     * How the Upgrades tree view places nodes. `'graph'` (default) uses each node's `position`;
     * `'rows'` gives every virtual root its own row with its upgrades stretching to the right
     * (see `researchTreeLayout.ts`).
     */
    layout?: 'graph' | 'rows';
    /** Nodes owned by other trees that are also displayed in this tree's panel. */
    crossTreeNodeRefs?: CrossTreeNodeRef[];
}

