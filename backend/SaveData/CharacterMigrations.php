<?php

namespace App\SaveData;

/**
 * Character save migrations. See SaveMigrator for the "add a migration" recipe.
 *
 * v1: retire the legacy upgrade items (they became ability swaps) and make sure a character
 *     holds a base weapon if its research implies one.
 * v2: Exhaustion -> Hunger. `resourceDelta.exhaustion: n` becomes `hunger: -n` (key dropped when 0).
 * v3: Equipment upgrade rewards (docs/plans/equipment-upgrade-rewards.md). Swap research that replaced a
 *     card (charged_rocks, throwing_knives, ...) becomes an equipped item (011-016); follow-up nodes move
 *     to the per-item research trees, keeping node ids, levels and sources.
 * v4: One Weapons tree. Every per-weapon / weapon-family research tree merges into `weapons`
 *     (node ids, levels and sources kept); the retired family roots are dropped. Mission-result
 *     `researchRewards` rows are re-pointed too.
 * v5: Resource rename. `food` -> `vigor`, `crystals` -> `attunement` in every `resourceDelta`; knowledge key
 *     `Crystals` -> `ResourceAttunement`.
 * v6: Multiple active quest runs. Singular `activeQuestRun` moves into `activeQuestRuns[runId]`; empty stays `{}`.
 * v7: Training stations. Empower Pet moves from `command_core` to `training` (node id, levels and sources kept),
 *     on the character and every active quest snapshot; mission/quest `researchRewards` rows are re-pointed.
 * v8: Earth Attuned moves from `earth` to `training` and drops to one level (stored rank removed); the
 *     retired Earthen Stride (`training`) is removed. Same scope as v7.
 * v9: Mission rename. `missionId` `the_lonely_castle` -> `east_of_the_cave`.
 * v10: Torch is an equipped utility item (005) instead of a card on every core. Added to the character and
 *     every active quest snapshot, except with the Weapons Core (006), which has no utility slot.
 * v11: Punch comes with every weapon as its secondary ability instead of with the core, so it goes after the
 *     weapon's own abilities: last in the saved ability order, here and on every active quest snapshot.
 */
final class CharacterMigrations
{
    public const CURRENT_VERSION = 11;

    /**
     * Frozen (v3): swap research node => [old tree, upgrade item, base item it replaces]. Within a base item
     * the first owned entry wins, so the shield line lists the highest tier first. Item ids mirror
     * app/js/games/minion_battles/character_defs/items.
     */
    public const SWAP_NODE_ITEMS = [
        'charged_rocks' => ['crystal_rocks', '011', '001'],
        'throwing_knives' => ['crystal_rocks', '012', '001'],
        'craft_sword' => ['stick_sword', '013', '002'],
        'pipe_bat' => ['stick_sword', '014', '002'],
        'throwing_crystal_shield' => ['tech_shield', '016', '003'],
        'crystal_embedded_shield' => ['tech_shield', '015', '003'],
    ];

    /**
     * Frozen (v3): follow-up nodes that keep their node id but change tree: node id => [old tree, new tree].
     * New tree ids mirror app/js/researchTrees/trees/weaponTreeIds.ts.
     */
    public const MOVED_NODES = [
        'more_power' => ['crystal_rocks', 'charged_rocks_item'],
        'piercing_knives' => ['crystal_rocks', 'knives_item'],
        'more_rock' => ['crystal_rocks', 'thrown_weapons'],
        'sword_jagged_edge' => ['stick_sword', 'sword_item'],
        'pipe_bat_damage' => ['stick_sword', 'mace_item'],
        'sword_extra_uses' => ['stick_sword', 'melee_weapons'],
        'extra_shields' => ['tech_shield', 'crystal_shield_item'],
    ];

    /** Frozen (v4): the single tree every weapon node lives in. Mirrors WEAPONS_TREE_ID in weaponTreeIds.ts. */
    public const WEAPONS_TREE_ID = 'weapons';

