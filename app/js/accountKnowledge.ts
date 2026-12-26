/**
 * Account knowledge keys: player-level unlocks stored on `AccountState.knowledge` (granted by
 * mission rewards or an admin). Every key the game checks belongs in this registry so admin
 * tools can list it with a readable name.
 */

/** Knowledge of Equipment Slot: Utility 1 — the first utility slot exists only with it. */
export const KNOWLEDGE_EQUIPMENT_SLOT_UTILITY_1 = 'EquipmentSlotUtility1';

/**
 * Knowledge of equipment slot customization: core — without it the core slot is shown locked and
 * core items are left out of equipment menus.
 */
export const KNOWLEDGE_EQUIPMENT_SLOT_CUSTOMIZATION_CORE = 'EquipmentSlotCustomizationCore';

/**
 * Knowledge of System: Upgrades — without it (and not an admin) a player has no Upgrades tab in the
 * Characters menu and no "Edit Character" on the Prepare screen.
 */
export const KNOWLEDGE_SYSTEM_UPGRADES = 'SystemUpgrades';

/**
 * Knowledge of System: Equipment — without it (and not an admin) the Prepare screen's equipment drawer is
 * hidden and equipment cannot be swapped. Granted by finishing Chapter 1 (the alpha wolf mission); migration
 * M0010 grants it to existing accounts that already have.
 */
export const KNOWLEDGE_SYSTEM_EQUIPMENT = 'SystemEquipment';

/**
 * Knowledge of Resource: Population — without it the population campaign resource is left out of the
 * player-facing resource rows (admin tools still list it). See `isCampaignResourceVisible`.
 */
export const KNOWLEDGE_RESOURCE_POPULATION = 'ResourcePopulation';

/**
 * Knowledge of Resource: Attunement (formerly stored as `Crystals`). Reserved for gating the attunement campaign
 * resource in player-facing rows; the resource table does not use it yet. See `CAMPAIGN_RESOURCE_DEFS`.
 */
export const KNOWLEDGE_RESOURCE_ATTUNEMENT = 'ResourceAttunement';

/**
 * Knowledge of Resource: Food — without it the Hunger resource is left out of player-facing rows and
 * the victory screen skips the Hunger to HP conversion. Granted by "Find some food" (the boar hunt).
 */
export const KNOWLEDGE_RESOURCE_FOOD = 'ResourceFood';

/** Research system: the Research trees (and their nodes) are closed to a player without it. */
export const KNOWLEDGE_RESEARCH = 'Research';

/** Friend of the Forest. Granted by clearing the "Investigate the Wildlife" quest. Reserved: nothing checks it yet. */
export const KNOWLEDGE_FRIEND_OF_THE_FOREST = 'FriendOfTheForest';

/** Forging. Reserved: nothing checks it yet. */
export const KNOWLEDGE_FORGING = 'Forging';

/**
 * Knowledge of System: Campaign Resources — without it Vigor, Metal and Attunement are left out of
 * player-facing resource displays (see `CAMPAIGN_RESOURCE_DEFS`). Nothing grants it yet.
 */
export const KNOWLEDGE_SYSTEM_CAMPAIGN_RESOURCES = 'SystemCampaignResources';

/**
 * Progression: Completed Chapter 1, granted by defeating the alpha wolf (mission 005). Until then the
 * victory screen leaves out equipment rewards.
 */
export const KNOWLEDGE_COMPLETED_CHAPTER_1 = 'CompletedChapter1';

/** Progression: Completed Chapter 2, granted by defeating the Displacer spirit. Nothing checks it yet. */
export const KNOWLEDGE_COMPLETED_CHAPTER_2 = 'CompletedChapter2';

/**
 * Tutorial: Battle Basics. Carries the opening-battle tutorial (move away from the first wolf, then pick an
 * attack and a movement target). The player's own client records it as they play the tutorial.
 */
export const KNOWLEDGE_TUTORIAL_BATTLE_BASICS = 'TutorialBattleBasics';

