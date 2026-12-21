import { describe, expect, it } from 'vitest';
import '../../../abilities/AbilityRegistry';
import {
    CORE_UPGRADE_CH3,
    CORE_UPGRADE_CH3_MISSION_ID,
    CORE_UPGRADE_CORE_HIGH_RANK_OFFERS,
    CORE_UPGRADE_CORE_OFFERS_PER_PICK,
    coreUpgradeChoiceId,
} from './coreUpgrade';
import { MISSION_MAP } from '../../index';
import { overlayPendingResearchGrants, resolveResearchRewardSlots } from '../../researchRewardSlots';
import type { ChoicePhrase } from '../../storyTypes';
import { KNOWLEDGE_RESEARCH } from '../../../../../accountKnowledge';
import { CORE_ITEM_IDS } from '../../../character_defs/items';
import { getResearchNodeChromeTree, getResearchTree } from '../../../../../researchTrees/list';
import {
    BRIGHT_RESERVES_LIGHT_MAX_ADD,
    BRIGHT_RESERVES_MAX_HEALTH_ADD,
    DEEP_WELL_GRAVITY_MAX_ADD,
    DEEP_WELL_GRAVITY_MAX_PER_ROUND_ADD,
    DEEP_WELL_GRAVITY_MIN_PER_ROUND_ADD,
    SPARE_CHARGE_MAX_ADD,
    STORED_STATIC_ADD,
    TRAINING_NODE_BRIGHT_RESERVES,
    TRAINING_NODE_DEEP_WELL,
    TRAINING_NODE_EARTH_ATTUNED,
    TRAINING_NODE_EMPOWER_PET,
    TRAINING_NODE_HEALTHY,
    TRAINING_NODE_LONGER_GALE,
    TRAINING_NODE_MIGHTY,
    TRAINING_NODE_MORE_BLADES,
    TRAINING_NODE_SECOND_EDGE,
    TRAINING_NODE_SPARE_CHARGE,
    TRAINING_NODE_STORED_STATIC,
    TRAINING_NODE_STRONGER_SLASH,
    TRAINING_TREE_ID,
    trainingTree,
} from '../../../../../researchTrees/trees/training';
import {
    EARTH_CHAPTER3_UPGRADE_TIER,
    EARTH_NODE_CLAW_HURL,
    EARTH_NODE_EARTH_CORE,
    EARTH_NODE_SLIDE_WALL,
    EARTH_NODE_STONE_TOMB,
    EARTH_NODE_ROCK_WALL,
    EARTH_TREE_ID,
    earthTree,
} from '../../../../../researchTrees/trees/earth';
import { LIGHT_CORE_MAX_HEALTH_MULT, LIGHT_NODE_CORE, LIGHT_TREE_ID } from '../../../../../researchTrees/trees/light';
import { CAMPSITE_CH3_TRAINING } from './campsite';
import { getDefaultHp, PLAYER_CHARACTER_ID } from '../../../game/units/unit_defs/unitDef';
import { ARMORY_NODE_CORE, ARMORY_TREE_ID } from '../../../../../researchTrees/trees/armory';
import { STORM_NODE_CORE, STORM_TREE_ID } from '../../../../../researchTrees/trees/storm';
import { GRAVITY_NODE_CORE, GRAVITY_TREE_ID } from '../../../../../researchTrees/trees/gravity';
import { GRAVITY_CORE_MAX } from '../../../character_defs/items/core/018_core_gravity';
import { getGravityRatesPerRound } from '../../../resources/Gravity';
import {
    GRAVITY_MAX_PER_ROUND_PROJECTILES,
    GRAVITY_MAX_PER_ROUND_UNITS,
    GRAVITY_MIN_PER_ROUND,
} from '../../../card_defs/09_gravity_core/gravityConstants';
import {
    COMMAND_CORE_NODE_LOYAL_COMPANION,
    COMMAND_CORE_TREE_ID,
    commandCoreTree,
} from '../../../../../researchTrees/trees/command_core';
import { buildTinyBattleEngine, placePlayerFromLoadout, TINY_BATTLE_PLAYER_ID } from '../../../testing/harness/buildTinyBattleEngine';
import { LIGHT_STARTING_MAX } from '../../../resources/Light';
import { type Charge, CHARGE_MAX, CHARGE_MISSION_START, CHARGE_PER_ROUND } from '../../../resources/Charge';
import { STATIC_MAX, STATIC_MISSION_START } from '../../../resources/Static';
import { GATHER_LIGHT_ABILITY_ID } from '../../../card_defs/08_light_core/0804_GatherLight/0804Constants';
import { researchTagsAllowedBySlot } from '../../../../../researchTrees/types';
import {
    GALE_SPIN_ABILITY_ID,
    GALE_SPIN_EXTRA_TURNS,
    WHIRLING_EDGE_ABILITY_ID,
    WHIRLING_EDGE_EXTRA_THROWS,
    WIND_BLADE_ABILITY_ID,
    WIND_BLADE_EXTRA_BLADES,
    WIND_SLASH_ABILITY_ID,
    WIND_SLASH_STRONG_DAMAGE_ADD,
    WIND_SLASH_STRONG_EXTRA_TARGETS,
} from '../../../card_defs/17_winddancer_core/winddancerConstants';
import {
    WINDDANCER_NODE_CORE,
    WINDDANCER_NODE_GALE_SPIN,
    WINDDANCER_NODE_WHIRLING_EDGE,
    WINDDANCER_TREE_ID,
} from '../../../../../researchTrees/trees/winddancer';