    /** Frozen (v4): research trees merged into the Weapons tree. */
    public const LEGACY_WEAPON_TREE_IDS = [
        'crystal_rocks', 'stick_sword', 'tech_shield',
        'charged_rocks_item', 'knives_item', 'sword_item', 'mace_item', 'crystal_shield_item', 'charged_shield_item',
        'thrown_weapons', 'melee_weapons',
    ];

    /** Frozen (v4): virtual roots of the retired family trees (no node in the Weapons tree). */
    public const RETIRED_WEAPON_NODE_IDS = ['thrown_weapons_root', 'melee_weapons_root'];

    /**
     * Frozen (v7): nodes that keep their id but move to another tree: node id => [old tree, new tree].
     * Tree ids mirror COMMAND_CORE_TREE_ID / TRAINING_TREE_ID in app/js/researchTrees/trees.
     */
    public const V7_MOVED_NODES = [
        'empower_pet' => ['command_core', 'training'],
    ];

    /** Frozen (v8): Earth Attuned moves from the Earth tree to Training. Mirrors trees/training.ts. */
    public const V8_MOVED_NODES = [
        'earth_attuned' => ['earth', 'training'],
    ];

    /** Frozen (v8): nodes that became single-level: node id => tree (their stored rank is dropped). */
    public const V8_SINGLE_LEVEL_NODES = [
        'earth_attuned' => 'training',
    ];

    /** Frozen (v8): research nodes deleted outright: node id => tree. */
    public const V8_REMOVED_NODES = [
        'earthen_stride' => 'training',
    ];

    /** Frozen: retired upgrade item -> base weapon. */
    public const LEGACY_ITEM_TO_BASE = [
        '013' => '001', '016' => '001',
        '015' => '002', '021' => '002',
        '011' => '003', '012' => '003',
    ];

    /** Frozen: ids of weapon-slot items as of version 1 (hands/ and weapons/ item files). */
    public const WEAPON_ITEM_IDS = ['001', '002', '003', '007', '008', '009', '010'];

    /** Frozen: core item ids as of version 1. */
    public const CORE_ITEM_IDS = ['004', '006', '017', '018', '019', '020', '022'];

    /** Frozen: starting-weapon root nodes in priority order: [treeId, nodeId, weapon]. */
    public const ROOT_NODE_WEAPONS = [
        ['crystal_rocks', 'throw_rock', '001'],
        ['stick_sword', 'swing_stick', '002'],
        ['tech_shield', 'raise_shield', '003'],
    ];

    /** @return array<int, callable(array): array> */
    public static function migrations(): array
    {
        return [
            0 => [self::class, 'v0ToV1'],
            1 => [self::class, 'v1ToV2'],
            2 => [self::class, 'v2ToV3'],
            3 => [self::class, 'v3ToV4'],
            4 => [self::class, 'v4ToV5'],
            5 => [self::class, 'v5ToV6'],
            6 => [self::class, 'v6ToV7'],
            7 => [self::class, 'v7ToV8'],
            8 => [self::class, 'v8ToV9'],
            9 => [self::class, 'v9ToV10'],
            10 => [self::class, 'v10ToV11'],
        ];
    }

    /**
     * Quest snapshot equipment from character-shaped array (v6 map or legacy singular).
     *
     * @param array<string, mixed> $char
     * @return list<string>
     */
    public static function questSnapshotEquipmentFromCharData(array $char): array
    {
        $out = [];
        if (isset($char['activeQuestRuns']) && is_array($char['activeQuestRuns'])) {
            foreach ($char['activeQuestRuns'] as $run) {
                if (!is_array($run) || !isset($run['questCharacter']['equipment'])) {
                    continue;
                }
                $equipment = $run['questCharacter']['equipment'];
                if (!is_array($equipment)) {
                    continue;
                }
                foreach ($equipment as $id) {
                    if (is_string($id) && $id !== '') {
                        $out[] = $id;
                    }
                }
            }
            return $out;
        }
        $legacy = $char['activeQuestRun']['questCharacter']['equipment'] ?? null;
        if (!is_array($legacy)) {
            return [];
        }
        foreach ($legacy as $id) {
            if (is_string($id) && $id !== '') {
                $out[] = $id;
            }
        }
        return $out;
    }

