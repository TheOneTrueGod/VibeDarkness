/**
 * Story segment types for pre-mission and in-battle story (visual novel style).
 * Strongly typed phrase union; choice actions are extensible.
 */

import type { MissionBonusResourceDelta } from '../../../campaignResources';
import type { ResearchTag } from '../../../researchTrees/types';
import type { EquipmentSlotType } from '../character_defs/items/types';
import type { TemporaryBuffGrant } from './temporaryBuffs';

/** Which side the speaker's portrait appears on. */
export type PortraitSide = 'left' | 'right';

/** Up to 4 portrait slots; each phrase can specify which NPCs appear and where. */
export interface PortraitLayout {
    left?: string[];
    right?: string[];
}

/** Reusable text effect for dialogue (e.g. title_bounce = large, centered, purple, per-char bounce). */
export type StoryTextEffect = 'title_bounce';

/**
 * How a story backdrop fills the story centre. `cover` crops it to fill; `letterbox` shows the whole
 * image (a landscape image spans the full width, a portrait one the full height) over a blurred,
 * enlarged copy of itself that fills the bars.
 */
export type StoryBackgroundFit = 'cover' | 'letterbox';

/** Backdrop fields shared by dialogue and choice phrases. */
export interface StoryPhraseBackgroundFields {
    /** Full-screen background image URL; fades when changing. */
    backgroundImage?: string;
    /**
     * Images to pick the backdrop from instead of `backgroundImage`: one is picked per lobby and
     * mission, so every player sees the same one and every phrase of the story keeps it.
     */
    backgroundImageChoices?: readonly string[];
    /** How the backdrop fills the story centre (default `cover`). */
    backgroundFit?: StoryBackgroundFit;
}

/** Dialogue phrase: a single line from a character. */
export interface DialoguePhrase extends StoryPhraseBackgroundFields {
    type: 'dialogue';
    speakerId: string;
    text: string;
    portraitSide?: PortraitSide;
    portraitSlot?: number;
    /** Which NPC IDs to show (left/right arrays, max 4 total). */
    portraits?: PortraitLayout;
    /** Optional named text effect (e.g. title_bounce) instead of default dialogue box. */
    textEffect?: StoryTextEffect;
}

/** Choice action: equip_item adds cards to deck at battle start. */
export interface StoryChoiceActionEquipItem {
    type: 'equip_item';
    itemId: string;
    /** When set, also grants this research node to the player's campaign character. */
    alsoGrantResearch?: { treeId: string; nodeId: string };
}

/** Choice action: grant campaign resources (used in post-mission choices). */
export interface StoryChoiceActionGrantResources extends MissionBonusResourceDelta {
    type: 'grant_resources';
    /**
     * Also grant these resources to every other non-spectator player when they complete
     * this choice phrase (stacks with their own choice). Requires the post-mission phase
     * to wait until all players have chosen before finalizing rewards.
     */
    alsoGrantToOthers?: MissionBonusResourceDelta;
    /** Also grants this research node to the choosing player's campaign character (as `equip_item`'s does). */
    alsoGrantResearch?: { treeId: string; nodeId: string };
}

/** Choice action: grant one research node to the player's selected campaign character. */
export interface StoryChoiceActionGrantResearchToPlayer {
    type: 'grant_research_to_player';
    treeId: string;
    nodeId: string;
    /** Also raise the character's level in `treeId` to at least this (Core Awakening sets 2). */
    setTreeLevel?: number;
}

/** Choice action: grant one of several research nodes based on equipped items. */
export interface StoryChoiceActionGrantResearchConditional {
    type: 'grant_research_conditional';
    candidates: Array<{
        equippedItemId: string;
        treeId: string;
        nodeId: string;
    }>;
}

/** Choice action: heal wounds on the viewing player's character this mission (reduces recorded match Hunger loss). */
export interface StoryChoiceActionHealWounds {
    type: 'heal_wounds';
    amount: number;
}

/**
 * Choice action: recover Hunger on the choosing player's character. Applied in story order with
 * `recover_hunger_auto` phrases (see `applyOrderedHungerChanges`), clamped to [0, max Hunger].
 * Unlike `heal_wounds` this reaches the saved character even when the mission has no fight.
 */
export interface StoryChoiceActionRecoverHunger {
    type: 'recover_hunger';
    /** Positive number of Hunger points recovered. */
    amount: number;
}