const KNOWLEDGE = { [KNOWLEDGE_RESEARCH]: true };

function choicePhrases(): ChoicePhrase[] {
    return CORE_UPGRADE_CH3.postMissionStory.phrases.filter((p): p is ChoicePhrase => p.type === 'choice');
}

const CORE_SLOT_COUNT = CORE_UPGRADE_CORE_OFFERS_PER_PICK;

function offeredRows(
    researchTrees: Record<string, string[]>,
    equipment: string[],
    seed = 'seed',
    researchNodeLevels = {},
): { slotIndex: number; treeId: string; nodeId: string }[] {
    const slots = choicePhrases()[0].researchRewardSlots ?? [];
    return resolveResearchRewardSlots(slots, researchTrees, equipment, seed, {
        accountKnowledge: KNOWLEDGE,
        researchNodeLevels,
    }).map((row) => {
        const action = row.action as { treeId: string; nodeId: string };
        return { slotIndex: Number(row.id.replace('slot_', '')), treeId: action.treeId, nodeId: action.nodeId };
    });
}

/** Training-tree offers only (the core slots come first and are checked on their own). */
function offeredNodeIds(
    researchTrees: Record<string, string[]>,
    equipment: string[],
    seed = 'seed',
    researchNodeLevels = {},
): string[] {
    return offeredRows(researchTrees, equipment, seed, researchNodeLevels)
        .filter((row) => row.slotIndex >= CORE_SLOT_COUNT)
        .map((row) => {
            expect(row.treeId).toBe(TRAINING_TREE_ID);
            return row.nodeId;
        });
}

function rankOf(nodeId: string): number | undefined {
    return earthTree.nodes.find((n) => n.id === nodeId)?.tier;
}