/** Tutorial: Light. Carries the mission-2 tutorial on the dimming campfire and placing light with a torch. */
export const KNOWLEDGE_TUTORIAL_LIGHT = 'TutorialLight';

/** Tutorial: Stacked Units. Carries the tutorial shown the first time an enemy unit stack is on screen. */
export const KNOWLEDGE_TUTORIAL_STACKED_UNITS = 'TutorialStackedUnits';

/** Tutorial: Crystals. Carries the mission-3 tutorial on crystal light damaging creatures of darkness. */
export const KNOWLEDGE_TUTORIAL_CRYSTALS = 'TutorialCrystals';

/** Tutorial: Attuning Lights. Carries the East of the Cave tutorial on dormant wall crystals waking when a hero lingers near. */
export const KNOWLEDGE_TUTORIAL_ATTUNE_LIGHTS = 'TutorialAttuneLights';

/** Tutorial: Grabs. Carries the tutorial shown (with the game held) the first time an enemy grab catches the local player. */
export const KNOWLEDGE_TUTORIAL_GRABS = 'TutorialGrabs';

/** Tutorial: Chains. Carries the tutorial shown (with the game held) the first time the local player is chained. */
export const KNOWLEDGE_TUTORIAL_CHAINS = 'TutorialChains';

/** Tutorial: CC Resistance. Carries the tutorial shown the first time a CC-resistant boss (the alpha wolf) is on screen. */
export const KNOWLEDGE_TUTORIAL_CC_RESISTANCE = 'TutorialCcResistance';

/**
 * Tutorial: Juggernaut Frames. Carries the tutorial shown (with the game held) the first time an enemy's
 * juggernaut border appears.
 */
export const KNOWLEDGE_TUTORIAL_JUGGERNAUT_FRAMES = 'TutorialJuggernautFrames';

/**
 * Tutorial: Reactions. Carries the tutorial shown the first time a player who knows `Reactions` is paused
 * at a reaction frame. Progress lives here; the `Reactions` systems key only gates it.
 */
export const KNOWLEDGE_TUTORIAL_REACTIONS = 'TutorialReactions';

/**
 * Systems: Reactions. A player who knows it gets Reflex and is paused at an enemy's reaction frame to
 * answer a Reactable attack. Granted at the start of the Garden Heart fight (`startRewards`); the engine
 * reads it per player (`playerKnowsReactions`).
 */
export const KNOWLEDGE_REACTIONS = 'Reactions';

/**
 * Systems: Combos. Gates the research that gives abilities the Combo keyword (Flurry). Granted at the start
 * of The Training Grounds (`startRewards`). The engine does not read it: a Combo only exists once its node
 * is researched.
 */
export const KNOWLEDGE_COMBOS = 'Combos';

/** Tutorial: Combos. Carries the tutorial shown at the start of The Training Grounds, where Combos unlock. */
export const KNOWLEDGE_TUTORIAL_COMBOS = 'TutorialCombos';

/**
 * Tutorial: Preparing Abilities. Carries the Prepare screen tutorial shown the first time a player knows more
 * abilities than they have slots (swap from the Known Abilities list, reorder the prepared bar).
 */
export const KNOWLEDGE_TUTORIAL_PREP_ABILITIES = 'TutorialPrepAbilities';

/**
 * Tutorial: Ability Costs. Carries one tutorial per core resource (Gravity, Rock, Light...), each shown the
 * first time a card in the player's battle hand costs that resource. See `storylines/resourceCostTutorials.ts`.
 */
export const KNOWLEDGE_TUTORIAL_ABILITY_COSTS = 'TutorialAbilityCosts';

/**
 * Knowledge keys the battle engine reads per player. Only these are copied into engine state
 * (`playerKnowledgeKeysByPlayer`); the server keeps the same list in `backend/BattleKnowledge.php`.
 */
export const BATTLE_ENGINE_KNOWLEDGE_KEYS: readonly string[] = [KNOWLEDGE_REACTIONS];

