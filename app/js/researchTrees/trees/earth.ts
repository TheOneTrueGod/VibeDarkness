import { MISSION_REWARD_REQUIREMENT, type ResearchTreeDef } from '../types';
import { CORE_ITEM_IDS } from '../../games/minion_battles/character_defs/items';
import { RESEARCH_TREE_ICON_EARTH } from '../researchTreeChrome';
import {
    DIGGING_CLAWS_ROCK_GAIN_PER_TILE,
    DIGGING_CLAWS_THROW_USES_PER_TILE,
    EARTH_CORE_MISSION_START_ROCK_AMOUNT,
    GATHER_STONE_TILES_PER_THROW_REFUND,
    ROCK_SLIDE_WALL_ROCK_COST_FLAT,
    ROCK_SLIDE_ROCK_COST,
    STONE_TOMB_STAGE1_DAMAGE,
    STONE_TOMB_STAGE2_DAMAGE,
    STONE_TOMB_WALL_ROCK_COST_FLAT,
    STONE_WALL_LENGTH,
} from '../../games/minion_battles/card_defs/05_earth_core/earthCoreConstants';

export const EARTH_TREE_ID = 'earth';
export const EARTH_NODE_EARTH_CORE = 'earth_core';
export const EARTH_NODE_DIGGING_CLAWS = 'digging_claws';
export const EARTH_NODE_ROCK_SYNERGY_DAMAGE = 'earth_rock_damage';
export const EARTH_NODE_RAPID_THROW = 'rapid_throw';
export const EARTH_NODE_EARTH_ATTUNED = 'earth_attuned';
export const EARTH_NODE_GATHER_STONE = 'earth_gather_stone';
export const EARTH_NODE_GATHER_STONE_RUBBLE_STRIKE = 'earth_gather_stone_rubble_strike';
export const EARTH_NODE_STONE_TOMB = 'earth_stone_tomb';
export const EARTH_NODE_TOMB_WALL = 'earth_tomb_wall';
export const EARTH_NODE_SLIDE_WALL = 'earth_slide_wall';
export const EARTH_NODE_CLAW_HURL = 'earth_claw_hurl';
export const EARTH_RAPID_THROW_LEVELS = 3;
export const EARTH_ATTUNED_LEVELS = 2;
/** Per rank: extra max uses and uses restored each round for Bone Claws (0111) and Digging Claws (0534). */
export const EARTH_ATTUNED_CLAW_USES_PER_RANK = 1;
/** Card ids Earth Attuned boosts: Bone Claws and its Digging Claws upgrade. */
export const EARTH_ATTUNED_CLAW_ABILITY_IDS = ['0111', '0534'] as const;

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

export const EARTH_ATTUNED_ATTUNEMENT_COST = 10;
export const EARTH_ATTUNED_VIGOR_COST = 5;
export const EARTH_ATTUNED_METAL_COST = 9;

export const EARTH_GATHER_STONE_ATTUNEMENT_COST = 11;
export const EARTH_GATHER_STONE_VIGOR_COST = 6;
export const EARTH_GATHER_STONE_METAL_COST = 10;

export const EARTH_GRINDING_DEBRIS_ATTUNEMENT_COST = 11;
export const EARTH_GRINDING_DEBRIS_VIGOR_COST = 5;
export const EARTH_GRINDING_DEBRIS_METAL_COST = 8;

/** Rank chapter 3 campsites offer (tag `core`, tiers 11–12), including the training-ring campsite. */
export const EARTH_CHAPTER3_UPGRADE_TIER = 12;

export const EARTH_TOMB_WALL_ATTUNEMENT_COST = 10;
export const EARTH_TOMB_WALL_VIGOR_COST = 5;
export const EARTH_TOMB_WALL_METAL_COST = 9;

export const EARTH_SLIDE_WALL_ATTUNEMENT_COST = 11;
export const EARTH_SLIDE_WALL_VIGOR_COST = 6;
export const EARTH_SLIDE_WALL_METAL_COST = 7;

export const EARTH_CLAW_HURL_ATTUNEMENT_COST = 10;
export const EARTH_CLAW_HURL_VIGOR_COST = 6;
export const EARTH_CLAW_HURL_METAL_COST = 8;

