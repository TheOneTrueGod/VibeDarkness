import { describe, expect, it } from 'vitest';
import { TREMORSENSE_GRANT } from '../game/visibility/senses';
import { getAbility } from '../abilities/AbilityRegistry';
import { getAbilityModifier } from '../abilities/abilityModifierHelpers';
import { applyDamageModifier } from '../abilities/damageModifiers';
import { formatTooltipNumber } from '../abilities/tooltipTokens';
import { MORE_ROCK_HIT_COUNT, THROW_ROCK_BASE_DAMAGE } from '../card_defs/0107_ThrowRock/0107Ability';
import {
    GRAVITY_CORE_MISSION_START_AMOUNT,
    GRAVITY_LOCUS_ABILITY_ID,
    GRAVITY_LOCUS_REPULSE_EXPLOSION_DAMAGE,
} from '../card_defs/09_gravity_core/gravityConstants';
import { rocksItem } from '../character_defs/items/hands/001_rocks';
import { getDefaultHp, PLAYER_CHARACTER_ID } from '../game/units/unit_defs/unitDef';
import { computePassiveBonuses, getAddAtLevel, getMultBonusAtLevel } from '../../../researchTrees/passiveBonuses';
import { gravityRecoveryRangePerSecond } from '../resources/Gravity';
import { PASSIVE_STAT_LABELS } from '../../../researchTrees/passiveStatLabels';
import { PassiveStatKey, type ResearchNodeDef, type ResearchTreeDef } from '../../../researchTrees/types';
import { earthTree, EARTH_NODE_ROCK_SYNERGY_DAMAGE, EARTH_TREE_ID } from '../../../researchTrees/trees/earth';
import {
    GRAVITY_NODE_COLLAPSE,
    GRAVITY_NODE_CORE,
    GRAVITY_NODE_REPULSE,
    GRAVITY_TREE_ID,
    gravityTree,
} from '../../../researchTrees/trees/gravity';
import {
    TRAINING_HEALTHY_LEVELS,
    TRAINING_HEALTHY_MAX_HEALTH_ADD,
    TRAINING_MIGHTY_ATTACK_ADD,
    TRAINING_MIGHTY_DAMAGE_MULT_AT_MAX,
    TRAINING_MIGHTY_LEVELS,
    TRAINING_NODE_CORE,
    TRAINING_NODE_DARKVISION,
    TRAINING_NODE_DEEP_WELL,
    DEEP_WELL_GRAVITY_MAX_ADD,
    TRAINING_NODE_DOUBLE_PUNCH,
    TRAINING_NODE_EARTH_ATTUNED,
    TRAINING_NODE_HEALTHY,
    TRAINING_NODE_MIGHTY,
    TRAINING_NODE_TREMORSENSE,
    TRAINING_TREE_ID,
    trainingTree,
    TRAINING_CORE_ATTACK_ADD,
    TRAINING_CORE_MAX_HEALTH_ADD,
    EARTH_ATTUNED_CLAW_ABILITY_IDS,
} from '../../../researchTrees/trees/training';
import { getItemDef } from '../character_defs/items';
import { LIGHT_CORE_MOVEMENT_PENALTY, LIGHT_NODE_CORE, LIGHT_TREE_ID, lightTree } from '../../../researchTrees/trees/light';
import {
    NODE_MORE_ROCK,
    SHIELD_ROOT_NODE_ID,
    WEAPONS_TREE_ID,
    WEAPON_ITEM_SHIELD,
} from '../../../researchTrees/trees/weaponTreeIds';
import { weaponsTree } from '../../../researchTrees/trees/weapons';
import { MOVEMENT_BASE_MAX } from '../resources/Movement';
import { ATTACK_DAMAGE_MULT_PER_POINT } from '../../../researchTrees/types';
import { buildResearchNodePreview, type ResearchNodePreview } from './researchNodePreview';
import { armoryTree, ARMORY_NODE_CORE, ARMORY_TREE_ID } from '../../../researchTrees/trees/armory';
import '../abilities/AbilityRegistry';
import {
    CHARGE_MACE_ABILITY_ID,
    IMPROVISED_SWORD_ABILITY_ID,
    THROW_SWORD_ABILITY_ID,
    WHIRL_ABILITY_ID,
} from '../card_defs/10_armory_core/armoryConstants';

function nodeById(tree: ResearchTreeDef, id: string): ResearchNodeDef {
    const node = tree.nodes.find((entry) => entry.id === id);
    if (!node) throw new Error(`missing node ${id}`);
    return node;
}