/** What a piece of knowledge is about; drives the pill icon and the admin grant filters. */
export type AccountKnowledgeType = 'resource' | 'equipment' | 'systems' | 'progression' | 'tutorial' | 'other';

export interface AccountKnowledgeTypeDef {
    /** Display label for the type. (Icons live in `components/KnowledgePill.tsx`, keeping this file plain TS.) */
    label: string;
}

export const KNOWLEDGE_TYPE_DEFS: Readonly<Record<AccountKnowledgeType, AccountKnowledgeTypeDef>> = {
    resource: { label: 'Resource' },
    equipment: { label: 'Equipment' },
    systems: { label: 'Systems' },
    progression: { label: 'Progression' },
    tutorial: { label: 'Tutorial' },
    other: { label: 'Other' },
};

/** Knowledge types in display order. */
export const KNOWLEDGE_TYPES = Object.keys(KNOWLEDGE_TYPE_DEFS) as AccountKnowledgeType[];

export interface AccountKnowledgeDef {
    key: string;
    label: string;
    type: AccountKnowledgeType;
    /** When in the campaign the player gets this knowledge (1 = earliest). */
    tier: number;
    /** One line: what this knowledge unlocks. */
    description: string;
}

export const ACCOUNT_KNOWLEDGE: readonly AccountKnowledgeDef[] = [
    {
        key: KNOWLEDGE_RESOURCE_ATTUNEMENT,
        label: 'Resource: Attunement',
        type: 'resource',
        tier: 1,
        description: 'Reserved for showing the Attunement resource; not gated yet.',
    },
    {
        key: KNOWLEDGE_RESOURCE_FOOD,
        label: 'Resource: Food',
        type: 'resource',
        tier: 1,
        description: 'Shows Hunger in resource rows and the Hunger to HP conversion on the victory screen.',
    },
    {
        key: KNOWLEDGE_FORGING,
        label: 'Forging',
        type: 'other',
        tier: 2,
        description: 'Reserved for forging; nothing checks it today.',
    },
    {
        key: KNOWLEDGE_RESEARCH,
        label: 'Research',
        type: 'systems',
        tier: 1,
        description: 'Opens the Research trees (training, weapons, command core) for upgrading.',
    },
    {
        key: KNOWLEDGE_EQUIPMENT_SLOT_UTILITY_1,
        label: 'Equipment Slot: Utility 1',
        type: 'equipment',
        tier: 2,
        description: 'Reveals the first utility equipment slot, which is hidden without it.',
    },
    {
        key: KNOWLEDGE_EQUIPMENT_SLOT_CUSTOMIZATION_CORE,
        label: 'Equipment Slot Customization: Core',
        type: 'equipment',
        tier: 2,
        description: 'Unlocks the core equipment slot and lists core items in equipment menus.',
    },
    {
        key: KNOWLEDGE_SYSTEM_EQUIPMENT,
        label: 'System: Equipment',
        type: 'equipment',
        tier: 1,
        description: 'Shows the other available equipment and lets the player swap it on the character select screens.',
    },
    {
        key: KNOWLEDGE_SYSTEM_UPGRADES,
        label: 'System: Upgrades',
        type: 'systems',
        tier: 2,
        description: 'Opens the Upgrades tab in the Characters menu and Edit Character on the Prepare screen.',
    },
    {
        key: KNOWLEDGE_RESOURCE_POPULATION,
        label: 'Resource: Population',
        type: 'resource',
        tier: 2,
        description: 'Shows the Population resource in player-facing resource rows.',
    },
    {
        key: KNOWLEDGE_SYSTEM_CAMPAIGN_RESOURCES,
        label: 'System: Campaign Resources',
        type: 'systems',
        tier: 2,
        description:
            'Shows Vigor, Metal and Attunement: victory-screen Mission Rewards, mission and quest reward tooltips on the Mission Map (including side-quest picks) and story-choice reward pills.',
    },
    {
        key: KNOWLEDGE_REACTIONS,
        label: 'Reactions',
        type: 'systems',
        tier: 3,
        description: 'Gives player units Reflex and pauses them at a Reactable enemy attack’s reaction frame.',
    },
    {
        key: KNOWLEDGE_COMBOS,
        label: 'Combos',
        type: 'systems',
        tier: 3,
        description: 'Unlocks research that gives abilities the Combo keyword.',
    },
    {
        key: KNOWLEDGE_FRIEND_OF_THE_FOREST,
        label: 'Friend of the Forest',
        type: 'other',
        tier: 2,
        description: 'Granted by clearing Investigate the Wildlife: the forest creatures know you. Nothing checks it yet.',
    },
    {
        key: KNOWLEDGE_COMPLETED_CHAPTER_1,
        label: 'Completed Chapter 1',
        type: 'progression',
        tier: 1,
        description: 'Granted by defeating the alpha wolf. Shows equipment rewards on the victory screen.',
    },
    {
        key: KNOWLEDGE_COMPLETED_CHAPTER_2,
        label: 'Completed Chapter 2',
        type: 'progression',
        tier: 2,
        description: 'Granted by defeating the Displacer spirit. Nothing checks it yet.',
    },
    {
        key: KNOWLEDGE_TUTORIAL_BATTLE_BASICS,
        label: 'Tutorial: Battle Basics',
        type: 'tutorial',
        tier: 1,
        description: 'Recorded by the opening-battle tutorial: moving out of the way, then picking an attack and a move.',
    },
    {
        key: KNOWLEDGE_TUTORIAL_LIGHT,
        label: 'Tutorial: Light',
        type: 'tutorial',
        tier: 1,
        description: 'Recorded by the mission-2 tutorial on the dimming campfire and placing light with a torch.',
    },
    {
        key: KNOWLEDGE_TUTORIAL_STACKED_UNITS,
        label: 'Tutorial: Stacked Units',
        type: 'tutorial',
        tier: 1,
        description: 'Recorded by the tutorial shown the first time an enemy unit stack is on screen.',
    },
    {
        key: KNOWLEDGE_TUTORIAL_CRYSTALS,
        label: 'Tutorial: Crystals',
        type: 'tutorial',
        tier: 1,
        description: 'Recorded by the mission-3 tutorial on crystal light damaging creatures of darkness.',
    },
    {
        key: KNOWLEDGE_TUTORIAL_ATTUNE_LIGHTS,
        label: 'Tutorial: Attuning Lights',
        type: 'tutorial',
        tier: 3,
        description: 'Recorded by the East of the Cave tutorial on lingering near a dark wall crystal to light it.',
    },
    {
        key: KNOWLEDGE_TUTORIAL_GRABS,
        label: 'Tutorial: Grabs',
        type: 'tutorial',
        tier: 2,
        description: 'Recorded by the tutorial shown the first time an enemy grab catches you.',
    },
    {
        key: KNOWLEDGE_TUTORIAL_CHAINS,
        label: 'Tutorial: Chains',
        type: 'tutorial',
        tier: 2,
        description: 'Recorded by the tutorial shown, with the game held, the first time you are chained.',
    },
    {
        key: KNOWLEDGE_TUTORIAL_CC_RESISTANCE,
        label: 'Tutorial: CC Resistance',
        type: 'tutorial',
        tier: 1,
        description: 'Recorded by the tutorial on a boss’s crowd control protection circles and Exposed state (alpha wolf).',
    },
    {
        key: KNOWLEDGE_TUTORIAL_JUGGERNAUT_FRAMES,
        label: 'Tutorial: Juggernaut frames',
        type: 'tutorial',
        tier: 1,
        description: 'Recorded by the tutorial shown, with the game held, the first time an enemy shows its juggernaut border.',
    },
    {
        key: KNOWLEDGE_TUTORIAL_REACTIONS,
        label: 'Tutorial: Reactions',
        type: 'tutorial',
        tier: 3,
        description: 'Recorded by the tutorial shown, with the game held, the first time a player gets a reaction pause.',
    },
    {
        key: KNOWLEDGE_TUTORIAL_COMBOS,
        label: 'Tutorial: Combos',
        type: 'tutorial',
        tier: 3,
        description: 'Recorded by the tutorial on chaining attacks with Combo, shown at the start of The Training Grounds.',
    },
    {
        key: KNOWLEDGE_TUTORIAL_PREP_ABILITIES,
        label: 'Tutorial: Preparing Abilities',
        type: 'tutorial',
        tier: 2,
        description: 'Recorded by the Prepare screen tutorial on swapping known abilities in and reordering prepared ones.',
    },
    {
        key: KNOWLEDGE_TUTORIAL_ABILITY_COSTS,
        label: 'Tutorial: Ability Costs',
        type: 'tutorial',
        tier: 2,
        description: 'Recorded by the tutorials on a core’s resource: the cost on its cards and how to get more of it.',
    },
];

