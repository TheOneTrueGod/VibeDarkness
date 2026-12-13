import { statPillToken } from '../../characterStats';
import { MISSION_REWARD_REQUIREMENT, PassiveStatKey, type ResearchTreeDef } from '../types';
import { CORE_ITEM_IDS } from '../../games/minion_battles/character_defs/items';
import { RESEARCH_TREE_ICON_ARMORY } from '../researchTreeChrome';
import {
    CREATE_MACE_ABILITY_ID,
    CREATE_SHIELD_ABILITY_ID,
    CREATE_SWORD_ABILITY_ID,
    DEPLOY_TURRET_ABILITY_ID,
    REPAIR_POST_ABILITY_ID,
} from '../../games/minion_battles/card_defs/10_armory_core/armoryConstants';
import { CHARGE_MISSION_START } from '../../games/minion_battles/resources/Charge';

export const ARMORY_TREE_ID = 'armory_core';
export const ARMORY_NODE_CORE = 'armory_core';
export const ARMORY_NODE_DEPLOY_TURRET = 'deploy_turret';
export const ARMORY_NODE_CREATE_SHIELD = 'create_shield';
export const ARMORY_NODE_REPAIR_POST = 'repair_post';

export const ARMORY_CORE_ATTUNEMENT_COST = 10;
export const ARMORY_CORE_VIGOR_COST = 5;
export const ARMORY_CORE_METAL_COST = 5;

export const ARMORY_TURRET_ATTUNEMENT_COST = 10;
export const ARMORY_TURRET_VIGOR_COST = 5;
export const ARMORY_TURRET_METAL_COST = 7;

export const ARMORY_SHIELD_ATTUNEMENT_COST = 10;
export const ARMORY_SHIELD_VIGOR_COST = 7;
export const ARMORY_SHIELD_METAL_COST = 5;

export const ARMORY_REPAIR_POST_ATTUNEMENT_COST = 10;
export const ARMORY_REPAIR_POST_VIGOR_COST = 6;
export const ARMORY_REPAIR_POST_METAL_COST = 6;

const CORE_SWAP_SOURCES = [
    CORE_ITEM_IDS.BasicCore,
    CORE_ITEM_IDS.WeaponsCore,
    CORE_ITEM_IDS.LightCore,
    CORE_ITEM_IDS.GravityCore,
    CORE_ITEM_IDS.EarthCore,
    CORE_ITEM_IDS.CommandCore,
    CORE_ITEM_IDS.BloodMageCore,
    CORE_ITEM_IDS.StormCore,
    CORE_ITEM_IDS.WinddancerCore,
] as const;

/** Flat max health granted by Armory Core. */
export const ARMORY_CORE_MAX_HEALTH_ADD = 20;