function stat(preview: ResearchNodePreview, id: string) {
    return preview.stats.find((row) => row.id === id);
}

const ALL_DAMAGE = PASSIVE_STAT_LABELS[PassiveStatKey.AllDamage];
const MIGHTY_ONE_LEVEL_MULT = 1 + getMultBonusAtLevel(
    TRAINING_MIGHTY_DAMAGE_MULT_AT_MAX,
    1,
    TRAINING_MIGHTY_LEVELS,
);

describe('buildResearchNodePreview', () => {
    it('shows a sense grant as a sense row', () => {
        const darkvision = buildResearchNodePreview({
            treeId: TRAINING_TREE_ID,
            node: nodeById(trainingTree, TRAINING_NODE_DARKVISION),
        });
        expect(stat(darkvision, 'sense:darkvision')).toMatchObject({
            kind: 'text',
            before: 'Darkvision +0 tiles',
            after: 'Darkvision +3 tiles',
        });
        const tremorsense = buildResearchNodePreview({
            treeId: TRAINING_TREE_ID,
            node: nodeById(trainingTree, TRAINING_NODE_TREMORSENSE),
        });
        expect(stat(tremorsense, 'sense:tremorsense')).toMatchObject({
            kind: 'text',
            before: 'Tremorsense none',
            after: `Tremorsense ${TREMORSENSE_GRANT.range} tiles`,
        });
        expect(tremorsense.stats.filter((row) => row.id.startsWith('sense:'))).toHaveLength(1);
    });

    it('shows a Max Health stat pill delta for a max-health passive', () => {
        const preview = buildResearchNodePreview({
            treeId: TRAINING_TREE_ID,
            node: nodeById(trainingTree, TRAINING_NODE_HEALTHY),
        });
        const add = getAddAtLevel(TRAINING_HEALTHY_MAX_HEALTH_ADD, 1, TRAINING_HEALTHY_LEVELS);
        const base = getDefaultHp(PLAYER_CHARACTER_ID);
        expect(stat(preview, 'maxHealth')).toMatchObject({
            kind: 'stat',
            stat: 'health',
            before: String(base),
            after: String(base + add),
        });
        expect(preview.unlocks).toEqual([]);
        expect(preview.upgrades).toEqual([]);
    });

    it('shows Mighty as an Attack pill with the all-damage percent under it', () => {
        const preview = buildResearchNodePreview({
            treeId: TRAINING_TREE_ID,
            node: nodeById(trainingTree, TRAINING_NODE_MIGHTY),
        });
        const pct = Math.round((MIGHTY_ONE_LEVEL_MULT - 1) * 100);
        expect(stat(preview, 'attack')).toEqual({
            id: 'attack',
            label: PASSIVE_STAT_LABELS[PassiveStatKey.Attack],
            kind: 'stat',
            stat: 'attack',
            before: '+0',
            after: `+${getAddAtLevel(TRAINING_MIGHTY_ATTACK_ADD, 1, TRAINING_MIGHTY_LEVELS)}`,
            detailBefore: `${ALL_DAMAGE} +0%`,
            detailAfter: `${ALL_DAMAGE} +${pct}%`,
        });
        expect(stat(preview, 'allDamage')).toBeUndefined();
        expect(stat(preview, 'passive:attack')).toBeUndefined();
    });

    it('Core Training adds Max Health and an Attack point on top of Mighty', () => {
        const preview = buildResearchNodePreview({
            treeId: TRAINING_TREE_ID,
            node: nodeById(trainingTree, TRAINING_NODE_CORE),
            researchTrees: { [TRAINING_TREE_ID]: [TRAINING_NODE_MIGHTY] },
            researchNodeLevels: { [TRAINING_TREE_ID]: { [TRAINING_NODE_MIGHTY]: 1 } },
        });
        const pct = Math.round((MIGHTY_ONE_LEVEL_MULT - 1) * 100);
        const corePct = Math.round(TRAINING_CORE_ATTACK_ADD * ATTACK_DAMAGE_MULT_PER_POINT * 100);
        const base = getDefaultHp(PLAYER_CHARACTER_ID);
        expect(stat(preview, 'attack')).toMatchObject({
            detailBefore: `${ALL_DAMAGE} +${pct}%`,
            detailAfter: `${ALL_DAMAGE} +${pct + corePct}%`,
        });
        expect(stat(preview, 'maxHealth')).toMatchObject({
            before: String(base),
            after: String(base + TRAINING_CORE_MAX_HEALTH_ADD),
        });
    });

    it('treats a granted ability as an unlock, including its starting resource', () => {
        const node = nodeById(gravityTree, GRAVITY_NODE_CORE);
        const preview = buildResearchNodePreview({ treeId: GRAVITY_TREE_ID, node });
        const granted = node.effects.flatMap((effect) => effect.type === 'addCard' ? [effect.cardId] : []);
        expect(preview.unlocks).toEqual(granted);
        expect(preview.upgrades).toEqual([]);
        expect(stat(preview, 'missionStart:gravity')).toMatchObject({
            kind: 'battle',
            resourceId: 'gravity',
            before: '0',
            after: String(GRAVITY_CORE_MISSION_START_AMOUNT),
        });
    });

    it('shows a resource max bonus and a recovery range as battle-resource rows', () => {
        const node = nodeById(trainingTree, TRAINING_NODE_DEEP_WELL);
        const preview = buildResearchNodePreview({
            treeId: TRAINING_TREE_ID,
            node,
            researchTrees: { [GRAVITY_TREE_ID]: [GRAVITY_NODE_CORE] },
        });
        expect(stat(preview, 'resourceMax:gravity')).toMatchObject({
            kind: 'battle',
            resourceId: 'gravity',
            before: '+0',
            after: `+${DEEP_WELL_GRAVITY_MAX_ADD}`,
        });
        const before = gravityRecoveryRangePerSecond({});
        const after = gravityRecoveryRangePerSecond(computePassiveBonuses({ [TRAINING_TREE_ID]: [TRAINING_NODE_DEEP_WELL] }));
        const range = (r: { min: number; max: number }) =>
            `${Math.round(r.min * 100) / 100}/s - ${Math.round(r.max * 100) / 100}/s`;
        expect(after.min).toBeGreaterThan(before.min);
        expect(stat(preview, 'recovery:gravity')).toMatchObject({
            kind: 'battle',
            resourceId: 'gravity',
            before: range(before),
            after: range(after),
        });
        expect(preview.stats.some((row) => row.id.startsWith('passive:gravity'))).toBe(false);
    });

    it('shows a weapon virtual root as unlocking the item ability', () => {
        const node = nodeById(weaponsTree, SHIELD_ROOT_NODE_ID);
        const preview = buildResearchNodePreview({ treeId: WEAPONS_TREE_ID, node });
        const granted = getItemDef(WEAPON_ITEM_SHIELD)?.cardsToAdd ?? [];
        expect(granted.length).toBeGreaterThan(0);
        expect(preview.unlocks).toEqual(granted);
        expect(preview.upgrades).toEqual([]);
    });

    it('shows Collapse as an unlock rather than a Gravity Locus rewrite', () => {
        const node = nodeById(gravityTree, GRAVITY_NODE_COLLAPSE);
        const preview = buildResearchNodePreview({ treeId: GRAVITY_TREE_ID, node });
        expect(preview.upgrades).toEqual([]);
        expect(preview.unlocks).toEqual(
            node.effects.flatMap((effect) => effect.type === 'addCard' ? [effect.cardId] : []),
        );
    });

    it('shows an ability modifier as the same card before and after, with the new behaviour', () => {
        const preview = buildResearchNodePreview({
            treeId: GRAVITY_TREE_ID,
            node: nodeById(gravityTree, GRAVITY_NODE_REPULSE),
        });
        expect(preview.unlocks).toEqual([]);
        expect(preview.upgrades).toEqual([{
            beforeAbilityId: GRAVITY_LOCUS_ABILITY_ID,
            afterAbilityId: GRAVITY_LOCUS_ABILITY_ID,
        }]);
        const locus = getAbility(GRAVITY_LOCUS_ABILITY_ID);
        expect(locus).toBeDefined();
        expect(locus!.getTooltipText(preview.beforeView).join(' ')).not.toContain('{Knockback');
        expect(locus!.getTooltipText(preview.afterView).join(' ')).toContain('{Knockback');
        expect(getAbilityModifier(preview.afterView, undefined, GRAVITY_LOCUS_ABILITY_ID).explosionDamageFlat)
            .toBe(GRAVITY_LOCUS_REPULSE_EXPLOSION_DAMAGE);
    });

    it('shows a card replacement as before and after abilities', () => {
        const node = nodeById(trainingTree, TRAINING_NODE_DOUBLE_PUNCH);
        const preview = buildResearchNodePreview({ treeId: TRAINING_TREE_ID, node });
        const replace = node.effects.find((effect) => effect.type === 'replaceCard');
        expect(replace?.type).toBe('replaceCard');
        if (replace?.type !== 'replaceCard') return;
        expect(preview.upgrades).toEqual([{
            beforeAbilityId: replace.fromCardId,
            afterAbilityId: replace.toCardId,
        }]);
        expect(preview.unlocks).toEqual([]);
    });

    it('includes other damage bonuses on both sides of an ability upgrade', () => {
        const node = nodeById(earthTree, EARTH_NODE_ROCK_SYNERGY_DAMAGE);
        const trees = { [TRAINING_TREE_ID]: [TRAINING_NODE_MIGHTY] };
        const levels = { [TRAINING_TREE_ID]: { [TRAINING_NODE_MIGHTY]: 1 } };
        const beforeTrees = structuredClone(trees);
        const preview = buildResearchNodePreview({
            treeId: EARTH_TREE_ID,
            node,
            researchTrees: trees,
            researchNodeLevels: levels,
            equipment: [rocksItem.id],
        });
        expect(trees).toEqual(beforeTrees);
        expect(preview.upgrades.map((pair) => pair.beforeAbilityId)).toContain('throw_rock');
        const flat = node.abilityResearchModifiers?.find((modifier) => modifier.damageFlat != null)?.damageFlat ?? 0;
        const beforeDamage = formatTooltipNumber(applyDamageModifier(
            THROW_ROCK_BASE_DAMAGE,
            { flatAmt: 0, multiplier: MIGHTY_ONE_LEVEL_MULT },
        ));
        const afterDamage = formatTooltipNumber(applyDamageModifier(
            THROW_ROCK_BASE_DAMAGE + flat,
            { flatAmt: 0, multiplier: MIGHTY_ONE_LEVEL_MULT },
        ));
        const rock = getAbility('throw_rock');
        expect(rock).toBeDefined();
        const beforeText = rock!.getTooltipText(preview.beforeView).join(' ');
        const afterText = rock!.getTooltipText(preview.afterView).join(' ');
        expect(beforeText).toContain(beforeDamage);
        expect(afterText).toContain(afterDamage);
        expect(beforeDamage).not.toBe(afterDamage);
    });

    it('shows the extra rock on the after throw-rock card', () => {
        const preview = buildResearchNodePreview({
            treeId: WEAPONS_TREE_ID,
            node: nodeById(weaponsTree, NODE_MORE_ROCK),
            equipment: [rocksItem.id],
        });
        expect(preview.upgrades).toEqual([{ beforeAbilityId: 'throw_rock', afterAbilityId: 'throw_rock' }]);
        const rock = getAbility('throw_rock');
        expect(rock).toBeDefined();
        const beforeText = rock!.getTooltipText(preview.beforeView).join(' ');
        const afterText = rock!.getTooltipText(preview.afterView).join(' ');
        expect(beforeText).toContain('Throws a rock dealing');
        // Tooltip lines wrap numbers in braces for the renderer (`{2}`, `{6}`).
        expect(afterText).toContain(`Throws {${MORE_ROCK_HIT_COUNT}} rocks dealing`);
    });

    it('lists each ability a node modifies', () => {
        const preview = buildResearchNodePreview({
            treeId: TRAINING_TREE_ID,
            node: nodeById(trainingTree, TRAINING_NODE_EARTH_ATTUNED),
        });
        expect(stat(preview, 'maxMovement')).toBeUndefined();
        expect(preview.upgrades.map((pair) => pair.afterAbilityId).sort()).toEqual(
            [...EARTH_ATTUNED_CLAW_ABILITY_IDS].sort(),
        );
    });

    it('shows the movement a node changes', () => {
        const preview = buildResearchNodePreview({
            treeId: LIGHT_TREE_ID,
            node: nodeById(lightTree, LIGHT_NODE_CORE),
        });
        expect(stat(preview, 'maxMovement')).toMatchObject({
            kind: 'battle',
            resourceId: 'movement_points',
            before: String(MOVEMENT_BASE_MAX),
            after: String(MOVEMENT_BASE_MAX - LIGHT_CORE_MOVEMENT_PENALTY),
        });
    });
});

describe('Armory Core preview', () => {
    it('unlocks the attacks of the weapons that start reloaded, not their reload cards', () => {
        const node = armoryTree.nodes.find((entry) => entry.id === ARMORY_NODE_CORE)!;
        const preview = buildResearchNodePreview({ treeId: ARMORY_TREE_ID, node });
        expect(preview.unlocks).toEqual([
            IMPROVISED_SWORD_ABILITY_ID,
            THROW_SWORD_ABILITY_ID,
            CHARGE_MACE_ABILITY_ID,
            WHIRL_ABILITY_ID,
        ]);
        expect(preview.upgrades).toEqual([]);
    });
});
