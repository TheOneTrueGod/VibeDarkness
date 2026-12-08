import { MISSION_REWARD_REQUIREMENT, type ResearchTreeDef } from '../types';
import { CORE_ITEM_IDS } from '../../games/minion_battles/character_defs/items';
import { RESEARCH_TREE_ICON_GRAVITY } from '../researchTreeChrome';

import {
    COLLAPSE_ABILITY_ID,
    COLLAPSE_UPGRADE_DAMAGE_FLAT,
    COLLAPSE_UPGRADE_MAX_TARGETS_FLAT,
    COLLAPSE_UPGRADE_RANGE_MULT,
    GRAVITY_CORE_MISSION_START_AMOUNT,
    GRAVITY_LOCUS_ABILITY_ID,
    GRAVITY_LOCUS_REPULSE_EXPLOSION_DAMAGE,
    GRAVITY_LOCUS_REPULSE_KNOCKBACK_TIER,
    GRAVITY_LOCUS_WIDE_LENGTH_MULT,
    GRAVITY_LOCUS_WIDE_WIDTH_MULT,
    GRAVITY_SHIELD_UPGRADE_HITS_FLAT,
    GRAVITY_SHIELD_UPGRADE_REFUND_BLOCKS_FLAT,
    GRAVITY_SHIELD_UPGRADE_SHIELD_FLAT,
    SINGULARITY_ABILITY_ID,
} from '../../games/minion_battles/card_defs/09_gravity_core/gravityConstants';

export const GRAVITY_TREE_ID = 'gravity_core';
export const GRAVITY_NODE_CORE = 'gravity_core';
export const GRAVITY_NODE_GRAVITY_LOCUS = 'gravity_locus';
export const GRAVITY_NODE_GRAVITY_INVERSION = 'gravity_inversion';
export const GRAVITY_NODE_EASE_BURDENS = 'gravity_ease_burdens';
export const GRAVITY_NODE_REPULSE = 'gravity_repulse';
export const GRAVITY_NODE_COLLAPSE = 'gravity_collapse';
export const GRAVITY_NODE_LEADEN_SHIELD = 'gravity_leaden_shield';
export const GRAVITY_NODE_LANDSLIDE = 'gravity_landslide';
export const GRAVITY_NODE_WIDE_LOCUS = 'gravity_wide_locus';
export const GRAVITY_NODE_SINGULARITY = 'gravity_singularity';

const GRAVITY_SHIELD_ABILITY_ID = '0904';

export const GRAVITY_CORE_ATTUNEMENT_COST = 13;
export const GRAVITY_CORE_VIGOR_COST = 5;
export const GRAVITY_CORE_METAL_COST = 2;

export const GRAVITY_LOCUS_ATTUNEMENT_COST = 16;
export const GRAVITY_LOCUS_VIGOR_COST = 5;
export const GRAVITY_LOCUS_METAL_COST = 1;

export const GRAVITY_REPULSE_ATTUNEMENT_COST = 18;
export const GRAVITY_REPULSE_VIGOR_COST = 5;
export const GRAVITY_REPULSE_METAL_COST = 1;

export const GRAVITY_LIFT_ATTUNEMENT_COST = 13;
export const GRAVITY_LIFT_VIGOR_COST = 5;
export const GRAVITY_LIFT_METAL_COST = 1;

export const GRAVITY_EASE_BURDENS_ATTUNEMENT_COST = 16;
export const GRAVITY_EASE_BURDENS_VIGOR_COST = 5;
export const GRAVITY_EASE_BURDENS_METAL_COST = 5;

export const GRAVITY_COLLAPSE_ATTUNEMENT_COST = 14;
export const GRAVITY_COLLAPSE_VIGOR_COST = 5;
export const GRAVITY_COLLAPSE_METAL_COST = 1;

export const GRAVITY_LEADEN_SHIELD_ATTUNEMENT_COST = 15;
export const GRAVITY_LEADEN_SHIELD_VIGOR_COST = 5;
export const GRAVITY_LEADEN_SHIELD_METAL_COST = 1;

export const GRAVITY_LANDSLIDE_ATTUNEMENT_COST = 18;
export const GRAVITY_LANDSLIDE_VIGOR_COST = 5;
export const GRAVITY_LANDSLIDE_METAL_COST = 1;

export const GRAVITY_WIDE_LOCUS_ATTUNEMENT_COST = 18;
export const GRAVITY_WIDE_LOCUS_VIGOR_COST = 5;
export const GRAVITY_WIDE_LOCUS_METAL_COST = 1;