    /** @return array{data: array<string, mixed>, changed: bool} */
    public static function migrate(array $data): array
    {
        return SaveMigrator::migrate($data, self::CURRENT_VERSION, self::migrations());
    }

    /**
     * Map legacy items to base weapons, preserving order and removing duplicates.
     *
     * @param mixed $ids
     * @return list<string>
     */
    public static function mapLegacyItems(mixed $ids): array
    {
        $out = [];
        foreach (is_array($ids) ? $ids : [] as $id) {
            if (!is_string($id)) {
                continue;
            }
            $id = self::LEGACY_ITEM_TO_BASE[$id] ?? $id;
            if (!in_array($id, $out, true)) {
                $out[] = $id;
            }
        }
        return $out;
    }

    /** Base weapon implied by the first owned root node, or null. */
    public static function impliedWeaponFromResearch(mixed $researchTrees): ?string
    {
        if (!is_array($researchTrees)) {
            return null;
        }
        foreach (self::ROOT_NODE_WEAPONS as [$treeId, $nodeId, $weapon]) {
            $nodes = $researchTrees[$treeId] ?? null;
            if (is_array($nodes) && in_array($nodeId, $nodes, true)) {
                return $weapon;
            }
        }
        return null;
    }

    public static function v0ToV1(array $data): array
    {
        $equipment = self::mapLegacyItems($data['equipment'] ?? []);
        $hasWeapon = count(array_intersect($equipment, self::WEAPON_ITEM_IDS)) > 0;
        if (!$hasWeapon) {
            $implied = self::impliedWeaponFromResearch($data['researchTrees'] ?? []);
            if ($implied !== null) {
                $equipment[] = $implied;
            }
        }
        $data['equipment'] = $equipment;

        if (isset($data['activeQuestRun']) && is_array($data['activeQuestRun'])
            && isset($data['activeQuestRun']['questCharacter']) && is_array($data['activeQuestRun']['questCharacter'])
            && isset($data['activeQuestRun']['questCharacter']['equipment'])
        ) {
            $data['activeQuestRun']['questCharacter']['equipment'] =
                self::mapLegacyItems($data['activeQuestRun']['questCharacter']['equipment']);
        }
        return $data;
    }

    /**
     * Convert a legacy `exhaustion` (positive = lost) resourceDelta/resources map to signed `hunger`.
     * Drops the key when the result is 0. Leaves maps without `exhaustion` untouched.
     *
     * @param mixed $map
     * @return mixed
     */
    public static function exhaustionToHunger(mixed $map): mixed
    {
        if (!is_array($map) || !array_key_exists('exhaustion', $map)) {
            return $map;
        }
        $n = is_numeric($map['exhaustion']) ? (int) $map['exhaustion'] : 0;
        unset($map['exhaustion']);
        if ($n !== 0 && !isset($map['hunger'])) {
            $map['hunger'] = -$n;
        }
        return $map;
    }

    /**
     * Apply exhaustionToHunger to the `resourceDelta` of every entry in a list of result rows.
     *
     * @param mixed $rows
     * @return mixed
     */
    public static function convertResultRows(mixed $rows): mixed
    {
        if (!is_array($rows)) {
            return $rows;
        }
        foreach ($rows as $k => $row) {
            if (is_array($row) && array_key_exists('resourceDelta', $row)) {
                $rows[$k]['resourceDelta'] = self::exhaustionToHunger($row['resourceDelta']);
            }
        }
        return $rows;
    }

