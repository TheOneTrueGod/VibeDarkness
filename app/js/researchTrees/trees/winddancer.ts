import { MISSION_REWARD_REQUIREMENT, type ResearchTreeDef } from '../types';
import { CORE_ITEM_IDS } from '../../games/minion_battles/character_defs/items';
import { RESEARCH_TREE_ICON_WINDDANCER } from '../researchTreeChrome';
import {
    GALE_SPIN_ABILITY_ID,
    SWIFT_DASH_ABILITY_ID,
    WHIRLING_EDGE_ABILITY_ID,
    WIND_BLADE_ABILITY_ID,
    WIND_SLASH_ABILITY_ID,
} from '../../games/minion_battles/card_defs/17_winddancer_core/winddancerConstants';

export const WINDDANCER_TREE_ID = 'winddancer_core';
export const WINDDANCER_NODE_CORE = 'winddancer_core';
export const WINDDANCER_NODE_WIND_SLASH = 'winddancer_wind_slash';
export const WINDDANCER_NODE_GALE_SPIN = 'winddancer_gale_spin';
export const WINDDANCER_NODE_WHIRLING_EDGE = 'winddancer_whirling_edge';

// Winddancer leans its remaining cost toward Vigor: a fast, mobile kit.
export const WINDDANCER_CORE_ATTUNEMENT_COST = 10;
export const WINDDANCER_CORE_VIGOR_COST = 8;
export const WINDDANCER_CORE_METAL_COST = 2;

export const WINDDANCER_WIND_SLASH_ATTUNEMENT_COST = 10;
export const WINDDANCER_WIND_SLASH_VIGOR_COST = 9;
export const WINDDANCER_WIND_SLASH_METAL_COST = 3;

export const WINDDANCER_GALE_SPIN_ATTUNEMENT_COST = 10;
export const WINDDANCER_GALE_SPIN_VIGOR_COST = 9;
export const WINDDANCER_GALE_SPIN_METAL_COST = 3;

export const WINDDANCER_WHIRLING_EDGE_ATTUNEMENT_COST = 10;
export const WINDDANCER_WHIRLING_EDGE_VIGOR_COST = 9;
export const WINDDANCER_WHIRLING_EDGE_METAL_COST = 3;

const CORE_SWAP_SOURCES = [
    CORE_ITEM_IDS.BasicCore,
    CORE_ITEM_IDS.WeaponsCore,
    CORE_ITEM_IDS.LightCore,
    CORE_ITEM_IDS.GravityCore,
    CORE_ITEM_IDS.EarthCore,
    CORE_ITEM_IDS.CommandCore,
    CORE_ITEM_IDS.BloodMageCore,
    CORE_ITEM_IDS.ArmoryCore,
    CORE_ITEM_IDS.StormCore,
] as const;