export const EARTH_STONE_TOMB_ATTUNEMENT_COST = 10;
export const EARTH_STONE_TOMB_VIGOR_COST = 5;
export const EARTH_STONE_TOMB_METAL_COST = 9;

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
            description: 'Your body resonates with the earth. You can dash through enemies with a powerful claw strike.',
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
            description: `Your claws grow sharp enough to carve through stone. Dash through rock, breaking it; each rock tile broken grants {${DIGGING_CLAWS_ROCK_GAIN_PER_TILE}} rock and restores {${DIGGING_CLAWS_THROW_USES_PER_TILE}} use of your rock throws.`,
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
            description: 'Earth resonance strengthens your throws. Rock throws deal {+4} damage; charged rock explosions deal {+2} damage.',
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
            description: `Rock throws gain {Combo} — chain an extra throw during cooldown each level (Combo 1 / 2 / 3).`,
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
            id: EARTH_NODE_EARTH_ATTUNED,
            title: 'Earth Attuned',
            // The movement point it used to grant now comes from the Earth Core item itself.
            description: `+{${EARTH_ATTUNED_CLAW_USES_PER_RANK}} uses to bone claws per rank.`,
            flavorText: 'The stone underfoot starts giving back the steps you take.',
            order: 10,
            tier: 11,
            levelTiers: [11, 13],
            position: { x: 620, y: 90 },
            prereqNodeIds: [EARTH_NODE_EARTH_CORE],
            exclusiveWithNodeIds: [],
            requirements: [{ type: 'anyResearched', treeId: EARTH_TREE_ID, nodeIds: [EARTH_NODE_EARTH_CORE] }],
            cost: {
                attunement: EARTH_ATTUNED_ATTUNEMENT_COST,
                vigor: EARTH_ATTUNED_VIGOR_COST,
                metal: EARTH_ATTUNED_METAL_COST,
            },
            effects: [],
            levels: EARTH_ATTUNED_LEVELS,
            abilityResearchModifiers: EARTH_ATTUNED_CLAW_ABILITY_IDS.map((abilityId) => ({
                abilitySpecification: { type: 'abilityId' as const, abilityId },
                maxUsesFlat: EARTH_ATTUNED_CLAW_USES_PER_RANK,
                roundRecoveryFlat: EARTH_ATTUNED_CLAW_USES_PER_RANK,
            })),
        },
        {
            id: EARTH_NODE_GATHER_STONE,
            title: 'Gather Stone',
            description: `Shatter every rock tile in a 3x3 patch of ground within 2 tiles into stockpiled pebbles. Every {${GATHER_STONE_TILES_PER_THROW_REFUND}} tiles broken restore {1} use of your rock throws.`,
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
            description: 'Gather Stone also grinds loose rubble: enemies standing on a rubble tile in the area take {6} damage (each enemy once per cast).',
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
            description: `Stones erupt out of the ground, dealing {${STONE_TOMB_STAGE1_DAMAGE}} damage to enemies in the centre, and {${STONE_TOMB_STAGE2_DAMAGE}} to enemies farther away.`,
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
            id: EARTH_NODE_TOMB_WALL,
            title: 'Tomb Wall',
            description: `Stone Tomb raises a {${STONE_WALL_LENGTH}x1} stone wall across your front, gravel around it, and costs {50%} more rock.`,
            flavorText: 'The ground stands up between you and what is coming.',
            order: 14,
            tier: EARTH_CHAPTER3_UPGRADE_TIER,
            position: { x: 870, y: 470 },
            prereqNodeIds: [EARTH_NODE_STONE_TOMB],
            exclusiveWithNodeIds: [],
            requirements: [{ type: 'anyResearched', treeId: EARTH_TREE_ID, nodeIds: [EARTH_NODE_STONE_TOMB] }],
            cost: {
                attunement: EARTH_TOMB_WALL_ATTUNEMENT_COST,
                vigor: EARTH_TOMB_WALL_VIGOR_COST,
                metal: EARTH_TOMB_WALL_METAL_COST,
            },
            effects: [],
            abilityResearchModifiers: [
                {
                    abilitySpecification: { type: 'abilityId', abilityId: '0530' },
                    resourceCostFlat: STONE_TOMB_WALL_ROCK_COST_FLAT,
                },
            ],
            modifiesAbility: { from: '0530', to: '0530' },
        },
        {
            id: EARTH_NODE_SLIDE_WALL,
            title: 'Impact Wall',
            description: `Rock Slide launches {${STONE_WALL_LENGTH}} rocks side by side, each enemy hit once, and costs {${ROCK_SLIDE_ROCK_COST + ROCK_SLIDE_WALL_ROCK_COST_FLAT}} rock.`,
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
            effects: [],
            abilityResearchModifiers: [
                {
                    abilitySpecification: { type: 'abilityId', abilityId: '0537' },
                    resourceCostFlat: ROCK_SLIDE_WALL_ROCK_COST_FLAT,
                },
            ],
            modifiesAbility: { from: '0537', to: '0537' },
        },
        {
            id: EARTH_NODE_CLAW_HURL,
            title: 'Hurling Claws',
            description: 'Throw a charged rock from halfway through your claw dash.',
            flavorText: 'The dash is the windup. The rock leaves at the turn.',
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
            modifiesAbility: { from: '0111', to: '0111' },
        },
    ],
};