    /** Frozen (v9): mission id renames: old id => new id. */
    public const V9_MISSION_IDS = ['the_lonely_castle' => 'east_of_the_cave'];

    /** Rename every `missionId` value anywhere inside $value (mission results, quest snapshots ...). */
    public static function renameMissionIds(mixed $value): mixed
    {
        if (!is_array($value)) {
            return $value;
        }
        foreach ($value as $k => $v) {
            if ($k === 'missionId' && is_string($v)) {
                $value[$k] = self::V9_MISSION_IDS[$v] ?? $v;
            } elseif (is_array($v)) {
                $value[$k] = self::renameMissionIds($v);
            }
        }
        return $value;
    }

    public static function v8ToV9(array $data): array
    {
        return self::renameMissionIds($data);
    }

    /** Frozen (v10): the Torch utility item, and the core without a utility slot. */
    public const V10_TORCH_ITEM_ID = '005';
    public const V10_CORE_WITHOUT_UTILITY = '006';

    /**
     * Equip the Torch on one character-shaped array (the character or a quest snapshot). Idempotent.
     *
     * @param array<string, mixed> $c
     * @return array<string, mixed>
     */
    public static function equipTorch(array $c): array
    {
        $equipment = is_array($c['equipment'] ?? null) ? array_values($c['equipment']) : [];
        if (!in_array(self::V10_TORCH_ITEM_ID, $equipment, true)
            && !in_array(self::V10_CORE_WITHOUT_UTILITY, $equipment, true)
        ) {
            $equipment[] = self::V10_TORCH_ITEM_ID;
        }
        $c['equipment'] = $equipment;
        return $c;
    }

    public static function v9ToV10(array $data): array
    {
        $data = self::equipTorch($data);
        foreach (is_array($data['activeQuestRuns'] ?? null) ? $data['activeQuestRuns'] : [] as $runId => $run) {
            if (is_array($run) && is_array($run['questCharacter'] ?? null)) {
                $data['activeQuestRuns'][$runId]['questCharacter'] = self::equipTorch($run['questCharacter']);
            }
        }
        return $data;
    }

    /** Frozen (v11): Punch and the Training punches that replace it. */
    public const V11_PUNCH_ABILITY_IDS = ['0120', '0116', '0117', '0118', '0119'];

    /**
     * Saved ability order with Punch last. Each section of the bar keeps its own order, so this puts Punch
     * after the weapons and moves nothing else.
     *
     * @return list<mixed>
     */
    public static function punchLast(array $abilityIds): array
    {
        $isPunch = static fn (mixed $id): bool => in_array($id, self::V11_PUNCH_ABILITY_IDS, true);
        return [
            ...array_filter(array_values($abilityIds), static fn (mixed $id): bool => !$isPunch($id)),
            ...array_filter(array_values($abilityIds), $isPunch),
        ];
    }

    public static function v10ToV11(array $data): array
    {
        if (is_array($data['lastMissionAbilityIds'] ?? null)) {
            $data['lastMissionAbilityIds'] = self::punchLast($data['lastMissionAbilityIds']);
        }
        foreach (is_array($data['activeQuestRuns'] ?? null) ? $data['activeQuestRuns'] : [] as $runId => $run) {
            if (is_array($run) && is_array($run['questCharacter']['selectedAbilityIds'] ?? null)) {
                $data['activeQuestRuns'][$runId]['questCharacter']['selectedAbilityIds']
                    = self::punchLast($run['questCharacter']['selectedAbilityIds']);
            }
        }
        return $data;
    }

