import { statPillToken } from '../../characterStats';
import { MISSION_REWARD_REQUIREMENT, PassiveStatKey, type ResearchTreeDef } from '../types';
import { CORE_ITEM_IDS } from '../../games/minion_battles/character_defs/items';
import { RESEARCH_TREE_ICON_EARTH } from '../researchTreeChrome';
import {
    EARTH_CORE_MISSION_START_ROCK_AMOUNT,
    STONE_WALL_LENGTH,
} from '../../games/minion_battles/card_defs/05_earth_core/earthCoreConstants';

export const EARTH_TREE_ID = 'earth';
export const EARTH_NODE_EARTH_CORE = 'earth_core';
export const EARTH_NODE_DIGGING_CLAWS = 'digging_claws';
export const EARTH_NODE_ROCK_SYNERGY_DAMAGE = 'earth_rock_damage';
export const EARTH_NODE_RAPID_THROW = 'rapid_throw';
export const EARTH_NODE_GATHER_STONE = 'earth_gather_stone';
export const EARTH_NODE_GATHER_STONE_RUBBLE_STRIKE = 'earth_gather_stone_rubble_strike';
export const EARTH_NODE_STONE_TOMB = 'earth_stone_tomb';
export const EARTH_NODE_ROCK_WALL = 'earth_rock_wall';
export const EARTH_NODE_SLIDE_WALL = 'earth_slide_wall';
export const EARTH_NODE_CLAW_HURL = 'earth_claw_hurl';
export const EARTH_RAPID_THROW_LEVELS = 3;

export const EARTH_CORE_ATTUNEMENT_COST = 10;
export const EARTH_CORE_VIGOR_COST = 5;
export const EARTH_CORE_METAL_COST = 6;

export const EARTH_DIGGING_CLAWS_ATTUNEMENT_COST = 10;
export const EARTH_DIGGING_CLAWS_VIGOR_COST = 5;
export const EARTH_DIGGING_CLAWS_METAL_COST = 7;

export const EARTH_STONE_SYNERGY_ATTUNEMENT_COST = 10;
export const EARTH_STONE_SYNERGY_VIGOR_COST = 5;
export const EARTH_STONE_SYNERGY_METAL_COST = 11;

export const EARTH_RAPID_THROW_ATTUNEMENT_COST = 11;
export const EARTH_RAPID_THROW_VIGOR_COST = 5;
export const EARTH_RAPID_THROW_METAL_COST = 11;

export const EARTH_GATHER_STONE_ATTUNEMENT_COST = 11;
export const EARTH_GATHER_STONE_VIGOR_COST = 6;
export const EARTH_GATHER_STONE_METAL_COST = 10;

export const EARTH_GRINDING_DEBRIS_ATTUNEMENT_COST = 11;
export const EARTH_GRINDING_DEBRIS_VIGOR_COST = 5;
export const EARTH_GRINDING_DEBRIS_METAL_COST = 8;

/** Rank chapter 3 campsites offer (tag `core`, tiers 11–12), including the training-ring campsite. */
export const EARTH_CHAPTER3_UPGRADE_TIER = 12;

export const EARTH_ROCK_WALL_ATTUNEMENT_COST = 10;
export const EARTH_ROCK_WALL_VIGOR_COST = 5;
export const EARTH_ROCK_WALL_METAL_COST = 9;

export const EARTH_SLIDE_WALL_ATTUNEMENT_COST = 11;
export const EARTH_SLIDE_WALL_VIGOR_COST = 6;
export const EARTH_SLIDE_WALL_METAL_COST = 7;

export const EARTH_CLAW_HURL_ATTUNEMENT_COST = 10;
export const EARTH_CLAW_HURL_VIGOR_COST = 6;
export const EARTH_CLAW_HURL_METAL_COST = 8;

export const EARTH_STONE_TOMB_ATTUNEMENT_COST = 10;
export const EARTH_STONE_TOMB_VIGOR_COST = 5;
export const EARTH_STONE_TOMB_METAL_COST = 9;