describe('Chapter 3 Core Upgrade', () => {
    it('replaces the opening campsite under the same mission id', () => {
        expect(MISSION_MAP[CORE_UPGRADE_CH3_MISSION_ID]).toBe(CORE_UPGRADE_CH3);
        expect(CORE_UPGRADE_CH3.missionType).toBe('coreUpgrade');
        expect(CORE_UPGRADE_CH3.name).toBe('Core Upgrade');
        expect(CORE_UPGRADE_CH3.skipBattle).toBe(true);
    });

    it('asks for a single pick of rank 11–12 core research then rank 11 Training', () => {
        const picks = choicePhrases();
        expect(picks.map((p) => p.choiceId)).toEqual([coreUpgradeChoiceId(1)]);
        for (const pick of picks) {
            const slots = pick.researchRewardSlots ?? [];
            slots.slice(0, CORE_SLOT_COUNT).forEach((slot, i) => {
                expect(slot).toMatchObject({ tag: 'core', random: true, minTier: 11, maxTier: 12 });
                expect('preferHighestTier' in slot && slot.preferHighestTier === true)
                    .toBe(i < CORE_UPGRADE_CORE_HIGH_RANK_OFFERS);
            });
            for (const slot of slots.slice(CORE_SLOT_COUNT)) {
                expect(slot).toMatchObject({ treeId: TRAINING_TREE_ID, random: true, minTier: 11, maxTier: 11 });
            }
        }
    });

    it('offers Earth core upgrades, the high-rank slots only at rank 12 while any is left', () => {
        const research = { [EARTH_TREE_ID]: [EARTH_NODE_EARTH_CORE, EARTH_NODE_STONE_TOMB] };
        const rank12 = new Set([EARTH_NODE_ROCK_WALL, EARTH_NODE_SLIDE_WALL, EARTH_NODE_CLAW_HURL]);
        const seenRank12 = new Set<string>();
        for (let i = 0; i < 40; i++) {
            const core = offeredRows(research, [CORE_ITEM_IDS.EarthCore], `earth-${i}`)
                .filter((row) => row.slotIndex < CORE_SLOT_COUNT);
            expect(core).toHaveLength(CORE_SLOT_COUNT);
            for (const row of core) {
                expect(row.treeId).toBe(EARTH_TREE_ID);
                if (row.slotIndex < CORE_UPGRADE_CORE_HIGH_RANK_OFFERS) {
                    expect(rankOf(row.nodeId), row.nodeId).toBe(EARTH_CHAPTER3_UPGRADE_TIER);
                    seenRank12.add(row.nodeId);
                }
            }
        }
        expect([...seenRank12].sort()).toEqual([...rank12].sort());
    });

    it('lets a high-rank slot fall back to rank 11 once no rank 12 node is left', () => {
        // Earth Core alone: Impact Wall and Hurling Claws are the only rank 12 nodes, so two high-rank slots use them up.
        const rows = offeredRows({ [EARTH_TREE_ID]: [EARTH_NODE_EARTH_CORE] }, [CORE_ITEM_IDS.EarthCore])
            .filter((row) => row.slotIndex < CORE_SLOT_COUNT);
        const highRank = rows.filter((row) => row.slotIndex < CORE_UPGRADE_CORE_HIGH_RANK_OFFERS).map((r) => r.nodeId);
        expect(highRank.sort()).toEqual([EARTH_NODE_CLAW_HURL, EARTH_NODE_SLIDE_WALL].sort());
        const plain = rows.find((row) => row.slotIndex === CORE_SLOT_COUNT - 1);
        expect(rankOf(plain!.nodeId)).toBe(11);
    });

    it('offers Healthy and Mighty to anyone, and only the equipped core\'s Training node', () => {
        const earth = offeredNodeIds({ [EARTH_TREE_ID]: [EARTH_NODE_EARTH_CORE] }, [CORE_ITEM_IDS.EarthCore]);
        expect(earth.sort()).toEqual([TRAINING_NODE_HEALTHY, TRAINING_NODE_MIGHTY, TRAINING_NODE_EARTH_ATTUNED].sort());

        // Bright Reserves is a rest spot node: Core Upgrades never offer it.
        expect(offeredNodeIds({ [LIGHT_TREE_ID]: [LIGHT_NODE_CORE] }, [CORE_ITEM_IDS.LightCore])).not.toContain(TRAINING_NODE_BRIGHT_RESERVES);
        expect(offeredNodeIds({ [ARMORY_TREE_ID]: [ARMORY_NODE_CORE] }, [CORE_ITEM_IDS.ArmoryCore])).toContain(TRAINING_NODE_SPARE_CHARGE);
        expect(offeredNodeIds({ [STORM_TREE_ID]: [STORM_NODE_CORE] }, [CORE_ITEM_IDS.StormCore])).toContain(TRAINING_NODE_STORED_STATIC);
        expect(offeredNodeIds({ [GRAVITY_TREE_ID]: [GRAVITY_NODE_CORE] }, [CORE_ITEM_IDS.GravityCore])).toContain(TRAINING_NODE_DEEP_WELL);
        expect(offeredNodeIds({ [GRAVITY_TREE_ID]: [GRAVITY_NODE_CORE] }, [CORE_ITEM_IDS.BasicCore])).not.toContain(TRAINING_NODE_DEEP_WELL);
        expect(
            offeredNodeIds({ [COMMAND_CORE_TREE_ID]: [COMMAND_CORE_NODE_LOYAL_COMPANION] }, [CORE_ITEM_IDS.CommandCore]),
        ).toContain(TRAINING_NODE_EMPOWER_PET);
        expect(offeredNodeIds({}, [CORE_ITEM_IDS.BasicCore]).sort()).toEqual([TRAINING_NODE_HEALTHY, TRAINING_NODE_MIGHTY].sort());

        const windCore = offeredNodeIds({ [WINDDANCER_TREE_ID]: [WINDDANCER_NODE_CORE] }, [CORE_ITEM_IDS.WinddancerCore]);
        expect(windCore.sort()).toEqual([
            TRAINING_NODE_HEALTHY,
            TRAINING_NODE_MIGHTY,
            TRAINING_NODE_MORE_BLADES,
            TRAINING_NODE_STRONGER_SLASH,
        ].sort());
    });

    it('offers Longer Gale and Second Edge once those Winddancer cards are researched', () => {
        const research = {
            [WINDDANCER_TREE_ID]: [WINDDANCER_NODE_CORE, WINDDANCER_NODE_GALE_SPIN, WINDDANCER_NODE_WHIRLING_EDGE],
        };
        const expected = [
            TRAINING_NODE_HEALTHY,
            TRAINING_NODE_MIGHTY,
            TRAINING_NODE_MORE_BLADES,
            TRAINING_NODE_STRONGER_SLASH,
            TRAINING_NODE_LONGER_GALE,
            TRAINING_NODE_SECOND_EDGE,
        ];
        const seen = new Set<string>();
        for (let i = 0; i < 40; i++) {
            for (const id of offeredNodeIds(research, [CORE_ITEM_IDS.WinddancerCore], `wind-${i}`)) seen.add(id);
        }
        expect([...seen].sort()).toEqual([...expected].sort());
    });

    it('does not re-offer the first pick before the server echoes it back', () => {
        const stored = { researchTrees: { [EARTH_TREE_ID]: [EARTH_NODE_EARTH_CORE] }, researchNodeLevels: {} };
        const research = overlayPendingResearchGrants(stored, stored, [
            { treeId: TRAINING_TREE_ID, nodeId: TRAINING_NODE_EARTH_ATTUNED },
        ]);
        expect(offeredNodeIds(research.researchTrees, [CORE_ITEM_IDS.EarthCore], 'seed', research.researchNodeLevels))
            .not.toContain(TRAINING_NODE_EARTH_ATTUNED);
        // Once the server has applied it, the overlay does not add a second level.
        const echoed = overlayPendingResearchGrants(
            { researchTrees: { [TRAINING_TREE_ID]: [TRAINING_NODE_HEALTHY] }, researchNodeLevels: { [TRAINING_TREE_ID]: { [TRAINING_NODE_HEALTHY]: 1 } } },
            { researchTrees: {}, researchNodeLevels: {} },
            [{ treeId: TRAINING_TREE_ID, nodeId: TRAINING_NODE_HEALTHY }],
        );
        expect(echoed.researchNodeLevels[TRAINING_TREE_ID]?.[TRAINING_NODE_HEALTHY]).toBe(1);
    });
});