/** Extensible choice action union. */
export type StoryChoiceAction =
    | StoryChoiceActionEquipItem
    | StoryChoiceActionGrantResources
    | StoryChoiceActionGrantResearchToPlayer
    | StoryChoiceActionGrantResearchConditional
    | StoryChoiceActionHealWounds
    | StoryChoiceActionRecoverHunger;

/** One row in a choice phrase (pre- or post-mission). */
export interface StoryChoiceOptionRow {
    id: string;
    /** Stable id for saves / analytics; UI may prefer `loreTitle` when set. */
    label: string;
    /** Player-facing heading when present (e.g. post-mission reward picks). */
    loreTitle?: string;
    /** Short flavor line under the heading. */
    loreDescription?: string;
    action: StoryChoiceAction;
    /** Stat buffs granted alongside `action` that last until the end of the quest (`temporaryBuffs.ts`). */
    temporaryBuff?: TemporaryBuffGrant;
    disabledLabel?: string;
    /**
     * When true, this option is tailored for the viewing player — sort to the top and
     * show the star + "For you" badge in post-mission reward UI.
     */
    forYou?: boolean;
}

/**
 * One option slot for a config-driven research reward choice.
 * - Specific: `treeId` + `nodeId` — always resolves to that exact node; prereqs and
 *   exclusivity are intentionally bypassed (the designer is making a deliberate grant).
 * - Filter: omit `nodeId`; the resolver picks the first available node matching the
 *   optional `treeId` and `minTier`/`maxTier` range. By default prereqs and exclusivity
 *   ARE checked so players only see nodes they could structurally unlock. Set
 *   `respectRequirements: false` to revert to the old behaviour and bypass those checks.
 * `loreTitle`/`loreDescription` override the node's own title/flavorText in the UI.
 */
export type ResearchRewardSlot =
    | {
        /**
         * Equipment upgrade: offers an `equip_item` row for the next upgrade (`ItemDef.upgradesFrom`)
         * of an item the player has equipped. Each such slot claims one upgrade not yet offered by an
         * earlier slot, so two slots show two different upgrades; a slot with nothing left is omitted.
         * The equip replaces the old item (post-mission `replaceItemIds`).
         */
        kind: 'equipmentUpgrade';
        /** Only upgrades of items in this slot (default: any). */
        slot?: EquipmentSlotType;
    }
    | { kind?: never; treeId: string; nodeId: string; loreTitle?: string; loreDescription?: string }
    | {
        kind?: never;
        nodeId?: never;
        treeId?: string;
        /** Only nodes carrying this tag (tree tags + node tags), e.g. `'weapon'`. */
        tag?: ResearchTag;
        /**
         * Opt-in tags (`OPT_IN_RESEARCH_TAGS`, e.g. `'restSpot'`) this slot may also offer. Nodes with an
         * opt-in tag are left out of any slot that does not name it here or as its `tag`.
         */
        allowTags?: ResearchTag[];
        /**
         * Pick a seeded-random matching node instead of the first one. Random slots only offer
         * what the player could legitimately unlock: tree open, prereqs met, requirements truly
         * met (no `missionReward`-only nodes such as alternative Cores).
         */
        random?: boolean;
        minTier?: number;
        maxTier?: number;
        /**
         * Only the highest rank among the matching nodes is drawn from (rank of the level a node
         * would grant next), so a slot ranged 11–12 offers rank 12 whenever any rank 12 node is left.
         */
        preferHighestTier?: boolean;
        loreTitle?: string;
        loreDescription?: string;
        respectRequirements?: boolean;
        /**
         * Leave the slot out when nothing matches, instead of showing a disabled
         * "No research available" option, so the offers that remain pack together.
         */
        omitWhenUnavailable?: boolean;
    };

/** Choice phrase: player selects one option; action is applied (e.g. equip item). */
export interface ChoicePhrase extends StoryPhraseBackgroundFields {
    type: 'choice';
    choiceId: string;
    /**
     * For dynamic rewards, use an empty or placeholder `options` array and implement
     * `MissionBattleConfig.getPostMissionChoiceOptions` on the mission def (see `types.ts`).
     * Alternatively, set `researchRewardSlots` for config-driven resolution (see below).
     */
    options: StoryChoiceOptionRow[];
    /**
     * When set, overrides `options` — each slot resolves to one `StoryChoiceOptionRow`
     * granting a research node. No `getPostMissionChoiceOptions` override needed.
     */
    researchRewardSlots?: ResearchRewardSlot[];
}