    public static function v1ToV2(array $data): array
    {
        // missionResults[campaignId] = list of rows; questResults[campaignId][questId] = row.
        foreach (is_array($data['missionResults'] ?? null) ? $data['missionResults'] : [] as $cid => $rows) {
            $data['missionResults'][$cid] = self::convertResultRows($rows);
        }
        foreach (is_array($data['questResults'] ?? null) ? $data['questResults'] : [] as $cid => $quests) {
            if (!is_array($quests)) {
                continue;
            }
            foreach ($quests as $qid => $quest) {
                if (is_array($quest) && array_key_exists('resourceDelta', $quest)) {
                    $data['questResults'][$cid][$qid]['resourceDelta'] = self::exhaustionToHunger($quest['resourceDelta']);
                } elseif (is_array($quest) && array_is_list($quest)) {
                    $data['questResults'][$cid][$qid] = self::convertResultRows($quest);
                }
            }
        }
        return $data;
    }

    /**
     * Convert one character-shaped array (the character itself or its quest snapshot): swap research ->
     * equipped item, then move follow-up nodes to their new trees. Idempotent.
     *
     * @param array<string, mixed> $c
     * @return array<string, mixed>
     */
    public static function convertSwapResearch(array $c): array
    {
        $trees = is_array($c['researchTrees'] ?? null) ? $c['researchTrees'] : [];
        $levels = is_array($c['researchNodeLevels'] ?? null) ? $c['researchNodeLevels'] : [];
        $sources = is_array($c['researchSources'] ?? null) ? $c['researchSources'] : [];
        $equipment = is_array($c['equipment'] ?? null) ? array_values($c['equipment']) : null;

        // 1) Swap nodes -> items (first owned entry per base item wins), then drop the nodes.
        $chosen = [];
        foreach (self::SWAP_NODE_ITEMS as $nodeId => [$treeId, $item, $base]) {
            $owned = is_array($trees[$treeId] ?? null) && in_array($nodeId, $trees[$treeId], true);
            if ($owned && !isset($chosen[$base])) {
                $chosen[$base] = $item;
            }
        }
        foreach (self::SWAP_NODE_ITEMS as $nodeId => [$treeId]) {
            if (is_array($trees[$treeId] ?? null)) {
                $trees[$treeId] = array_values(array_diff($trees[$treeId], [$nodeId]));
            }
            unset($levels[$treeId][$nodeId], $sources[$treeId][$nodeId]);
        }
        if ($equipment !== null || $chosen !== []) {
            $equipment = $equipment ?? [];
            foreach ($chosen as $base => $item) {
                if (in_array($item, $equipment, true)) {
                    continue;
                }
                $at = array_search($base, $equipment, true);
                if ($at === false) {
                    $equipment[] = $item;
                } else {
                    $equipment[$at] = $item;
                }
            }
            $c['equipment'] = array_values(array_unique($equipment));
        }

        // 2) Follow-up nodes -> new trees, keeping levels and sources.
        foreach (self::MOVED_NODES as $nodeId => [$oldTree, $newTree]) {
            if (is_array($trees[$oldTree] ?? null) && in_array($nodeId, $trees[$oldTree], true)) {
                $trees[$oldTree] = array_values(array_diff($trees[$oldTree], [$nodeId]));
                $trees[$newTree] = array_values(array_unique(array_merge($trees[$newTree] ?? [], [$nodeId])));
            }
            if (isset($levels[$oldTree][$nodeId])) {
                $levels[$newTree][$nodeId] = max((int) ($levels[$newTree][$nodeId] ?? 0), (int) $levels[$oldTree][$nodeId]);
                unset($levels[$oldTree][$nodeId]);
            }
            if (isset($sources[$oldTree][$nodeId])) {
                $merged = array_merge((array) ($sources[$newTree][$nodeId] ?? []), (array) $sources[$oldTree][$nodeId]);
                $sources[$newTree][$nodeId] = array_values(array_unique($merged));
                unset($sources[$oldTree][$nodeId]);
            }
        }
        foreach ($levels as $treeId => $nodes) {
            if (!is_array($nodes) || $nodes === []) {
                unset($levels[$treeId]);
            }
        }
        foreach ($sources as $treeId => $nodes) {
            if (!is_array($nodes) || $nodes === []) {
                unset($sources[$treeId]);
            }
        }

        if (array_key_exists('researchTrees', $c) || $trees !== []) {
            $c['researchTrees'] = $trees;
        }
        if (array_key_exists('researchNodeLevels', $c) || $levels !== []) {
            $c['researchNodeLevels'] = $levels;
        }
        if (array_key_exists('researchSources', $c) || $sources !== []) {
            $c['researchSources'] = $sources;
        }
        return $c;
    }