/** Registry entry for a knowledge key, if registered. */
export function accountKnowledgeDef(key: string): AccountKnowledgeDef | undefined {
    return ACCOUNT_KNOWLEDGE.find((k) => k.key === key);
}

/** Readable name for a knowledge key (the key itself when unregistered). */
export function accountKnowledgeLabel(key: string): string {
    return ACCOUNT_KNOWLEDGE.find((k) => k.key === key)?.label ?? key;
}

/** Account knowledge map as stored on `AccountState` / returned by the server. */
export type AccountKnowledgeMap = Readonly<Record<string, unknown>> | null | undefined;

export function hasAccountKnowledge(knowledge: AccountKnowledgeMap, key: string): boolean {
    return !!knowledge?.[key];
}

/** Whether the Upgrades system is open to this player: admins always, others once they know it. */
export function hasUpgradesSystem(knowledge: AccountKnowledgeMap, isAdmin: boolean): boolean {
    return isAdmin || hasAccountKnowledge(knowledge, KNOWLEDGE_SYSTEM_UPGRADES);
}

/** Whether equipment can be browsed and swapped on character select: admins always, others once they know it. */
export function hasEquipmentSystem(knowledge: AccountKnowledgeMap, isAdmin: boolean): boolean {
    return isAdmin || hasAccountKnowledge(knowledge, KNOWLEDGE_SYSTEM_EQUIPMENT);
}