/**
 * Grant equipment to a single random player (deterministically).
 *
 * The backend uses a serialized random seed derived from lobbyId, gameId, missionId,
 * phraseIndex, and optional seedSuffix so all clients stay in sync.
 * This phrase has no UI; it is applied before advancing to the next phrase.
 */
export interface GrantEquipmentRandomPhrase {
    type: 'grant_equipment_random';
    itemId: string;
    /** Optional extra salt for the deterministic seed (e.g. mission-specific). */
    seedSuffix?: string;
}

/** Effect applied when a group vote is resolved (majority wins; tie = serialized random). */
export interface GroupVoteEffectGrantItemToPlayer {
    type: 'grant_item_to_player';
    itemId: string;
}

export interface GroupVoteEffectGrantResearchToPlayer {
    type: 'grant_research_to_player';
    treeId: string;
    nodeId: string;
}

export type GroupVoteEffect = GroupVoteEffectGrantItemToPlayer | GroupVoteEffectGrantResearchToPlayer;

/**
 * Group vote: all players must select an option; story does not progress until everyone has voted.
 * Each player's vote is shown live. Majority wins; on tie, a deterministic (serialized) option is chosen.
 * The winning option can trigger an effect (e.g. grant an item to that player).
 */
export interface GroupVotePhrase {
    type: 'groupVote';
    /** Unique id for this vote (e.g. mission + semantic name). */
    voteId: string;
    /** Text explaining what the group is voting on. */
    text: string;
    /** Static options. If omitted, use optionSource to build options at runtime. */
    options?: { id: string; label: string }[];
    /** If 'players', options are built from lobby players (id = playerId, label = player name). */
    optionSource?: 'players';
    /** Effect applied to the winning option (e.g. grant item to that player). */
    effect?: GroupVoteEffect;
}

/** Pre-mission phrase. `grant_research_auto` grants before the battle loads, so the fight already has it. */
export type PreMissionPhrase =
    | DialoguePhrase
    | ChoicePhrase
    | GrantEquipmentRandomPhrase
    | GroupVotePhrase
    | GrantResearchAutoPhrase;

/** Pre-mission story shown in lobby after character select, before battle. */
export interface PreMissionStoryDef {
    phrases: PreMissionPhrase[];
}

/**
 * Auto-grant a research node to every non-spectator player at this point in the pre- or post-mission
 * story. No UI is shown; the client sends the grant silently and advances. Idempotent on the server.
 */
export interface GrantResearchAutoPhrase {
    type: 'grant_research_auto';
    treeId: string;
    nodeId: string;
    /**
     * Skip the grant for this player if they already hold any of the listed
     * nodes in the given tree (checked client-side before sending the message).
     */
    skipIfResearched?: { treeId: string; nodeIds: string[] }[];
}

/**
 * Recover Hunger for every non-spectator player at this point in the post-mission story.
 * No UI. Hunger changes are applied strictly in story order (see
 * `applyOrderedHungerChanges`), clamped to [0, max Hunger] at each step.
 */
export interface RecoverHungerAutoPhrase {
    type: 'recover_hunger_auto';
    /** Positive number of Hunger points recovered. */
    amount: number;
}

/** Post-mission phrase: dialogue, per-player choice, or silent auto-grant. */
export type PostMissionPhrase =
    | DialoguePhrase
    | ChoicePhrase
    | GrantResearchAutoPhrase
    | RecoverHungerAutoPhrase;

/** Post-mission story shown after victory, before the victory screen. */
export interface PostMissionStoryDef {
    phrases: PostMissionPhrase[];
}

// --- In-battle story (infrastructure only; no runtime handling yet) ---

export type InBattleStoryTrigger = 'start' | 'victory' | 'defeat' | 'mid_battle';

export interface MidBattleTriggerDetail {
    atRound?: number;
    onEvent?: string;
}

export type InBattlePhrase = DialoguePhrase | ChoicePhrase;

/** In-battle story segment; same phrase types as pre-mission. */
export interface InBattleStoryDef {
    trigger: InBattleStoryTrigger;
    triggerDetail?: MidBattleTriggerDetail;
    phrases: InBattlePhrase[];
}