export const winddancerTree: ResearchTreeDef = {
    id: WINDDANCER_TREE_ID,
    title: 'Winddancer Core',
    category: 'cores',
    theme: 'winddancer',
    icon: RESEARCH_TREE_ICON_WINDDANCER,
    tags: ['core'],
    accessRequirements: [],
    nodes: [
        {
            id: WINDDANCER_NODE_CORE,
            title: 'Winddancer Core',
            description: 'You learn to throw curved wind blades, and to dash in place of a dodge.',
            flavorText: 'The wind never takes the straight road, and neither will your blades.',
            order: 5,
            tier: 10,
            position: { x: 180, y: 290 },
            prereqNodeIds: [],
            exclusiveWithNodeIds: [],
            requirements: [
                MISSION_REWARD_REQUIREMENT,
                { type: 'characterHasEquippedItem', itemId: CORE_ITEM_IDS.WinddancerCore },
            ],
            cost: {
                attunement: WINDDANCER_CORE_ATTUNEMENT_COST,
                vigor: WINDDANCER_CORE_VIGOR_COST,
                metal: WINDDANCER_CORE_METAL_COST,
            },
            effects: [
                ...CORE_SWAP_SOURCES.map((fromItemId) => ({
                    type: 'replaceEquippedItem' as const,
                    fromItemId,
                    toItemId: CORE_ITEM_IDS.WinddancerCore,
                })),
                { type: 'addCard', cardId: WIND_BLADE_ABILITY_ID },
                { type: 'replaceCard', fromCardId: '0101', toCardId: SWIFT_DASH_ABILITY_ID },
            ],
            modifiesAbility: { from: WIND_BLADE_ABILITY_ID, to: WIND_BLADE_ABILITY_ID },
        },
        {
            id: WINDDANCER_NODE_WIND_SLASH,
            title: 'Wind Slash',
            description: 'You learn to slide in close and cut a wide arc of wind in any direction you choose.',
            flavorText: 'Step in on a gust, and the blade is already behind you.',
            order: 10,
            tier: 11,
            position: { x: 420, y: 230 },
            prereqNodeIds: [WINDDANCER_NODE_CORE],
            exclusiveWithNodeIds: [],
            requirements: [
                { type: 'anyResearched', treeId: WINDDANCER_TREE_ID, nodeIds: [WINDDANCER_NODE_CORE] },
            ],
            cost: {
                attunement: WINDDANCER_WIND_SLASH_ATTUNEMENT_COST,
                vigor: WINDDANCER_WIND_SLASH_VIGOR_COST,
                metal: WINDDANCER_WIND_SLASH_METAL_COST,
            },
            effects: [{ type: 'addCard', cardId: WIND_SLASH_ABILITY_ID }],
            modifiesAbility: { from: WIND_SLASH_ABILITY_ID, to: WIND_SLASH_ABILITY_ID },
        },
        {
            id: WINDDANCER_NODE_GALE_SPIN,
            title: 'Gale Spin',
            description: 'You learn to spin up a gale while you walk, then loose it to throw back everything around you.',
            flavorText: 'Stand in the middle of it long enough, and the crowd leaves.',
            order: 11,
            tier: 11,
            position: { x: 420, y: 370 },
            prereqNodeIds: [WINDDANCER_NODE_CORE],
            exclusiveWithNodeIds: [],
            requirements: [
                { type: 'anyResearched', treeId: WINDDANCER_TREE_ID, nodeIds: [WINDDANCER_NODE_CORE] },
            ],
            cost: {
                attunement: WINDDANCER_GALE_SPIN_ATTUNEMENT_COST,
                vigor: WINDDANCER_GALE_SPIN_VIGOR_COST,
                metal: WINDDANCER_GALE_SPIN_METAL_COST,
            },
            effects: [{ type: 'addCard', cardId: GALE_SPIN_ABILITY_ID }],
            modifiesAbility: { from: GALE_SPIN_ABILITY_ID, to: GALE_SPIN_ABILITY_ID },
        },
        {
            id: WINDDANCER_NODE_WHIRLING_EDGE,
            title: 'Whirling Edge',
            description: 'You learn to throw a spinning blade that sweeps a wide loop and comes back to you.',
            flavorText: 'Throw it far enough, and the wind brings it home.',
            order: 12,
            tier: 11,
            position: { x: 420, y: 100 },
            prereqNodeIds: [WINDDANCER_NODE_CORE],
            exclusiveWithNodeIds: [],
            requirements: [
                { type: 'anyResearched', treeId: WINDDANCER_TREE_ID, nodeIds: [WINDDANCER_NODE_CORE] },
            ],
            cost: {
                attunement: WINDDANCER_WHIRLING_EDGE_ATTUNEMENT_COST,
                vigor: WINDDANCER_WHIRLING_EDGE_VIGOR_COST,
                metal: WINDDANCER_WHIRLING_EDGE_METAL_COST,
            },
            effects: [{ type: 'addCard', cardId: WHIRLING_EDGE_ABILITY_ID }],
            modifiesAbility: { from: WHIRLING_EDGE_ABILITY_ID, to: WHIRLING_EDGE_ABILITY_ID },
        },
    ],
};