export const GRAVITY_SINGULARITY_ATTUNEMENT_COST = 15;
export const GRAVITY_SINGULARITY_VIGOR_COST = 5;
export const GRAVITY_SINGULARITY_METAL_COST = 1;

export const gravityTree: ResearchTreeDef = {
    id: GRAVITY_TREE_ID,
    title: 'Gravity',
    category: 'cores',
    theme: 'gravity',
    icon: RESEARCH_TREE_ICON_GRAVITY,
    tags: ['core'],
    accessRequirements: [],
    nodes: [
        {
            id: GRAVITY_NODE_CORE,
            title: 'Gravity Core',
            description:
                `You learn to feel the pull between things, and to grip it. Danger passing close strengthens your grip, and you can wrap an ally in it to shield them. Start each mission with {${GRAVITY_CORE_MISSION_START_AMOUNT}} Gravity.`,
            flavorText: 'Everything leans on everything else. You learn to lean back.',
            order: 5,
            tier: 10,
            position: { x: 180, y: 290 },
            prereqNodeIds: [],
            exclusiveWithNodeIds: [],
            requirements: [
                MISSION_REWARD_REQUIREMENT,
                { type: 'characterHasEquippedItem', itemId: CORE_ITEM_IDS.GravityCore },
            ],
            cost: {
                attunement: GRAVITY_CORE_ATTUNEMENT_COST,
                vigor: GRAVITY_CORE_VIGOR_COST,
                metal: GRAVITY_CORE_METAL_COST,
            },
            effects: [
                { type: 'replaceEquippedItem', fromItemId: CORE_ITEM_IDS.BasicCore, toItemId: CORE_ITEM_IDS.GravityCore },
                { type: 'replaceEquippedItem', fromItemId: CORE_ITEM_IDS.LightCore, toItemId: CORE_ITEM_IDS.GravityCore },
                { type: 'replaceEquippedItem', fromItemId: CORE_ITEM_IDS.ArmoryCore, toItemId: CORE_ITEM_IDS.GravityCore },
                { type: 'replaceEquippedItem', fromItemId: CORE_ITEM_IDS.StormCore, toItemId: CORE_ITEM_IDS.GravityCore },
                { type: 'replaceEquippedItem', fromItemId: CORE_ITEM_IDS.WinddancerCore, toItemId: CORE_ITEM_IDS.GravityCore },
                { type: 'addCard', cardId: '0902' },
                { type: 'addCard', cardId: '0904' },
                { type: 'grantMissionStartResource', resourceId: 'gravity', amount: GRAVITY_CORE_MISSION_START_AMOUNT },
            ],
            modifiesAbility: { from: '0902', to: '0902' },
        },
        {
            id: GRAVITY_NODE_GRAVITY_LOCUS,
            title: 'Gravity Locus',
            description:
                'You learn to fix the pull to one spot, drawing enemies in or driving them away.',
            flavorText: 'You tie a knot in the pull, and the ground bends around it.',
            order: 10,
            tier: 11,
            position: { x: 420, y: 290 },
            prereqNodeIds: [GRAVITY_NODE_CORE],
            exclusiveWithNodeIds: [],
            requirements: [
                { type: 'anyResearched', treeId: GRAVITY_TREE_ID, nodeIds: [GRAVITY_NODE_CORE] },
            ],
            cost: {
                attunement: GRAVITY_LOCUS_ATTUNEMENT_COST,
                vigor: GRAVITY_LOCUS_VIGOR_COST,
                metal: GRAVITY_LOCUS_METAL_COST,
            },
            effects: [
                { type: 'addCard', cardId: '0901' },
            ],
            modifiesAbility: { from: '0901', to: '0901' },
        },
        {
            id: GRAVITY_NODE_REPULSE,
            title: 'Repulse',
            description:
                "You learn to end Gravity Locus with one last, stronger pulse that throws enemies clear.",
            flavorText: 'What was pulled together does not stay together.',
            order: 11,
            tier: 12,
            position: { x: 620, y: 290 },
            prereqNodeIds: [GRAVITY_NODE_GRAVITY_LOCUS],
            exclusiveWithNodeIds: [],
            requirements: [
                { type: 'anyResearched', treeId: GRAVITY_TREE_ID, nodeIds: [GRAVITY_NODE_GRAVITY_LOCUS] },
            ],
            cost: {
                attunement: GRAVITY_REPULSE_ATTUNEMENT_COST,
                vigor: GRAVITY_REPULSE_VIGOR_COST,
                metal: GRAVITY_REPULSE_METAL_COST,
            },
            effects: [],
            abilityResearchModifiers: [
                {
                    abilitySpecification: { type: 'abilityId', abilityId: GRAVITY_LOCUS_ABILITY_ID },
                    explosionDamageFlat: GRAVITY_LOCUS_REPULSE_EXPLOSION_DAMAGE,
                    knockbackTier: GRAVITY_LOCUS_REPULSE_KNOCKBACK_TIER,
                    addTags: ['GravityRepulse'],
                },
            ],
            modifiesAbility: { from: '0901', to: '0901' },
        },
        {
            id: GRAVITY_NODE_GRAVITY_INVERSION,
            title: 'Lift',
            description: 'Reverse gravity under their feet, then bring them crashing back down.',
            flavorText: 'For a moment, the ground forgets them.',
            order: 12,
            tier: 11,
            position: { x: 180, y: 420 },
            prereqNodeIds: [GRAVITY_NODE_CORE],
            exclusiveWithNodeIds: [],
            requirements: [
                { type: 'anyResearched', treeId: GRAVITY_TREE_ID, nodeIds: [GRAVITY_NODE_CORE] },
            ],
            cost: {
                attunement: GRAVITY_LIFT_ATTUNEMENT_COST,
                vigor: GRAVITY_LIFT_VIGOR_COST,
                metal: GRAVITY_LIFT_METAL_COST,
            },
            effects: [
                { type: 'addCard', cardId: '0903' },
            ],
        },
        {
            id: GRAVITY_NODE_EASE_BURDENS,
            title: 'Ease Burdens',
            description: 'You learn to lift the weight from an ally, so they move faster than the world around them.',
            flavorText: 'Lift the weight from one pair of shoulders and the whole world feels heavier.',
            order: 15,
            tier: 12,
            position: { x: 180, y: 160 },
            prereqNodeIds: [GRAVITY_NODE_CORE],
            exclusiveWithNodeIds: [],
            requirements: [
                { type: 'anyResearched', treeId: GRAVITY_TREE_ID, nodeIds: [GRAVITY_NODE_CORE] },
            ],
            cost: {
                attunement: GRAVITY_EASE_BURDENS_ATTUNEMENT_COST,
                vigor: GRAVITY_EASE_BURDENS_VIGOR_COST,
                metal: GRAVITY_EASE_BURDENS_METAL_COST,
            },
            effects: [
                { type: 'addCard', cardId: '0906' },
            ],
        },
        {
            id: GRAVITY_NODE_COLLAPSE,
            title: 'Collapse',
            description:
                'Use your mastery of gravity to pull them in, setting them up for the followup strike.',
            flavorText: 'Everything leans toward you, and then it lands.',
            order: 13,
            tier: 11,
            position: { x: 420, y: 420 },
            prereqNodeIds: [GRAVITY_NODE_CORE],
            exclusiveWithNodeIds: [],
            requirements: [
                { type: 'anyResearched', treeId: GRAVITY_TREE_ID, nodeIds: [GRAVITY_NODE_CORE] },
            ],
            cost: {
                attunement: GRAVITY_COLLAPSE_ATTUNEMENT_COST,
                vigor: GRAVITY_COLLAPSE_VIGOR_COST,
                metal: GRAVITY_COLLAPSE_METAL_COST,
            },
            effects: [
                { type: 'addCard', cardId: '0905' },
            ],
        },
        {
            id: GRAVITY_NODE_LEADEN_SHIELD,
            title: 'Leaden Shield',
            description:
                'You learn to pull the air around an ally tighter still. Gravity Shield blocks more of each hit, lasts more hits, and gives back Gravity on its first 4 blocks.',
            flavorText: 'Blades sink into it like stones into mud.',
            order: 14,
            tier: 12,
            position: { x: 420, y: 160 },
            prereqNodeIds: [GRAVITY_NODE_CORE],
            exclusiveWithNodeIds: [],
            requirements: [
                { type: 'anyResearched', treeId: GRAVITY_TREE_ID, nodeIds: [GRAVITY_NODE_CORE] },
            ],
            cost: {
                attunement: GRAVITY_LEADEN_SHIELD_ATTUNEMENT_COST,
                vigor: GRAVITY_LEADEN_SHIELD_VIGOR_COST,
                metal: GRAVITY_LEADEN_SHIELD_METAL_COST,
            },
            effects: [],
            abilityResearchModifiers: [
                {
                    abilitySpecification: { type: 'abilityId', abilityId: GRAVITY_SHIELD_ABILITY_ID },
                    shieldFlat: GRAVITY_SHIELD_UPGRADE_SHIELD_FLAT,
                    shieldHitsFlat: GRAVITY_SHIELD_UPGRADE_HITS_FLAT,
                    triggerCapFlat: GRAVITY_SHIELD_UPGRADE_REFUND_BLOCKS_FLAT,
                },
            ],
            modifiesAbility: { from: GRAVITY_SHIELD_ABILITY_ID, to: GRAVITY_SHIELD_ABILITY_ID },
        },
        {
            id: GRAVITY_NODE_LANDSLIDE,
            title: 'Landslide',
            description:
                'You learn to haul from farther away. Collapse reaches further, pulls more enemies and hits harder.',
            flavorText: 'The whole slope comes down at once.',
            order: 16,
            tier: 12,
            position: { x: 620, y: 420 },
            prereqNodeIds: [GRAVITY_NODE_COLLAPSE],
            exclusiveWithNodeIds: [],
            requirements: [
                { type: 'anyResearched', treeId: GRAVITY_TREE_ID, nodeIds: [GRAVITY_NODE_COLLAPSE] },
            ],
            cost: {
                attunement: GRAVITY_LANDSLIDE_ATTUNEMENT_COST,
                vigor: GRAVITY_LANDSLIDE_VIGOR_COST,
                metal: GRAVITY_LANDSLIDE_METAL_COST,
            },
            effects: [],
            abilityResearchModifiers: [
                {
                    abilitySpecification: { type: 'abilityId', abilityId: COLLAPSE_ABILITY_ID },
                    damageFlat: COLLAPSE_UPGRADE_DAMAGE_FLAT,
                    maxTargetsFlat: COLLAPSE_UPGRADE_MAX_TARGETS_FLAT,
                    rangeMult: COLLAPSE_UPGRADE_RANGE_MULT,
                },
            ],
            modifiesAbility: { from: COLLAPSE_ABILITY_ID, to: COLLAPSE_ABILITY_ID },
        },
        {
            id: GRAVITY_NODE_WIDE_LOCUS,
            title: 'Wide Locus',
            description:
                "You learn to spread Gravity Locus's hold. Pull reaches further from its center, and Push runs twice as far ahead and wider.",
            flavorText: 'The ground bends a little further every time.',
            order: 17,
            tier: 12,
            position: { x: 620, y: 160 },
            prereqNodeIds: [GRAVITY_NODE_GRAVITY_LOCUS],
            exclusiveWithNodeIds: [],
            requirements: [
                { type: 'anyResearched', treeId: GRAVITY_TREE_ID, nodeIds: [GRAVITY_NODE_GRAVITY_LOCUS] },
            ],
            cost: {
                attunement: GRAVITY_WIDE_LOCUS_ATTUNEMENT_COST,
                vigor: GRAVITY_WIDE_LOCUS_VIGOR_COST,
                metal: GRAVITY_WIDE_LOCUS_METAL_COST,
            },
            effects: [],
            abilityResearchModifiers: [
                {
                    abilitySpecification: { type: 'abilityId', abilityId: GRAVITY_LOCUS_ABILITY_ID },
                    lengthMult: GRAVITY_LOCUS_WIDE_LENGTH_MULT,
                    widthMult: GRAVITY_LOCUS_WIDE_WIDTH_MULT,
                },
            ],
            modifiesAbility: { from: GRAVITY_LOCUS_ABILITY_ID, to: GRAVITY_LOCUS_ABILITY_ID },
        },
        {
            id: GRAVITY_NODE_SINGULARITY,
            title: 'Singularity',
            description: 'Focus gravitational disturbances to create a micro black hole, then launch it.',
            flavorText: 'A pinprick of night that drinks the light around it.',
            order: 18,
            tier: 11,
            position: { x: 180, y: 550 },
            prereqNodeIds: [GRAVITY_NODE_CORE],
            exclusiveWithNodeIds: [],
            requirements: [
                { type: 'anyResearched', treeId: GRAVITY_TREE_ID, nodeIds: [GRAVITY_NODE_CORE] },
            ],
            cost: {
                attunement: GRAVITY_SINGULARITY_ATTUNEMENT_COST,
                vigor: GRAVITY_SINGULARITY_VIGOR_COST,
                metal: GRAVITY_SINGULARITY_METAL_COST,
            },
            effects: [
                { type: 'addCard', cardId: SINGULARITY_ABILITY_ID },
            ],
        },
    ],
};
