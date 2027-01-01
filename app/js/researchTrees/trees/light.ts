import { statPillToken } from '../../characterStats';
import { MISSION_REWARD_REQUIREMENT, PassiveStatKey, type ResearchTreeDef } from '../types';
import { CORE_ITEM_IDS } from '../../games/minion_battles/character_defs/items';
import { RESEARCH_TREE_ICON_LIGHT } from '../researchTreeChrome';
import { DescriptiveValue } from '../descriptiveValue';
import { TOOLTIP_HEALTH_COLOR } from '../../games/minion_battles/abilities/tooltipLineSegments';
import { LIGHT_BLAST_ABILITY_ID } from '../../games/minion_battles/card_defs/08_light_core/0801_LightBlast/0801Constants';
import { GATHER_LIGHT_ABILITY_ID, GATHER_LIGHT_WIDE_TAG } from '../../games/minion_battles/card_defs/08_light_core/0804_GatherLight/0804Constants';
import { IMBUED_BAT_ABILITY_ID } from '../../games/minion_battles/card_defs/08_light_core/0803_ImbuedBat/0803Constants';
import {
    LIGHT_SHIELD_FLARE_DAMAGE,
    LIGHT_SHIELD_FLARE_KNOCKBACK_TIER,
    LIGHT_SHIELD_FLARE_TAG,
    SHIELD_OF_LIGHT_ABILITY_ID,
} from '../../games/minion_battles/card_defs/08_light_core/0805_ShieldOfLight/0805Constants';
import {
    LIGHT_CORE_MISSION_START_AMOUNT,
    LIGHT_REGEN_ENABLED_ADD,
    MAX_LIGHT_RECOVERY_PER_ROUND,
} from '../../games/minion_battles/resources/Light';
import { LAY_HANDS_ABILITY_ID } from '../../games/minion_battles/card_defs/08_light_core/0806_LayHands/0806Constants';
import {
    WORD_COMMAND_ABILITY_ID,
    WORD_COMMAND_PET_COUNT,
    WORD_COMMAND_PET_HP,
} from '../../games/minion_battles/card_defs/08_light_core/0807_WordCommand/0807Constants';

export const LIGHT_TREE_ID = 'light_core';
export const LIGHT_NODE_CORE = 'light_core';
export const LIGHT_NODE_IMBUEMENT = 'light_imbuement';
export const LIGHT_NODE_GATHER_LIGHT = 'gather_light';
export const LIGHT_NODE_RADIANT_REACH = 'light_radiant_reach';
export const LIGHT_NODE_LIGHT_ATTUNED = 'light_attuned';
export const LIGHT_NODE_INCREASED_RADIANCE = 'increased_radiance';
export const LIGHT_NODE_SHIELD_OF_LIGHT = 'shield_of_light';
export const LIGHT_NODE_BLINDING_FLARE = 'blinding_flare';
export const LIGHT_NODE_LAY_HANDS = 'lay_hands';
export const LIGHT_NODE_WORD_COMMAND = 'word_command';
export const LIGHT_WORD_COMMAND_TIER = 11;
export const LIGHT_RADIANT_REACH_LEVELS = 2;
export const LIGHT_ATTUNED_TIER = 13;
export const LIGHT_SHIELD_TIER = 11;
export const LIGHT_SHIELD_FLARE_TIER = 12;
export const LIGHT_CORE_FOLLOWUP_TIER = 12;
export const LIGHT_IMBUEMENT_TIER = 11;
export const LIGHT_LAY_HANDS_TIER = 12;
export const LIGHT_INCREASED_RADIANCE_LEVELS = 2;
/** Light Blast radius multiplier at max rank (rank 1 is half the bonus). */
export const LIGHT_INCREASED_RADIANCE_RANGE_MULT = 1.5;
/** Extra Light Blast uses per Increased Radiance rank. */
export const LIGHT_INCREASED_RADIANCE_USES_PER_RANK = 1;
/** Cone outer radius multiplier at max rank (rank 1 is half the bonus). */
export const LIGHT_RADIANT_REACH_RANGE_MULT = 2;
/** Imbued Mace hit damage Radiant Reach adds (8 to 12) from rank 1; the light arc is unchanged. */
export const LIGHT_RADIANT_REACH_MACE_DAMAGE_ADD = 4;
/** Light Blast damage Increased Radiance adds (8 to 10) from rank 1. */
export const LIGHT_INCREASED_RADIANCE_DAMAGE_ADD = 2;