    public static function v2ToV3(array $data): array
    {
        $data = self::convertSwapResearch($data);
        if (isset($data['activeQuestRun']['questCharacter']) && is_array($data['activeQuestRun']['questCharacter'])) {
            $data['activeQuestRun']['questCharacter'] = self::convertSwapResearch($data['activeQuestRun']['questCharacter']);
        }
        return $data;
    }

    /**
     * Merge every legacy weapon tree of one character-shaped array into the Weapons tree, keeping
     * node ids, levels (max wins) and sources (union). Idempotent.
     *
     * @param array<string, mixed> $c
     * @return array<string, mixed>
     */
    public static function mergeWeaponTrees(array $c): array
    {
        $to = self::WEAPONS_TREE_ID;
        $drop = self::RETIRED_WEAPON_NODE_IDS;
        if (is_array($c['researchTrees'] ?? null)) {
            $trees = $c['researchTrees'];
            $merged = is_array($trees[$to] ?? null) ? $trees[$to] : [];
            foreach (self::LEGACY_WEAPON_TREE_IDS as $from) {
                if (array_key_exists($from, $trees)) {
                    $merged = array_merge($merged, is_array($trees[$from]) ? $trees[$from] : []);
                    unset($trees[$from]);
                }
            }
            $merged = array_values(array_unique(array_diff($merged, $drop)));
            if ($merged !== [] || array_key_exists($to, $trees)) {
                $trees[$to] = $merged;
            }
            $c['researchTrees'] = $trees;
        }
        foreach (['researchNodeLevels', 'researchSources'] as $key) {
            if (!is_array($c[$key] ?? null)) {
                continue;
            }
            $byTree = $c[$key];
            $merged = is_array($byTree[$to] ?? null) ? $byTree[$to] : [];
            foreach (self::LEGACY_WEAPON_TREE_IDS as $from) {
                foreach (is_array($byTree[$from] ?? null) ? $byTree[$from] : [] as $nodeId => $value) {
                    $merged[$nodeId] = $key === 'researchNodeLevels'
                        ? max((int) ($merged[$nodeId] ?? 0), (int) $value)
                        : array_values(array_unique(array_merge((array) ($merged[$nodeId] ?? []), (array) $value)));
                }
                unset($byTree[$from]);
            }
            foreach ($drop as $nodeId) {
                unset($merged[$nodeId]);
            }
            if ($merged !== []) {
                $byTree[$to] = $merged;
            }
            $c[$key] = $byTree;
        }
        return $c;
    }

    /**
     * Re-point `researchRewards: [{treeId, nodeId}]` rows anywhere inside $value from legacy weapon
     * trees to the Weapons tree.
     */
    public static function remapResearchRewardTrees(mixed $value): mixed
    {
        if (!is_array($value)) {
            return $value;
        }
        foreach ($value as $k => $v) {
            if ($k === 'researchRewards' && is_array($v)) {
                foreach ($v as $i => $row) {
                    if (is_array($row) && in_array($row['treeId'] ?? null, self::LEGACY_WEAPON_TREE_IDS, true)) {
                        $value[$k][$i]['treeId'] = self::WEAPONS_TREE_ID;
                    }
                }
            } elseif (is_array($v)) {
                $value[$k] = self::remapResearchRewardTrees($v);
            }
        }
        return $value;
    }