/**
 * Knowledge keys a player's own client may record (tutorial progress). Every other key comes only from
 * mission rewards or an admin. The server keeps the same list in `backend/TutorialKnowledge.php`.
 */
export const PLAYER_RECORDABLE_KNOWLEDGE_KEYS: readonly string[] = ACCOUNT_KNOWLEDGE.filter(
    (k) => k.type === 'tutorial',
).map((k) => k.key);

/**
 * Progress through one tutorial, stored under `knowledge[key].tutorials[tutorialId]`. One knowledge entry
 * may carry several tutorials. No entry means the player has not started the tutorial.
 */
export interface TutorialProgress {
    /** Index of the step the player is on. */
    step: number;
    /** Finished or skipped: never shown again. */
    done: boolean;
}

/** Stored progress of `tutorialId` on knowledge `key`, or null when the player has not started it. */
export function readTutorialProgress(
    knowledge: AccountKnowledgeMap,
    key: string,
    tutorialId: string,
): TutorialProgress | null {
    const details = knowledge?.[key];
    if (!details || typeof details !== 'object') return null;
    const tutorials = (details as { tutorials?: unknown }).tutorials;
    if (!tutorials || typeof tutorials !== 'object') return null;
    const raw = (tutorials as Record<string, unknown>)[tutorialId];
    if (!raw || typeof raw !== 'object') return null;
    const { step, done } = raw as { step?: unknown; done?: unknown };
    return {
        step: typeof step === 'number' && Number.isFinite(step) && step >= 0 ? Math.floor(step) : 0,
        done: done === true,
    };
}