/**
 * Campaign research costs. Light leans Attunement (about half to two-thirds of each node),
 * every node asks for a little Vigor, and the remainder is metal. Totals climb from
 * about 20 at tier 10 toward about 40 at tier 15 — rounded, not interpolated to the unit.
 */
export const LIGHT_CORE_ATTUNEMENT_COST = 12;
export const LIGHT_CORE_VIGOR_COST = 3;
export const LIGHT_CORE_METAL_COST = 5;
/**
 * Max Health multiplier from Light Core: +40%. It scales base health and every flat Max Health bonus
 * (Healthy's +20 is worth +28), and research cards show those bonuses scaled.
 */
export const LIGHT_CORE_MAX_HEALTH_MULT = 1.4;
/** Movement points (max and per-round recovery) Light Core takes away. */
export const LIGHT_CORE_MOVEMENT_PENALTY = 1;

export const LIGHT_RADIANT_REACH_ATTUNEMENT_COST = 8;
export const LIGHT_RADIANT_REACH_VIGOR_COST = 2;
export const LIGHT_RADIANT_REACH_METAL_COST = 3;

export const LIGHT_IMBUEMENT_ATTUNEMENT_COST = 16;
export const LIGHT_IMBUEMENT_VIGOR_COST = 4;
export const LIGHT_IMBUEMENT_METAL_COST = 8;

export const LIGHT_GATHER_LIGHT_ATTUNEMENT_COST = 16;
export const LIGHT_GATHER_LIGHT_VIGOR_COST = 3;
export const LIGHT_GATHER_LIGHT_METAL_COST = 6;

export const LIGHT_INCREASED_RADIANCE_ATTUNEMENT_COST = 18;
export const LIGHT_INCREASED_RADIANCE_VIGOR_COST = 4;
export const LIGHT_INCREASED_RADIANCE_METAL_COST = 6;

export const LIGHT_SHIELD_ATTUNEMENT_COST = 20;
export const LIGHT_SHIELD_VIGOR_COST = 5;
export const LIGHT_SHIELD_METAL_COST = 7;

export const LIGHT_ATTUNED_ATTUNEMENT_COST = 18;
export const LIGHT_ATTUNED_VIGOR_COST = 6;
export const LIGHT_ATTUNED_METAL_COST = 8;

export const LIGHT_SHIELD_FLARE_ATTUNEMENT_COST = 22;
export const LIGHT_SHIELD_FLARE_VIGOR_COST = 4;
export const LIGHT_SHIELD_FLARE_METAL_COST = 10;

export const LIGHT_LAY_HANDS_ATTUNEMENT_COST = 22;
export const LIGHT_LAY_HANDS_VIGOR_COST = 5;
export const LIGHT_LAY_HANDS_METAL_COST = 9;

export const LIGHT_WORD_COMMAND_ATTUNEMENT_COST = 18;
export const LIGHT_WORD_COMMAND_VIGOR_COST = 5;
export const LIGHT_WORD_COMMAND_METAL_COST = 8;