    public static function v3ToV4(array $data): array
    {
        $data = self::mergeWeaponTrees($data);
        if (isset($data['activeQuestRun']['questCharacter']) && is_array($data['activeQuestRun']['questCharacter'])) {
            $data['activeQuestRun']['questCharacter'] = self::mergeWeaponTrees($data['activeQuestRun']['questCharacter']);
        }
        foreach (['missionResults', 'questResults'] as $key) {
            if (array_key_exists($key, $data)) {
                $data[$key] = self::remapResearchRewardTrees($data[$key]);
            }
        }
        return $data;
    }

    public static function v4ToV5(array $data): array
    {
        foreach (['missionResults', 'questResults', 'activeQuestRun'] as $key) {
            if (array_key_exists($key, $data)) {
                $data[$key] = ResourceRenames::renameDeep($data[$key]);
            }
        }
        if (array_key_exists('knowledge', $data)) {
            $data['knowledge'] = ResourceRenames::renameKnowledgeMap($data['knowledge']);
        }
        if (isset($data['activeQuestRun']['questCharacter']['knowledge'])) {
            $data['activeQuestRun']['questCharacter']['knowledge'] =
                ResourceRenames::renameKnowledgeMap($data['activeQuestRun']['questCharacter']['knowledge']);
        }
        return $data;
    }

    /**
     * Move nodes between trees on one character-shaped array, keeping levels (max wins) and sources (union).
     * Idempotent; empty per-tree level / source maps are dropped.
     *
     * @param array<string, mixed> $c
     * @param array<string, array{0: string, 1: string}> $moves node id => [old tree, new tree]
     * @return array<string, mixed>
     */
    public static function moveResearchNodes(array $c, array $moves): array
    {
        if (is_array($c['researchTrees'] ?? null)) {
            $trees = $c['researchTrees'];
            foreach ($moves as $nodeId => [$from, $to]) {
                if (is_array($trees[$from] ?? null) && in_array($nodeId, $trees[$from], true)) {
                    $trees[$from] = array_values(array_diff($trees[$from], [$nodeId]));
                    $existing = is_array($trees[$to] ?? null) ? $trees[$to] : [];
                    $trees[$to] = array_values(array_unique(array_merge($existing, [$nodeId])));
                }
            }
            $c['researchTrees'] = $trees;
        }
        foreach (['researchNodeLevels', 'researchSources'] as $key) {
            if (!is_array($c[$key] ?? null)) {
                continue;
            }
            $byTree = $c[$key];
            foreach ($moves as $nodeId => [$from, $to]) {
                if (!isset($byTree[$from][$nodeId])) {
                    continue;
                }
                $value = $byTree[$from][$nodeId];
                $byTree[$to][$nodeId] = $key === 'researchNodeLevels'
                    ? max((int) ($byTree[$to][$nodeId] ?? 0), (int) $value)
                    : array_values(array_unique(array_merge((array) ($byTree[$to][$nodeId] ?? []), (array) $value)));
                unset($byTree[$from][$nodeId]);
                if ($byTree[$from] === []) {
                    unset($byTree[$from]);
                }
            }
            $c[$key] = $byTree;
        }
        return $c;
    }

    /**
     * Re-point `researchRewards: [{treeId, nodeId}]` rows anywhere inside $value for moved nodes.
     *
     * @param array<string, array{0: string, 1: string}> $moves node id => [old tree, new tree]
     */
    public static function remapMovedResearchRewards(mixed $value, array $moves): mixed
    {
        if (!is_array($value)) {
            return $value;
        }
        foreach ($value as $k => $v) {
            if ($k === 'researchRewards' && is_array($v)) {
                foreach ($v as $i => $row) {
                    $nodeId = is_array($row) ? ($row['nodeId'] ?? null) : null;
                    if (is_string($nodeId) && isset($moves[$nodeId]) && ($row['treeId'] ?? null) === $moves[$nodeId][0]) {
                        $value[$k][$i]['treeId'] = $moves[$nodeId][1];
                    }
                }
            } elseif (is_array($v)) {
                $value[$k] = self::remapMovedResearchRewards($v, $moves);
            }
        }
        return $value;
    }