describe('Core-specific Training nodes', () => {
    it('draw in their core tree\'s chrome but live in Training', () => {
        const expected: Record<string, string> = {
            [TRAINING_NODE_EARTH_ATTUNED]: EARTH_TREE_ID,
            [TRAINING_NODE_EMPOWER_PET]: COMMAND_CORE_TREE_ID,
            [TRAINING_NODE_BRIGHT_RESERVES]: LIGHT_TREE_ID,
            [TRAINING_NODE_SPARE_CHARGE]: ARMORY_TREE_ID,
            [TRAINING_NODE_STORED_STATIC]: STORM_TREE_ID,
            [TRAINING_NODE_DEEP_WELL]: GRAVITY_TREE_ID,
            [TRAINING_NODE_MORE_BLADES]: WINDDANCER_TREE_ID,
            [TRAINING_NODE_STRONGER_SLASH]: WINDDANCER_TREE_ID,
            [TRAINING_NODE_LONGER_GALE]: WINDDANCER_TREE_ID,
            [TRAINING_NODE_SECOND_EDGE]: WINDDANCER_TREE_ID,
        };
        for (const [nodeId, treeId] of Object.entries(expected)) {
            const node = trainingTree.nodes.find((n) => n.id === nodeId)!;
            expect(getResearchNodeChromeTree(node, trainingTree)).toBe(getResearchTree(treeId));
        }
        expect(commandCoreTree.nodes.some((n) => n.id === TRAINING_NODE_EMPOWER_PET)).toBe(false);
    });

    function spawn(equipment: string[], researchTrees: Record<string, string[]>) {
        const engine = buildTinyBattleEngine({ gridW: 10, gridH: 10, localPlayerId: TINY_BATTLE_PLAYER_ID });
        return placePlayerFromLoadout(engine, {
            playerId: TINY_BATTLE_PLAYER_ID,
            world: { x: 200, y: 200 },
            equipment,
            researchTrees,
        }).player;
    }

    it('Bright Reserves raises max Light and Max Health (scaled by Light Core), and leaves Gather Light alone', () => {
        const player = spawn([CORE_ITEM_IDS.LightCore], {
            [LIGHT_TREE_ID]: [LIGHT_NODE_CORE],
            [TRAINING_TREE_ID]: [TRAINING_NODE_BRIGHT_RESERVES],
        });
        const coreOnly = spawn([CORE_ITEM_IDS.LightCore], { [LIGHT_TREE_ID]: [LIGHT_NODE_CORE] });
        expect(player.getResource('light')?.max).toBe(LIGHT_STARTING_MAX + BRIGHT_RESERVES_LIGHT_MAX_ADD);
        expect(player.maxHp - coreOnly.maxHp).toBe(Math.round(BRIGHT_RESERVES_MAX_HEALTH_ADD * LIGHT_CORE_MAX_HEALTH_MULT));
        expect(coreOnly.maxHp).toBe(Math.round(getDefaultHp(PLAYER_CHARACTER_ID) * LIGHT_CORE_MAX_HEALTH_MULT));
        expect(player.abilityModifiers[GATHER_LIGHT_ABILITY_ID]?.resourceGainFlat).toBeUndefined();
    });

    it('Bright Reserves is offered at the chapter 3 training rest spot', () => {
        const choice = CAMPSITE_CH3_TRAINING.postMissionStory.phrases.find((p): p is ChoicePhrase => p.type === 'choice');
        const rows = resolveResearchRewardSlots(
            choice?.researchRewardSlots ?? [],
            { [LIGHT_TREE_ID]: [LIGHT_NODE_CORE] },
            [CORE_ITEM_IDS.LightCore],
            'seed',
            { accountKnowledge: KNOWLEDGE },
        );
        expect(rows.map((row) => (row.action as { nodeId: string }).nodeId)).toContain(TRAINING_NODE_BRIGHT_RESERVES);
    });

    it('opt-in tags only match slots that name them', () => {
        expect(researchTagsAllowedBySlot(['stat', 'restSpot'], undefined, undefined)).toBe(false);
        expect(researchTagsAllowedBySlot(['stat', 'restSpot'], undefined, ['restSpot'])).toBe(true);
        expect(researchTagsAllowedBySlot(['stat', 'restSpot'], 'restSpot', undefined)).toBe(true);
        expect(researchTagsAllowedBySlot(['stat'], undefined, undefined)).toBe(true);
    });

    it('Spare Charge raises max and starting Charge, not recovery', () => {
        const player = spawn([CORE_ITEM_IDS.ArmoryCore], {
            [ARMORY_TREE_ID]: [ARMORY_NODE_CORE],
            [TRAINING_TREE_ID]: [TRAINING_NODE_SPARE_CHARGE],
        });
        const charge = player.getResource('charge');
        expect(charge?.max).toBe(CHARGE_MAX + SPARE_CHARGE_MAX_ADD);
        expect(charge?.current).toBe(CHARGE_MISSION_START + SPARE_CHARGE_MAX_ADD);
        expect((charge as Charge | undefined)?.perRoundGain).toBe(CHARGE_PER_ROUND);
    });

    it('Stored Static raises max and starting Static', () => {
        const player = spawn([CORE_ITEM_IDS.StormCore], {
            [STORM_TREE_ID]: [STORM_NODE_CORE],
            [TRAINING_TREE_ID]: [TRAINING_NODE_STORED_STATIC],
        });
        const staticRes = player.getResource('static');
        expect(staticRes?.max).toBe(STATIC_MAX + STORED_STATIC_ADD);
        expect(staticRes?.current).toBe(STATIC_MISSION_START + STORED_STATIC_ADD);
    });

    it('Deep Well raises max Gravity and its floor and graze rates', () => {
        const player = spawn([CORE_ITEM_IDS.GravityCore], {
            [GRAVITY_TREE_ID]: [GRAVITY_NODE_CORE],
            [TRAINING_TREE_ID]: [TRAINING_NODE_DEEP_WELL],
        });
        expect(player.getResource('gravity')?.max).toBe(GRAVITY_CORE_MAX + DEEP_WELL_GRAVITY_MAX_ADD);
        expect(getGravityRatesPerRound(player)).toEqual({
            min: GRAVITY_MIN_PER_ROUND + DEEP_WELL_GRAVITY_MIN_PER_ROUND_ADD,
            maxUnits: GRAVITY_MAX_PER_ROUND_UNITS + DEEP_WELL_GRAVITY_MAX_PER_ROUND_ADD,
            maxProjectiles: GRAVITY_MAX_PER_ROUND_PROJECTILES + DEEP_WELL_GRAVITY_MAX_PER_ROUND_ADD,
        });
    });

    it('Winddancer Training nodes modify the cards the core already grants', () => {
        const player = spawn([CORE_ITEM_IDS.WinddancerCore], {
            [WINDDANCER_TREE_ID]: [WINDDANCER_NODE_CORE, WINDDANCER_NODE_GALE_SPIN, WINDDANCER_NODE_WHIRLING_EDGE],
            [TRAINING_TREE_ID]: [
                TRAINING_NODE_MORE_BLADES,
                TRAINING_NODE_STRONGER_SLASH,
                TRAINING_NODE_LONGER_GALE,
                TRAINING_NODE_SECOND_EDGE,
            ],
        });
        expect(player.abilityModifiers[WIND_BLADE_ABILITY_ID]?.repeatCountFlat).toBe(WIND_BLADE_EXTRA_BLADES);
        expect(player.abilityModifiers[WIND_SLASH_ABILITY_ID]?.damageFlat).toBe(WIND_SLASH_STRONG_DAMAGE_ADD);
        expect(player.abilityModifiers[WIND_SLASH_ABILITY_ID]?.maxTargetsFlat).toBe(WIND_SLASH_STRONG_EXTRA_TARGETS);
        expect(player.abilityModifiers[GALE_SPIN_ABILITY_ID]?.repeatCountFlat).toBe(GALE_SPIN_EXTRA_TURNS);
        expect(player.abilityModifiers[WHIRLING_EDGE_ABILITY_ID]?.repeatCountFlat).toBe(WHIRLING_EDGE_EXTRA_THROWS);
    });
});