export const lightTree: ResearchTreeDef = {
    id: LIGHT_TREE_ID,
    title: 'Light',
    category: 'cores',
    theme: 'light',
    icon: RESEARCH_TREE_ICON_LIGHT,
    tags: ['core'],
    accessRequirements: [],
    nodes: [
        {
            id: LIGHT_NODE_CORE,
            title: 'Light Core',
            description: `Channel the power of light into a blast of energy. Start each mission with {${LIGHT_CORE_MISSION_START_AMOUNT}} Light. ${statPillToken('health', `+${Math.round((LIGHT_CORE_MAX_HEALTH_MULT - 1) * 100)}%`)} {-${LIGHT_CORE_MOVEMENT_PENALTY}} movement.`,
            flavorText: 'Light does not ask permission to fill the dark.',
            order: 5,
            tier: 10,
            position: { x: 180, y: 290 },
            prereqNodeIds: [],
            exclusiveWithNodeIds: [],
            requirements: [
                MISSION_REWARD_REQUIREMENT,
                { type: 'characterHasEquippedItem', itemId: CORE_ITEM_IDS.LightCore },
            ],
            cost: {
                attunement: LIGHT_CORE_ATTUNEMENT_COST,
                vigor: LIGHT_CORE_VIGOR_COST,
                metal: LIGHT_CORE_METAL_COST,
            },
            effects: [
                { type: 'replaceEquippedItem', fromItemId: CORE_ITEM_IDS.BasicCore, toItemId: CORE_ITEM_IDS.LightCore },
                { type: 'replaceEquippedItem', fromItemId: CORE_ITEM_IDS.ArmoryCore, toItemId: CORE_ITEM_IDS.LightCore },
                { type: 'replaceEquippedItem', fromItemId: CORE_ITEM_IDS.StormCore, toItemId: CORE_ITEM_IDS.LightCore },
                { type: 'replaceEquippedItem', fromItemId: CORE_ITEM_IDS.WinddancerCore, toItemId: CORE_ITEM_IDS.LightCore },
                { type: 'addCard', cardId: LIGHT_BLAST_ABILITY_ID },
                { type: 'addCard', cardId: GATHER_LIGHT_ABILITY_ID },
                { type: 'grantMissionStartResource', resourceId: 'light', amount: LIGHT_CORE_MISSION_START_AMOUNT },
            ],
            passiveBonus: {
                [PassiveStatKey.MaxHealth]: { mult: LIGHT_CORE_MAX_HEALTH_MULT },
                [PassiveStatKey.MaxMovementPoints]: { add: -LIGHT_CORE_MOVEMENT_PENALTY },
                [PassiveStatKey.MovementRegenPerRound]: { add: -LIGHT_CORE_MOVEMENT_PENALTY },
            },
            modifiesAbility: { from: LIGHT_BLAST_ABILITY_ID, to: LIGHT_BLAST_ABILITY_ID },
        },
        {
            id: LIGHT_NODE_IMBUEMENT,
            title: 'Light Imbuement',
            description:
                'Gather Light also imbues your mace with light, exploding when you next strike your target.',
            order: 10,
            tier: LIGHT_IMBUEMENT_TIER,
            position: { x: 420, y: 290 },
            prereqNodeIds: [LIGHT_NODE_CORE],
            exclusiveWithNodeIds: [],
            requirements: [
                { type: 'anyResearched', treeId: LIGHT_TREE_ID, nodeIds: [LIGHT_NODE_CORE] },
            ],
            cost: {
                attunement: LIGHT_IMBUEMENT_ATTUNEMENT_COST,
                vigor: LIGHT_IMBUEMENT_VIGOR_COST,
                metal: LIGHT_IMBUEMENT_METAL_COST,
            },
            effects: [
                // Imbued Mace only — Gather Light (0804) already comes from Light Core and applies
                // the imbue buff when this node is owned. Deprecated 0802 is no longer granted.
                { type: 'addCard', cardId: IMBUED_BAT_ABILITY_ID },
            ],
        },
        {
            id: LIGHT_NODE_GATHER_LIGHT,
            title: 'Gather More Light',
            description: 'Gather Light collects light from more tiles',
            flavorText: 'Draw ambient light from nearby tiles into yourself.',
            order: 12,
            tier: LIGHT_CORE_FOLLOWUP_TIER,
            position: { x: 180, y: 420 },
            prereqNodeIds: [LIGHT_NODE_CORE],
            exclusiveWithNodeIds: [],
            requirements: [
                { type: 'anyResearched', treeId: LIGHT_TREE_ID, nodeIds: [LIGHT_NODE_CORE] },
            ],
            cost: {
                attunement: LIGHT_GATHER_LIGHT_ATTUNEMENT_COST,
                vigor: LIGHT_GATHER_LIGHT_VIGOR_COST,
                metal: LIGHT_GATHER_LIGHT_METAL_COST,
            },
            effects: [],
            abilityResearchModifiers: [
                {
                    abilitySpecification: { type: 'abilityId', abilityId: GATHER_LIGHT_ABILITY_ID },
                    addTags: [GATHER_LIGHT_WIDE_TAG],
                },
            ],
            modifiesAbility: { from: GATHER_LIGHT_ABILITY_ID, to: GATHER_LIGHT_ABILITY_ID },
        },
        {
            id: LIGHT_NODE_INCREASED_RADIANCE,
            title: 'Increased Radiance',
            description:
                `Increase Light Blast size by a {${DescriptiveValue.Huge}} amount and its damage by {${LIGHT_INCREASED_RADIANCE_DAMAGE_ADD}}, and get {${LIGHT_INCREASED_RADIANCE_USES_PER_RANK}} additional use of it per round.`,
            flavorText: 'The glow learns to take more of the room.',
            order: 14,
            tier: LIGHT_CORE_FOLLOWUP_TIER,
            position: { x: 20, y: 420 },
            prereqNodeIds: [LIGHT_NODE_CORE],
            exclusiveWithNodeIds: [],
            requirements: [
                { type: 'anyResearched', treeId: LIGHT_TREE_ID, nodeIds: [LIGHT_NODE_CORE] },
            ],
            cost: {
                attunement: LIGHT_INCREASED_RADIANCE_ATTUNEMENT_COST,
                vigor: LIGHT_INCREASED_RADIANCE_VIGOR_COST,
                metal: LIGHT_INCREASED_RADIANCE_METAL_COST,
            },
            effects: [],
            levels: LIGHT_INCREASED_RADIANCE_LEVELS,
            abilityResearchModifiers: [
                {
                    abilitySpecification: { type: 'abilityId', abilityId: LIGHT_BLAST_ABILITY_ID },
                    rangeMult: LIGHT_INCREASED_RADIANCE_RANGE_MULT,
                    maxUsesFlat: LIGHT_INCREASED_RADIANCE_USES_PER_RANK,
                    damageFlat: LIGHT_INCREASED_RADIANCE_DAMAGE_ADD,
                },
            ],
            modifiesAbility: { from: LIGHT_BLAST_ABILITY_ID, to: LIGHT_BLAST_ABILITY_ID },
        },
        {
            id: LIGHT_NODE_RADIANT_REACH,
            title: 'Radiant Reach',
            description:
                `Imbued Mace's hit deals {${LIGHT_RADIANT_REACH_MACE_DAMAGE_ADD}} more damage, and its light cone reaches a {${DescriptiveValue.Huge}} amount farther per rank (doubles at max).`,
            flavorText: 'Light stretches until the dark has nowhere left to stand.',
            order: 11,
            tier: 12,
            position: { x: 660, y: 290 },
            prereqNodeIds: [LIGHT_NODE_IMBUEMENT],
            exclusiveWithNodeIds: [],
            requirements: [
                { type: 'anyResearched', treeId: LIGHT_TREE_ID, nodeIds: [LIGHT_NODE_IMBUEMENT] },
            ],
            cost: {
                attunement: LIGHT_RADIANT_REACH_ATTUNEMENT_COST,
                vigor: LIGHT_RADIANT_REACH_VIGOR_COST,
                metal: LIGHT_RADIANT_REACH_METAL_COST,
            },
            effects: [],
            levels: LIGHT_RADIANT_REACH_LEVELS,
            abilityResearchModifiers: [
                {
                    abilitySpecification: { type: 'abilityId', abilityId: IMBUED_BAT_ABILITY_ID },
                    rangeMult: LIGHT_RADIANT_REACH_RANGE_MULT,
                    damageFlat: LIGHT_RADIANT_REACH_MACE_DAMAGE_ADD,
                },
            ],
            modifiesAbility: { from: IMBUED_BAT_ABILITY_ID, to: IMBUED_BAT_ABILITY_ID },
        },
        {
            id: LIGHT_NODE_LIGHT_ATTUNED,
            title: 'Light Attuned',
            description:
                `Recover Light at the start of each round from the brightness of your tile (up to {${MAX_LIGHT_RECOVERY_PER_ROUND}} per round).`,
            flavorText: 'Stand still long enough and the light starts to stay.',
            order: 13,
            tier: LIGHT_ATTUNED_TIER,
            position: { x: 20, y: 290 },
            prereqNodeIds: [LIGHT_NODE_CORE],
            exclusiveWithNodeIds: [],
            disabled: true,
            requirements: [
                { type: 'anyResearched', treeId: LIGHT_TREE_ID, nodeIds: [LIGHT_NODE_CORE] },
            ],
            cost: {
                attunement: LIGHT_ATTUNED_ATTUNEMENT_COST,
                vigor: LIGHT_ATTUNED_VIGOR_COST,
                metal: LIGHT_ATTUNED_METAL_COST,
            },
            effects: [],
            passiveBonus: {
                [PassiveStatKey.LightRegenEnabled]: { add: LIGHT_REGEN_ENABLED_ADD },
            },
        },
        {
            id: LIGHT_NODE_SHIELD_OF_LIGHT,
            title: 'Shield of Light',
            description: 'Wrap yourself in a yellowish shield that absorbs incoming damage.',
            flavorText: 'Hold still. Let the glow take the hit.',
            order: 15,
            tier: LIGHT_SHIELD_TIER,
            position: { x: 420, y: 420 },
            prereqNodeIds: [LIGHT_NODE_CORE],
            exclusiveWithNodeIds: [],
            requirements: [
                { type: 'anyResearched', treeId: LIGHT_TREE_ID, nodeIds: [LIGHT_NODE_CORE] },
            ],
            cost: {
                attunement: LIGHT_SHIELD_ATTUNEMENT_COST,
                vigor: LIGHT_SHIELD_VIGOR_COST,
                metal: LIGHT_SHIELD_METAL_COST,
            },
            effects: [
                { type: 'addCard', cardId: SHIELD_OF_LIGHT_ABILITY_ID },
            ],
            modifiesAbility: { from: SHIELD_OF_LIGHT_ABILITY_ID, to: SHIELD_OF_LIGHT_ABILITY_ID },
        },
        {
            id: LIGHT_NODE_BLINDING_FLARE,
            title: 'Blinding Flare',
            description:
                `When Shield of Light's block ends, it explodes around you, dealing {${LIGHT_SHIELD_FLARE_DAMAGE}} damage to nearby darkness creatures and {knocking them back}.`,
            flavorText: 'The shield does not only hold. It shoves the dark away.',
            order: 16,
            tier: LIGHT_SHIELD_FLARE_TIER,
            position: { x: 660, y: 420 },
            prereqNodeIds: [LIGHT_NODE_SHIELD_OF_LIGHT],
            exclusiveWithNodeIds: [],
            requirements: [
                { type: 'anyResearched', treeId: LIGHT_TREE_ID, nodeIds: [LIGHT_NODE_SHIELD_OF_LIGHT] },
            ],
            cost: {
                attunement: LIGHT_SHIELD_FLARE_ATTUNEMENT_COST,
                vigor: LIGHT_SHIELD_FLARE_VIGOR_COST,
                metal: LIGHT_SHIELD_FLARE_METAL_COST,
            },
            effects: [],
            abilityResearchModifiers: [
                {
                    abilitySpecification: { type: 'abilityId', abilityId: SHIELD_OF_LIGHT_ABILITY_ID },
                    explosionDamageFlat: LIGHT_SHIELD_FLARE_DAMAGE,
                    knockbackTier: LIGHT_SHIELD_FLARE_KNOCKBACK_TIER,
                    addTags: [LIGHT_SHIELD_FLARE_TAG],
                },
            ],
            modifiesAbility: { from: SHIELD_OF_LIGHT_ABILITY_ID, to: SHIELD_OF_LIGHT_ABILITY_ID },
        },
        {
            id: LIGHT_NODE_LAY_HANDS,
            title: 'Lay Hands',
            description:
                'Strike a target, and send the nearest light source flying at it.',
            flavorText: 'Touch the glow, and it remembers it was a flame.',
            order: 17,
            tier: LIGHT_LAY_HANDS_TIER,
            position: { x: 180, y: 550 },
            prereqNodeIds: [LIGHT_NODE_CORE],
            exclusiveWithNodeIds: [],
            requirements: [
                { type: 'anyResearched', treeId: LIGHT_TREE_ID, nodeIds: [LIGHT_NODE_CORE] },
            ],
            cost: {
                attunement: LIGHT_LAY_HANDS_ATTUNEMENT_COST,
                vigor: LIGHT_LAY_HANDS_VIGOR_COST,
                metal: LIGHT_LAY_HANDS_METAL_COST,
            },
            effects: [
                { type: 'addCard', cardId: LAY_HANDS_ABILITY_ID },
            ],
            modifiesAbility: { from: LAY_HANDS_ABILITY_ID, to: LAY_HANDS_ABILITY_ID },
        },
        {
            id: LIGHT_NODE_WORD_COMMAND,
            title: 'Word: Command',
            description:
                `Summon {${WORD_COMMAND_PET_COUNT}} leafy friends with {${WORD_COMMAND_PET_HP}:${TOOLTIP_HEALTH_COLOR}} health from a nest or one from the spores in the ground. {Lanternite Affinity}`,
            flavorText: 'Light has a voice. The small lights listen.',
            order: 18,
            tier: LIGHT_WORD_COMMAND_TIER,
            position: { x: 420, y: 160 },
            prereqNodeIds: [LIGHT_NODE_CORE],
            exclusiveWithNodeIds: [],
            requirements: [
                { type: 'anyResearched', treeId: LIGHT_TREE_ID, nodeIds: [LIGHT_NODE_CORE] },
            ],
            cost: {
                attunement: LIGHT_WORD_COMMAND_ATTUNEMENT_COST,
                vigor: LIGHT_WORD_COMMAND_VIGOR_COST,
                metal: LIGHT_WORD_COMMAND_METAL_COST,
            },
            effects: [
                { type: 'addCard', cardId: WORD_COMMAND_ABILITY_ID },
                { type: 'grantKeyword', keyword: 'lanterniteAffinity' },
            ],
            modifiesAbility: { from: WORD_COMMAND_ABILITY_ID, to: WORD_COMMAND_ABILITY_ID },
        },
    ],
};