export const armoryTree: ResearchTreeDef = {
    id: ARMORY_TREE_ID,
    title: 'Armory Core',
    category: 'cores',
    theme: 'armory',
    icon: RESEARCH_TREE_ICON_ARMORY,
    tags: ['core'],
    accessRequirements: [],
    nodes: [
        {
            id: ARMORY_NODE_CORE,
            title: 'Armory Core',
            description:
                `You learn to use energy to shape weapons out of the ground. Start each mission with {${CHARGE_MISSION_START}} Charge. ${statPillToken('health', `+${ARMORY_CORE_MAX_HEALTH_ADD}`)}`,
            flavorText: 'Every stone holds a blade. You pour yourself into it, and draw it out.',
            order: 5,
            tier: 10,
            position: { x: 180, y: 290 },
            prereqNodeIds: [],
            exclusiveWithNodeIds: [],
            requirements: [
                MISSION_REWARD_REQUIREMENT,
                { type: 'characterHasEquippedItem', itemId: CORE_ITEM_IDS.ArmoryCore },
            ],
            cost: {
                attunement: ARMORY_CORE_ATTUNEMENT_COST,
                vigor: ARMORY_CORE_VIGOR_COST,
                metal: ARMORY_CORE_METAL_COST,
            },
            passiveBonus: {
                [PassiveStatKey.MaxHealth]: { add: ARMORY_CORE_MAX_HEALTH_ADD },
            },
            effects: [
                ...CORE_SWAP_SOURCES.map((fromItemId) => ({
                    type: 'replaceEquippedItem' as const,
                    fromItemId,
                    toItemId: CORE_ITEM_IDS.ArmoryCore,
                })),
                { type: 'addCard', cardId: CREATE_SWORD_ABILITY_ID },
                { type: 'addCard', cardId: CREATE_MACE_ABILITY_ID },
                { type: 'grantMissionStartResource', resourceId: 'charge', amount: CHARGE_MISSION_START },
            ],
            modifiesAbility: { from: CREATE_SWORD_ABILITY_ID, to: CREATE_SWORD_ABILITY_ID },
        },
        {
            id: ARMORY_NODE_DEPLOY_TURRET,
            title: 'Deploy Turret',
            description:
                'You learn to fold your spent weapons into a turret that fires at enemies in front of it.',
            flavorText: 'You gather what you have cast aside, and the ground forges it into a sentry.',
            order: 15,
            tier: 11,
            position: { x: 420, y: 290 },
            prereqNodeIds: [ARMORY_NODE_CORE],
            exclusiveWithNodeIds: [],
            requirements: [
                { type: 'anyResearched', treeId: ARMORY_TREE_ID, nodeIds: [ARMORY_NODE_CORE] },
            ],
            cost: {
                attunement: ARMORY_TURRET_ATTUNEMENT_COST,
                vigor: ARMORY_TURRET_VIGOR_COST,
                metal: ARMORY_TURRET_METAL_COST,
            },
            effects: [
                { type: 'addCard', cardId: DEPLOY_TURRET_ABILITY_ID },
            ],
            modifiesAbility: { from: DEPLOY_TURRET_ABILITY_ID, to: DEPLOY_TURRET_ABILITY_ID },
        },
        {
            id: ARMORY_NODE_CREATE_SHIELD,
            title: 'Create Shield',
            description:
                'You learn to shape a buckler that stores the energy of a blocked blow, then releases it.',
            flavorText: 'You learn to pull the earth up and shape it into a wall in your hand.',
            order: 16,
            tier: 11,
            position: { x: 420, y: 410 },
            prereqNodeIds: [ARMORY_NODE_CORE],
            exclusiveWithNodeIds: [],
            requirements: [
                { type: 'anyResearched', treeId: ARMORY_TREE_ID, nodeIds: [ARMORY_NODE_CORE] },
            ],
            cost: {
                attunement: ARMORY_SHIELD_ATTUNEMENT_COST,
                vigor: ARMORY_SHIELD_VIGOR_COST,
                metal: ARMORY_SHIELD_METAL_COST,
            },
            effects: [
                { type: 'addCard', cardId: CREATE_SHIELD_ABILITY_ID },
            ],
            modifiesAbility: { from: CREATE_SHIELD_ABILITY_ID, to: CREATE_SHIELD_ABILITY_ID },
        },
        {
            id: ARMORY_NODE_REPAIR_POST,
            title: 'Repair Post',
            description:
                'You learn to shape a post that heals the allies around it.',
            flavorText: 'The hands that forge blades can forge something that mends.',
            order: 17,
            tier: 11,
            position: { x: 420, y: 170 },
            prereqNodeIds: [ARMORY_NODE_CORE],
            exclusiveWithNodeIds: [],
            requirements: [
                { type: 'anyResearched', treeId: ARMORY_TREE_ID, nodeIds: [ARMORY_NODE_CORE] },
            ],
            cost: {
                attunement: ARMORY_REPAIR_POST_ATTUNEMENT_COST,
                vigor: ARMORY_REPAIR_POST_VIGOR_COST,
                metal: ARMORY_REPAIR_POST_METAL_COST,
            },
            effects: [
                { type: 'addCard', cardId: REPAIR_POST_ABILITY_ID },
            ],
            modifiesAbility: { from: REPAIR_POST_ABILITY_ID, to: REPAIR_POST_ABILITY_ID },
        },
    ],
};