/** Flat max health granted by Earth Core. */
export const EARTH_CORE_MAX_HEALTH_ADD = 10;

export const earthTree: ResearchTreeDef = {
    id: EARTH_TREE_ID,
    title: 'Earth',
    category: 'cores',
    theme: 'earth',
    icon: RESEARCH_TREE_ICON_EARTH,
    tags: ['core'],
    accessRequirements: [],
    nodes: [
        {
            id: EARTH_NODE_EARTH_CORE,
            title: 'Craft Bone Claws',
            description: `Gain Bone Claws and Rock Spike. ${statPillToken('health', `+${EARTH_CORE_MAX_HEALTH_ADD}`)}`,
            flavorText: 'The ground remembers every root that ever broke it.',
            order: 5,
            tier: 10,
            position: { x: 120, y: 90 },
            prereqNodeIds: [],
            exclusiveWithNodeIds: [],
            requirements: [
                MISSION_REWARD_REQUIREMENT,
                { type: 'characterHasEquippedItem', itemId: CORE_ITEM_IDS.EarthCore },
            ],
            cost: {
                attunement: EARTH_CORE_ATTUNEMENT_COST,
                vigor: EARTH_CORE_VIGOR_COST,
                metal: EARTH_CORE_METAL_COST,
            },
            passiveBonus: {
                [PassiveStatKey.MaxHealth]: { add: EARTH_CORE_MAX_HEALTH_ADD },
            },
            effects: [
                { type: 'addCard', cardId: '0111' },
                { type: 'addCard', cardId: '0537' },
                { type: 'replaceEquippedItem', fromItemId: CORE_ITEM_IDS.BasicCore, toItemId: CORE_ITEM_IDS.EarthCore },
                { type: 'replaceEquippedItem', fromItemId: CORE_ITEM_IDS.ArmoryCore, toItemId: CORE_ITEM_IDS.EarthCore },
                { type: 'replaceEquippedItem', fromItemId: CORE_ITEM_IDS.StormCore, toItemId: CORE_ITEM_IDS.EarthCore },
                { type: 'replaceEquippedItem', fromItemId: CORE_ITEM_IDS.WinddancerCore, toItemId: CORE_ITEM_IDS.EarthCore },
                { type: 'replaceCard', fromCardId: 'throw_rock', toCardId: 'earth_core_throw_rock' },
                { type: 'grantMissionStartResource', resourceId: 'rock', amount: EARTH_CORE_MISSION_START_ROCK_AMOUNT },
            ],
            modifiesAbility: { from: '0111', to: '0111' },
        },
        {
            id: EARTH_NODE_DIGGING_CLAWS,
            title: 'Digging Claws',
            description: 'Bone Claws become Digging Claws',
            order: 6,
            tier: 11,
            position: { x: 370, y: 90 },
            prereqNodeIds: [EARTH_NODE_EARTH_CORE],
            exclusiveWithNodeIds: [],
            requirements: [{ type: 'anyResearched', treeId: EARTH_TREE_ID, nodeIds: [EARTH_NODE_EARTH_CORE] }],
            cost: {
                attunement: EARTH_DIGGING_CLAWS_ATTUNEMENT_COST,
                vigor: EARTH_DIGGING_CLAWS_VIGOR_COST,
                metal: EARTH_DIGGING_CLAWS_METAL_COST,
            },
            effects: [{ type: 'replaceCard', fromCardId: '0111', toCardId: '0534' }],
            modifiesAbility: { from: '0534', to: '0534' },
        },
        {
            id: EARTH_NODE_ROCK_SYNERGY_DAMAGE,
            title: 'Stone Synergy',
            disabled: true,
            description: 'Rock throws deal {+4} damage, charged explosions {+2}',
            // Also a stat upgrade (on top of the tree's `core` tag), e.g. for campsite stat slots.
            tags: ['stat'],
            order: 7,
            tier: 13,
            position: { x: 120, y: 280 },
            prereqNodeIds: [EARTH_NODE_EARTH_CORE],
            exclusiveWithNodeIds: [],
            requirements: [{ type: 'anyResearched', treeId: EARTH_TREE_ID, nodeIds: [EARTH_NODE_EARTH_CORE] }],
            cost: {
                attunement: EARTH_STONE_SYNERGY_ATTUNEMENT_COST,
                vigor: EARTH_STONE_SYNERGY_VIGOR_COST,
                metal: EARTH_STONE_SYNERGY_METAL_COST,
            },
            purchaseCostMultipliesByTargetLevel: true,
            effects: [],
            abilityResearchModifiers: [
                {
                    abilitySpecification: { type: 'tag', tag: 'RockThrow' },
                    damageFlat: 4,
                    explosionDamageFlat: 2,
                },
            ],
            modifiesAbility: { from: 'throw_rock', to: 'throw_rock' },
        },
        {
            id: EARTH_NODE_RAPID_THROW,
            title: 'Rapid Throw',
            disabled: true,
            description: 'Rock throws gain {Combo}',
            flavorText: 'The stone leaves your hand before the last one lands.',
            order: 9,
            tier: 13,
            position: { x: 620, y: 280 },
            prereqNodeIds: [EARTH_NODE_EARTH_CORE],
            exclusiveWithNodeIds: [],
            requirements: [{ type: 'anyResearched', treeId: EARTH_TREE_ID, nodeIds: [EARTH_NODE_EARTH_CORE] }],
            cost: {
                attunement: EARTH_RAPID_THROW_ATTUNEMENT_COST,
                vigor: EARTH_RAPID_THROW_VIGOR_COST,
                metal: EARTH_RAPID_THROW_METAL_COST,
            },
            effects: [],
            levels: EARTH_RAPID_THROW_LEVELS,
            abilityResearchModifiers: [
                {
                    abilitySpecification: { type: 'tag', tag: 'RockThrow' },
                    comboMax: 1,
                },
            ],
            modifiesAbility: { from: 'throw_rock', to: 'throw_charged_rock' },
        },
        {
            id: EARTH_NODE_GATHER_STONE,
            title: 'Gather Stone',
            description: 'Gain Gather Stone',
            flavorText: 'Take what the mountain already broke for you.',
            order: 11,
            tier: 13,
            position: { x: 120, y: 470 },
            prereqNodeIds: [EARTH_NODE_EARTH_CORE],
            exclusiveWithNodeIds: [],
            requirements: [{ type: 'anyResearched', treeId: EARTH_TREE_ID, nodeIds: [EARTH_NODE_EARTH_CORE] }],
            cost: {
                attunement: EARTH_GATHER_STONE_ATTUNEMENT_COST,
                vigor: EARTH_GATHER_STONE_VIGOR_COST,
                metal: EARTH_GATHER_STONE_METAL_COST,
            },
            effects: [{ type: 'addCard', cardId: '0536' }],
            modifiesAbility: { from: '0536', to: '0536' },
        },
        {
            id: EARTH_NODE_GATHER_STONE_RUBBLE_STRIKE,
            title: 'Grinding Debris',
            description: 'Gather Stone deals {6} damage to enemies on rubble',
            flavorText: 'The gravel bites back.',
            order: 12,
            tier: EARTH_CHAPTER3_UPGRADE_TIER,
            position: { x: 370, y: 470 },
            prereqNodeIds: [EARTH_NODE_GATHER_STONE],
            exclusiveWithNodeIds: [],
            requirements: [{ type: 'anyResearched', treeId: EARTH_TREE_ID, nodeIds: [EARTH_NODE_GATHER_STONE] }],
            cost: {
                attunement: EARTH_GRINDING_DEBRIS_ATTUNEMENT_COST,
                vigor: EARTH_GRINDING_DEBRIS_VIGOR_COST,
                metal: EARTH_GRINDING_DEBRIS_METAL_COST,
            },
            effects: [],
            modifiesAbility: { from: '0536', to: '0536' },
        },
        {
            id: EARTH_NODE_STONE_TOMB,
            title: 'Stone Tomb',
            description: 'Gain Stone Tomb',
            flavorText: 'The ground closes like a fist.',
            order: 13,
            tier: 11,
            position: { x: 620, y: 470 },
            prereqNodeIds: [EARTH_NODE_EARTH_CORE],
            exclusiveWithNodeIds: [],
            requirements: [{ type: 'anyResearched', treeId: EARTH_TREE_ID, nodeIds: [EARTH_NODE_EARTH_CORE] }],
            cost: {
                attunement: EARTH_STONE_TOMB_ATTUNEMENT_COST,
                vigor: EARTH_STONE_TOMB_VIGOR_COST,
                metal: EARTH_STONE_TOMB_METAL_COST,
            },
            effects: [{ type: 'addCard', cardId: '0530' }],
            modifiesAbility: { from: '0530', to: '0530' },
        },
        {
            id: EARTH_NODE_ROCK_WALL,
            title: 'Rock Wall',
            description: `Gain Rock Wall, which raises a {${STONE_WALL_LENGTH}x1} stone wall. It swaps with Stone Tomb in battle`,
            flavorText: 'The ground stands up between you and what is coming.',
            order: 14,
            tier: EARTH_CHAPTER3_UPGRADE_TIER,
            position: { x: 870, y: 470 },
            prereqNodeIds: [EARTH_NODE_STONE_TOMB],
            exclusiveWithNodeIds: [],
            requirements: [{ type: 'anyResearched', treeId: EARTH_TREE_ID, nodeIds: [EARTH_NODE_STONE_TOMB] }],
            cost: {
                attunement: EARTH_ROCK_WALL_ATTUNEMENT_COST,
                vigor: EARTH_ROCK_WALL_VIGOR_COST,
                metal: EARTH_ROCK_WALL_METAL_COST,
            },
            effects: [{ type: 'replaceCard', fromCardId: '0530', toCardId: '0539' }],
        },
        {
            id: EARTH_NODE_SLIDE_WALL,
            title: 'Impact Wall',
            description: `Gain Impact Wall, which launches {${STONE_WALL_LENGTH}} stones side by side. It swaps with Rock Spike in battle`,
            flavorText: 'The stone does not lie down where it lands.',
            order: 15,
            tier: EARTH_CHAPTER3_UPGRADE_TIER,
            position: { x: 870, y: 280 },
            prereqNodeIds: [EARTH_NODE_EARTH_CORE],
            exclusiveWithNodeIds: [],
            requirements: [{ type: 'anyResearched', treeId: EARTH_TREE_ID, nodeIds: [EARTH_NODE_EARTH_CORE] }],
            cost: {
                attunement: EARTH_SLIDE_WALL_ATTUNEMENT_COST,
                vigor: EARTH_SLIDE_WALL_VIGOR_COST,
                metal: EARTH_SLIDE_WALL_METAL_COST,
            },
            effects: [{ type: 'replaceCard', fromCardId: '0537', toCardId: '0538' }],
        },
        {
            id: EARTH_NODE_CLAW_HURL,
            title: 'Hurling Claws',
            description: 'Each rock tile Digging Claws breaks is thrown at the nearest enemy',
            flavorText: 'Nothing the claws dig up goes to waste.',
            order: 16,
            tier: EARTH_CHAPTER3_UPGRADE_TIER,
            position: { x: 870, y: 90 },
            prereqNodeIds: [EARTH_NODE_EARTH_CORE],
            exclusiveWithNodeIds: [],
            requirements: [{ type: 'anyResearched', treeId: EARTH_TREE_ID, nodeIds: [EARTH_NODE_EARTH_CORE] }],
            cost: {
                attunement: EARTH_CLAW_HURL_ATTUNEMENT_COST,
                vigor: EARTH_CLAW_HURL_VIGOR_COST,
                metal: EARTH_CLAW_HURL_METAL_COST,
            },
            effects: [],
            modifiesAbility: { from: '0534', to: '0534' },
        },
    ],
};