    public static function v6ToV7(array $data): array
    {
        $moves = self::V7_MOVED_NODES;
        $data = self::moveResearchNodes($data, $moves);
        if (is_array($data['activeQuestRuns'] ?? null)) {
            foreach ($data['activeQuestRuns'] as $runId => $run) {
                if (is_array($run) && is_array($run['questCharacter'] ?? null)) {
                    $data['activeQuestRuns'][$runId]['questCharacter'] =
                        self::moveResearchNodes($run['questCharacter'], $moves);
                }
            }
        }
        foreach (['missionResults', 'questResults'] as $key) {
            if (array_key_exists($key, $data)) {
                $data[$key] = self::remapMovedResearchRewards($data[$key], $moves);
            }
        }
        return $data;
    }

    /**
     * Drop research nodes from one character-shaped array, with their levels and sources. Idempotent.
     *
     * @param array<string, mixed> $c
     * @param array<string, string> $nodes node id => tree
     * @param bool $levelsOnly true: keep the node owned and only drop its stored level
     * @return array<string, mixed>
     */
    public static function dropResearchNodes(array $c, array $nodes, bool $levelsOnly = false): array
    {
        $keys = $levelsOnly ? ['researchNodeLevels'] : ['researchTrees', 'researchNodeLevels', 'researchSources'];
        foreach ($nodes as $nodeId => $treeId) {
            foreach ($keys as $key) {
                if (!is_array($c[$key][$treeId] ?? null)) {
                    continue;
                }
                if ($key === 'researchTrees') {
                    $c[$key][$treeId] = array_values(array_diff($c[$key][$treeId], [$nodeId]));
                    continue;
                }
                unset($c[$key][$treeId][$nodeId]);
                if ($c[$key][$treeId] === []) {
                    unset($c[$key][$treeId]);
                }
            }
        }
        return $c;
    }

    /**
     * @param array<string, mixed> $c
     * @return array<string, mixed>
     */
    private static function v8Character(array $c): array
    {
        $c = self::moveResearchNodes($c, self::V8_MOVED_NODES);
        $c = self::dropResearchNodes($c, self::V8_SINGLE_LEVEL_NODES, true);
        return self::dropResearchNodes($c, self::V8_REMOVED_NODES);
    }

    public static function v7ToV8(array $data): array
    {
        $data = self::v8Character($data);
        if (is_array($data['activeQuestRuns'] ?? null)) {
            foreach ($data['activeQuestRuns'] as $runId => $run) {
                if (is_array($run) && is_array($run['questCharacter'] ?? null)) {
                    $data['activeQuestRuns'][$runId]['questCharacter'] = self::v8Character($run['questCharacter']);
                }
            }
        }
        foreach (['missionResults', 'questResults'] as $key) {
            if (array_key_exists($key, $data)) {
                $data[$key] = self::remapMovedResearchRewards($data[$key], self::V8_MOVED_NODES);
            }
        }
        return $data;
    }

    public static function v5ToV6(array $data): array
    {
        $runs = is_array($data['activeQuestRuns'] ?? null) ? $data['activeQuestRuns'] : [];
        if (isset($data['activeQuestRun']) && is_array($data['activeQuestRun'])) {
            $run = $data['activeQuestRun'];
            $runId = is_string($run['runId'] ?? null) ? $run['runId'] : '';
            if ($runId !== '') {
                $runs[$runId] = $run;
            }
            unset($data['activeQuestRun']);
        }
        $clean = [];
        foreach ($runs as $runId => $run) {
            if (!is_string($runId) || $runId === '' || !is_array($run)) {
                continue;
            }
            $clean[$runId] = $run;
        }
        $data['activeQuestRuns'] = $clean;
        return $data;
    }
}
